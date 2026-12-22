# Protokół 72 — notatki projektu

Gra przeglądarkowa o bezpieczeństwie codziennym, gotowości i BHP. Autor: Damian Kita
(https://linktr.ee/kitadamian). Treści i interfejs po polsku.

## Co jest w grze

- **Scenariusze (8)** — dym na klatce, pożar przy gniazdku, blackout, syreny i zagrożenie
  z powietrza, fałszywy SMS Alert RCB, upadek z drabiny, protokół powypadkowy, ewakuacja.
  Każda opcja ma wyjaśnienie i odnośniki do źródeł.
- **Plecak ewakuacyjny (22 przedmioty)** — bez limitu miejsca; wynik to trafne wybory minus
  zbędne, w odniesieniu do 18 przedmiotów uznanych za trafne. Osobno pokazane zbędne
  (z uzasadnieniem) i pominięte.
- **Fakty (10 zdań)** — prawda/fałsz z uzasadnieniem i źródłem.
- **Biblioteka źródeł (41 pozycji)** — wyszukiwarka, filtry tematyczne, widoczny adres URL,
  przycisk kopiowania z fallbackiem na zaznaczenie tekstu.
- **Społeczności (7)** — fora, Reddit, stowarzyszenia, instytucje; oznaczone jako oficjalne,
  organizacyjne lub nieoficjalne. Ostrzeżenie o danych osobowych i o stanie linków.
- Motyw ciemny/jasny (start z preferencji systemu), muzyka w tle i efekty dźwiękowe
  generowane przez Web Audio API, przełączniki w nagłówku.
- Routing po hashu, `window.render_game_to_text`, obsługa klawiatury, widoczny fokus,
  komunikaty `aria-live`, ograniczenie animacji przy `prefers-reduced-motion`.

## Pliki

- `index.html` — struktura, treści statyczne (hero, nawyki, o grze, stopka).
- `style.css` — tokeny, komponenty, widoki, responsywność.
- `base.css` — bazowy arkusz (reset, typografia, fokus, `.sr-only`).
- `data.js` — źródła, scenariusze, plecak, fakty, społeczności.
- `app.js` — routing, logika modułów, wynik gotowości, audio, renderowanie widoków.

## Weryfikacja źródeł

- 22.12.2026 sprawdzono 45 unikalnych adresów z `data.js`.
- Wszystkie 41 adresów źródeł instytucji i organizacji odpowiedziało HTTP 200.
- Cztery adresy społeczności nie odpowiedziały automatycznie: gdziesieukryc.pl (403 dla
  zapytania z centrum danych), reddit.com/r/Polska (403 dla automatycznego zapytania),
  forum.domowy-survival.pl (502), bhpex.pl/forum (502). Linki zostają w grze, ale interfejs
  mówi wprost, że część serwisów blokuje sprawdzanie albo bywa niedostępna.
- Usunięto twierdzenia, których nie da się potwierdzić w źródłach: czas przechowywania
  żywności w zamkniętej lodówce, opis skutków „zasady dwóch ścian”, uzasadnienie dotyczące
  pozostawionego bagażu.

## QA

Testy w Chromium (Playwright), bez błędów konsoli i `pageerror`:

- desktop 1280 px: odpowiedź w scenariuszu, przejście przez 8 scenariuszy, wynik,
  pakowanie i sprawdzenie plecaka, 10 faktów, filtrowanie i wyszukiwanie źródeł,
  kopiowanie adresu, wyszukiwanie społeczności, przełączniki motywu i dźwięku;
- szerokości 360, 414, 600, 720, 768, 900, 1024, 1180, 1440 px: brak poziomego przewijania
  strony (nawigacja mobilna przewija się wewnątrz siebie);
- widoki sprawdzone wizualnie na 1280 px i 375 px, w motywie jasnym i ciemnym.

## Ograniczenia

- Postęp trzymany tylko w pamięci karty; odświeżenie zeruje wynik. Brak zapisu w przeglądarce.
- Muzyka i efekty są syntezowane lokalnie; nie ma plików audio ani biblioteki dźwięków.
- Treść nie zastępuje szkolenia BHP, próbnej ewakuacji, kursu pierwszej pomocy ani poleceń służb.
- Lista plecaka jest edukacyjna, nie uniwersalna; zależy od leków, zwierząt, dzieci i domu.
- Gra nie zawiera statystyk wypadków ani danych, których nie ma w źródłach.
