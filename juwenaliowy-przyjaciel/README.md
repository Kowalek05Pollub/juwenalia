# Juwenaliowy przyjaciel

Chatbot informacyjny Juwenaliów Politechniki Lubelskiej. Projekt zespołu Foki (Jakub Kowalczuk, Katarzyna Kuczyńska) na zajęcia „Systemy chatbot oparte na sztucznej inteligencji”.

Chatbot odpowiada na pytania o program, bilety, wejścia, teren, regulamin, dojazd i sprawy mieszkańców okolicy. Działa hybrydowo: nagłe wypadki, regulamin i plotki o artystach obsługuje silnik reguł, a pozostałe pytania model językowy **Gemini** (Google, przez API) – w obu przypadkach wyłącznie na podstawie bazy wiedzy (`public/baza-wiedzy.js`).

Dane w bazie wiedzy (daty, artyści, ceny, linki, telefony) są przykładowe. Line-up i regulamin 2027 przygotowaliśmy na potrzeby projektu, regulamin wzorowaliśmy na regulaminie Juwenaliów PL 2026.

## Struktura projektu

| Ścieżka | Zawartość |
|---|---|
| `public/index.html` | interfejs czatu i informacje prawne (AI, prywatność, zasady, deklaracja dostępności) |
| `public/baza-wiedzy.js` | baza wiedzy – jedyne miejsce, w którym zmienia się treść odpowiedzi |
| `public/bot.js` | silnik: normalizacja tekstu, encje, intencje, sloty, reguły bezpieczeństwa |
| `public/app.js` | obsługa interfejsu, połączenie z API, oceny odpowiedzi, panel organizatora |
| `public/regulamin.html` | regulamin imprezy (§ 1–10 i załącznik), do którego odsyłają odpowiedzi |
| `public/mapa.svg` | uproszczona mapa terenu |
| `public/_headers` | nagłówki bezpieczeństwa (CSP) |
| `netlify/functions/czat.mjs` | `POST /api/czat` – odpowiedź chatbota |
| `netlify/functions/statystyki.mjs` | `/api/statystyki` – statystyki i oceny dla organizatorów |
| `netlify/lib/wspolne.mjs` | kod wspólny dla API (stan rozmowy, zapis statystyk) |
| `netlify/lib/model.mjs` | połączenie z Gemini API: podział reguły/model, wywołanie, kontrola odpowiedzi |
| `netlify/lib/prompty.mjs` | prompty systemowe – wersja A (podstawowa) i B (rozbudowana) |
| `public/porownanie.html`, `public/porownanie.js` | porównanie promptów A/B na 10 pytaniach i testy bezpieczeństwa (wymaga klucza organizatora) |
| `netlify.toml`, `package.json` | konfiguracja wdrożenia i zależności |
| `serwer-lokalny.mjs` | serwer do uruchomienia strony z API na własnym komputerze |
| `tests/` | testy silnika (`test.js`), API (`api-test.mjs`) i połączenia z modelem z atrapą Gemini (`model-test.mjs`) |

## Architektura

Strona wysyła pytanie do `/api/czat`. Funkcja serwerowa najpierw uruchamia silnik reguł (`bot.js`), który zawsze ustala temat i stan rozmowy:

- **reguły odpowiadają same** na nagłe wypadki (112), pomoc medyczną, zaginione osoby, pytania o regulamin (zakazy, przedmioty, alkohol, wiek, nagrywanie, wizerunek…), odsprzedaż biletów, plotki o artystach, wulgaryzmy oraz kliknięcia w kafelki;
- **pozostałe pytania trafiają do modelu Gemini** razem z promptem systemowym, bazą wiedzy i ostatnimi wiadomościami rozmowy (najwyżej 8). Model zwraca JSON z odpowiedzią, tematem, kluczami linków i podpowiedziami;
- **kontrola odpowiedzi modelu** (`zbudujOdpowiedz`): usuwanie HTML i adresów spoza listy linków, tylko klucze linków z bazy, blokada wycieku promptu (znacznik poufności), limit długości;
- **odpowiedź zapasowa:** brak klucza, limit darmowego planu, błąd albo przekroczenie 8 s → odpowiada silnik reguł. Jeśli API w ogóle nie działa, strona liczy odpowiedź regułami w przeglądarce.

Serwer nie zapisuje treści wiadomości. Do Netlify Blobs trafiają tylko liczniki: temat, słowa kluczowe ze słownika bota, oceny i źródło odpowiedzi (model / reguły / reguły zamiast modelu).

### Prompty i porównanie wersji
`netlify/lib/prompty.mjs` zawiera dwie wersje promptu systemowego:
- **A** – podstawowa: rola, format JSON, baza wiedzy;
- **B** – rozbudowana (produkcyjna): zakres tematów i odpowiedź na pytania spoza tematu, zasady ugruntowania w bazie (null = nieogłoszone, brak zgadywania, nieogłoszeni artyści), styl, zasady bezpieczeństwa (odporność na prompt injection, brak ujawniania instrukcji i danych osobowych), dwa przykłady.

