# Juwenaliowy przyjaciel

Chatbot informacyjny Juwenaliów Politechniki Lubelskiej. Projekt zespołu Foki (Jakub Kowalczuk, Katarzyna Kuczyńska) na zajęcia „Systemy chatbot oparte na sztucznej inteligencji”.

Chatbot odpowiada na pytania o program, bilety, wejścia, teren, regulamin, dojazd i sprawy mieszkańców okolicy. Odpowiedzi pochodzą wyłącznie z bazy wiedzy (`public/baza-wiedzy.js`), więc bot nie podaje informacji spoza niej.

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
| `netlify.toml`, `package.json` | konfiguracja wdrożenia i zależności |
| `serwer-lokalny.mjs` | serwer do uruchomienia strony z API na własnym komputerze |
| `tests/` | testy silnika (`test.js`) i API (`api-test.mjs`) |

## Architektura

Strona wysyła pytanie do `/api/czat`. Funkcja serwerowa używa tego samego silnika (`bot.js`) i tej samej bazy wiedzy co strona. Jeśli API nie odpowiada, strona przełącza się na tryb lokalny i liczy odpowiedź w przeglądarce, więc chatbot działa także bez serwera.

Serwer jest bezstanowy: stan rozmowy (np. o który dzień pytano) przechowuje przeglądarka i dołącza go do każdego zapytania. Serwer nie zapisuje treści wiadomości. Do Netlify Blobs trafiają tylko liczniki: temat (intencja), słowa kluczowe ze słownika bota i oceny.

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

Funkcje serwerowe działają, gdy projekt na Netlify jest połączony z repozytorium GitHub. Wdrożenie przez przeciągnięcie folderu publikuje tylko stronę (tryb lokalny, bez API).

1. Zawartość tego folderu w repozytorium GitHub (`netlify.toml` i `package.json` w katalogu głównym repozytorium).
2. Netlify: istniejący projekt → **Project configuration → Build & deploy → Continuous deployment → Link repository** (albo nowy projekt: **Add new project → Import an existing project**).
3. Ustawienia budowania pochodzą z `netlify.toml`: publish `public`, functions `netlify/functions`, bez komendy build.
4. Kontrola: zakładka Functions pokazuje `czat` i `statystyki`, a panel organizatora na stronie – „Dane zbiorcze od wszystkich uczestników”.

Klucz panelu organizatora: zmienna środowiskowa `PANEL_KLUCZ` w Netlify. Bez niej panel jest otwarty (wersja demonstracyjna).

## API

| Adres | Metoda | Wejście | Wyjście |
|---|---|---|---|
| `/api/czat` | POST | `{"akcja":"wiadomosc","wiadomosc":"…","stan":{…}}`; akcje `start`, `menu` + `id`, `wybor` + `id` | `{"odpowiedz":{…},"stan":{…},"wpis":{…}}` |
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
| RODO | brak cookies i pamięci przeglądarki, serwer nie zapisuje treści wiadomości, statystyki bez identyfikatorów, prośba o niepodawanie danych | administrator, IOD, region serwera funkcji i podstawa przekazania danych poza EOG (zakładka „Prywatność”) |
| Ustawa o dostępności cyfrowej (WCAG 2.1 AA) | obsługa klawiaturą, etykiety, `role="log"` dla czytników ekranu, tekstowa wersja mapy, ograniczenie animacji | deklaracja dostępności, samoocena (WAVE, Lighthouse) |
| Bezpieczeństwo uczestników | 112 na początku odpowiedzi w sytuacjach nagłych, ostrzeżenie przed nieoficjalną sprzedażą biletów, tylko zatwierdzone linki | prawdziwe numery służb |
| Prawa autorskie | logo Juwenaliów Lublin, pozostałe grafiki własne | zgoda Samorządu na użycie logo |

Przed publikacją dla uczestników projekt powinien zaopiniować Inspektor Ochrony Danych uczelni.

## Testy

`npm test` (albo `node tests/test.js` i `node tests/api-test.mjs`). Testy sprawdzają kryteria akceptacji historyjek (np. dopytanie o bilet najwyżej raz, 112 przy pomocy medycznej, brak kontaktu do organizatorów przy pytaniach spoza tematu, przycisk z drugim pytaniem) oraz API: identyczne odpowiedzi serwera i przeglądarki, odrzucanie błędnych danych, brak treści wiadomości w statystykach.

## Ograniczenia

- Rozpoznawanie opiera się na słowach kluczowych i przykładach. Nowe sformułowania z prawdziwych rozmów dopisujemy do `przykladyDodatkowe`.
- Na wiadomość z kilkoma pytaniami bot odpowiada na jedno, pozostałe proponuje jako przyciski (najwyżej dwa).
- Liczniki statystyk zapisywane są metodą „odczytaj – zmień – zapisz”; przy wielu jednoczesnych zapytaniach pojedyncze zliczenia mogą zostać pominięte.
- Funkcje i Netlify Blobs działają domyślnie w regionie USA.
