/* =====================================================================
   BAZA WIEDZY – Juwenaliowy przyjaciel (chatbot Juwenaliów Politechniki Lubelskiej)
   ---------------------------------------------------------------------
   Wszystkie informacje, z których korzysta chatbot (strona i API).
   • Dane są przykładowe (wersja na zajęcia). Po wpisaniu oficjalnych danych:
     meta.trybDemo = false (znika pasek „dane przykładowe”).
   • null = informacja jeszcze nieogłoszona; chatbot wtedy nie zgaduje,
     tylko odsyła do oficjalnych kanałów.
   • Chatbot pokazuje wyłącznie linki z sekcji `linki` (US_011).
   • Klucze (identyfikatory) bez polskich znaków. Słowa kluczowe (kw) małymi
     literami, bez polskich znaków; słowo do 4 liter musi pasować dokładnie,
     dłuższe działa jak początek wyrazu ('plecak' → 'plecaku').
   ===================================================================== */
(function (g) {
  g.BAZA = {
    meta: {
      nazwaBota: 'Juwenaliowy przyjaciel',
      wydarzenie: 'Juwenalia Politechniki Lubelskiej',
      edycja: '2027',
      trybDemo: true,                                   // ← false po wpisaniu prawdziwych danych
      aktualizacjaDanych: '2026-11-26',                 // data ostatniej aktualizacji bazy
      // Prototyp na zajęcia – przy wdrożeniu przez Samorząd zastąpić danymi Samorządu i IOD uczelni
      administrator: 'Zespół projektowy Foki – Jakub Kowalczuk i Katarzyna Kuczyńska, studenci Politechniki Lubelskiej (prototyp przygotowany na zajęcia „Systemy chatbot oparte na sztucznej inteligencji”)',
      kontaktZespolu: '',                               // ← e-mail zespołu (np. uczelniany); puste = kontakt przez prowadzącą zajęcia
      kontaktIOD: 'nie dotyczy – prototyp studencki nie jest prowadzony przez uczelnię ani Samorząd (przy wdrożeniu: Inspektor Ochrony Danych Politechniki Lubelskiej)',
      dataPublikacji: '2026-12-03',
      aktualizacjaDeklaracji: '2026-12-06',
      dataSamooceny: '2026-12-06',
      koordynatorDostepnosci: 'Jakub Kowalczuk (zespół Foki)',
      /* Opcjonalna zewnętrzna analityka (np. Google Apps Script) – puste = wyłączona. Bot wysłałby
         tylko temat, słowa kluczowe ze słownika i ocenę, nigdy treści wiadomości. */
      analitykaEndpoint: '',
      /* Adres API chatbota (Netlify Functions z folderu netlify/functions).
         '/api' = strona pyta serwer (/api/czat), a statystyki trafiają do /api/statystyki.
         Jeśli serwer nie odpowie (np. otwieracie plik lokalnie albo wrzuciliście sam
         folder public przeciąganiem), bot sam przełącza się na tryb lokalny w przeglądarce.
         Puste '' = zawsze tryb lokalny. */
      api: '/api'
    },

    /* --- Lista zatwierdzonych linków (US_011). Tylko te linki bot może pokazać. --- */
    linki: {
      strona:     { etykieta: 'Oficjalna strona Juwenaliów', url: 'https://example.org/juwenalia-pl' },          // DO UZUPEŁNIENIA
      instagram:  { etykieta: 'Instagram Juwenaliów',        url: 'https://example.org/instagram-juwenalia' },   // DO UZUPEŁNIENIA
      facebook:   { etykieta: 'Facebook Juwenaliów',         url: 'https://example.org/facebook-juwenalia' },    // DO UZUPEŁNIENIA
      tiktok:     { etykieta: 'TikTok Juwenaliów',           url: 'https://example.org/tiktok-juwenalia' },      // DO UZUPEŁNIENIA
      bilety:     { etykieta: 'Oficjalna sprzedaż biletów',  url: 'https://example.org/bilety-juwenalia' },      // DO UZUPEŁNIENIA
      regulamin:  { etykieta: 'Regulamin Juwenaliów PL 2027', url: 'regulamin.html' },                          // plik w paczce (wersja przykładowa)
      harmonogram:{ etykieta: 'Pełny harmonogram',           url: 'https://example.org/harmonogram-juwenalia' }, // DO UZUPEŁNIENIA
      mapa:       { etykieta: 'Mapa terenu (wersja tekstowa)', url: 'mapa.svg' },                               // plik w paczce
      merch:      { etykieta: 'Oficjalny sklep z merchem',   url: 'https://example.org/merch-juwenalia' },       // DO UZUPEŁNIENIA
      ztm:        { etykieta: 'Rozkład jazdy ZTM Lublin',    url: 'https://ztm.lublin.eu' },                     // SPRAWDŹ adres
      miasto:     { etykieta: 'Komunikaty Miasta Lublin',    url: 'https://lublin.eu' }                          // SPRAWDŹ adres
    },

    /* --- Kontakt do ludzi (przekazanie sprawy, US_018, US_030, US_036) --- */
    kontakt: {
      email: 'juwenalia@example.org',                     // DO UZUPEŁNIENIA
      telefon: '+48 000 000 000',                         // DO UZUPEŁNIENIA
      godziny: 'pon.–pt. 10:00–16:00, w dni imprezy 12:00–24:00',  // PRZYKŁAD
      bilety: { nazwa: 'Zespół biletowy Samorządu', email: 'bilety@example.org', godziny: 'pon.–pt. 10:00–15:00' }, // PRZYKŁAD
      alternatywny: 'wiadomość prywatna na oficjalnym Instagramie Juwenaliów',
      punktInformacyjny: 'Punkt informacyjny przy Bramce A (w dni imprezy od 14:00)'
    },

    /* --- Termin i miejsce (US_002) – regulamin § 1 ust. 3 --- */
    miejsce: {
      nazwa: 'Tereny Zielone Politechniki Lubelskiej',
      adres: 'ul. Nadbystrzycka 36–44a, 20-618 Lublin',
      opis: 'kampus Politechniki Lubelskiej, wejście od ul. Nadbystrzyckiej'
    },

    /* --- Dni imprezy: harmonogram (US_003, US_008, US_028, US_032, US_035, US_025) ---
       Line-up PRZYKŁADOWY na zajęcia: znani polscy artyści + jeden zagraniczny.
       Nie jest to ogłoszony program – przed publikacją zastąpić oficjalnym. */
    dni: [
      {
        id: 'piatek', data: '2027-05-14', etykieta: 'piątek 14 maja',
        otwarcieBram: '16:00', koniec: '23:15',
        proby: '11:00–14:00',
        afterParty: 'Oficjalne after party: Klub Studencki Kazik, od 23:30',
        koncerty: [
          { artysta: 'Kwiat Jabłoni',  od: '17:00', do: '17:50', scena: 'Scena Główna' },
          { artysta: 'Daria Zawiałow', od: '18:30', do: '19:30', scena: 'Scena Główna' },
          { artysta: 'Mrozu',          od: '20:10', do: '21:20', scena: 'Scena Główna' },
          { artysta: 'Kizo',           od: '22:00', do: '23:15', scena: 'Scena Główna' }
        ],
        wydarzenia: [
          { nazwa: 'Pochód juwenaliowy i przekazanie studentom kluczy do miasta', godzina: '12:00', miejsce: 'start: Plac Litewski' },
          { nazwa: 'Turniej siatkówki plażowej wydziałów', godzina: '13:00', miejsce: 'boisko przy akademikach' }
        ]
      },
      {
        id: 'sobota', data: '2027-05-15', etykieta: 'sobota 15 maja',
        otwarcieBram: '16:00', koniec: '00:30',
        proby: null,                                     // null = godziny prób nieopublikowane (US_035, scenariusz negatywny)
        afterParty: 'Oficjalne after party: Klub Studencki Kazik, od 00:45',
        koncerty: [
          { artysta: 'Myslovitz',    od: '17:00', do: '17:50', scena: 'Scena Główna' },
          { artysta: 'sanah',        od: '18:30', do: '19:40', scena: 'Scena Główna' },
          { artysta: 'Mata',         od: '20:20', do: '21:30', scena: 'Scena Główna' },
          { artysta: 'Alan Walker',  od: '22:10', do: '23:40', scena: 'Scena Główna', kraj: 'Norwegia' },
          { artysta: 'Niespodzianka na zakończenie – ogłoszenie wkrótce', od: '23:50', do: '00:30', scena: 'Scena Główna', tajne: true }
        ],
        wydarzenia: []                                   // brak wydarzeń towarzyszących (US_025, scenariusz negatywny)
      }
    ],
    /* Tytuły paragrafów regulaminu (regulamin.html) – do linków „§ 5 – Przedmioty zakazane”. */
    regulaminRozdzialy: {
      1: 'Postanowienia ogólne', 2: 'Bilety i karnety', 3: 'Wiek uczestników i opieka', 4: 'Wstęp na teren i kontrola', 5: 'Przedmioty zakazane',
      6: 'Przedmioty dozwolone', 7: 'Przepisy porządkowe', 8: 'Bezpieczeństwo i zdrowie', 9: 'Wizerunek i dane osobowe', 10: 'Postanowienia końcowe'
    },
    /* Stan line-upu (US_013): czy jest kompletny i gdzie/kiedy pojawią się kolejne ogłoszenia. */
    lineup: {
      kompletny: false,                                  // true = wszyscy artyści ogłoszeni
      ogloszenia: 'Kolejnych artystów organizator ogłasza na Instagramie i stronie Juwenaliów – pełny line-up do 15 kwietnia 2027.' // PRZYKŁAD
    },
    /* Inne nazwy artystów, które bot ma rozpoznać (skróty, odmiana, częste literówki) */
    aliasyArtystow: {
      'Kwiat Jabłoni': ['kwiatu jabloni', 'kwiat jablon'],
      'Daria Zawiałow': ['zawialow', 'daria zawialow', 'darii zawialow', 'zawialowej'],
      'Mrozu': ['mroza'],
      'Kizo': ['kizo'],
      'Myslovitz': ['myslowitz', 'myslovic'],
      'sanah': ['sanach'],
      'Mata': ['maty', 'mate'],
      'Alan Walker': ['walker', 'walkera', 'alana walkera', 'alan walkera']
    },

    /* --- Bilety (US_006, US_007, US_011, US_023, US_030) – regulamin § 2 --- */
    bilety: {
      sprzedazOd: '1 marca 2027',                        // PRZYKŁAD
      rodzaje: [
        { id: 'karnet', nazwa: 'Karnet dwudniowy (opaska)', cena: '149 zł', cenaStudent: '119 zł (bilet ulgowy)',
          kw: ['karnet', 'opask', 'dwudniow', 'na dwa dni', 'na 2 dni', 'na oba dni', 'na obydwa dni', 'wielodniow'] },
        { id: 'jednodniowy', nazwa: 'Bilet jednodniowy', cena: '89 zł', cenaStudent: '69 zł (bilet ulgowy)',
          kw: ['jednodniow', 'jednodniowk', 'dzienny', 'na jeden dzien', 'na 1 dzien', 'na jeden', 'jeden dzien', 'na dzien'] }
      ],
      punktySprzedazy: [
        'wyłącznie oficjalna bileteria internetowa (link poniżej) – § 2 ust. 2',
        'w dni imprezy kasa przy Bramce A – tylko jeśli zostaną wolne bilety'
      ],
      uwagi: 'Bilet ulgowy przysługuje uczniom od 6 lat, studentom każdej uczelni, doktorantom i pracownikom PL – z ważną legitymacją (ISIC też, zdjęcie ani ksero nie). Bez dokumentu dopłacasz do biletu normalnego (§ 2 ust. 3–4).',
      odsprzedaz: 'Regulamin zakazuje odsprzedaży biletów, a odsprzedaż z zyskiem jest wykroczeniem (art. 133 Kodeksu wykroczeń). Bilet kupiony od osoby nieuprawnionej może zostać unieważniony – wtedy nie wejdziesz na teren (§ 2 ust. 6).',
      zwroty: 'Organizator nie przyjmuje zwrotów biletów – zasady zwrotu określa bileteria, w której kupiłeś bilet (§ 2 ust. 8). Zmiana godzin lub odwołanie występu artysty nie daje prawa do zwrotu (§ 2 ust. 11).'
    },
    wymianaOpasek: {
      punkty: [
        { miejsce: 'Biuro Samorządu Studenckiego, Rdzewiak, pokój 11', terminy: '10–13 maja, 10:00–18:00' },
        { miejsce: 'Kontenery kasowe przy Bramce A', terminy: '14–15 maja, od 14:00 do 22:00' }
      ],
      uwagi: 'Przy wymianie karnetu ulgowego pokaż legitymację. Opaskę zakłada się tak, żeby nie dało się jej zdjąć – zdjęta lub uszkodzona traci ważność i nie ma wymiany (§ 2 ust. 9). Wymień karnet wcześniej, to ominiesz kolejki.'
    },

    /* --- Wejścia i wychodzenie z terenu (US_007, US_033) – regulamin § 2 ust. 10, § 4 --- */
    wejscia: [
      { nazwa: 'Bramka A', lokalizacja: 'od ul. Nadbystrzyckiej, przy przystanku „Politechnika”', dla: ['karnet'], opis: 'osoby z opaską (karnet dwudniowy)' },
      { nazwa: 'Bramka B', lokalizacja: 'od strony parkingu P2, z tyłu terenu', dla: ['jednodniowy'], opis: 'osoby z biletem jednodniowym' },
      { nazwa: 'Bramka C', lokalizacja: 'przy Bramce A, osobny pas wejścia', dla: [], opis: 'osoby z niepełnosprawnościami i ich opiekunowie, opiekunowie z dziećmi, akredytacje' }
    ],
    zasadyWyjscia: {
      karnet: 'Z opaską możesz wychodzić i wracać dowolnie w oba dni. Nie zdejmuj jej – zdjęta lub uszkodzona opaska traci ważność (§ 2 ust. 9–10).',
      jednodniowy: 'Bilet jednodniowy uprawnia do jednego wejścia. Po wyjściu z terenu potrzebujesz nowego biletu (§ 2 ust. 10).'
    },

    /* --- Regulamin (US_005, US_034, US_019) – plik regulamin.html ---
       Pole „par” musi odpowiadać numeracji w regulamin.html. */
    regulamin: {
      najwazniejsze: [
        'Przy wejściu Służby Porządkowe mogą sprawdzić bagaż, odzież i dokument (§ 4 ust. 2).',
        'Nie wniesiesz alkoholu, własnego jedzenia i napojów, butelek ani plecaków (§ 5).',
        'Osoby pod widocznym wpływem alkoholu lub środków odurzających nie zostaną wpuszczone (§ 4 ust. 3).',
        'Bilet jednodniowy = jedno wejście; z opaską możesz wychodzić i wracać (§ 2 ust. 10).',
        'Na terenie nie ma szatni ani depozytu (§ 5 ust. 3).'
      ],
      przedmioty: [
        { nazwa: 'środki odurzające', kw: ['narkot', 'trawk', 'marihuan', 'zielsk', 'dopalacz', 'joint', 'jointa', 'tabletki ekstazy', 'mefedron'], dozwolone: false, par: '§ 5 ust. 1 pkt 1', opis: 'Środki odurzające, substancje psychotropowe i dopalacze są zabronione.' },
        { nazwa: 'alkohol', kw: ['alkohol', 'piwo', 'piwa', 'wodk', 'wino', 'whisk', 'procent', 'piersiowk', 'nalewk'], dozwolone: false, par: '§ 5 ust. 1 pkt 2', opis: 'Własnego alkoholu nie wniesiesz. Piwo kupisz w strefie gastronomicznej (tylko osoby pełnoletnie).' },
        { nazwa: 'jedzenie', kw: ['jedzen', 'kanapk', 'przekask', 'batonik', 'chipsy', 'owoc', 'prowiant', 'zarcie', 'cukierk', 'gum'], dozwolone: false, par: '§ 5 ust. 1 pkt 3', opis: 'Własnego jedzenia nie wniesiesz – zjesz w strefie gastronomicznej na terenie.' },
        { nazwa: 'własne napoje', kw: ['napoj', 'napoje', 'picie', 'sok', 'soku', 'cola', 'cole', 'energetyk', 'woda w butelce', 'wlasna wod', 'swoja wod', 'wode', 'wody', 'woda'], dozwolone: false, par: '§ 5 ust. 1 pkt 3', opis: 'Własnych napojów nie wniesiesz. Wodę pitną dostaniesz za darmo w punktach wody, a inne napoje kupisz w strefie gastronomicznej.' },
        { nazwa: 'butelki, puszki i pojemniki', kw: ['butelk', 'bidon', 'puszk', 'termos', 'sloik', 'szklo', 'szkla', 'szklan', 'pojemnik', 'lodowk', 'kubek termiczny', 'pusta butelk', 'plastikowa butelk'], dozwolone: false, par: '§ 5 ust. 1 pkt 4', opis: 'Butelki (także puste i plastikowe), bidony, puszki, termosy i pojemniki są zabronione. Wodę dostaniesz w kubku w punkcie wody.' },
        { nazwa: 'broń i niebezpieczne przedmioty', kw: ['bron', 'broni', 'noz', 'noza', 'nozem', 'nozyk', 'scyzoryk', 'gaz pieprz', 'gazu pieprz', 'paralizator', 'kastet', 'palk', 'ostre'], dozwolone: false, par: '§ 5 ust. 1 pkt 5', opis: 'Broń, noże, scyzoryki, gaz pieprzowy i inne niebezpieczne przedmioty są zabronione.' },
        { nazwa: 'pirotechnika', kw: ['pirotechn', 'raca', 'race', 'petard', 'fajerwerk', 'zimne ognie', 'flar', 'pochodni', 'zapalniczk'], dozwolone: false, par: '§ 5 ust. 1 pkt 6', opis: 'Pirotechnika i materiały łatwopalne są zabronione.' },
        { nazwa: 'plecaki, walizki i duże torby', kw: ['plecak', 'walizk', 'duza torb', 'duzy plecak', 'maly plecak', 'torba sportow', 'worek'], dozwolone: false, par: '§ 5 ust. 1 pkt 7', opis: 'Plecaków (także małych), walizek i toreb większych niż A4 nie wniesiesz. Nie ma szatni ani depozytu.' },
        { nazwa: 'hulajnogi, rowery i deskorolki', kw: ['hulajnog', 'rower', 'deskorolk', 'longboard', 'rolki', 'rolkach', 'wrotk', 'deske'], dozwolone: false, par: '§ 5 ust. 1 pkt 8', opis: 'Hulajnóg, rowerów, deskorolek i rolek nie wniesiesz ani nie wjedziesz nimi na teren.' },
        { nazwa: 'krzesła, leżaki i sprzęt', kw: ['krzesl', 'krzeselk', 'lezak', 'namiot', 'parawan', 'dmuchan', 'pilk', 'frisbee', 'latawc', 'koc', 'kocyk', 'karimat'], dozwolone: false, par: '§ 5 ust. 1 pkt 9', opis: 'Krzesła, leżaki, namioty, parawany, sprzęt sportowy i duże dmuchane zabawki są zabronione.' },
        { nazwa: 'drony', kw: ['dron', 'drona', 'drony', 'dronem'], dozwolone: false, par: '§ 5 ust. 1 pkt 10', opis: 'Drony są zabronione.' },
        { nazwa: 'profesjonalny sprzęt foto-wideo', kw: ['lustrzank', 'bezlusterkow', 'obiektyw', 'kamer', 'gopro', 'go pro', 'statyw', 'gimbal', 'mikrofon'], dozwolone: false, par: '§ 5 ust. 1 pkt 11', opis: 'Aparatów z wymiennym obiektywem, kamer i statywów nie wniesiesz. Telefon i aparat kompaktowy na własny użytek są OK (§ 6 pkt 3).' },
        { nazwa: 'zwierzęta', kw: ['pies', 'psem', 'psa', 'kot', 'kota', 'kotem', 'zwierz', 'krowa', 'krowe', 'krowy', 'chomik'], dozwolone: false, par: '§ 5 ust. 1 pkt 12', opis: 'Zwierzęta nie mogą wejść na teren – wyjątek: psy asystujące osobom z niepełnosprawnością.' },
        { nazwa: 'flagi i odzież z logo klubów', kw: ['flag', 'transparent', 'baner', 'szalik', 'koszulka klub', 'koszulce klub', 'barwach klub', 'logo klub', 'legii', 'legia', 'motor lublin', 'motoru'], dozwolone: false, par: '§ 5 ust. 1 pkt 13', opis: 'Flag, transparentów oraz odzieży i szalików z logo klubów sportowych lub treściami politycznymi nie wniesiesz.' },
        { nazwa: 'lasery', kw: ['laser', 'wskaznik laser'], dozwolone: false, par: '§ 5 ust. 1 pkt 14', opis: 'Lasery i wskaźniki laserowe są zabronione.' },
        { nazwa: 'mała torebka / nerka', kw: ['nerka', 'nerke', 'nerki', 'torebk', 'saszetk', 'mala torb', 'portfel'], dozwolone: true, par: '§ 6 pkt 1', opis: 'Mała torebka, saszetka lub nerka – nie większa niż A4 – jest OK.' },
        { nazwa: 'telefon i powerbank', kw: ['telefon', 'powerbank', 'ladowark', 'kabel'], dozwolone: true, par: '§ 6 pkt 2', opis: 'Telefon, powerbank i ładowarkę możesz wnieść.' },
        { nazwa: 'aparat kompaktowy', kw: ['aparat', 'aparat kompakt', 'aparat foto'], dozwolone: true, par: '§ 6 pkt 3', opis: 'Aparat kompaktowy na własny użytek jest OK. Aparaty z wymiennym obiektywem i kamery – nie (§ 5 ust. 1 pkt 11).' },
        { nazwa: 'leki', kw: ['lek', 'leki', 'lekow', 'lekarstw', 'insulin', 'inhalator', 'tabletk', 'epipen', 'adrenalin'], dozwolone: true, par: '§ 6 pkt 4', opis: 'Leki na własny użytek możesz wnieść – przy kontroli powiedz o nich ochronie.' },
        { nazwa: 'parasol', kw: ['parasol', 'parasolk'], dozwolone: true, par: '§ 6 pkt 5', opis: 'Mały składany parasol bez ostrego zakończenia jest OK. Parasol z ostrym zakończeniem – nie (§ 5 ust. 1 pkt 9).' },
        { nazwa: 'zatyczki do uszu', kw: ['zatyczk', 'stopery', 'ochronnik', 'nausznik', 'sluchawki ochronne'], dozwolone: true, par: '§ 6 pkt 6', opis: 'Zatyczki do uszu i ochronniki słuchu możesz wnieść – organizator wręcz je zaleca (§ 8 ust. 1).' },
        { nazwa: 'drobiazgi', kw: ['klucze', 'kluczyk', 'chusteczk', 'krem', 'filtr', 'okulary', 'chusteczki', 'gumk'], dozwolone: true, par: '§ 6 pkt 7', opis: 'Dokumenty, portfel, klucze, chusteczki i krem z filtrem do 100 ml możesz wnieść.' }
      ]
    },

    /* --- Ograniczenia wiekowe (US_019) – regulamin § 3 --- */
    wiek: {
      zasady: [
        'Do 6 lat – wejście bezpłatne z pełnoletnim opiekunem z biletem, po wypełnieniu oświadczenia (§ 3 ust. 1).',
        '6–16 lat – bilet i wejście wyłącznie z pełnoletnim opiekunem z biletem, po wypełnieniu oświadczenia (§ 3 ust. 2).',
        '16–18 lat – bilet i oświadczenie podpisane przez opiekuna prawnego; opiekun nie musi być na miejscu (§ 3 ust. 3).',
        'Od 18 lat – wejście samodzielne z biletem.'
      ],
      dokument: 'Oświadczenie to Załącznik nr 1 do regulaminu – oddajesz je ochronie przy wejściu. Jeden opiekun może mieć pod opieką najwyżej 3 osoby małoletnie (§ 3 ust. 4).'
    },
    alkohol: {
      sprzedaz: 'Piwo jest sprzedawane tylko w strefie gastronomicznej i tylko osobom pełnoletnim, po okazaniu dokumentu (§ 3 ust. 7).',
      wnoszenie: 'Własnego alkoholu nie wniesiesz (§ 5 ust. 1 pkt 2), a osoby pod widocznym wpływem alkoholu nie zostaną wpuszczone (§ 4 ust. 3).'
    },
    /* --- Inne zasady z regulaminu (nagrywanie, wizerunek, efekty, zmiany programu) --- */
    zasadyDodatkowe: {
      nagrywanie: 'Telefonem lub aparatem kompaktowym możesz robić zdjęcia i nagrania na własny użytek (§ 6 pkt 3). Nagrywanie profesjonalnym sprzętem – kamerą, aparatem z wymiennym obiektywem, ze statywem – jest zabronione (§ 5 ust. 1 pkt 11, § 7 ust. 1 pkt 11).',
      wizerunek: 'Impreza jest nagrywana dla bezpieczeństwa (nagrania przechowuje się 30 dni) i fotografowana do relacji i promocji. Twój wizerunek jako części publiczności może pojawić się w relacjach z Juwenaliów (§ 9 ust. 1–2).',
      efekty: 'Na koncertach jest bardzo głośno – organizator zaleca zatyczki lub ochronniki słuchu, szczególnie dla dzieci. Używane są stroboskopy, lasery i sceniczne efekty pirotechniczne, które u osób wrażliwych (np. z padaczką) mogą wywołać atak (§ 8 ust. 1).',
      zmianyProgramu: 'Organizator może zmienić godziny i kolejność występów, zastąpić artystę innym albo odwołać występ – nie daje to prawa do zwrotu ani obniżenia ceny biletu (§ 2 ust. 11). Przy złej pogodzie organizator może przesunąć lub przerwać imprezę (§ 8 ust. 6).',
      kontrola: 'Przy wejściu ochrona może sprawdzić Twój bilet, dokument, bagaż i odzież – odmowa kontroli oznacza brak wstępu (§ 4 ust. 2). Przy bilecie ulgowym pokaż legitymację (§ 2 ust. 3).',
      odmowaWstepu: 'Ochrona może nie wpuścić lub usunąć z terenu osobę, która jest pod widocznym wpływem alkoholu lub środków odurzających, ma przedmioty zakazane, zachowuje się agresywnie, odmawia kontroli albo ma zakaz wstępu na imprezy masowe (§ 4 ust. 3). Pieniądze za bilet wtedy przepadają (§ 4 ust. 4), a osoba usunięta może nie wejść także następnego dnia (§ 4 ust. 5).',
      zachowanie: 'Na terenie nie wolno m.in. wspinać się na konstrukcje, rzucać przedmiotami, używać wulgaryzmów, zaśmiecać ani blokować dróg ewakuacyjnych. Osoba łamiąca zasady może zostać usunięta z terenu i nie wejść następnego dnia (§ 7, § 4 ust. 5).'
    },

    /* --- Bezpieczeństwo i teren (US_004, US_010, US_029, US_014, US_015, US_017, US_018, US_020) --- */
    medyczne: {
      punkty: [
        { nazwa: 'Główny punkt medyczny', lokalizacja: 'po lewej stronie Sceny Głównej (biały namiot z czerwonym krzyżem)' },
        { nazwa: 'Punkt pierwszej pomocy', lokalizacja: 'przy Bramce A' }
      ],
      uwagi: 'Po terenie chodzą też ratownicy w czerwonych kamizelkach.'
    },
    toalety: [
      { lokalizacja: 'za Sceną Główną, po prawej stronie', przy: 'glowna', dostosowana: false },
      { lokalizacja: 'przy strefie gastronomicznej, między scenami', przy: 'gastro', dostosowana: true },
      { lokalizacja: 'obok Sceny Klubowej, od strony parkingu', przy: 'klubowa', dostosowana: false },
      { lokalizacja: 'przy Bramce A (toaleta dostosowana dla osób z niepełnosprawnościami)', przy: 'brama', dostosowana: true }
    ],
    woda: {
      darmowa: ['punkt wody pitnej przy głównym punkcie medycznym (kubki jednorazowe)', 'punkt wody przy strefie gastronomicznej (kubki jednorazowe)'], // § 8 ust. 3; null = brak darmowej wody
      sprzedaz: ['strefa gastronomiczna', 'stoisko z napojami przy Scenie Klubowej'],
      uwaga: 'Własnych napojów ani butelek (także pustych) nie wniesiesz (§ 5 ust. 1 pkt 3–4).'
    },
    gastronomia: {
      strefa: 'między Sceną Główną a Sceną Klubową',
      rodzaje: ['burgery', 'zapiekanki', 'pizza', 'dania wegańskie i wegetariańskie', 'słodkie przekąski'],
      foodtrucki: null                                   // null = lista food trucków jeszcze niegotowa (US_014, scenariusz negatywny)
    },
    platnosci: {
      formy: ['karta płatnicza', 'BLIK', 'telefon (Apple Pay / Google Pay)', 'gotówka – tylko w części punktów'],
      bankomat: 'Na terenie nie ma bankomatu. Najbliższy jest przy wejściu do budynku Rdzewiaka.' // null = brak informacji
    },
    mapa: {
      obraz: 'mapa.svg',                                 // obraz w paczce (do 1 MB, czytelny na telefonie)
      opisTekstowy: [
        'Scena Główna – środek terenu, od strony ul. Nadbystrzyckiej',
        'Scena Klubowa – tył terenu, przy parkingu P2',
        'Strefa gastronomiczna – między scenami',
        'Punkt medyczny – po lewej stronie Sceny Głównej',
        'Toalety – za Sceną Główną, przy gastro, przy Scenie Klubowej, przy Bramce A',
        'Bramki – A i C od ul. Nadbystrzyckiej, B od parkingu P2'
      ]
    },
    dostepnosc: {
      udogodnienia: [
        'osobne wejście Bramką C dla osób z niepełnosprawnościami i opiekunów',
        'utwardzone ścieżki między scenami',
        'podest dla osób na wózkach przy Scenie Głównej',
        'toalety dostosowane: przy Bramce A i przy strefie gastronomicznej',
        'psy asystujące mogą wejść na teren (§ 5 ust. 1 pkt 12)',
        'opiekun osoby z niepełnosprawnością wchodzi bezpłatnie – pokaż dokument potwierdzający niepełnosprawność (§ 3 ust. 6); organizator nie przewiduje innych ulg z tego tytułu'
      ],
      uwagi: 'O tłumacza PJM lub inne wsparcie zapytaj organizatora co najmniej 7 dni przed imprezą.'
    },
    rzeczyZnalezione: {
      miejsce: 'Punkt informacyjny przy Bramce A',
      godziny: 'w dni imprezy od 14:00 do zamknięcia',
      zasada: 'Organizator nie odpowiada za rzeczy zgubione lub pozostawione na terenie – pilnuj swoich rzeczy (§ 8 ust. 5).',
      poImprezie: 'Po Juwenaliach rzeczy odbierzesz w Biurze Samorządu (Rdzewiak, pokój 11) do 30 czerwca, pon.–pt. 10:00–15:00.'
    },
    merch: {
      dostepny: true,
      stoisko: 'stoisko z merchem przy wejściu do strefy gastronomicznej',
      oferta: ['koszulki', 'bluzy', 'czapki', 'opaski i przypinki']
    },
    szatnia: 'Na terenie nie ma szatni ani depozytu (§ 5 ust. 3). Plecaków i dużych toreb nie wniesiesz – weź tylko małą torebkę lub nerkę do formatu A4 (§ 6 pkt 1).',
    ladowanie: 'Strefa ładowania telefonów jest w punkcie informacyjnym przy Bramce A. Weź własny kabel.',

    /* --- Dojazd i okolica (US_009, US_016, US_024, US_026, US_035) --- */
    dojazd: {
      linie: ['autobusy: 18, 20, 32 [PRZYKŁAD]', 'trolejbusy: 150, 154 [PRZYKŁAD]'],
      przystanki: ['Politechnika (ul. Nadbystrzycka)', 'Akademiki PL [PRZYKŁAD]'],
      nocne: null,                                       // null = brak linii nocnych (US_024, scenariusz negatywny)
      taxi: 'Postój taxi i miejsce na odbiór z aplikacji: parking P1 przy Bramce A.',
      uwagi: 'W godzinach koncertów korzystaj z komunikacji miejskiej – parkingi przy terenie są zamknięte.'
    },
    komunikacjaZmiany: {
      zmiany: null,                                      // null = miasto nie ogłosiło zmian (US_016, scenariusz negatywny)
      aktualizacja: '2026-11-26'
    },
    ruchDrogowy: {
      zmiany: [
        { ulica: 'ul. Nadbystrzycka (odcinek przy Politechnice)', kiedy: '14–15 maja, 14:00–02:00', opis: 'ruch jednym pasem w każdą stronę' },
        { ulica: 'ul. Wapienna', kiedy: '14–15 maja, 15:00–01:30', opis: 'wjazd tylko dla mieszkańców i służb' }
      ],
      objazdy: ['dla aut: ul. Głęboka i al. Kraśnicka', 'dla mieszkańców ul. Wapiennej: wjazd od strony ul. Głębokiej [PRZYKŁAD]'],
      aktualizacja: '2026-11-20'                         // null w zmiany = zmiany jeszcze niezatwierdzone (US_009)
    },
    parking: 'Parkingi P1 i P2 przy terenie są zamknięte w dni imprezy od 12:00. Najbliższy otwarty parking: [PRZYKŁAD] parking przy hali Globus.',
    zgloszenia: {
      porzadkowe: { nazwa: 'Dyżur służb porządkowych Juwenaliów', telefon: '+48 000 000 001', godziny: 'w dni imprezy 12:00–03:00' }, // DO UZUPEŁNIENIA
      strazMiejska: '986',
      instrukcja: [
        'Powiedz, gdzie dokładnie jest problem (ulica, numer, charakterystyczne miejsce).',
        'Opisz, co się dzieje i od kiedy.',
        'Jeśli możesz, zrób zdjęcie – bez narażania siebie.'
      ]
    },

    /* =====================================================================
       PRZYKŁADY Z METODY CZARNOKSIĘŻNIKA Z KRAINY OZ
       Wklejcie tu wiadomości użytkowników z pliku wyniki_czarnoksieznik.json
       (pole intencje[].przyklady). Klucz = nazwa intencji z listy w README.
       Bot uczy się z nich rozpoznawać podobne pytania.
       ===================================================================== */
    przykladyDodatkowe: {
      // harmonogram: ['co jest w piatek na scenie', 'rozpiska koncertow pls'],
      // bilety_zakup: ['ile za wjazd'],
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