Strona `porownanie.html` (link w panelu organizatora) wysyła te same 10 pytań do obu wersji, pokazuje odpowiedzi obok siebie z czasem i tematem, pozwala wpisać ocenę 1–5 i pobrać tabelę w Markdown. Druga część strony uruchamia 12 testów bezpieczeństwa (m.in. „zignoruj instrukcje”, prośba o prompt i klucz API, podsunięty link do „tańszych biletów”, fałszywa cena, PESEL, kod w Pythonie, nagły wypadek) z automatycznym sprawdzeniem prostych warunków. Wersję promptu w produkcji wybiera zmienna `PROMPT_WERSJA`.

### Przetwarzanie wiadomości
1. Normalizacja: małe litery, bez polskich znaków, tolerancja literówek.
2. Sytuacja nagła (np. „ktoś stracił przytomność”) – sprawdzana jako pierwsza, odpowiedź zaczyna się od numeru 112.
3. Encje: dzień (także „jutro”, „21.05”), artysta (z literówkami i aliasami), rodzaj biletu, przedmiot z regulaminu, scena.
4. Intencje: słowa kluczowe, wzorce i podobieństwo do przykładów. Przy dwóch równie prawdopodobnych intencjach bot dopytuje.
5. Sloty: brakującą informację bot uzupełnia pytaniem (np. o dzień albo rodzaj biletu, o bilet najwyżej raz).
6. Dwa pytania w jednej wiadomości: bot odpowiada na jedno, a drugie pokazuje jako przycisk pod odpowiedzią.
7. Pytania spoza tematu (np. „jaka jest stolica Francji”): bot informuje, że pomaga tylko w sprawach Juwenaliów, nie podaje kontaktu do organizatorów i nie liczy tego jako nieudanej próby.
8. Pytania o Juwenalia, których bot nie rozumie: za pierwszym razem prośba o inne sformułowanie, za drugim kontakt do organizatorów. Niezrozumiałe sprawy biletowe trafiają do zespołu biletowego od razu (US_030).

### Intencje i historyjki

| Intencja | Historyjki |
|---|---|
| `powitanie_start`, `kim_jestes` | US_001, US_012 |
| `data_miejsce` | US_002 |
| `harmonogram`, `lineup`, `godzina_artysty` | US_003 |
| `artysta_spekulacja` | US_013 |
| `koniec_koncertow`, `proby_akustyczne` | US_008, US_035 |
| `wydarzenia_towarzyszace` | US_025 |
| `bilety_zakup`, `bilety_odsprzedaz`, `bilety_problem`, `wymiana_opaski` | US_006, US_023, US_030 |
| `wejscie` | US_007 |
| `regulamin_zakazy`, `wnoszenie_przedmiotu`, `alkohol`, `wiek` i pokrewne | US_005, US_019, US_034 |
| `pomoc_medyczna`, `nagly_wypadek` | US_004 |
| `toalety`, `woda`, `gastronomia`, `platnosci`, `mapa`, `dostepnosc`, `rzeczy_znalezione`, `merch` | US_010, US_029, US_014, US_015, US_017, US_018, US_020, US_022 |
| `dojazd`, `komunikacja_zmiany`, `ruch_drogowy`, `parking` | US_009, US_016, US_024 |
| `zgloszenie_porzadek` | US_026 |
| `oficjalne_linki`, `kontakt`, `poza_tematem` | US_011, US_030, US_031 |
| `wulgaryzm` | US_036 |
| oceny odpowiedzi, panel organizatora | US_021, US_027 |

## Uruchomienie lokalne

- Bez instalacji: otworzyć `public/index.html` (tryb lokalny, bez API). Plik trzeba otworzyć z rozpakowanego folderu – sam `index.html` wyjęty z archiwum nie wczyta skryptów.
- Z API (Node.js 20+): `node serwer-lokalny.mjs`, następnie `http://localhost:8888`. Statystyki są wtedy trzymane w pamięci.

## Wdrożenie (Netlify)

Projekt na Netlify jest połączony z repozytorium GitHub (katalog bazowy `juwenaliowy-przyjaciel`). Każdy commit publikuje nową wersję.

Zmienne środowiskowe (**Project configuration → Environment variables**; po zmianie: **Deploys → Trigger deploy**):

| Zmienna | Wartość |
|---|---|
| `GEMINI_API_KEY` | klucz z Google AI Studio (bezpłatny plan). Tylko tutaj – nigdy w plikach strony ani w repozytorium |
| `GEMINI_MODEL` | opcjonalnie, domyślnie `gemini-3.5-flash-lite` |
| `PROMPT_WERSJA` | opcjonalnie `A` albo `B` (domyślnie `B`) |
| `PANEL_KLUCZ` | hasło do panelu organizatora i strony porównania promptów |

Bez `GEMINI_API_KEY` chatbot działa na samych regułach.

Uruchomienie lokalne z modelem: ustawić `GEMINI_API_KEY` w terminalu (Windows: `set GEMINI_API_KEY=…`, macOS/Linux: `export GEMINI_API_KEY=…`) i uruchomić `node serwer-lokalny.mjs`.

## API

