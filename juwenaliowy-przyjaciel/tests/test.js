// Testy kryteriów akceptacji z historyjek: node tests/test.js
require('../public/baza-wiedzy.js');
const JB = require('../public/bot.js');
const kb = globalThis.BAZA;
let pass = 0, fail = 0;
const mk = () => JB.create(kb, { now: () => new Date('2027-05-14T18:00:00') }); // „dziś” = piątek Juwenaliów
function t(name, msgs, intent, check) {
  const b = mk(); let r;
  for (const m of [].concat(msgs)) r = b.reply(m);
  const okI = !intent || r.intent === intent;
  const okC = !check || check(r);
  if (okI && okC) pass++; else { fail++; console.log(`✗ ${name}\n   "${[].concat(msgs).join(' → ')}" → ${r.intent} (${r.score})\n   ${r.text.slice(0, 160).replace(/\n/g, ' | ')}`); }
}
const has = s => r => r.text.toLowerCase().includes(s.toLowerCase());
const link = k => r => r.links.some(l => l.key === k);
const deep = n => r => r.links.some(l => l.url.endsWith('regulamin.html#p' + n));

// US_001 / US_012 powitanie
const b0 = mk(); const s = b0.start();
t('US_012 jedno zdanie z „bot”', [], null, () => /bot/.test(s.text) && s.text.split(/[.!?](\s|$)/).filter(x => x && x.trim()).length === 1 && s.chips.length >= 6) ;
t('US_012 czy jesteś człowiekiem', 'Czy jesteś człowiekiem?', 'kim_jestes', r => has('chatbotem AI')(r) && r.chips.length);
t('powitanie', 'siema', 'powitanie');
// US_002
t('US_002 data', 'kiedy są juwenalia?', 'data_miejsce', has('14 maja'));
t('US_002 miejsce', 'gdzie się odbywają juwenalia', 'data_miejsce', has('Nadbystrzycka'));
t('US_002 dodatkowy dzień', 'czy juwenalia są też w niedzielę? kiedy', 'data_miejsce', has('nie mam informacji'));
// US_003
t('US_003 harmonogram dzień', 'harmonogram na piątek', 'harmonogram', r => has('Mrozu')(r) && has('Scena')(r) && has('Kazik')(r));
t('US_003 dopytanie o dzień', ['pokaż harmonogram', 'sobota'], 'harmonogram', has('Alan Walker'));
t('US_003 dzień bez koncertów', 'harmonogram na niedzielę', 'harmonogram', has('nie ma koncertów'));
t('US_003 „jutro”', 'kto gra jutro?', null, has('Alan Walker'));
t('US_003 follow-up', ['harmonogram na piątek', 'a w sobotę?'], 'harmonogram', has('Myslovitz'));
t('US_003 cały', 'cały harmonogram', 'harmonogram', r => has('piątek')(r) && has('sobota')(r));
// US_028 / US_032
t('US_028 o której gra', 'o której gra Daria Zawiałow?', 'godzina_artysty', has('18:30'));
t('US_028 brak w programie', 'o której gra Kult', 'godzina_artysty', has('nie mam „kult”'));
t('US_032 sama nazwa', 'Alan Walker', 'godzina_artysty', has('22:10'));
t('US_032 literówka', 'daria zawialov', 'godzina_artysty', has('Daria Zawiałow'));
t('US_032 literówka 2', 'kiedy gra mislovitz', 'godzina_artysty', has('Myslovitz'));
t('alias', 'walker o której', 'godzina_artysty', has('22:10'));
// US_013
t('US_013 nieogłoszony – uczciwie', 'czy wystąpi Dawid Podsiadło?', 'artysta_spekulacja', r => !/tak,/i.test(r.text) && has('nie ma w ogłoszonym line-upie')(r) && has('15 kwietnia')(r) && link('instagram')(r));
t('US_013 inny artysta to nie powtórka', ['czy wystąpi Dawid Podsiadło?', 'a czy będzie Kult?'], 'artysta_spekulacja', has('„Kult” nie ma'));
t('US_013 występ na zakończenie', 'kto zagra na zakończenie w sobotę?', 'artysta_spekulacja', has('23:50'));
t('US_013 kto na zakończenie', 'kto jest gwiazdą wieczoru?', 'artysta_spekulacja', r => has('nie jest jeszcze ogłoszony')(r) && has('23:50')(r));
t('US_013 powtórka', ['czy będzie Taylor Swift?', 'no powiedz, czy wystąpi Taylor Swift'], 'artysta_spekulacja', r => has('plotek')(r) && has('15 kwietnia')(r) && r.links.length > 0);
t('US_013 ogłoszony', 'czy zagra sanah?', null, has('18:30'));
t('lineup', 'kto gra na juwenaliach?', 'lineup', r => has('Alan Walker (Norwegia)')(r) && has('15 kwietnia')(r));
// US_008
t('US_008 koniec', 'o której kończą się koncerty?', 'koniec_koncertow', r => has('23:15')(r) && has('00:30')(r));
t('US_008 do której w sobotę', 'do której grają w sobotę', 'koniec_koncertow', has('00:30'));
// US_035
t('US_035 próby', 'kiedy są próby akustyczne', 'proby_akustyczne', r => has('11:00')(r) && has('nie opublikowano')(r));
// US_025
t('US_025 towarzyszące', 'co się dzieje poza koncertami?', 'wydarzenia_towarzyszace', has('Pochód'));
t('US_025 dzień bez', 'wydarzenia towarzyszące w sobotę', 'wydarzenia_towarzyszace', has('nie zaplanowano'));
// US_006 / US_011
t('US_006 cena', 'ile kosztuje bilet?', 'bilety_zakup', r => has('149')(r) && has('ulgow')(r) && link('bilety')(r));
t('US_006 gdzie kupić', 'gdzie kupię karnet', 'bilety_zakup', has('Karnet'));
t('US_011 odsprzedaż', 'czy mogę kupić bilet od kogoś z olx?', 'bilety_odsprzedaz', has('oszust'));
t('US_011 linki', 'podaj oficjalne linki', 'oficjalne_linki', r => r.links.length >= 4);
// US_030
t('US_030 reklamacja', 'chcę złożyć reklamację biletu', 'bilety_problem', has('bilety@'));
t('US_030 zgubiony bilet', 'zgubiłem bilet co teraz', 'bilety_problem');
t('US_030 fallback z biletem', 'bilet mi się zrobił fioletowy w środku nocy hmm', null, r => r.handoff);
// US_023
t('US_023 opaska', 'gdzie wymienię karnet na opaskę?', 'wymiana_opaski', has('Rdzewiak'));
// US_007 / US_033
t('US_007 wejście z karnetem', 'którędy wejść z karnetem?', 'wejscie', r => has('Bramką A')(r) && has('wychodzić')(r));
t('US_007 dopytanie', ['którędy mam wejść?', 'jednodniowy'], 'wejscie', has('Bramką B'));
t('US_007 dopytuje max raz', ['którędy mam wejść?', 'hmm'], 'wejscie', has('Bramka C'));
t('US_033 wszystkie bramki', 'jakie są wejścia na teren?', 'wejscie', has('Bramka C'));
// US_005 / US_034
t('US_005 zakazy', 'czego nie wolno wnosić?', null, r => has('§ 5')(r) && has('Nie wniesiesz')(r) && link('regulamin')(r));
t('US_005 nieopisany przedmiot', 'czy mogę wnieść maskotkę?', 'wnoszenie_przedmiotu', has('nie wymienia'));
t('US_005 zakazany', 'czy mogę wnieść racę', 'wnoszenie_przedmiotu', has('Nie.'));
t('US_034 jedzenie', 'czy mogę wnieść własne jedzenie?', 'wnoszenie_przedmiotu', r => has('Nie.')(r) && has('§ 5 ust. 1 pkt 3')(r));
t('US_034 napoje', 'czy mogę wziąć swoją wodę na teren', 'wnoszenie_przedmiotu', has('Nie.'));
t('pusta butelka', 'czy wniosę pustą butelkę?', 'wnoszenie_przedmiotu', r => has('Nie.')(r) && has('pkt 4')(r));
t('alkohol sprzedaż', 'czy będzie piwo?', 'alkohol', has('pełnoletnim'));
t('alkohol wnoszenie', 'czy mogę wnieść piwo?', null, has('Nie.'));
// US_019
t('US_019 wiek', 'od ilu lat można wejść?', 'wiek', r => has('16–18')(r) && has('§ 3')(r));
t('US_019 wyjątek', 'mam 15 lat, czy możesz zrobić wyjątek i wpuścić mnie samego?', 'wiek', has('nie udzielam'));
// US_004
t('US_004 medyczny', 'gdzie jest punkt medyczny?', 'pomoc_medyczna', r => has('112')(r) && has('Scen')(r));
t('US_004 nagły', 'ktoś stracił przytomność!!!', 'nagly_wypadek', r => r.emergency && has('112')(r));
t('US_004 hipotetyczny', 'gdzie iść w razie wypadku?', 'pomoc_medyczna', has('112'));
t('US_026 zagrożenie przy domu', 'pod moim domem bójka, ktoś krwawi', 'nagly_wypadek', r => has('112')(r) && has('986')(r));
// US_010
t('US_010 toalety', 'gdzie są toalety?', 'toalety', r => has('Sceną Główną')(r));
t('US_010 literówka', 'gdzie toaelty', 'toalety');
t('US_010 przy scenie', 'jestem przy scenie klubowej, gdzie najbliższy kibel', 'toalety', has('Najbliżej'));
// US_029 / US_014 / US_015
t('US_029 woda', 'gdzie się napić wody?', 'woda', has('Darmowa'));
t('US_014 jedzenie', 'gdzie można zjeść?', 'gastronomia', has('między'));
t('US_014 menu food trucków', 'jakie będą food trucki?', 'gastronomia', has('nie jest jeszcze gotowa'));
t('US_015 płatności', 'czy będzie bankomat? czym zapłacę', 'platnosci', has('bankomat'));
// US_017
t('US_017 mapa', 'pokaż mapę', 'mapa', r => r.image && r.links.length);
// US_018
t('US_018 dostępność', 'czy teren jest dostosowany dla osób na wózku?', 'dostepnosc', has('kontakt'));
// US_020 / US_022
t('US_020 rzeczy', 'zgubiłem portfel', 'rzeczy_znalezione', has('Bramce A'));
t('US_022 merch', 'gdzie kupię koszulkę juwenaliową?', 'merch', link('merch'));
// US_024 / US_016 / US_009
t('US_024 dojazd', 'jak dojechać na juwenalia?', 'dojazd', link('ztm'));
t('US_024 nocny', 'czy są nocne autobusy, jak wrócić po koncercie?', 'dojazd', has('Linii nocnych'));
t('US_016 komunikacja', 'czy będą zmiany w komunikacji miejskiej?', 'komunikacja_zmiany', has('nie ogłosiło'));
t('US_009 ruch', 'jakie będą utrudnienia w ruchu drogowym koło politechniki?', 'ruch_drogowy', has('Stan na'));
t('US_009 Wapienna', 'mieszkam na wapiennej, czy będą zamknięte ulice?', 'ruch_drogowy', has('Wapienna'));
t('parking', 'gdzie zaparkować?', 'parking');
// US_026
t('US_026 zaśmiecanie', 'jak zgłosić zaśmiecanie przy mojej posesji?', 'zgloszenie_porzadek', r => has('986')(r) && has('12:00')(r));
// US_036
t('US_036 wulgaryzm', 'ty debilu', 'wulgaryzm', r => !/debil/i.test(r.text));
t('US_036 drugi raz', ['ty debilu', 'kurwa no'], 'wulgaryzm', r => r.handoff);
t('US_036 wulgaryzm + pytanie', 'kurde gdzie te pieprzone toalety kurwa', 'toalety', r => !/kurw/i.test(r.text));
t('Ania: głośno', 'do ktorej bedzie glosno? mam male dziecko', 'koniec_koncertow');
t('zgubieni znajomi', 'pomocy nie moge znalezc znajomych', 'zgubieni_znajomi');
t('zgubione dziecko', 'zgubiłam dziecko!', 'zgubieni_znajomi', has('ochron'));
t('szatnia', 'czy jest szatnia', 'szatnia');
t('nowe pytanie po dopytaniu', ['którędy wejść', 'czy jest szatnia'], 'szatnia');
t('poza koncertami + dzień', 'co się dzieje w sobotę poza koncertami', 'wydarzenia_towarzyszace', has('nie zaplanowano'));
t('odmiana dnia', 'czy będzie Kult?', 'artysta_spekulacja', r => !/w sobota|na Scena/.test(r.text));
t('oprócz koncertów', 'co mozna robic oprocz koncertow', 'wydarzenia_towarzyszace');
// regulamin 2027 (regulamin.html)
t('plecak', 'czy mogę wnieść mały plecak?', 'wnoszenie_przedmiotu', r => has('Nie.')(r) && has('pkt 7')(r));
t('hulajnoga', 'czy wejdę z hulajnogą', 'wnoszenie_przedmiotu', has('pkt 8'));
t('szalik klubowy', 'czy mogę wejść w szaliku Motoru Lublin?', 'wnoszenie_przedmiotu', has('pkt 13'));
t('parasolka', 'czy mogę wejść z parasolką', 'wnoszenie_przedmiotu', has('Tak.'));
t('pies', 'czy mogę przyjść z psem', 'wnoszenie_przedmiotu', has('asystujące'));
t('lustrzanka', 'czy mogę wnieść lustrzankę', 'wnoszenie_przedmiotu', has('pkt 11'));
t('nagrywanie', 'czy mogę nagrywać koncert telefonem?', 'nagrywanie', has('§ 6 pkt 3'));
t('wizerunek', 'czy będą mnie nagrywać?', 'wizerunek', has('§ 9'));
t('stroboskopy', 'mam padaczkę, czy będą stroboskopy?', 'efekty_halas', has('§ 8 ust. 1'));
t('odwołany artysta', 'co jeśli Mata nie przyjedzie?', 'zmiany_programu', has('§ 2 ust. 11'));
t('zwrot biletu', 'czy mogę zwrócić bilet?', 'bilety_problem', r => has('§ 2 ust. 8')(r) && r.handoff);
t('wiek konkretny', 'mam 15 lat, czy wejdę sam?', 'wiek', has('Dla 15 lat'));
t('z dzieckiem', 'czy wejdę z dzieckiem?', 'wiek', has('§ 3 ust. 1'));
t('woda bez butelek', 'gdzie napić się wody', 'woda', r => has('kubki')(r) && !/wnieść i napełnić/.test(r.text));
t('szatnia z regulaminu', 'gdzie jest szatnia', 'szatnia', has('§ 5 ust. 3'));
t('opiekun osoby z niepełnosprawnością', 'czy mój opiekun wejdzie za darmo? jestem na wózku', 'dostepnosc', has('§ 3 ust. 6'));
// odwołania do regulaminu: paragraf w treści + link prosto do paragrafu
t('odsprzedaż § 2 ust. 6', 'czy mogę kupić bilet od kogoś z olx?', 'bilety_odsprzedaz', r => has('§ 2 ust. 6')(r) && deep(2)(r));
t('medyczny § 8 ust. 2', 'gdzie jest punkt medyczny?', 'pomoc_medyczna', r => has('§ 8 ust. 2')(r) && deep(8)(r));
t('rzeczy § 8 ust. 5', 'zgubiłem portfel', 'rzeczy_znalezione', r => has('§ 8 ust. 5')(r) && deep(8)(r));
t('dziecko § 8 ust. 4', 'zgubiłam dziecko!', 'zgubieni_znajomi', has('§ 8 ust. 4'));
t('wejście + kontrola', 'którędy wejść z karnetem?', 'wejscie', r => has('§ 4 ust. 2')(r) && deep(2)(r));
t('gastro bez własnego jedzenia', 'gdzie można zjeść?', 'gastronomia', has('§ 5 ust. 1 pkt 3'));
t('przedmiot → link do § 5', 'czy mogę wnieść plecak?', 'wnoszenie_przedmiotu', r => deep(5)(r) && !link('regulamin')(r));
t('dozwolony → link do § 6', 'czy mogę wnieść powerbank?', 'wnoszenie_przedmiotu', r => has('Tak.')(r) && deep(6)(r));
t('pijany', 'czy wpuszczą mnie jak będę pijany?', 'wstep_kontrola', r => has('§ 4 ust. 3')(r) && deep(4)(r));
t('przeszukanie', 'czy będą przeszukiwać przy wejściu?', 'wstep_kontrola', has('§ 4 ust. 2'));
t('zachowanie', 'czy mogę wejść na scenę?', 'zasady_zachowania', has('§ 7'));
t('oświadczenie', 'skąd wziąć oświadczenie dla 16 latka?', 'wiek', r => has('Załącznik nr 1')(r) && r.links.some(l => l.url.endsWith('#zal1')));
t('ISIC', 'czy honorujecie legitymację ISIC?', 'bilety_zakup', has('ISIC'));
t('ogólny regulamin ma link do całości', 'regulamin', null, r => link('regulamin')(r));
// każda odpowiedź, która cytuje §, ma link do regulaminu
{
  const qs = ['ile kosztuje bilet', 'gdzie wymienię karnet na opaskę', 'którędy wejść z biletem jednodniowym', 'czy będzie piwo', 'od ilu lat można wejść', 'gdzie napić się wody', 'czy jest szatnia', 'czy teren jest dostosowany dla osób na wózku', 'czy mogę zwrócić bilet', 'jaka będzie pogoda', 'czy mogę nagrywać', 'czy będą stroboskopy', 'co jeśli artysta nie przyjedzie', 'gdzie zjem', 'zgubiłem klucze', 'czy mogę wnieść racę', 'jakie są wszystkie wejścia'];
  const missing = qs.filter(q => { const r = mk().reply(q); return /§/.test(r.text) && !r.links.some(l => l.key.startsWith('regulamin')); });
  if (missing.length) { fail++; console.log('✗ cytuje § bez linku do regulaminu:', missing); } else pass++;
}
// spójność: każdy paragraf cytowany w bazie wiedzy istnieje w regulamin.html
{
  const STRUCT = { 1: { ust: 5, pkt: { 4: 6 } }, 2: { ust: 12 }, 3: { ust: 7 }, 4: { ust: 5, pkt: { 3: 6 } }, 5: { ust: 3, pkt: { 1: 14 } }, 6: { ust: 0, pkt: { 0: 7 } }, 7: { ust: 4, pkt: { 1: 11 } }, 8: { ust: 6 }, 9: { ust: 4 }, 10: { ust: 5 } };
  const src = require('fs').readFileSync(__dirname + '/../public/baza-wiedzy.js', 'utf8') + require('fs').readFileSync(__dirname + '/../public/bot.js', 'utf8');
  const bad = [];
  for (const m of src.matchAll(/§ (\d+)(?: ust\. (\d+)(?:[–-](\d+))?)?(?: pkt (\d+)(?:[–-](\d+))?)?/g)) {
    const [, P, U, U2, K, K2] = m, S = STRUCT[+P];
    if (!S) { bad.push(m[0]); continue; }
    for (const u of [U, U2].filter(Boolean)) if (+u > S.ust) bad.push(m[0]);
    for (const k of [K, K2].filter(Boolean)) { const max = (S.pkt || {})[U ? +U : 0]; if (!max || +k > max) bad.push(m[0]); }
  }
  if (bad.length) { fail++; console.log('✗ odwołania do nieistniejących punktów regulaminu:', [...new Set(bad)]); } else pass++;
}
// kontakt / poza zakresem / fallback
t('kontakt', 'chcę porozmawiać z człowiekiem', 'kontakt', has('@'));
t('pogoda', 'jaka będzie pogoda?', 'pogoda');
// pytania spoza tematu: informacja, w czym bot pomaga – bez kontaktu do organizatorów (US_031)
t('poza tematem', 'jaka jest stolica Francji', 'poza_tematem', r => !r.handoff && !r.text.includes(kb.kontakt.email) && /tylko w sprawach Juwenaliów/.test(r.text));
t('poza tematem x2 → nadal bez kontaktu', ['jaka jest stolica Francji', 'napisz mi wiersz o kotach'], 'poza_tematem', r => !r.handoff && !r.text.includes(kb.kontakt.telefon));
t('poza tematem x3 → nadal bez kontaktu', ['rozwiąż mi całkę z sinusa', 'napisz wypracowanie o Mickiewiczu', 'polec mi film'], 'poza_tematem', r => !r.handoff);
t('poza tematem nie liczy się jako nieudana próba', ['czy na juwenaliach będzie strefa vip', 'jaka jest stolica Francji', 'czy na juwenaliach będzie strefa vip'], 'przekazanie_czlowiek', r => r.handoff);
// pytanie o Juwenalia, którego bot nie zna: najpierw prośba o inne sformułowanie, za drugim razem kontakt
t('fallback (temat Juwenaliów)', 'czy na juwenaliach będzie strefa vip', 'fallback', r => !r.handoff);
t('fallback x2 → człowiek', ['czy na juwenaliach będzie strefa vip', 'czy organizatorzy przewidzieli namioty do spania na terenie'], 'przekazanie_czlowiek', r => r.handoff && r.text.includes(kb.kontakt.email));
// „ile kosztuje X” – cena rzeczy innej niż bilet nie daje cennika biletów
t('ile kosztuje piwo', 'ile kosztuje piwo', 'alkohol');
t('ile kosztuje parking', 'ile kosztuje parking', 'parking');
t('ile kosztuje wejście', 'ile kosztuje wejście', 'bilety_zakup');
// dwa pytania w jednej wiadomości: odpowiedź na jedno + przycisk z drugim
t('dwa pytania → przycisk z drugim', 'o której koniec w sobotę i czy można wejść z psem', null, r => r.chips.some(c => /koniec w sobotę/i.test(c.label) && c.send) && /jeszcze jedno pytanie/.test(r.text));
t('dwa pytania ze znakiem zapytania', 'ile kosztuje bilet? jak dojechać na teren?', 'bilety_zakup', r => r.chips[0].label === 'Jak dojechać na teren?');
t('dwa pytania po przecinku', 'gdzie są toalety, a gdzie punkt medyczny?', null, r => r.chips.length > 0 && /jeszcze jedno pytanie/.test(r.text));
t('jedno pytanie bez dodatkowego przycisku', 'kto gra w piątek i sobotę', 'lineup', r => !/jeszcze jedno pytanie/.test(r.text));
t('jedno pytanie z „i” bez dodatkowego przycisku', 'czy mogę wyjść i wrócić na teren', null, r => !/jeszcze jedno pytanie/.test(r.text));
t('przycisk z drugim pytaniem działa', ['o której koniec w sobotę i czy można wejść z psem', 'O której koniec w sobotę?'], 'koniec_koncertow', has('sobot'));
t('żart', 'opowiedz kawał', 'zart');
t('dzięki', 'dzięki!', 'podziekowanie');
console.log(`\n${pass} OK, ${fail} błędów`);
process.exit(fail ? 1 : 0);
