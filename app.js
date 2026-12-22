/* Protokół 72 — logika gry. Autor: Damian Kita. */
(function () {
  'use strict';

  var SOURCES = window.P72_SOURCES || [];
  var SCENARIOS = window.P72_SCENARIOS || [];
  var PACK = window.P72_PACK || [];
  var FACTS = window.P72_FACTS || [];
  var COMMUNITIES = window.P72_COMMUNITIES || [];

  var CAT_LABELS = {
    alerty: 'Alerty i ostrzeżenia',
    edukacja: 'Materiały edukacyjne',
    ewakuacja: 'Ewakuacja i schronienia',
    powietrze: 'Zagrożenie powietrzne',
    pozar: 'Pożar',
    blackout: 'Blackout',
    'pierwsza-pomoc': 'Pierwsza pomoc',
    bhp: 'BHP i wypadki'
  };
  var CAT_ORDER = ['alerty', 'pozar', 'ewakuacja', 'blackout', 'powietrze', 'pierwsza-pomoc', 'bhp', 'edukacja'];
  var KIND_LABELS = { oficjalne: 'źródło oficjalne', organizacja: 'organizacja' };
  var TRUST_LABELS = {
    oficjalne: 'instytucja publiczna',
    organizacja: 'organizacja pozarządowa',
    nieoficjalne: 'nieoficjalne'
  };

  var srcById = {};
  SOURCES.forEach(function (s) { srcById[s.id] = s; });

  var PACK_OK = PACK.filter(function (i) { return i.ok; }).length;

  var state = {
    view: 'home',
    scenIndex: 0,
    scenAnswers: [],
    factIndex: 0,
    factAnswers: [],
    packSelected: {},
    packChecked: false,
    packRatio: 0,
    libQuery: '',
    libCat: 'all',
    music: false,
    sfx: true
  };

  var el = {};
  var padNodes = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function announce(text) {
    if (!el.live) return;
    el.live.textContent = '';
    window.setTimeout(function () { el.live.textContent = text; }, 30);
  }

  function uniqueSources(ids) {
    var seen = {};
    var out = [];
    (ids || []).forEach(function (id) {
      if (!seen[id] && srcById[id]) { seen[id] = true; out.push(srcById[id]); }
    });
    return out;
  }

  function sourceListHtml(ids) {
    var list = uniqueSources(ids);
    if (!list.length) return '';
    return '<div class="feedback-src"><p class="tag">Sprawdź w źródłach</p><ul class="src-list">' +
      list.map(function (s) {
        return '<li><a class="src-link" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' +
          esc(s.title) + '<span>' + esc(s.publisher) + '</span></a></li>';
      }).join('') + '</ul></div>';
  }

  /* ---------- wynik / gotowość ---------- */

  function scenCorrect() {
    return state.scenAnswers.filter(function (a) { return a && a.ok; }).length;
  }
  function factCorrect() {
    return state.factAnswers.filter(function (a) { return a && a.ok; }).length;
  }
  function scenDone() { return state.scenAnswers.length >= SCENARIOS.length && SCENARIOS.length > 0; }
  function factDone() { return state.factAnswers.length >= FACTS.length && FACTS.length > 0; }

  function overallReadiness() {
    var scores = [];
    if (scenDone()) scores.push(scenCorrect() / SCENARIOS.length);
    if (state.packChecked) scores.push(state.packRatio / 100);
    if (factDone()) scores.push(factCorrect() / FACTS.length);
    if (!scores.length) return null;
    return Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length * 100);
  }

  function updateReadiness() {
    if (!el.ring) return;
    var p = overallReadiness();
    el.ring.style.setProperty('--p', p == null ? 0 : p);
    if (p == null) {
      el.ringValue.textContent = '—';
      el.ring.setAttribute('aria-label', 'Gotowość: brak ukończonych modułów');
      el.readinessNote.textContent = 'Zacznij dowolny moduł, żeby zobaczyć wynik.';
    } else {
      el.ringValue.textContent = p + '%';
      el.ring.setAttribute('aria-label', 'Gotowość: ' + p + ' procent');
      el.readinessNote.textContent = 'Średnia z ukończonych modułów. Wynik znika po odświeżeniu strony.';
    }
    var rows = el.readinessRows ? $all('b[data-row]', el.readinessRows) : [];
    rows.forEach(function (b) {
      var key = b.getAttribute('data-row');
      if (key === 'scen') b.textContent = scenCorrect() + ' / ' + SCENARIOS.length;
      if (key === 'facts') b.textContent = factCorrect() + ' / ' + FACTS.length;
      if (key === 'pack') b.textContent = state.packChecked ? state.packRatio + '%' : '—';
    });
  }

  /* ---------- audio ---------- */

  var audio = { ctx: null, master: null };

  function ensureAudio() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return audio.ctx;
    }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audio.ctx = new Ctx();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.85;
      audio.master.connect(audio.ctx.destination);
    } catch (err) {
      audio.ctx = null;
    }
    return audio.ctx;
  }

  function sfxAllowed() { return state.sfx && audio.ctx && audio.ctx.state === 'running'; }

  function blip(opts) {
    if (!sfxAllowed()) return;
    var ctx = audio.ctx;
    var t0 = ctx.currentTime + (opts.delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq, t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + (opts.dur || 0.2));
    var peak = opts.gain == null ? 0.07 : opts.gain;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (opts.dur || 0.2));
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + (opts.dur || 0.2) + 0.05);
  }

  function sfxSelect() { blip({ freq: 440, dur: 0.06, type: 'sine', gain: 0.03 }); }
  function sfxCorrect() {
    blip({ freq: 523.25, dur: 0.14, type: 'triangle', gain: 0.06 });
    blip({ freq: 783.99, dur: 0.22, type: 'triangle', gain: 0.055, delay: 0.12 });
  }
  function sfxWrong() {
    blip({ freq: 196, dur: 0.26, type: 'sawtooth', gain: 0.04, slideTo: 130 });
  }
  function sfxDone() {
    [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
      blip({ freq: f, dur: 0.24, type: 'triangle', gain: 0.05, delay: i * 0.1 });
    });
  }

  function startPad() {
    var ctx = ensureAudio();
    if (!ctx || padNodes) return;
    if (ctx.state === 'suspended') ctx.resume();
    var t = ctx.currentTime;
    var gain = ctx.createGain();
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 780;
    filter.Q.value = 0.7;
    gain.connect(filter);
    filter.connect(audio.master);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 4);

    var freqs = [110, 164.81, 220, 329.63];
    var oscs = freqs.map(function (f, i) {
      var osc = ctx.createOscillator();
      osc.type = i === 3 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = i % 2 === 0 ? -4 : 5;
      var g = ctx.createGain();
      g.gain.value = i === 3 ? 0.35 : 0.6;
      osc.connect(g);
      g.connect(gain);
      osc.start();
      return osc;
    });

    var lfo = ctx.createOscillator();
    var lfoGain = ctx.createGain();
    lfo.frequency.value = 0.06;
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();

    padNodes = { oscs: oscs, lfo: lfo, gain: gain };
  }

  function stopPad() {
    if (!padNodes || !audio.ctx) { padNodes = null; return; }
    var nodes = padNodes;
    padNodes = null;
    var t = audio.ctx.currentTime;
    try {
      nodes.gain.gain.cancelScheduledValues(t);
      nodes.gain.gain.setValueAtTime(Math.max(nodes.gain.gain.value, 0.0001), t);
      nodes.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    } catch (err) { /* ignore scheduling errors */ }
    window.setTimeout(function () {
      nodes.oscs.forEach(function (o) { try { o.stop(); } catch (e) {} });
      try { nodes.lfo.stop(); } catch (e) {}
    }, 850);
  }

  function unlockAudio() {
    ensureAudio();
    if (state.music && audio.ctx && audio.ctx.state === 'running') startPad();
    document.removeEventListener('pointerdown', unlockAudio);
    document.removeEventListener('keydown', unlockAudio);
  }

  function updateAudioButtons() {
    if (el.musicToggle) {
      el.musicToggle.setAttribute('aria-pressed', state.music ? 'true' : 'false');
      el.musicToggle.setAttribute('aria-label', state.music ? 'Wyłącz muzykę w tle' : 'Włącz muzykę w tle');
    }
    if (el.sfxToggle) {
      el.sfxToggle.setAttribute('aria-pressed', state.sfx ? 'true' : 'false');
      el.sfxToggle.setAttribute('aria-label', state.sfx ? 'Wyłącz efekty dźwiękowe' : 'Włącz efekty dźwiękowe');
    }
  }

  /* ---------- widoki ---------- */

  function route() {
    var raw = (window.location.hash || '').replace(/^#\/?/, '');
    var name = raw || 'start';
    if (name === 'start' || name === '') name = 'home';
    var known = ['home', 'gra', 'plecak', 'fakty', 'zrodla', 'spolecznosc', 'o-grze'];
    if (known.indexOf(name) === -1) name = 'home';
    state.view = name;

    $all('.view').forEach(function (v) {
      v.hidden = v.getAttribute('data-view') !== name;
    });

    $all('.nav-link').forEach(function (a) {
      if (a.getAttribute('data-nav') === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    if (name === 'gra') renderScenario();
    if (name === 'plecak') renderPack();
    if (name === 'fakty') renderFacts();
    if (name === 'zrodla') renderLibrary();
    if (name === 'spolecznosc') renderCommunity();
    updateReadiness();

    window.scrollTo(0, 0);
    if (el.main) {
      try { el.main.focus({ preventScroll: true }); } catch (err) { el.main.focus(); }
    }
  }

  /* ---------- scenariusze ---------- */

  function renderScenario() {
    var root = el.graRoot;
    if (!root) return;
    var total = SCENARIOS.length;

    if (state.scenIndex >= total) {
      root.innerHTML = scenarioResultHtml();
      return;
    }

    var sc = SCENARIOS[state.scenIndex];
    var answer = state.scenAnswers[state.scenIndex];
    var pct = Math.round(state.scenAnswers.filter(Boolean).length / total * 100);

    var html = '' +
      '<div class="game-top">' +
        '<div class="game-progress">' +
          '<span>Scenariusz ' + (state.scenIndex + 1) + ' z ' + total + '</span>' +
          '<div class="progress"><span style="--p:' + pct + '"></span></div>' +
          '<span>trafne: ' + scenCorrect() + '</span>' +
        '</div>' +
      '</div>' +
      '<article class="card scenario">' +
        '<div class="hazard" aria-hidden="true"></div>' +
        '<div class="scenario-body">' +
          '<div class="scenario-head">' +
            '<p class="tag">' + esc(sc.tag) + '</p>' +
            '<span class="badge">' + (state.scenIndex + 1) + ' / ' + total + '</span>' +
          '</div>' +
          '<h2>' + esc(sc.title) + '</h2>' +
          '<p class="scenario-setup">' + esc(sc.setup) + '</p>' +
          '<fieldset class="options">' +
            '<legend>' + esc(sc.prompt) + '</legend>' +
            sc.options.map(function (opt, i) {
              var cls = 'option';
              if (answer) {
                if (i === answer.picked) cls += opt.ok ? ' is-correct' : ' is-wrong';
                if (opt.ok && !answer.ok) cls += ' is-correct';
              }
              return '<button type="button" class="' + cls + '" data-opt="' + i + '"' +
                (answer ? ' disabled' : '') + '>' +
                '<span class="key" aria-hidden="true">' + String.fromCharCode(65 + i) + '</span>' +
                '<span>' + esc(opt.text) + '</span>' +
                '</button>';
            }).join('') +
          '</fieldset>' +
          (answer ? scenarioFeedbackHtml(sc, answer) : '') +
        '</div>' +
      '</article>';

    root.innerHTML = html;
  }

  function scenarioFeedbackHtml(sc, answer) {
    var picked = sc.options[answer.picked];
    var correct = sc.options.filter(function (o) { return o.ok; })[0];
    var ids = (picked.srcs || []).concat(correct ? correct.srcs || [] : []);
    var extra = '';
    if (!picked.ok && correct) {
      extra = '<p class="note"><strong>W materiałach:</strong> ' + esc(correct.text) + ' ' + esc(correct.why) + '</p>';
    }
    var isLast = state.scenIndex === SCENARIOS.length - 1;
    return '' +
      '<div class="feedback">' +
        '<div class="feedback-top">' +
          '<span class="status ' + (answer.ok ? 'status-ok' : 'status-bad') + '">' + (answer.ok ? 'Dobry wybór' : 'Nie tym razem') + '</span>' +
          '<span class="badge ' + (answer.ok ? 'badge-ok' : '') + '">' + (answer.ok ? 'zgodne ze źródłami' : 'wymaga korekty') + '</span>' +
        '</div>' +
        '<h3>' + esc(picked.text) + '</h3>' +
        '<p>' + esc(picked.why) + '</p>' +
        extra +
        sourceListHtml(ids) +
        '<div class="feedback-actions">' +
          '<button type="button" class="btn btn-primary" data-next-scen>' + (isLast ? 'Zobacz wynik' : 'Następny scenariusz') + '</button>' +
        '</div>' +
      '</div>';
  }

  function scenarioResultHtml() {
    var correct = scenCorrect();
    var total = SCENARIOS.length;
    var pct = total ? Math.round(correct / total * 100) : 0;
    return '' +
      '<article class="card result">' +
        '<p class="tag">Wynik modułu decyzji</p>' +
        '<h2>' + (correct === total ? 'Wszystkie decyzje zgodne ze źródłami' : 'Przejrzyj decyzje, które poszły inaczej') + '</h2>' +
        '<div class="score-line"><b>' + correct + ' / ' + total + '</b><span>' + pct + '% trafnych decyzji</span></div>' +
        '<ul class="result-list">' +
          SCENARIOS.map(function (sc, i) {
            var a = state.scenAnswers[i];
            var ok = a && a.ok;
            return '<li><span class="mark ' + (ok ? 'mark-ok' : 'mark-bad') + '">' + (ok ? 'OK' : 'NIE') + '</span>' +
              '<span><b>' + esc(sc.title) + '</b> — ' + (a ? esc(sc.options[a.picked].text) : 'brak odpowiedzi') + '</span></li>';
          }).join('') +
        '</ul>' +
        '<p class="note">Zła decyzja w grze nic nie kosztuje. W realnym zdarzeniu kolejność ma znaczenie: najpierw własne bezpieczeństwo, potem pomoc i powiadomienie służb.</p>' +
        '<div class="result-actions">' +
          '<button type="button" class="btn btn-primary" data-reset-scen>Zagraj ponownie</button>' +
          '<a class="btn btn-secondary" href="#fakty">Przejdź do faktów</a>' +
          '<a class="btn btn-ghost" href="#zrodla">Otwórz źródła</a>' +
        '</div>' +
      '</article>';
  }


  function revealResult(viewSelector) {
    var node = document.querySelector(viewSelector + ' .result');
    if (!node) return;
    var topbar = document.querySelector('.topbar');
    var offset = (topbar ? topbar.offsetHeight : 72) + 12;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var y = Math.max(0, node.getBoundingClientRect().top + window.scrollY - offset);
    try { window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' }); }
    catch (err) { window.scrollTo(0, y); }
  }

  function answerScenario(index) {
    var sc = SCENARIOS[state.scenIndex];
    if (!sc || state.scenAnswers[state.scenIndex]) return;
    var opt = sc.options[index];
    if (!opt) return;
    state.scenAnswers[state.scenIndex] = { picked: index, ok: !!opt.ok };
    if (opt.ok) { sfxCorrect(); announce('Dobry wybór. ' + opt.why); }
    else { sfxWrong(); announce('Nie tym razem. ' + opt.why); }
    renderScenario();
    updateReadiness();
  }

  function nextScenario() {
    sfxSelect();
    state.scenIndex += 1;
    if (state.scenIndex >= SCENARIOS.length) {
      sfxDone();
      announce('Koniec scenariuszy. Wynik: ' + scenCorrect() + ' z ' + SCENARIOS.length + '.');
    }
    renderScenario();
    updateReadiness();
    if (state.scenIndex >= SCENARIOS.length) revealResult('#view-gra');
  }

  /* ---------- plecak ---------- */

  function packScore() {
    var chosen = PACK.filter(function (i) { return state.packSelected[i.id]; });
    var good = chosen.filter(function (i) { return i.ok; });
    var bad = chosen.filter(function (i) { return !i.ok; });
    var missed = PACK.filter(function (i) { return i.ok && !state.packSelected[i.id]; });
    var ratio = PACK_OK ? Math.round((good.length - bad.length) / PACK_OK * 100) : 0;
    return { good: good, bad: bad, missed: missed, ratio: clamp(ratio, 0, 100) };
  }

  function renderPack() {
    var root = el.packRoot;
    if (!root) return;
    var selectedCount = Object.keys(state.packSelected).filter(function (k) { return state.packSelected[k]; }).length;
    var result = state.packChecked ? packScore() : null;

    var items = PACK.map(function (item) {
      var on = !!state.packSelected[item.id];
      var cls = 'pack-item';
      var reveal = '';
      if (result) {
        if (item.ok && on) { cls += ' reveal-ok'; reveal = 'Wybrane trafnie'; }
        else if (!item.ok && on) { cls += ' reveal-bad'; reveal = 'Zbędne'; }
        else if (item.ok && !on) { cls += ' reveal-missed'; reveal = 'Pominięte'; }
      }
      return '<li><button type="button" class="' + cls + '" data-pack="' + esc(item.id) + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '"' + (state.packChecked ? ' disabled' : '') + '>' +
        '<span class="pack-cat">' + esc(item.cat) + '</span>' +
        '<span class="pack-name">' + esc(item.name) + (item.core ? ' · priorytet' : '') + '</span>' +
        (reveal ? '<span class="small">' + reveal + '</span>' : '') +
        '</button></li>';
    }).join('');

    var aside = '' +
      '<aside class="pack-bar" aria-label="Podsumowanie plecaka">' +
        '<div class="pack-count"><b>' + selectedCount + '</b><span>z ' + PACK.length + ' przedmiotów</span></div>' +
        (state.packChecked
          ? '<p class="small">Wynik: <strong>' + result.ratio + '%</strong> · trafne ' + result.good.length + ' z ' + PACK_OK + ' · zbędne ' + result.bad.length + '</p>' +
            '<button type="button" class="btn btn-secondary" data-reset-pack>Wyczyść i spróbuj ponownie</button>'
          : '<button type="button" class="btn btn-primary" data-check-pack>Sprawdź plecak</button>') +
        '<p class="small">Bez limitu miejsca — liczy się trafność wyboru, nie liczba kliknięć.</p>' +
      '</aside>';

    var resultHtml = '';
    if (result) {
      var missedNames = result.missed.map(function (i) {
        return esc(i.name) + (i.core ? ' (priorytet)' : '');
      });
      var badItems = result.bad.map(function (i) {
        return '<li><b>' + esc(i.name) + '</b> — ' + esc(i.note) + '</li>';
      }).join('');
      resultHtml = '' +
        '<article class="card result" style="margin-top: var(--space-5)">' +
          '<p class="tag">Wynik plecaka</p>' +
          '<h2>' + (result.ratio >= 80 ? 'Zestaw bliski materiałom' : 'Jest co poprawić') + '</h2>' +
          '<div class="score-line"><b>' + result.ratio + '%</b><span>trafne ' + result.good.length + ' z ' + PACK_OK + ' · zbędne ' + result.bad.length + ' · pominięte ' + result.missed.length + '</span></div>' +
          '<ul class="result-list">' +
            '<li><span class="mark mark-ok">OK</span><span><b>Wybrane trafnie (' + result.good.length + '):</b> ' + (result.good.map(function (i) { return esc(i.name); }).join(', ') || 'brak') + '</span></li>' +
            '<li><span class="mark mark-bad">NIE</span><span><b>Zbędne (' + result.bad.length + '):</b> ' + (result.bad.map(function (i) { return esc(i.name); }).join(', ') || 'brak') + '</span></li>' +
            '<li><span class="mark">!</span><span><b>Pominięte (' + result.missed.length + '):</b> ' + (missedNames.join(', ') || 'brak') + '</span></li>' +
          '</ul>' +
          (badItems ? '<div><p class="tag">Dlaczego zbędne</p><ul class="result-list">' + badItems + '</ul></div>' : '') +
          '<p class="note">To nie jest lista obowiązkowa. Leki, dokumenty, karmy dla zwierząt i potrzeby dzieci układaj pod swój dom. Źródła w zakładce Źródła opisują zestawy i plany, nie jeden uniwersalny wzór.</p>' +
          '<div class="result-actions">' +
            '<a class="btn btn-primary" href="#zrodla">Sprawdź materiały</a>' +
            '<a class="btn btn-secondary" href="#fakty">Przejdź do faktów</a>' +
          '</div>' +
        '</article>';
    }

    root.innerHTML = '' +
      '<div>' +
        '<ul class="pack-grid" aria-label="Przedmioty do wyboru">' + items + '</ul>' +
        resultHtml +
      '</div>' +
      aside;
  }

  function togglePack(id) {
    if (state.packChecked) return;
    if (state.packSelected[id]) delete state.packSelected[id];
    else state.packSelected[id] = true;
    sfxSelect();
    renderPack();
  }

  function checkPack() {
    state.packChecked = true;
    var r = packScore();
    state.packRatio = r.ratio;
    if (r.ratio >= 70) sfxCorrect(); else sfxWrong();
    announce('Plecak sprawdzony. Wynik ' + r.ratio + ' procent. Trafne ' + r.good.length + ' z ' + PACK_OK + ', zbędne ' + r.bad.length + '.');
    renderPack();
    updateReadiness();
    revealResult('#view-plecak');
  }

  function resetPack() {
    state.packSelected = {};
    state.packChecked = false;
    state.packRatio = 0;
    sfxSelect();
    renderPack();
    updateReadiness();
  }

  /* ---------- fakty ---------- */

  function renderFacts() {
    var root = el.factsRoot;
    if (!root) return;
    var total = FACTS.length;

    if (state.factIndex >= total) {
      var correct = factCorrect();
      root.innerHTML = '' +
        '<article class="card result">' +
          '<p class="tag">Wynik modułu faktów</p>' +
          '<h2>' + (correct === total ? 'Wszystkie zdania poprawnie' : 'Sprawdź uzasadnienia poniżej') + '</h2>' +
          '<div class="score-line"><b>' + correct + ' / ' + total + '</b><span>' + Math.round(correct / total * 100) + '% poprawnych odpowiedzi</span></div>' +
          '<ul class="result-list">' +
            FACTS.map(function (f, i) {
              var a = state.factAnswers[i];
              return '<li><span class="mark ' + (a && a.ok ? 'mark-ok' : 'mark-bad') + '">' + (a && a.ok ? 'OK' : 'NIE') + '</span>' +
                '<span><b>' + (f.answer ? 'Prawda' : 'Fałsz') + ':</b> ' + esc(f.text) + '</span></li>';
            }).join('') +
          '</ul>' +
          '<div class="result-actions">' +
            '<button type="button" class="btn btn-primary" data-reset-facts>Zagraj ponownie</button>' +
            '<a class="btn btn-secondary" href="#zrodla">Przejdź do źródeł</a>' +
            '<a class="btn btn-ghost" href="#spolecznosc">Zobacz społeczności</a>' +
          '</div>' +
        '</article>';
      return;
    }

    var fact = FACTS[state.factIndex];
    var ans = state.factAnswers[state.factIndex];
    var pct = Math.round(state.factAnswers.filter(Boolean).length / total * 100);

    root.innerHTML = '' +
      '<div class="game-top">' +
        '<div class="game-progress">' +
          '<span>Zdanie ' + (state.factIndex + 1) + ' z ' + total + '</span>' +
          '<div class="progress"><span style="--p:' + pct + '"></span></div>' +
          '<span>trafne: ' + factCorrect() + '</span>' +
        '</div>' +
      '</div>' +
      '<article class="card fact">' +
        '<p class="tag">Prawda czy fałsz</p>' +
        '<p class="fact-quote">' + esc(fact.text) + '</p>' +
        '<div class="fact-actions">' +
          '<button type="button" class="fact-btn' + (ans && ans.picked === true ? ' is-picked' : '') + '" data-fact="true"' + (ans ? ' disabled' : '') + '>Prawda</button>' +
          '<button type="button" class="fact-btn' + (ans && ans.picked === false ? ' is-picked' : '') + '" data-fact="false"' + (ans ? ' disabled' : '') + '>Fałsz</button>' +
        '</div>' +
        (ans ? factFeedbackHtml(fact, ans) : '') +
      '</article>';
  }

  function factFeedbackHtml(fact, ans) {
    var isLast = state.factIndex === FACTS.length - 1;
    return '' +
      '<div class="feedback">' +
        '<div class="feedback-top">' +
          '<span class="status ' + (ans.ok ? 'status-ok' : 'status-bad') + '">' + (ans.ok ? 'Dobrze' : 'Nie tym razem') + '</span>' +
          '<span class="badge">' + (fact.answer ? 'zdanie prawdziwe' : 'zdanie fałszywe') + '</span>' +
        '</div>' +
        '<p>' + esc(fact.why) + '</p>' +
        sourceListHtml(fact.srcs) +
        '<div class="feedback-actions">' +
          '<button type="button" class="btn btn-primary" data-next-fact>' + (isLast ? 'Zobacz wynik' : 'Następne zdanie') + '</button>' +
        '</div>' +
      '</div>';
  }

  function answerFact(value) {
    var fact = FACTS[state.factIndex];
    if (!fact || state.factAnswers[state.factIndex]) return;
    var ok = fact.answer === value;
    state.factAnswers[state.factIndex] = { picked: value, ok: ok };
    if (ok) { sfxCorrect(); announce('Dobrze. ' + fact.why); }
    else { sfxWrong(); announce('Nie tym razem. ' + fact.why); }
    renderFacts();
    updateReadiness();
  }

  function nextFact() {
    sfxSelect();
    state.factIndex += 1;
    if (state.factIndex >= FACTS.length) {
      sfxDone();
      announce('Koniec faktów. Wynik: ' + factCorrect() + ' z ' + FACTS.length + '.');
    }
    renderFacts();
    updateReadiness();
    if (state.factIndex >= FACTS.length) revealResult('#view-fakty');
  }

  /* ---------- biblioteka źródeł ---------- */

  function renderLibrary() {
    var root = el.libraryRoot;
    if (!root) return;
    var chips = ['all'].concat(CAT_ORDER).map(function (cat) {
      var label = cat === 'all' ? 'wszystkie' : (CAT_LABELS[cat] || cat);
      return '<button type="button" class="filter" data-cat="' + esc(cat) + '" aria-pressed="' +
        (state.libCat === cat ? 'true' : 'false') + '">' + esc(label) + '</button>';
    }).join('');

    root.innerHTML = '' +
      '<div class="library-tools">' +
        '<div class="field">' +
          '<label for="lib-search">Szukaj w źródłach</label>' +
          '<input class="input" id="lib-search" type="search" placeholder="np. ewakuacja, PIP, pierwsza pomoc" autocomplete="off" value="' + esc(state.libQuery) + '">' +
        '</div>' +
        '<div class="filters" id="lib-filters" aria-label="Filtruj po temacie">' + chips + '</div>' +
        '<p class="small" id="src-count" aria-live="polite"></p>' +
      '</div>' +
      '<div id="source-grid" class="source-grid"></div>' +
      '<p class="empty" id="lib-empty" hidden>Brak pozycji dla tego zapytania. Wyczyść filtr albo wpisz krótsze słowo.</p>';

    updateSources();
  }

  function updateSources() {
    var grid = $('#source-grid');
    if (!grid) return;
    var q = state.libQuery.trim().toLowerCase();
    var list = SOURCES.filter(function (s) {
      if (state.libCat !== 'all' && s.cat !== state.libCat) return false;
      if (!q) return true;
      return (s.title + ' ' + s.publisher + ' ' + s.desc + ' ' + (CAT_LABELS[s.cat] || '')).toLowerCase().indexOf(q) !== -1;
    });

    $all('.filter', el.libraryRoot).forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-cat') === state.libCat ? 'true' : 'false');
    });

    var count = $('#src-count');
    if (count) count.textContent = 'Pozycji: ' + list.length + ' z ' + SOURCES.length + '.';

    var empty = $('#lib-empty');
    if (empty) empty.hidden = list.length !== 0;

    grid.innerHTML = list.map(function (s) {
      return '<article class="source-card">' +
        '<p class="tag">' + esc(CAT_LABELS[s.cat] || s.cat) + '</p>' +
        '<h3>' + esc(s.title) + '</h3>' +
        '<p class="publisher">' + esc(s.publisher) + ' · ' + esc(KIND_LABELS[s.kind] || s.kind) + '</p>' +
        '<p>' + esc(s.desc) + '</p>' +
        '<div class="source-foot">' +
          '<span class="url" data-url="' + esc(s.id) + '">' + esc(s.url) + '</span>' +
          '<span class="cluster">' +
            '<button type="button" class="copy-btn" data-copy="' + esc(s.id) + '">Kopiuj adres</button>' +
            '<a class="open" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">Otwórz</a>' +
          '</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function selectNodeText(node) {
    if (!node || !window.getSelection) return false;
    try {
      var range = document.createRange();
      range.selectNodeContents(node);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    } catch (err) {
      return false;
    }
  }

  function copySource(id, btn) {
    var node = $('[data-url="' + id + '"]', el.libraryRoot);
    var url = node ? node.textContent : '';
    function fallback() {
      var ok = selectNodeText(node);
      btn.textContent = ok ? 'Adres zaznaczony' : 'Zaznacz ręcznie';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        btn.textContent = 'Skopiowano';
        window.setTimeout(function () { btn.textContent = 'Kopiuj adres'; }, 1800);
      }).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ---------- społeczności ---------- */

  function renderCommunity() {
    var list = el.communityRoot;
    if (!list) return;
    var q = (el.communitySearch && el.communitySearch.value || '').trim().toLowerCase();
    var items = COMMUNITIES.filter(function (c) {
      if (!q) return true;
      return (c.name + ' ' + c.type + ' ' + c.desc + ' ' + TRUST_LABELS[c.trust]).toLowerCase().indexOf(q) !== -1;
    });

    if (!items.length) {
      list.innerHTML = '<li class="empty">Brak miejsc dla tego zapytania. Spróbuj krótszego słowa, np. „BHP” albo „forum”.</li>';
      return;
    }
    list.innerHTML = items.map(function (c) {
      var badgeClass = c.trust === 'oficjalne' ? 'badge badge-ok' : (c.trust === 'nieoficjalne' ? 'badge badge-warn' : 'badge');
      return '<li class="community">' +
        '<div class="community-top">' +
          '<h3>' + esc(c.name) + '</h3>' +
          '<span class="badge">' + esc(c.type) + '</span>' +
          '<span class="' + badgeClass + '">' + esc(TRUST_LABELS[c.trust] || c.trust) + '</span>' +
        '</div>' +
        '<p>' + esc(c.desc) + '</p>' +
        '<a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.url) + '</a>' +
      '</li>';
    }).join('');
  }

  /* ---------- sterowanie ---------- */

  function bindEvents() {
    if (el.themeToggle) {
      el.themeToggle.addEventListener('click', function () {
        var dark = document.documentElement.getAttribute('data-theme') !== 'dark';
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        el.themeToggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
        el.themeToggle.setAttribute('aria-label', dark ? 'Przełącz na tryb jasny' : 'Przełącz na tryb ciemny');
        sfxSelect();
      });
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      el.themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      el.themeToggle.setAttribute('aria-label', isDark ? 'Przełącz na tryb jasny' : 'Przełącz na tryb ciemny');
    }

    if (el.musicToggle) {
      el.musicToggle.addEventListener('click', function () {
        state.music = !state.music;
        ensureAudio();
        if (state.music) startPad(); else stopPad();
        updateAudioButtons();
        sfxSelect();
        announce(state.music ? 'Muzyka włączona.' : 'Muzyka wyłączona.');
      });
    }

    if (el.sfxToggle) {
      el.sfxToggle.addEventListener('click', function () {
        state.sfx = !state.sfx;
        updateAudioButtons();
        if (state.sfx) {
          ensureAudio();
          sfxSelect();
          announce('Efekty dźwiękowe włączone.');
        } else {
          announce('Efekty dźwiękowe wyłączone.');
        }
      });
    }

    document.addEventListener('pointerdown', unlockAudio);
    document.addEventListener('keydown', unlockAudio);

    if (el.graRoot) {
      el.graRoot.addEventListener('click', function (e) {
        var opt = e.target.closest('[data-opt]');
        if (opt) { answerScenario(Number(opt.getAttribute('data-opt'))); return; }
        if (e.target.closest('[data-next-scen]')) { nextScenario(); return; }
        if (e.target.closest('[data-reset-scen]')) {
          state.scenIndex = 0;
          state.scenAnswers = [];
          sfxSelect();
          renderScenario();
          updateReadiness();
          announce('Scenariusze zresetowane.');
        }
      });
    }

    if (el.packRoot) {
      el.packRoot.addEventListener('click', function (e) {
        var item = e.target.closest('[data-pack]');
        if (item) { togglePack(item.getAttribute('data-pack')); return; }
        if (e.target.closest('[data-check-pack]')) { checkPack(); return; }
        if (e.target.closest('[data-reset-pack]')) resetPack();
      });
    }

    if (el.factsRoot) {
      el.factsRoot.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-fact]');
        if (btn) { answerFact(btn.getAttribute('data-fact') === 'true'); return; }
        if (e.target.closest('[data-next-fact]')) { nextFact(); return; }
        if (e.target.closest('[data-reset-facts]')) {
          state.factIndex = 0;
          state.factAnswers = [];
          sfxSelect();
          renderFacts();
          updateReadiness();
          announce('Fakty zresetowane.');
        }
      });
    }

    if (el.libraryRoot) {
      el.libraryRoot.addEventListener('input', function (e) {
        if (e.target.id !== 'lib-search') return;
        state.libQuery = e.target.value;
        updateSources();
      });
      el.libraryRoot.addEventListener('click', function (e) {
        var filter = e.target.closest('[data-cat]');
        if (filter) {
          state.libCat = filter.getAttribute('data-cat');
          updateSources();
          return;
        }
        var copy = e.target.closest('[data-copy]');
        if (copy) copySource(copy.getAttribute('data-copy'), copy);
      });
    }

    if (el.communitySearch) {
      el.communitySearch.addEventListener('input', renderCommunity);
    }

    window.addEventListener('hashchange', route);
  }

  function renderGameToText() {
    var lines = [];
    lines.push('PROTOKÓŁ 72 — stan gry');
    lines.push('Widok: ' + state.view);
    var readiness = overallReadiness();
    lines.push('Gotowość: ' + (readiness == null ? 'brak ukończonych modułów' : readiness + '%'));
    lines.push('Scenariusze: ' + scenCorrect() + ' trafnych z ' + SCENARIOS.length + ', pytanie ' + Math.min(state.scenIndex + 1, SCENARIOS.length));
    if (state.view === 'gra' && state.scenIndex < SCENARIOS.length) {
      var sc = SCENARIOS[state.scenIndex];
      lines.push('Scenariusz: ' + sc.title);
      sc.options.forEach(function (o, i) {
        lines.push('  ' + String.fromCharCode(65 + i) + ') ' + o.text);
      });
      if (state.scenAnswers[state.scenIndex]) {
        lines.push('Odpowiedziano: ' + sc.options[state.scenAnswers[state.scenIndex].picked].text);
      }
    }
    var packChosen = PACK.filter(function (i) { return state.packSelected[i.id]; }).length;
    lines.push('Plecak: wybrano ' + packChosen + ' z ' + PACK.length + (state.packChecked ? ', wynik ' + state.packRatio + '%' : ', niesprawdzony'));
    lines.push('Fakty: ' + factCorrect() + ' trafnych z ' + FACTS.length + ', pytanie ' + Math.min(state.factIndex + 1, FACTS.length));
    lines.push('Muzyka: ' + (state.music ? 'włączona' : 'wyłączona') + ', efekty: ' + (state.sfx ? 'włączone' : 'wyłączone'));
    lines.push('Źródła w bibliotece: ' + SOURCES.length + ', społeczności: ' + COMMUNITIES.length);
    lines.push('Motyw: ' + document.documentElement.getAttribute('data-theme'));
    return lines.join('\n');
  }

  function init() {
    el = {
      main: $('#main'),
      live: $('#live'),
      ring: $('#readiness-ring'),
      ringValue: $('#readiness-value'),
      readinessNote: $('#readiness-note'),
      readinessRows: $('#readiness-rows'),
      graRoot: $('#gra-root'),
      packRoot: $('#pack-root'),
      factsRoot: $('#facts-root'),
      libraryRoot: $('#library-root'),
      communityRoot: $('#community-root'),
      communitySearch: $('#community-search'),
      themeToggle: $('#theme-toggle'),
      musicToggle: $('#music-toggle'),
      sfxToggle: $('#sfx-toggle')
    };

    var homeCount = $('#home-src-count');
    if (homeCount) homeCount.textContent = SOURCES.length + ' pozycji';

    updateAudioButtons();
    bindEvents();
    renderCommunity();
    route();
    window.render_game_to_text = renderGameToText;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