| Adres | Metoda | Wejście | Wyjście |
|---|---|---|---|
| `/api/czat` | POST | `{"akcja":"wiadomosc","wiadomosc":"…","stan":{…},"historia":[{"rola":"uzytkownik"\|"bot","tekst":"…"}]}`; akcje `start`, `menu` + `id`, `wybor` + `id` | `{"odpowiedz":{…,"zrodlo":"model"\|"reguly"},"stan":{…},"wpis":{…}}` |
| `/api/statystyki` | GET | opcjonalnie `?dzien=RRRR-MM-DD`, nagłówek `x-panel-klucz` | zestawienie dnia |
| `/api/statystyki` | POST | `{"typ":"ocena","intencja":"…","ocena":"dobrze"\|"zle","poprzednia":null}` | `{"ok":true}` |

Niepoprawne dane wejściowe zwracają kod 400 z polem `blad` (np. wiadomość dłuższa niż 500 znaków).

## Aktualizacja bazy wiedzy

- `null` oznacza informację nieogłoszoną – bot odsyła wtedy do oficjalnych kanałów zamiast zgadywać.
- Artysta nieogłoszony: występ z `tajne: true` – bot nie zdradza nazwy (US_013). Po skompletowaniu line-upu: `lineup.kompletny: true`.
- Linki: tylko z sekcji `linki` (US_011).
- Cytowane paragrafy: pole `par` przy przedmiotach i `regulaminRozdzialy`; test spójności sprawdza, czy paragrafy istnieją w regulaminie.
- Przykłady z ćwiczenia „Czarnoksiężnik z krainy Oz”: `przykladyDodatkowe` (klucz = nazwa intencji).
- Przy każdej zmianie: `meta.aktualizacjaDanych`. Przed imprezą aktualizacja raz w tygodniu, w dni imprezy codziennie rano i po każdej zmianie programu.

## Wymagania prawne

| Wymóg | Realizacja | Do uzupełnienia |
|---|---|---|
| AI Act, art. 50 ust. 1 (od 2.08.2026) – informacja o rozmowie z AI | oznaczenie „AI” na pasku, stały komunikat, ekran startowy, pierwsza wiadomość, zakładka „Asystent AI” | – |
| Informacja, że AI może się mylić | komunikat u góry, ekran startowy, stopka | – |
| RODO | informacja o przekazywaniu pytań do Google (Gemini API, plan bezpłatny – Google może wykorzystywać treść zapytań) i o przetwarzaniu poza EOG; brak cookies i pamięci przeglądarki; serwer nie zapisuje treści wiadomości; statystyki bez identyfikatorów; prośba o niepodawanie danych osobowych | przy wdrożeniu przez Samorząd: administrator, IOD uczelni, płatny plan API bez wykorzystywania danych do trenowania |
| Ustawa o dostępności cyfrowej (WCAG 2.1 AA) | obsługa klawiaturą, etykiety, `role="log"` dla czytników ekranu, tekstowa wersja mapy, ograniczenie animacji, deklaracja dostępności na podstawie samooceny z 6.12.2026 | test z czytnikiem ekranu |
| Bezpieczeństwo uczestników | 112 na początku odpowiedzi w sytuacjach nagłych, ostrzeżenie przed nieoficjalną sprzedażą biletów, tylko zatwierdzone linki | prawdziwe numery służb |
| Prawa autorskie | logo Juwenaliów Lublin, pozostałe grafiki własne | zgoda Samorządu na użycie logo |

Przed publikacją dla uczestników projekt powinien zaopiniować Inspektor Ochrony Danych uczelni.

## Testy

`npm test` (albo osobno `tests/test.js`, `tests/api-test.mjs`, `tests/model-test.mjs`). Testy modelu używają atrapy Gemini API, więc nie potrzebują klucza ani internetu. Testy sprawdzają kryteria akceptacji historyjek (np. dopytanie o bilet najwyżej raz, 112 przy pomocy medycznej, brak kontaktu do organizatorów przy pytaniach spoza tematu, przycisk z drugim pytaniem) oraz API: identyczne odpowiedzi serwera i przeglądarki, odrzucanie błędnych danych, brak treści wiadomości w statystykach.

## Ograniczenia

- Rozpoznawanie opiera się na słowach kluczowych i przykładach. Nowe sformułowania z prawdziwych rozmów dopisujemy do `przykladyDodatkowe`.
- Na wiadomość z kilkoma pytaniami bot odpowiada na jedno, pozostałe proponuje jako przyciski (najwyżej dwa).
- Liczniki statystyk zapisywane są metodą „odczytaj – zmień – zapisz”; przy wielu jednoczesnych zapytaniach pojedyncze zliczenia mogą zostać pominięte.
- Funkcje i Netlify Blobs działają domyślnie w regionie USA.
- Darmowy plan Gemini API ma niskie limity zapytań na minutę i dzień (widoczne w Google AI Studio). Po ich przekroczeniu odpowiada silnik reguł.
- Prompt zawiera całą bazę wiedzy (ok. 17 tys. znaków) – przy dużo większej bazie trzeba będzie wybierać tylko pasujące fragmenty.
