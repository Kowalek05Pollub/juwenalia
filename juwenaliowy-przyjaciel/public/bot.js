/* =====================================================================
   SILNIK CHATBOTA – Juwenaliowy przyjaciel
   ---------------------------------------------------------------------
   Ten sam plik działa w przeglądarce (tryb lokalny) i na serwerze (API: netlify/functions/czat.mjs).
   1. Normalizacja tekstu (małe litery, bez polskich znaków, literówki).
   2. Wykrycie sytuacji nagłej (112) i wulgaryzmów – zawsze najpierw.
   3. Encje: dzien_tygodnia, artysta, rodzaj_biletu, przedmiot, scena.
   4. Intencje: słowa kluczowe + wzorce + podobieństwo do przykładów.
   5. Sloty: gdy brakuje informacji (np. dnia), bot dopytuje.
   6. Odpowiedź WYŁĄCZNIE z bazy wiedzy (baza-wiedzy.js) – bot nie zmyśla.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JuwenaliaBot = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- 1. Tekst ---------------- */
  const PLMAP = { 'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z' };
  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[ąćęłńóśźż]/g, c => PLMAP[c])
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9.:\s/-]/g, ' ').replace(/[-/]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function tokenize(n) { return n.split(' ').map(t => t.replace(/^[.:]+|[.:]+$/g, '')).filter(Boolean); }
  function makeCtx(raw) { const n = norm(raw), toks = tokenize(n); return { raw: String(raw || ''), n, toks, padded: ' ' + toks.join(' ') + ' ' }; }

  // odległość edycyjna z przestawieniem liter (literówki typu „toaelty”)
  function osa(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    const d = []; for (let i = 0; i <= m; i++) d[i] = [i]; for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  // słowo kluczowe intencji: „fraza z spacją”, „slowo$” = dokładnie, „stem” = początek wyrazu (z tolerancją literówki)
  function hit(ctx, k) {
    if (k.indexOf(' ') >= 0) return ctx.padded.indexOf(' ' + k) >= 0 ? 1 : 0;
    if (k.endsWith('$')) return ctx.toks.includes(k.slice(0, -1)) ? 1 : 0;
    for (const t of ctx.toks) if (t.startsWith(k)) return 1;
    if (k.length >= 6) for (const t of ctx.toks) {
      if (t.length < k.length - 1) continue;
      const d = Math.min(osa(t.slice(0, k.length), k), osa(t.slice(0, k.length + 1), k));
      if (d <= 1) return 0.6;
    }
    return 0;
  }
  // słowo kluczowe z bazy wiedzy: do 4 liter dokładnie, dłuższe jako początek wyrazu
  function hitKb(ctx, k) {
    k = norm(k);
    if (k.indexOf(' ') >= 0) return ctx.padded.indexOf(' ' + k) >= 0;
    if (k.length <= 4) return ctx.toks.includes(k);
    return ctx.toks.some(t => t.startsWith(k));
  }
  const STOP = new Set('a i w we z ze na do o od po u to ta te ten tej tego jest sa sie mi mnie ja ty ci cie czy no bo by bym juz tez jeszcze tak tam tu jak ale albo lub oraz dla mam ma moge mozna prosze pls hej siema czesc wiesz powiedz chcialbym chcialabym chce'.split(' '));
  function stems(toks) { const s = new Set(); toks.forEach(t => { if (t.length > 1 && !STOP.has(t)) s.add(t.slice(0, 5)); }); return s; }
  function jaccard(a, b) { if (!a.size || !b.size) return 0; let i = 0; a.forEach(x => { if (b.has(x)) i++; }); return i / (a.size + b.size - i); }

  /* ---------------- 2. Pomocnicze ---------------- */
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const list = arr => arr.map(x => '• ' + x).join('\n');
  const tkey = t => { const h = parseInt(String(t).slice(0, 2), 10); return (h < 6 ? h + 24 : h) * 60 + parseInt(String(t).slice(3, 5) || '0', 10); };
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  // „w sobotę 22 maja”, „dzisiaj (26.11.2026)” – poprawna odmiana dni tygodnia
  const ACC = { 'sobota': 'sobotę', 'środa': 'środę', 'niedziela': 'niedzielę' };
  const whenDay = label => /^(dzisiaj|jutro|pojutrze)/.test(label) ? label : 'w ' + label.replace(/^(sobota|środa|niedziela)/, m => ACC[m]);
  const naScenie = s => String(s).replace(/^Scena (\S+?)a\b/, 'Scenie $1ej');
  const isoDate = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const plDate = iso => { if (!iso) return 'brak daty'; const [y, m, d] = iso.split('-'); return `${+d}.${m}.${y}`; };

  const MAIN = [
    { label: '🎤 Program', menu: 'program' }, { label: '🎟️ Bilety', menu: 'bilety' }, { label: '🚪 Wejścia', menu: 'wejscia' },
    { label: '🗺️ Teren i mapa', menu: 'teren' }, { label: '🛟 Bezpieczeństwo', menu: 'bezpieczenstwo' }, { label: '📜 Regulamin', menu: 'regulamin' },
    { label: '🚌 Dojazd', menu: 'dojazd' }, { label: '🏠 Dla mieszkańców', menu: 'mieszkancy' }, { label: '👤 Kontakt', menu: 'kontakt' }
  ];
  const MENUS = {
    program: { title: 'Program imprezy – co chcesz sprawdzić?', chips: [['Harmonogram koncertów', 'harmonogram'], ['Kto gra?', 'kto gra na juwenaliach'], ['Do której są koncerty?', 'do ktorej trwaja koncerty'], ['Wydarzenia towarzyszące', 'wydarzenia towarzyszace'], ['Termin i miejsce', 'kiedy i gdzie sa juwenalia']] },
    bilety: { title: 'Bilety – w czym pomóc?', chips: [['Ceny i gdzie kupić', 'ile kosztuja bilety i gdzie kupic'], ['Wymiana karnetu na opaskę', 'gdzie wymienie karnet na opaske'], ['Bilet od osoby z internetu?', 'czy moge kupic bilet od kogos z internetu'], ['Problem z biletem', 'mam problem z biletem reklamacja'], ['Merch', 'merch koszulki']] },
    wejscia: { title: 'Wejścia na teren', chips: [['Którędy mam wejść?', 'ktoredy wejsc'], ['Wszystkie bramki', 'jakie sa wszystkie wejscia i bramki'], ['Czy mogę wyjść i wrócić?', 'czy moge wyjsc i wrocic na teren']] },
    teren: { title: 'Teren i udogodnienia', chips: [['Mapa', 'mapa terenu'], ['Toalety', 'gdzie sa toalety'], ['Woda pitna', 'gdzie napic sie wody'], ['Jedzenie', 'gdzie zjem'], ['Płatności', 'czym zaplace na terenie'], ['Ładowanie telefonu', 'gdzie naladuje telefon'], ['Rzeczy znalezione', 'zgubilem portfel'], ['Dostępność', 'czy teren jest dostosowany dla osob z niepelnosprawnosciami']] },
    bezpieczenstwo: { title: 'Bezpieczeństwo', chips: [['Pomoc medyczna', 'gdzie jest pomoc medyczna'], ['Nagły wypadek – 112', 'nagly wypadek'], ['Ograniczenia wiekowe', 'od ilu lat mozna wejsc'], ['Oficjalne linki', 'oficjalne linki']] },
    regulamin: { title: 'Regulamin – o co chcesz zapytać?', chips: [['Czego nie wolno wnosić?', 'czego nie wolno wnosic'], ['Czy wniosę plecak?', 'czy moge wniesc plecak'], ['Czy wniosę jedzenie lub picie?', 'czy moge wniesc jedzenie'], ['Alkohol na terenie', 'czy bedzie sprzedawany alkohol'], ['Czy mogę nagrywać?', 'czy moge nagrywac koncert'], ['Zwrot biletu', 'czy moge zwrocic bilet'], ['Pełny regulamin', 'regulamin']] },
    dojazd: { title: 'Dojazd', chips: [['Dojazd komunikacją', 'jak dojechac mpk'], ['Nocny powrót', 'jak wrocic w nocy autobusem nocnym'], ['Parking', 'gdzie zaparkowac'], ['Taxi', 'gdzie zlapie taxi']] },
    mieszkancy: { title: 'Dla mieszkańców okolicy', chips: [['Utrudnienia w ruchu', 'utrudnienia w ruchu drogowym'], ['Zmiany w komunikacji miejskiej', 'zmiany w komunikacji miejskiej'], ['Do której koncerty?', 'do ktorej trwaja koncerty'], ['Próby akustyczne', 'kiedy sa proby akustyczne'], ['Zgłoś problem przy posesji', 'jak zglosic zasmiecanie przy posesji']] },
    kontakt: { title: 'Kontakt', chips: [['Kontakt z organizatorem', 'kontakt z organizatorem'], ['Oficjalne linki', 'oficjalne linki'], ['Kim jesteś?', 'czy jestes czlowiekiem']] }
  };
  const menuChips = id => MENUS[id].chips.map(([label, send]) => ({ label, send }));

  /* ---------------- 3. Encje ---------------- */
  const WEEKDAYS = [
    ['poniedzialek', 'poniedziałek', ['poniedzial', 'pon$']], ['wtorek', 'wtorek', ['wtor', 'wt$']],
    ['sroda', 'środa', ['sroda$', 'srode$', 'srody$', 'srodzie$', 'sr$']], ['czwartek', 'czwartek', ['czwart', 'czw$']],
    ['piatek', 'piątek', ['piatek', 'piatk', 'pt$']], ['sobota', 'sobota', ['sobot', 'sob$']], ['niedziela', 'niedziela', ['niedziel', 'ndz$']]
  ];
  const JS_DAY = ['niedziela', 'poniedzialek', 'wtorek', 'sroda', 'czwartek', 'piatek', 'sobota'];
  const MONTHS = { stycz: 1, lut: 2, marz: 3, kwiet: 4, maj: 5, maja: 5, czerw: 6, lip: 7, sierp: 8, wrzes: 9, pazdz: 10, listop: 11, grud: 12 };

  function entDzien(ctx, kb, now) {
    const dni = kb.dni || [];
    const asDay = d => ({ id: d.id, label: d.etykieta, inEvent: true, day: d });
    if (/ (wszystk|caly program|cale juwenalia|kazdy dzien|kazdego dnia|na kazdy|kazdy z dni|pelny harmonogram|caly harmonogram|wszystko)/.test(ctx.padded)) return { id: 'wszystkie', label: 'wszystkie dni', inEvent: true };
    // daty: 21.05, 21 maja
    let m = ctx.n.match(/\b(\d{1,2})\.(\d{1,2})\b/), dd = null, mm = null;
    if (m) { dd = +m[1]; mm = +m[2]; }
    else { m = ctx.n.match(/\b(\d{1,2}) ([a-z]+)/); if (m) { const k = Object.keys(MONTHS).find(x => m[2].startsWith(x)); if (k) { dd = +m[1]; mm = MONTHS[k]; } } }
    if (dd && mm && mm <= 12) {
      const d = dni.find(x => { const [, M, D] = x.data.split('-'); return +M === mm && +D === dd; });
      return d ? asDay(d) : { id: 'poza', label: `${dd}.${String(mm).padStart(2, '0')}`, inEvent: false };
    }
    // „pierwszy/drugi/ostatni dzień”
    if (/ (dzien|dnia|dni)\b/.test(ctx.padded) || / (pierwsz|drug|trzec|ostatn)\w* (dzien|dnia)/.test(ctx.padded)) {
      if (/ pierwsz\w* (dzien|dnia)/.test(ctx.padded) && dni[0]) return asDay(dni[0]);
      if (/ drug\w* (dzien|dnia)/.test(ctx.padded) && dni[1]) return asDay(dni[1]);
      if (/ trzec\w* (dzien|dnia)/.test(ctx.padded) && dni[2]) return asDay(dni[2]);
      if (/ ostatn\w* (dzien|dnia)/.test(ctx.padded) && dni.length) return asDay(dni[dni.length - 1]);
    }
    // „dziś / jutro / pojutrze”
    let off = null;
    if (/ (dzis|dzisiaj|dzisiejsz)/.test(ctx.padded)) off = 0; else if (/ pojutrze/.test(ctx.padded)) off = 2; else if (/ jutr/.test(ctx.padded)) off = 1;
    if (off !== null) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off), iso = isoDate(t);
      const d = dni.find(x => x.data === iso);
      const word = off === 0 ? 'dzisiaj' : off === 1 ? 'jutro' : 'pojutrze';
      return d ? asDay(d) : { id: 'poza', label: `${word} (${plDate(iso)})`, inEvent: false, rel: true, weekday: JS_DAY[t.getDay()] };
    }
    for (const [id, label, ks] of WEEKDAYS) {
      if (ks.some(k => hit(ctx, k) === 1)) { const d = dni.find(x => x.id === id); return d ? asDay(d) : { id, label, inEvent: false }; }
    }
    return null;
  }

  function artistIndex(kb) {
    const map = new Map();
    (kb.dni || []).forEach(day => (day.koncerty || []).forEach(k => {
      if (k.tajne) return;
      if (!map.has(k.artysta)) map.set(k.artysta, { name: k.artysta, n: norm(k.artysta), aliases: ((kb.aliasyArtystow || {})[k.artysta] || []).map(norm), wystepy: [] });
      map.get(k.artysta).wystepy.push({ day, od: k.od, do: k.do, scena: k.scena });
    }));
    return [...map.values()];
  }
  function entArtysta(ctx, kb) {
    let best = null;
    for (const a of artistIndex(kb)) {
      for (const cand of [a.n, ...a.aliases]) {
        let sc = 0;
        if (ctx.padded.indexOf(' ' + cand + ' ') >= 0) sc = 1;
        else if (cand.length >= 5) {
          const k = cand.split(' ').length;
          for (const size of [k, k + 1]) for (let i = 0; i + size <= ctx.toks.length; i++) {
            const w = ctx.toks.slice(i, i + size).join(size > k ? '' : ' ');
            const c = size > k ? cand.replace(/ /g, '') : cand;
            const s = 1 - osa(w, c) / Math.max(w.length, c.length);
            if (s > sc) sc = s;
          }
        }
        if (!best || sc > best.score) best = { name: a.name, artist: a, score: sc };
      }
    }
    if (!best || best.score < 0.72) return null;
    return { id: best.name, label: best.name, sure: best.score >= 0.8, score: best.score, artist: best.artist };
  }
  function entBilet(ctx, kb) {
    for (const r of (kb.bilety && kb.bilety.rodzaje) || []) if ((r.kw || []).some(k => hitKb(ctx, k))) return { id: r.id, label: r.nazwa, r };
    return null;
  }
  function entPrzedmiot(ctx, kb) {
    let best = null;
    for (const p of (kb.regulamin && kb.regulamin.przedmioty) || []) for (const k of p.kw || []) {
      if (hitKb(ctx, k) && (!best || k.length > best.len)) best = { id: p.nazwa, label: p.nazwa, p, len: k.length };
    }
    return best;
  }
  function entScena(ctx) {
    if (hit(ctx, 'glown')) return { id: 'glowna', label: 'Scena Główna' };
    if (hit(ctx, 'klubow')) return { id: 'klubowa', label: 'Scena Klubowa' };
    if (hit(ctx, 'gastro') || hit(ctx, 'jedzen')) return { id: 'gastro', label: 'strefa gastronomiczna' };
    if (hit(ctx, 'bramk') || hit(ctx, 'wejsci')) return { id: 'brama', label: 'wejście' };
    return null;
  }
  function unknownItem(ctx) {
    const m = ctx.raw.toLowerCase().match(/(wni?e[sś][cć]|wnosi[cć]|zabra[cć]|wzi[aą][cć]|przynie[sś][cć]|wej[sś][cć] z|wejd[eę] z|mie[cć] przy sobie|mie[cć] ze sob[aą]|wej[sś][cć] (?:w|ze?)|wejd[eę] (?:w|ze?)|przyj[sś][cć] (?:w|ze?))\s+(.+)$/i);
    if (!m) return null;
    let x = m[2].replace(/[?!.…]+$/g, '')
      .replace(/^(ze sob[aą]|sw[oó]j|swoj[aąe]|w[lł]asn\w*|jak[aąi]?[sś]?|tak[aąi]?)\s+/gi, '')
      .replace(/\s+(na teren\w*|na juwenalia|na imprez\w*|na festiwal\w*|na koncert\w*|ze sob[aą]|do [sś]rodka)(\s.*)?$/gi, '').trim();
    return x.length >= 2 && x.length <= 60 ? x : null;
  }
  function unknownArtistName(ctx) {
    const m = ctx.raw.match(/(o\s+kt[oó]rej|kiedy|gdzie)\s+(gra|graj[aą]|zagra|zagraj[aą]|wyst[eę]puj[eę]|wyst[eę]puj[aą]|wyst[aą]pi|[sś]piewa)\s+(.+?)[\s?!.]*$/i)
      || ctx.raw.match(/czy\s+(b[eę]dzie|b[eę]d[aą]|wyst[aą]pi|wyst[aą]pi[aą]|zagra|zagraj[aą]|przyjedzie|przyjad[aą]|pojawi si[eę]|wpadnie)\s+(.+?)[\s?!.]*$/i);
    if (!m) return null;
    const name = (m[3] || m[2]).replace(/\s+(na juwenaliach|na juwenalia|w tym roku|na scenie.*|w (czwartek|pi[aą]tek|sobot[eę]))$/i, '').trim();
    const nn = norm(name);
    if (!nn || /^(zespol|zespo|koncert|ten|ta|to|ktos|jakis|jakas|ktory|ktora|on|ona|oni|gwiazda|headliner|niespodzianka)\b/.test(nn)) return null;
    return name.length <= 50 ? name : null;
  }

  /* ---------------- 4. Intencje ---------------- */
  // kw: [słowo, waga] lub [[słowo1, słowo2], waga] = muszą wystąpić oba; rx: [wzorzec na znormalizowanym tekście, waga]
  const INTENTS = [
    { id: 'powitanie', g: 'small', kw: [['czesc', 1.6], ['hej', 1.6], ['siema', 1.6], ['siemka', 1.6], ['witam', 1.6], ['witaj', 1.6], ['dzien dobry', 1.6], ['dobry wieczor', 1.6], ['elo$', 1.6], ['hello', 1.6], ['cze$', 1.6], ['yo$', 1.6], ['hejka', 1.6]] },
    { id: 'pozegnanie', g: 'small', kw: [['pa$', 1.8], ['papa', 1.8], ['nara', 1.8], ['do widzenia', 1.8], ['do zobaczenia', 1.8], ['na razie', 1.4], ['bywaj', 1.8], ['dobranoc', 1.8]] },
    { id: 'podziekowanie', g: 'small', kw: [['dzieki', 1.8], ['dziekuj', 1.8], ['dzieks', 1.8], ['thx', 1.8], ['thanks', 1.8], ['dziena', 1.8], ['super', 0.6], ['spoko', 0.5], ['git$', 0.6]] },
    { id: 'kim_jestes', g: 'small', kw: [['czlowiek', 2], ['bot$', 1.5], ['botem', 1.5], ['robot', 1.5], ['ai$', 1.2], ['sztuczn', 1.5], ['kim jestes', 2.5], ['czym jestes', 2.5], ['automat', 1.5], ['prawdziw', 0.8], ['zywy', 1]] },
    { id: 'pomoc', g: 'small', kw: [['umiesz', 2], ['potrafisz', 2], ['pomozesz', 1.5], ['menu$', 2], ['kategori', 2], ['opcj', 1.5], ['start$', 1.6], ['co mozesz', 2], ['w czym', 1], ['pomoc$', 1.5], ['help', 2]] },
    { id: 'data_miejsce', g: 'info', kw: [['kiedy', 1], ['termin', 1.6], ['data$', 1.5], ['daty', 1.5], ['date', 1.5], ['adres', 1.6], ['odbywa', 1.6], ['odbeda', 1.6], ['lokalizac', 0.8], ['gdzie', 0.5], ['dodatkow', 0.8], ['w jakie dni', 2], ['ktorego', 0.5], ['miejsc', 0.6]], rx: [[/kiedy (sa|beda|odbywaja|startuja|zaczynaja|jest|bedzie)/, 1], [/gdzie (sa|beda|odbywaja|jest|bedzie) (te )?(juwenalia|impreza|festiwal)/, 1.5], [/ile dni/, 1.5]], ent: { dzien: 0.3 } },
    { id: 'harmonogram', g: 'program', kw: [['harmonogram', 2.5], ['program', 2], ['rozpisk', 2.2], ['rozklad koncert', 2.5], ['plan$', 1], ['koncert', 0.8], ['scen', 0.5], ['co gra', 1], ['kto gra', 0.5], ['co sie dzieje', 1], ['godzin', 0.5], ['line', 0.3]], rx: [[/o ktorej (sie )?(zaczyna|zaczynaja|otwier)/, 1.6]], ent: { dzien: 1.2 } },
    { id: 'lineup', g: 'program', kw: [['line up', 2.5], ['lineup', 2.5], ['kto gra', 1.8], ['kto zagra', 2], ['kto wystapi', 2], ['kto bedzie', 1.2], ['artysc', 2], ['artyst', 1.6], ['wykonawc', 2], ['zespol', 1], ['zespoly', 0.8], ['gwiazd', 1.2]] },
    { id: 'godzina_artysty', g: 'program', kw: [['wystep', 1]], rx: [[/(o ktorej|kiedy|gdzie|ktorego dnia|w jaki dzien) (gra|graja|zagra|zagraja|wystepuje|wystepuja|wystapi|spiewa)\b/, 2.2]], ent: { artysta: 3 } },
    { id: 'artysta_spekulacja', g: 'program', kw: [['tajn', 1.4], ['niespodzian', 1.4], ['niezapowiedz', 2.5], ['nieogloszon', 2.5], ['plotk', 2], ['przeciek', 2], ['zdradz', 1.6], ['headliner', 1.6], ['gwiazda wieczoru', 1.8]], rx: [[/czy (bedzie|beda)\b/, 1.6], [/czy (wystapi|wystapia|zagra|zagraja|przyjedzie|przyjada|pojawi sie|wpadnie)\b/, 2.5], [/kto (jest|bedzie) (gwiazda|headliner)/, 2], [/kto (zagra|gra|wystapi|bedzie|wystepuje) na (zakonczenie|koniec|finał|final)/, 3.5]], ent: { artysta: 0.5 } },
    { id: 'koniec_koncertow', g: 'program', kw: [['do ktorej', 2], ['konczy', 2], ['koniec', 1.5], ['zakoncz', 2], ['ostatni koncert', 2], ['jak dlugo', 1.5], ['cisza nocna', 2], ['do kiedy', 1.2], ['glosno', 1], ['halas', 0.8]], ent: { dzien: 0.5 } },
    { id: 'proby_akustyczne', g: 'program', kw: [['prob', 2], ['akustyczn', 2.5], ['soundcheck', 3], ['sound check', 3], ['drzemk', 1.5], ['w ciagu dnia', 1], ['glosn', 0.8], ['halas', 0.8]], ent: { dzien: 0.3 } },
    { id: 'wydarzenia_towarzyszace', g: 'program', kw: [['towarzysz', 3], ['pochod', 2.5], ['korowod', 2.5], ['grill', 2], ['zawody', 2], ['turniej', 2], ['sport', 1.5], ['poza koncertami', 3.5], ['atrakcj', 1.6], ['konkurs', 1.5], ['oprocz koncert', 3.5], ['poza muzyk', 2], ['oprocz', 0.8], ['robic', 0.6], ['klucz do miasta', 2], ['klucze do miasta', 2], ['co jeszcze', 0.8]], ent: { dzien: 0.3 } },
    { id: 'bilety_zakup', g: 'bilety', kw: [['bilet', 1.5], ['wejsciowk', 1.5], ['karnet', 1], ['cena', 1.5], ['ceny', 1.5], ['cene', 1.5], ['cennik', 2], ['kosztu', 2], ['koszt$', 1.6], ['ile$', 0.6], ['kupi', 0.8], ['kupno', 1], ['sprzedaz', 0.8], ['znizk', 1.5], ['ulgow', 1.5], ['zl$', 0.4], ['studenck', 0.4], ['isic', 2], ['legitymac', 0.8]], rx: [[/ile (kosztuje|kosztuja|kosztowac|za|placi|zaplace|trzeba)/, 1.2], [/gdzie (kupic|kupie|dostac|dostane)/, 0.6]], ent: { rodzaj_biletu: 0.8 } },
    { id: 'bilety_odsprzedaz', g: 'bilety', kw: [['odkup', 2.5], ['odsprzeda', 2.5], ['od kogos', 2], ['z internetu', 1.5], ['olx', 3], ['vinted', 3], ['allegro', 2], ['z grupy', 1.5], ['na grupie', 1.5], ['od osoby', 2], ['prywatn', 1.5], ['oszust', 2.5], ['falszyw', 2.5], ['podrob', 2], ['z drugiej reki', 2.5], ['scam', 2.5], ['odstap', 2], ['oszuk', 2]] },
    { id: 'bilety_problem', g: 'bilety', kw: [['reklamac', 3], ['zwrot', 2.5], ['zwroc', 2.5], ['oddac bilet', 2.5], ['nie doszed', 2.5], ['nie przyszed', 2.5], ['nie dostal', 2], ['podwojn', 2], ['dwa razy', 1.2], ['pobral', 1.5], ['przepisa', 2], ['zmienic dane', 2], ['zmiana danych', 2], ['faktur', 2.5], ['duplikat', 2], ['anulow', 2], ['nie dziala', 1.4], ['blad', 1.4], [['bilet', 'zgubil'], 3], [['bilet', 'problem'], 2.5], [['bilet', 'skradzi'], 3], [['bilet', 'ukradl'], 3]] },
    { id: 'wymiana_opaski', g: 'bilety', kw: [['opask', 2.5], ['wymian', 2.5], ['wymieni', 2.5], ['wymienie', 2.5], ['odebrac karnet', 2], ['odbior', 1]] },
    { id: 'wejscie', g: 'wejscia', kw: [['wejscie', 1.8], ['wejscia', 1.8], ['wejsc$', 1.8], ['wejsciu', 1.8], ['ktoredy', 2.5], ['bramk', 2], ['brama', 1.5], ['bramy', 1.5], ['bramie', 1.5], ['wchodz', 1.5], ['wejde', 1.5], ['wpuszcz', 1.2], ['wyjsc$', 1.6], ['wyjscie', 1.6], ['wychodz', 2], ['wyjde', 1.6], ['wrocic na teren', 2], ['ponownie', 1.2], ['jeszcze raz wejsc', 1.5]], ent: { rodzaj_biletu: 1.2 } },
    { id: 'regulamin_zakazy', g: 'regulamin', kw: [['regulamin', 2.5], ['zakaz', 2], ['zabronion', 2.5], ['nie wolno', 2.5], ['niedozwolon', 2.5], ['co wolno', 2], ['co mozna wniesc', 2.5], ['zasad', 1], ['przepis', 0.8], ['kontrol', 1]] },
    { id: 'wnoszenie_przedmiotu', g: 'regulamin', kw: [['wnies', 1.5], ['wnosi', 1.5], ['wniose', 1.5]], rx: [[/(moge|mozna|wolno|da sie|wpuszcza|wpuszcza)( mi)?( sie)? (wniesc|wnosic|zabrac|wziac|przyniesc|miec przy sobie|wejsc z|wejsc ze)/, 2.5], [/(wpuszcza|wpuszcza mnie) z/, 2.5], [/(moge|mozna|wolno)( sie)? (wejsc|przyjsc) (w|z|ze)\b/, 2], [/(wejde|wejdziemy|wejdzie|przyjde) (z|ze|w)\b/, 1.2]], ent: { przedmiot: 1 } },
    { id: 'alkohol', g: 'regulamin', kw: [['alkohol', 2], ['piwo$', 2], ['piwa$', 2], ['piwko', 2], ['piw$', 2], ['wodk', 2], ['drink', 1.5], ['procent', 1.2], ['wino$', 1.6], ['browar', 1.6]] },
    { id: 'wiek', g: 'regulamin', kw: [['wiek', 2], ['lat$', 1.2], ['latek', 1.2], ['latk', 1.2], ['oswiadczen', 3], ['zalacznik', 2.5], ['niepelnoletn', 3], ['pelnoletn', 2.5], ['dowod', 1.2], ['dzieck', 1.4], ['dzieci', 1.4], ['corka', 1], ['opiekun', 1.6], ['zgoda rodzica', 2.5], ['zgode rodzica', 2.5], ['rodzic', 1.2], ['od ilu', 2.5], ['16$', 1], ['17$', 1], ['18$', 1], ['letni', 2], ['wyjatek', 1], [['dzieck', 'wej'], 2.5], [['corka', 'wej'], 2], [['corke', 'wej'], 2], [['dzieck', 'przyjs'], 2.5]] },
    { id: 'pomoc_medyczna', g: 'bezp', kw: [['medyczn', 3], ['ratownik', 2.5], ['lekarz', 2.5], ['karetk', 2.5], ['apteczk', 2], ['pierwsza pomoc', 3], ['pierwszej pomocy', 3], ['skalecz', 2], ['uraz', 2], ['boli', 1.5], ['slabo', 1.5], ['plaster', 2], ['zle sie czuje', 2.5], ['medyk', 2.5], ['sanitariusz', 2.5], ['w razie wypadku', 2]] },
    { id: 'toalety', g: 'teren', kw: [['toalet', 3], ['wc$', 3], ['kibel', 3], ['kibl', 3], ['toi$', 3], ['toitoi', 3], ['sikac', 2.5], ['siku', 2.5], ['lazienk', 2.5], ['ubikac', 3], ['wysikac', 3]], ent: { scena: 0.3 } },
    { id: 'woda', g: 'teren', kw: [['woda$', 2.5], ['wody$', 2.5], ['wode$', 2.5], ['wodzie$', 2], ['wodopoj', 3], ['nawodni', 3], ['napic', 2.5], ['pragnien', 2], ['spragnion', 2.5], ['kran', 1.5], ['picia', 1.2], ['darmow', 0.8]] },
    { id: 'gastronomia', g: 'teren', kw: [['jedzeni', 2], ['zjesc', 2.5], ['zjem', 2.5], ['jesc$', 2.5], ['food truck', 3], ['foodtruck', 3], ['food$', 1.5], ['gastro', 3], ['glodn', 2.5], ['burger', 2], ['pizza', 2], ['zapiekank', 2.5], ['kebab', 2], ['wegan', 2], ['wegetari', 2], ['menu$', 1], ['zarcie', 2], ['cos do jedzenia', 2.5]] },
    { id: 'platnosci', g: 'teren', kw: [['platn', 2], ['placi', 2], ['zaplac', 2], ['zaplace', 2], ['karta$', 1.5], ['karte$', 1.5], ['karty$', 1.2], ['gotowk', 2.5], ['blik', 3], ['bankomat', 3], ['terminal', 2], ['cashless', 2.5], ['zeton', 2], ['apple pay', 2.5], ['google pay', 2.5]] },
    { id: 'mapa', g: 'teren', kw: [['mapa', 3], ['mapk', 3], ['mape', 3], ['mapy', 3], ['plan terenu', 3], ['rozklad terenu', 3], ['gdzie co jest', 2.5], ['jak sie poruszac', 2], ['teren', 0.6]] },
    { id: 'dostepnosc', g: 'teren', kw: [['niepelnospraw', 3], ['wozk', 3], ['wozek', 3], ['podjazd', 2.5], ['pies asyst', 3], ['niewidom', 3], ['nieslysz', 3], ['gluch', 2.5], ['pjm', 3], ['jezyk migow', 3], ['tlumacz', 1.5], ['barier', 2], ['dostosowan', 2], ['dostepnosc', 1.5], ['o kulach', 2.5], ['dla osob z', 1]] },
    { id: 'rzeczy_znalezione', g: 'teren', kw: [['zgubil', 2.5], ['zgubion', 2.5], ['zguba', 2.5], ['znalez', 1.6], ['znalazl', 1.6], ['rzeczy znalezion', 3], ['biuro rzeczy', 3], ['portfel', 1.6], ['klucz', 1.2], ['zostawil', 1.6], ['zginal', 2], ['zginela', 2], ['zginelo', 2]] },
    { id: 'zgubieni_znajomi', g: 'bezp', kw: [[['zgubil', 'znajom'], 3.5], [['znalezc', 'znajom'], 3.5], [['zgubil', 'dzieck'], 4], [['zgubil', 'kolez'], 3.5], [['zgubil', 'kumpl'], 3.5], ['zgubilem sie', 3], ['zgubilam sie', 3], ['zaginal', 2.5], ['zaginela', 2.5], ['punkt spotkan', 3], ['gdzie sie spotkac', 2.5]] },
    { id: 'szatnia', g: 'teren', kw: [['szatni', 3], ['przechowaln', 3], ['depozyt', 3], ['schowek', 2.5], ['zostawic kurtk', 2.5], ['zostawic plecak', 2.5]] },
    { id: 'merch', g: 'teren', kw: [['merch', 3.5], ['koszulk', 3.5], ['gadzet', 3.5], ['bluz', 2.5], ['pamiatk', 2.5], ['sklep', 1.2], ['t shirt', 3], ['czapk', 2], ['przypink', 2.5]] },
    { id: 'ladowanie', g: 'teren', kw: [['ladowa', 2.5], ['naladow', 2.5], ['naladuj', 2.5], ['powerbank', 1.5], ['bateri', 1.6], ['padl mi telefon', 2.5], ['padl telefon', 2.5], ['rozladowa', 2.5]] },
    { id: 'dojazd', g: 'dojazd', kw: [['dojazd', 2.5], ['dojecha', 2.5], ['dojade', 2.5], ['dojad', 2.5], ['mpk', 2.5], ['ztm', 2.5], ['autobus', 2.2], ['trolejbus', 2.5], ['linia', 1.6], ['linie', 1.6], ['linii', 1.6], ['przystan', 2.5], ['nocn', 2], ['jak dotrze', 2.5], ['jak dojsc', 2], ['wrocic', 1], ['powrot', 1.5], ['taxi', 2], ['taksowk', 2], ['uber', 2], ['bolt', 2], ['pociag', 1.5], ['dworzec', 2], ['komunikacj', 1]] },
    { id: 'komunikacja_zmiany', g: 'dojazd', kw: [[['zmian', 'komunikac'], 3], [['zmian', 'mpk'], 3], [['zmian', 'ztm'], 3], [['zmian', 'autobus'], 3], [['zmian', 'lini'], 2.5], [['zmian', 'rozklad'], 3], ['dodatkowe kursy', 2.5], ['kursuj', 1.5], [['zmien', 'trasy'], 2.5]] },
    { id: 'ruch_drogowy', g: 'dojazd', kw: [['ruch drogow', 3], ['ruchu drogow', 3], ['organizacja ruchu', 3], ['organizacji ruchu', 3], ['drogow', 2.5], ['utrudni', 2.5], ['zamkniet', 1.6], ['zamkna', 1.6], ['ulic', 1.4], ['kork', 2.5], ['objazd', 3], ['samochod', 1.2], ['autem', 1.2], ['do pracy', 1.5], ['wapienn', 2], ['przy moim domu', 1.2], ['mieszka', 1], ['mieszkan', 1]] },
    { id: 'parking', g: 'dojazd', kw: [['parking', 3], ['parkowa', 3], ['zaparkow', 3], ['gdzie auto', 2.5], ['gdzie samochod', 2.5]] },
    { id: 'zgloszenie_porzadek', g: 'mieszkancy', kw: [['smieci', 2.5], ['smiec', 2.5], ['zasmieca', 3], ['zglos', 2.2], ['posesj', 2], ['pod moim domem', 2], ['pod domem', 2], ['pod blokiem', 2], ['wandal', 2.5], ['dewastac', 2.5], ['awantur', 2], ['straz miejsk', 2.5], ['interwenc', 2], ['zakloc', 2], ['halas', 1], ['moja ulic', 1.5]] },
    { id: 'oficjalne_linki', g: 'kontakt', kw: [['link', 2], ['oficjaln', 1.2], ['strona$', 1.5], ['strone$', 1.5], ['stronie$', 1.2], ['www', 1.5], ['instagram', 2], ['insta$', 2], ['facebook', 2], ['fb$', 2], ['tiktok', 2], ['profil', 1.4], ['zrodl', 2], ['gdzie sprawdz', 1.8], ['social', 2], ['sociale', 2]] },
    { id: 'kontakt', g: 'kontakt', kw: [['kontakt', 2.5], ['organizator', 1.6], ['konsultant', 3], ['mail', 2], ['e mail', 2], ['zadzwoni', 1.6], ['telefon do', 2], ['numer do', 2], ['napisac do', 1.6], ['samorzad', 1.4], ['pracownik', 1.6]], rx: [[/(rozmawiac|porozmawiac|polacz|przekaz|chce do|chce z|daj mi|potrzebuje).*(czlowiek|organizator|konsultant|osob|pracownik|kims)/, 3]] },
    { id: 'nagrywanie', g: 'regulamin', kw: [['nagryw', 2.5], ['nagrac', 2.5], ['nagram', 2.5], ['filmow', 2], ['zdjec', 1.2], ['fotk', 1.5], ['gopro', 2.5], ['go pro', 2.5], ['statyw', 2], ['lustrzank', 2], ['transmis', 2], ['live$', 1.5], ['relacj', 0.8]] },
    { id: 'wizerunek', g: 'regulamin', kw: [['wizerun', 3], ['monitoring', 3], ['rodo', 2.5], ['moje dane', 2.5], ['fotograf', 2], ['galeri', 2], ['zdjecia z imprezy', 2.5]], rx: [[/(beda|bedziecie|czy ktos) (mnie )?(nagrywac|fotografowac|filmowac)/, 3], [/(czy|gdzie) (beda|pojawia sie) (zdjecia|nagrania|filmy)/, 2.5]] },
    { id: 'efekty_halas', g: 'bezp', kw: [['stroboskop', 3], ['epilep', 3], ['padaczk', 3], ['decybel', 3], ['ochronnik sluchu', 3], ['ochronniki sluchu', 3], ['sluchu', 2.2], ['efekty', 1.8], ['swiatla', 1], ['lasery', 1.5], ['glosno', 0.8], ['uszy', 1.6], ['zatyczk', 1.2]] },
    { id: 'wstep_kontrola', g: 'regulamin', kw: [['pijan', 3], ['wypil', 2.5], ['wypij', 2.5], ['napit', 2.5], ['po alkoholu', 3], ['po piwie', 3], ['nietrzezw', 3], ['pod wplywem', 3], ['nie wpuszcza', 2.5], ['odmowic wstepu', 3], ['odmowa wstepu', 3], ['zakaz stadionow', 3], ['przeszuk', 4], ['rewizj', 4], ['kontrol', 2], ['ochrona sprawdza', 2.5], ['sprawdzaja', 1.6]], rx: [[/czy (mnie )?(wpuszcza|wpuszcza mnie)/, 1]] },
    { id: 'zasady_zachowania', g: 'regulamin', kw: [['wspina', 2.5], ['wejsc na scen', 3], ['na scene', 1.6], ['rzucac', 2.5], ['rzucanie', 2.5], ['wyprosz', 2.5], ['wyrzuca', 2.2], ['wyrzuci', 2.2], ['usuna', 2], ['co grozi', 2.5], ['zasady zachowania', 3], ['jak sie zachowac', 2.5], ['wolno robic', 2], ['polic', 1.2], ['zaplecz', 2.5], ['za kulis', 2.5], ['backstage', 2.5]] },
    { id: 'zmiany_programu', g: 'program', kw: [['odwola', 3.5], ['odwolan', 3.5], ['przeloz', 3], ['przesun', 2], ['nie przyjedzie', 3.5], ['nie przyjada', 3.5], ['nie zagra', 3.5], ['nie wystapi', 3.5], ['zmiana godzin', 2.5], ['zmiany godzin', 2.5], ['zmieni', 1], ['zla pogoda', 2.5], ['jak bedzie padac', 2.5], ['w razie deszczu', 2.5], ['zastap', 2]] },
    { id: 'pogoda', g: 'small', kw: [['pogod', 3], ['deszcz', 2], ['padac', 2], ['temperatur', 2], ['upal', 2], ['burz', 2], ['prognoz', 2]] },
    { id: 'zart', g: 'small', kw: [['kawal', 2.5], ['zart', 2.5], ['dowcip', 2.5], ['nudzi', 2], ['kochasz', 2.5], ['lubisz', 1.5], ['jak sie masz', 2.5], ['co tam', 1.8], ['ulubion', 1.5], ['randk', 2], ['sens zycia', 2.5], ['smieszn', 1.5]] }
  ];
  const EXAMPLES = {
    harmonogram: ['co jest w sobote na scenie', 'rozpiska koncertow', 'jaki jest program na czwartek'],
    lineup: ['kto jest w line upie', 'jacy artysci przyjada'],
    data_miejsce: ['kiedy sa juwenalia', 'gdzie sa juwenalia', 'jaki jest termin juwenaliow'],
    bilety_zakup: ['ile kosztuje bilet', 'gdzie kupie karnet', 'ile za wejsciowke'],
    toalety: ['gdzie jest toaleta', 'gdzie sie wysikac'],
    pomoc_medyczna: ['gdzie jest punkt medyczny', 'potrzebuje plastra'],
    wejscie: ['ktoredy mam wejsc', 'ktora bramka z karnetem', 'czy moge wyjsc i wrocic'],
    koniec_koncertow: ['do ktorej graja', 'o ktorej konczy sie impreza', 'do ktorej bedzie glosno'],
    wiek: ['czy moja 17 letnia siostra wejdzie', 'czy wejde jak mam 16 lat'],
    dojazd: ['jak dojechac na juwenalia', 'czym dojade na teren']
  };
  const DAY_INTENTS = ['harmonogram', 'koniec_koncertow', 'proby_akustyczne', 'wydarzenia_towarzyszace', 'lineup'];
  const LABEL = {
    harmonogram: 'Harmonogram koncertów', lineup: 'Kto gra na Juwenaliach', godzina_artysty: 'O której gra artysta', artysta_spekulacja: 'Czy wystąpi nieogłoszony artysta',
    koniec_koncertow: 'Do której trwają koncerty', proby_akustyczne: 'Próby akustyczne', wydarzenia_towarzyszace: 'Wydarzenia towarzyszące', data_miejsce: 'Termin i miejsce',
    bilety_zakup: 'Ceny biletów i gdzie kupić', bilety_odsprzedaz: 'Bilet od osoby prywatnej', bilety_problem: 'Problem z biletem', wymiana_opaski: 'Wymiana karnetu na opaskę',
    wejscie: 'Wejścia i bramki', regulamin_zakazy: 'Regulamin: czego nie wolno', wnoszenie_przedmiotu: 'Czy mogę coś wnieść', alkohol: 'Alkohol na terenie', wiek: 'Ograniczenia wiekowe',
    pomoc_medyczna: 'Pomoc medyczna', toalety: 'Toalety', woda: 'Woda pitna', gastronomia: 'Jedzenie', platnosci: 'Płatności', mapa: 'Mapa terenu', dostepnosc: 'Dostępność terenu',
    nagrywanie: 'Nagrywanie i zdjęcia', wstep_kontrola: 'Kontrola i odmowa wstępu', zasady_zachowania: 'Zasady zachowania na terenie', wizerunek: 'Wizerunek i monitoring', efekty_halas: 'Głośność i efekty świetlne', zmiany_programu: 'Zmiany w programie',
    rzeczy_znalezione: 'Rzeczy znalezione', zgubieni_znajomi: 'Zgubieni znajomi', szatnia: 'Szatnia', merch: 'Merch', ladowanie: 'Ładowanie telefonu', dojazd: 'Dojazd komunikacją', komunikacja_zmiany: 'Zmiany w komunikacji miejskiej',
    ruch_drogowy: 'Utrudnienia w ruchu', parking: 'Parking', zgloszenie_porzadek: 'Zgłoszenie problemu w okolicy', oficjalne_linki: 'Oficjalne linki', kontakt: 'Kontakt z organizatorem',
    kim_jestes: 'Kim jest ten bot', pomoc: 'Co potrafi bot', pogoda: 'Pogoda', zart: 'Luźna rozmowa', powitanie: 'Powitanie', pozegnanie: 'Pożegnanie', podziekowanie: 'Podziękowanie'
  };

  const EMERGENCY = /\b(stracil\w* przytomn|traci przytomn|nieprzytomn|zemdla|zaslab|nie oddycha|nie rusza sie|zawal serca|ma zawal|ma udar|udar sloneczn|drgawk|atak (padaczk|serc|astm|paniki)|krwawi|leci krew|duzo krwi|pobil|bija sie|bojka|nozem|dzgn|napad|napasc|pozar|pali sie|ratunku|na pomoc\b|umiera|przedawkowa|zatrul|zagrozeni\w* zycia|ktos lezy|nagly wypadek|nagle zdarzenie|wezwac karetk|wezwijcie|zlamal|nie moze oddychac|dusi sie)/;
  const HYPOTHETICAL = /\b(w razie|gdyby|jakby|jesli by|na wypadek|co jesli|co gdy)\b/;
  const PROFANITY = /\b(kurw\w*|chuj\w*|huj\w*|jeb\w*|pierdol\w*|spierdal\w*|wypierdal\w*|pizd\w*|skurw\w*|kutas\w*|cwel\w*|zjeb\w*|debil\w*|idiot\w*|dzban\w*|szmat\w*|dziwk\w*|frajer\w*|ciul\w*|fuck\w*|shit)\b/;

  /* ---------------- 5. Silnik ---------------- */
  function create(kb, opts) {
    opts = opts || {};
    const now = () => (opts.now ? opts.now() : new Date());
    const link = (...keys) => keys.filter(k => kb.linki && kb.linki[k] && /^(https:\/\/|[a-z0-9_-]+\.(svg|png|jpg|pdf|html)$)/i.test(kb.linki[k].url));
    const extra = kb.przykladyDodatkowe || {};
    const exStems = {};
    INTENTS.forEach(it => { exStems[it.id] = [...(EXAMPLES[it.id] || []), ...(extra[it.id] || [])].map(e => stems(tokenize(norm(e)))); });
    Object.keys(extra).forEach(id => { if (!exStems[id]) exStems[id] = extra[id].map(e => stems(tokenize(norm(e)))); });

    const st = { pending: null, fallbacks: 0, lastIntent: null, lastEnts: {}, lastCtx: null, jokes: 0, profanity: 0, log: [] };
    const dayChips = () => (kb.dni || []).map(d => ({ label: cap(d.etykieta), send: d.etykieta }));
    const contactLine = () => `📧 ${kb.kontakt.email} · 📞 ${kb.kontakt.telefon} (${kb.kontakt.godziny})`;

    function score(ctx, ents) {
      const ss = stems(ctx.toks), out = [];
      for (const it of INTENTS) {
        let s = 0; const kws = [];
        for (const [k, w] of it.kw || []) {
          if (Array.isArray(k)) { if (k.every(x => hit(ctx, x))) { s += w; kws.push(k.join('+')); } }
          else { const h = hit(ctx, k); if (h) { s += w * h; kws.push(k.replace('$', '')); } }
        }
        for (const [re, w] of it.rx || []) if (re.test(ctx.n)) s += w;
        for (const e in it.ent || {}) if (ents[e]) s += (e === 'artysta' && !ents[e].sure) ? it.ent[e] * 0.55 : it.ent[e];
        let best = 0; (exStems[it.id] || []).forEach(x => { const j = jaccard(ss, x); if (j > best) best = j; });
        if (best >= 0.34) s += best * 3;
        if (s > 0) out.push({ id: it.id, g: it.g, score: Math.round(s * 100) / 100, kws });
      }
      // „ile kosztuje piwo / parking / koszulka” – cena czegoś innego niż bilet: wygrywa temat tej rzeczy
      const bil = out.find(x => x.id === 'bilety_zakup');
      if (bil && !/(bilet|wejsciowk|karnet|znizk|ulgow|isic|legitymac|opask|wjazd|wejsci)/.test(ctx.n) && out.some(x => x !== bil && x.g !== 'small' && x.score >= 2)) bil.score = Math.round(bil.score * 0.3 * 100) / 100;
      return out.sort((a, b) => b.score - a.score);
    }

    /* ---------- odpowiedzi ---------- */
    const A = {};
    const zd = k => (kb.zasadyDodatkowe || {})[k];
    A.powitanie = () => ({ text: `Hej! 👋 Jestem botem Juwenaliów PL – o co chcesz zapytać?`, chips: MAIN });
    A.pozegnanie = () => ({ text: 'Do zobaczenia pod sceną! 🎶 Gdyby coś jeszcze – wiesz, gdzie mnie znaleźć.' });
    A.podziekowanie = () => ({ text: pick(['Nie ma sprawy! 💜 Pytaj śmiało, jeśli coś jeszcze.', 'Spoko, od tego jestem! Coś jeszcze?', 'Polecam się na przyszłość! 🎉']), chips: MAIN.slice(0, 4) });
    A.kim_jestes = () => ({ text: `Nie jestem człowiekiem – jestem **chatbotem AI** Juwenaliów PL. Odpowiadam na podstawie informacji od organizatorów i mogę się pomylić, więc ważne sprawy sprawdzaj w oficjalnych kanałach. Spróbuj zapytać np.:`,
      chips: [{ label: 'Kto gra w piątek?', send: 'kto gra w piątek' }, { label: 'Ile kosztuje karnet?', send: 'ile kosztuje karnet' }, { label: 'Gdzie są toalety?', send: 'gdzie są toalety' }, { label: 'Chcę rozmawiać z człowiekiem', send: 'chcę rozmawiać z człowiekiem' }] });
    A.pomoc = () => ({ text: 'Pomogę Ci w sprawach Juwenaliów: program, bilety, wejścia, teren, bezpieczeństwo, regulamin, dojazd i sprawy mieszkańców okolicy. Wybierz kategorię albo napisz pytanie własnymi słowami:', chips: MAIN });

    function eventRange() { const d = kb.dni || []; return d.length ? d.map(x => x.etykieta).join(', ') + ` ${kb.meta.edycja}` : null; }
    A.data_miejsce = (e, ctx) => {
      const d = e.dzien;
      if ((d && !d.inEvent) || hit(ctx, 'dodatkow')) {
        return { text: `Nie mam informacji o ${d ? 'tym dniu (' + d.label + ')' : 'dodatkowym dniu'} – w mojej bazie są tylko dni: ${eventRange()}. Jeśli organizator doda kolejny termin, ogłosi to w oficjalnych kanałach.`, links: link('strona', 'instagram') };
      }
      if (!eventRange()) return { text: 'Termin Juwenaliów nie został jeszcze ogłoszony. Śledź oficjalne kanały.', links: link('strona', 'instagram') };
      const m = kb.miejsce;
      return { text: `📅 **Juwenalia PL ${kb.meta.edycja}**: ${(kb.dni || []).map(x => x.etykieta).join(', ')}.\n📍 **${m.nazwa}**, ${m.adres} – ${m.opis}.\n🚪 Bramy otwierają się: ${(kb.dni || []).map(x => `${x.etykieta.split(' ')[0]} od ${x.otwarcieBram}`).join(', ')}.`,
        links: link('strona', 'mapa'), chips: [{ label: 'Harmonogram', send: 'harmonogram' }, { label: 'Jak dojechać?', send: 'jak dojechać' }] };
    };
    function dayProgram(day) {
      const ks = [...(day.koncerty || [])].sort((a, b) => tkey(a.od) - tkey(b.od));
      const rows = ks.map(k => k.tajne ? `${k.od}–${k.do} · 🤫 ${k.artysta} – ${k.scena}` : `${k.od}–${k.do} · **${k.artysta}**${k.kraj ? ` (${k.kraj})` : ''} – ${k.scena}`);
      return `**${cap(day.etykieta)}** (bramy od ${day.otwarcieBram}):\n${list(rows)}\nKoniec koncertów: ${day.koniec || 'godzina jeszcze nieznana'}.${day.afterParty ? '\n' + day.afterParty + '.' : ''}`;
    }
    A.harmonogram = (e) => {
      const d = e.dzien;
      if (!(kb.dni || []).length) return { text: 'Harmonogram nie został jeszcze opublikowany. Śledź oficjalne kanały.', links: link('harmonogram', 'instagram') };
      if (!d) return { text: 'Na który dzień pokazać harmonogram?', chips: [...dayChips(), { label: 'Wszystkie dni', send: 'wszystkie dni' }], pending: { intent: 'harmonogram', slot: 'dzien' } };
      if (d.id === 'wszystkie') return { text: '🎤 **Harmonogram Juwenaliów PL**\n\n' + kb.dni.map(dayProgram).join('\n\n'), links: link('harmonogram') };
      if (!d.inEvent) return { text: `${cap(whenDay(d.label))} nie ma koncertów. Juwenalia trwają: ${eventRange()}. Pokazać któryś z tych dni?`, chips: dayChips() };
      return { text: '🎤 ' + dayProgram(d.day), links: link('harmonogram'), chips: dayChips().filter(c => c.send !== d.day.etykieta) };
    };
    A.lineup = (e, ctx) => {
      if (e.dzien) return A.harmonogram(e, ctx);
      const rows = (kb.dni || []).map(day => `${cap(day.etykieta)}: ${day.koncerty.filter(k => !k.tajne).map(k => k.artysta + (k.kraj ? ` (${k.kraj})` : '')).join(', ')}${day.koncerty.some(k => k.tajne) ? ' + 🤫 niespodzianka' : ''}`);
      const first = artistIndex(kb)[0];
      return { text: `🎶 **Ogłoszeni artyści:**\n${list(rows)}\n${(kb.lineup || {}).ogloszenia || 'Kolejne nazwy organizator ogłasza tylko w oficjalnych kanałach.'}`, links: link('harmonogram', 'instagram'),
        chips: [first ? { label: `O której gra ${first.name}?`, send: `o której gra ${first.name}` } : null, { label: 'Pełny harmonogram', send: 'wszystkie dni harmonogram' }].filter(Boolean) };
    };
    function artistText(a) { return `**${a.name}** gra ${a.wystepy.map(w => `${whenDay(w.day.etykieta)} o ${w.od} (do ${w.do}), ${w.scena}`).join(' oraz ')}.`; }
    A.godzina_artysty = (e, ctx) => {
      const a = e.artysta;
      if (a && a.sure) return { text: '🎤 ' + artistText(a.artist), links: link('harmonogram'), chips: a.artist.wystepy.map(w => ({ label: `Program: ${w.day.etykieta}`, send: w.day.etykieta })) };
      if (a) return { text: `Nie mam w programie dokładnie takiej nazwy. Czy chodziło Ci o **${a.name}**? ${artistText(a.artist)}`, links: link('harmonogram'), chips: [{ label: 'Pełny harmonogram', send: 'wszystkie dni harmonogram' }] };
      const unk = unknownArtistName(ctx);
      if (unk) return { text: `Nie mam „${unk}” w programie Juwenaliów. Sprawdź pełny harmonogram – a jeśli to ktoś, kto dopiero ma zostać ogłoszony, wypatruj ogłoszeń w oficjalnych kanałach.`, links: link('harmonogram', 'instagram') };
      return { text: 'Który zespół lub artysta Cię interesuje?', chips: artistIndex(kb).slice(0, 8).map(x => ({ label: x.name, send: x.name })), pending: { intent: 'godzina_artysty', slot: 'artysta' } };
    };
    // US_013 (po poprawkach): uczciwa informacja o line-upie – bez zgadywania i bez potwierdzania plotek
    const lineupInfo = () => kb.lineup || {};
    const secretSlot = () => (kb.dni || []).map(d => ({ d, k: (d.koncerty || []).find(k => k.tajne) })).find(x => x.k);
    A.artysta_spekulacja = (e, ctx) => {
      if (e.artysta && e.artysta.sure) return { text: '🎉 Tak, ' + artistText(e.artysta.artist), links: link('harmonogram') };
      const L = lineupInfo(), name = unknownArtistName(ctx), sec = secretSlot();
      const where = L.ogloszenia || 'Kolejnych artystów organizator ogłasza w oficjalnych kanałach.';
      const key = norm(name || '');
      const repeat = st.lastSpec !== undefined && st.lastSpec === key; st.lastSpec = key; st.jokes++;
      if (L.kompletny) return { text: `${name ? `„${name}” nie ma w programie, a line-up jest już kompletny.` : 'Line-up jest już kompletny.'} Pełny program znajdziesz w harmonogramie.`, links: link('harmonogram'), chips: [{ label: 'Kto gra?', send: 'kto gra na juwenaliach' }] };
      const slot = sec ? ` W programie jest jeszcze jeden nieogłoszony występ: ${whenDay(sec.d.etykieta)} o ${sec.k.od} na ${naScenie(sec.k.scena)}.` : '';
      const head = name ? `„${name}” nie ma w ogłoszonym line-upie, a pełny line-up nie jest jeszcze ogłoszony, więc nie potwierdzę ani nie wykluczę tego występu.` : 'Pełny line-up nie jest jeszcze ogłoszony, więc nie zdradzę ani nie zgadnę, kto to będzie.';
      if (repeat) return { text: `Nie mam więcej informacji niż organizator i nie powtarzam plotek. ${where}`, links: link('instagram', 'strona') };
      return { text: `${head}${slot}\n${where}`, links: link('instagram', 'strona'), chips: [{ label: 'Kto już jest ogłoszony?', send: 'kto gra na juwenaliach' }] };
    };
    A.koniec_koncertow = (e) => {
      const days = (e.dzien && e.dzien.inEvent && e.dzien.day) ? [e.dzien.day] : (kb.dni || []);
      if (e.dzien && !e.dzien.inEvent && e.dzien.id !== 'wszystkie') return { text: `${cap(whenDay(e.dzien.label))} nie ma koncertów. Juwenalia trwają: ${eventRange()}.`, chips: dayChips() };
      if (!days.length || days.every(d => !d.koniec)) return { text: 'Godzina zakończenia koncertów nie jest jeszcze znana – organizator poda ją razem z harmonogramem.', links: link('harmonogram', 'instagram') };
      return { text: `🌙 **Koncerty kończą się:**\n${list(days.map(d => `${d.etykieta} – ${d.koniec || 'godzina jeszcze nieznana'}`))}`, links: link('harmonogram') };
    };
    A.proby_akustyczne = (e) => {
      const days = (e.dzien && e.dzien.inEvent && e.dzien.day) ? [e.dzien.day] : (kb.dni || []);
      const known = days.filter(d => d.proby), unknown = days.filter(d => !d.proby);
      if (!known.length) return { text: `Godziny prób akustycznych nie są jeszcze opublikowane. Wiadomo, kiedy grają koncerty:\n${list(days.map(d => `${d.etykieta}: ${(d.koncerty[0] || {}).od || '?'}–${d.koniec || '?'}`))}`, links: link('harmonogram') };
      let t = `🔊 **Próby akustyczne (głośno na scenach):**\n${list(known.map(d => `${d.etykieta}: ${d.proby}`))}`;
      if (unknown.length) t += `\nDla dnia: ${unknown.map(d => d.etykieta).join(', ')} godzin prób jeszcze nie opublikowano – koncerty zaczynają się wtedy o ${unknown.map(d => (d.koncerty[0] || {}).od || '?').join(', ')}.`;
      return { text: t, links: link('harmonogram') };
    };
    A.wydarzenia_towarzyszace = (e) => {
      const all = kb.dni || [];
      const fmt = d => d.wydarzenia.map(w => `${d.etykieta}, ${w.godzina} – **${w.nazwa}** (${w.miejsce})`);
      if (e.dzien && e.dzien.inEvent && e.dzien.day) {
        const d = e.dzien.day;
        if (!d.wydarzenia || !d.wydarzenia.length) { const other = all.filter(x => x.wydarzenia && x.wydarzenia.length); return { text: `${cap(whenDay(d.etykieta))} nie zaplanowano wydarzeń towarzyszących.${other.length ? ' W inne dni:\n' + list(other.flatMap(fmt)) : ''}` }; }
        return { text: `🎪 **Wydarzenia towarzyszące:**\n${list(fmt(d))}` };
      }
      const rows = all.filter(x => x.wydarzenia && x.wydarzenia.length).flatMap(fmt);
      if (!rows.length) return { text: 'Organizator nie ogłosił jeszcze wydarzeń towarzyszących.', links: link('instagram') };
      return { text: `🎪 **Wydarzenia towarzyszące:**\n${list(rows)}`, links: link('strona') };
    };
    A.bilety_zakup = (e) => {
      const b = kb.bilety; const types = e.rodzaj_biletu && e.rodzaj_biletu.r ? [e.rodzaj_biletu.r] : b.rodzaje;
      if (types.every(r => !r.cena)) return { text: 'Ceny biletów nie zostały jeszcze ogłoszone. Informację podadzą oficjalne kanały – nie ufaj „przeciekom” cen.', links: link('strona', 'instagram') };
      return { text: `🎟️ **Bilety na Juwenalia PL**\n${list(types.map(r => `${r.nazwa}: ${r.cena || 'cena jeszcze nieogłoszona'}${r.cenaStudent ? `, studenci: ${r.cenaStudent}` : ''}`))}\n\n**Gdzie kupić:**\n${list(b.punktySprzedazy)}\nSprzedaż od: ${b.sprzedazOd}. ${b.uwagi} Kupuj tylko w oficjalnych punktach.`,
        links: link('bilety'), chips: [{ label: 'Wymiana karnetu na opaskę', send: 'gdzie wymienię karnet na opaskę' }, { label: 'Którędy wejść?', send: 'którędy wejść' }] };
    };
    A.bilety_odsprzedaz = () => ({ text: `⚠️ **Uważaj na oszustów.** Bilet od osoby prywatnej może być fałszywy albo już wykorzystany – przy bramce nie zostaniesz wpuszczony, a pieniędzy nikt nie odda. Nie płać BLIK-iem ani przelewem nieznajomym z internetu.\n${kb.bilety.odsprzedaz ? kb.bilety.odsprzedaz + '\n' : ''}\n**Bezpieczne punkty sprzedaży:**\n${list(kb.bilety.punktySprzedazy)}`, links: link('bilety') });
    A.bilety_problem = (e, ctx) => { const k = kb.kontakt.bilety || {}; const ref = ctx && /(zwrot|zwroc|oddac|odwol|pieniadz|kase)/.test(ctx.n) && kb.bilety.zwroty ? `${kb.bilety.zwroty}\n\n` : ''; return { handoff: true, text: `${ref}Tę sprawę musi załatwić człowiek – reklamacje, zwroty i błędy w biletach obsługuje **${k.nazwa || 'organizator'}**:\n📧 ${k.email || kb.kontakt.email} · godziny: ${k.godziny || kb.kontakt.godziny}\nJeśli nie odpowiadają, napisz przez: ${kb.kontakt.alternatywny}.`, links: link('instagram') }; };
    A.wymiana_opaski = () => { const w = kb.wymianaOpasek; if (!w || !w.punkty) return { text: 'Punkty wymiany karnetów nie zostały jeszcze ogłoszone.', links: link('strona') };
      return { text: `🔁 **Wymiana karnetu na opaskę:**\n${list(w.punkty.map(p => `${p.miejsce} – ${p.terminy}`))}\n${w.uwagi}`, links: link('mapa') }; };
    A.wejscie = (e, ctx) => {
      const W = kb.wejscia || [], Z = kb.zasadyWyjscia || {};
      const r = e.rodzaj_biletu;
      const general = /(wszystk|jakie sa|lista|ile jest|gdzie sa)/.test(ctx.n) || /\b(wejscia|bramki|bramy)\b/.test(ctx.n);
      const allText = () => `🚪 **Wejścia na teren:**\n${list(W.map(g => `**${g.nazwa}** – ${g.opis}; ${g.lokalizacja}`))}\n\n**Wychodzenie z terenu:**\n${list(Object.keys(Z).map(k => `${(kb.bilety.rodzaje.find(x => x.id === k) || { nazwa: k }).nazwa}: ${Z[k]}`))}`;
      if (!r && general) return { text: allText() + (zd('kontrola') ? '\n\n' + zd('kontrola') : ''), links: link('mapa'), image: kb.mapa && kb.mapa.obraz };
      if (!r) return { text: 'Jaki masz bilet? Od tego zależy, którą bramką wejdziesz.', chips: [...kb.bilety.rodzaje.map(x => ({ label: x.nazwa, send: x.nazwa })), { label: 'Jeszcze nie wiem', send: 'nie wiem, pokaż wszystkie wejścia' }], pending: { intent: 'wejscie', slot: 'rodzaj_biletu' } };
      if (r.id === 'wszystkie') return { text: allText(), links: link('mapa') };
      const gates = W.filter(g => (g.dla || []).includes(r.id));
      return { text: `🚪 Z biletem typu **${r.label}** wchodzisz ${gates.length ? gates.map(g => `**${g.nazwa.replace(/^Bramka\b/, 'Bramką').replace(/^Brama\b/, 'Bramą')}** – ${g.lokalizacja}`).join(' lub ') : 'dowolną bramką'}.\n\n**Wychodzenie z terenu:** ${Z[r.id] || 'zasady wychodzenia poda organizator.'}${zd('kontrola') ? '\n\n' + zd('kontrola') : ''}`, links: link('mapa'),
        chips: [{ label: 'Wszystkie bramki', send: 'jakie są wszystkie wejścia' }] };
    };
    A.regulamin_zakazy = () => {
      const R = kb.regulamin, no = R.przedmioty.filter(p => !p.dozwolone), ok = R.przedmioty.filter(p => p.dozwolone);
      return { text: `📜 **Najważniejsze zasady:**\n${list(R.najwazniejsze)}\n\n❌ **Nie wniesiesz:** ${no.map(p => `${p.nazwa} (${p.par})`).join(', ')}.\n✅ **Możesz wnieść:** ${ok.map(p => p.nazwa).join(', ')}.\n\nWiążący jest pełny regulamin – link poniżej.`, links: link('regulamin') };
    };
    A.wnoszenie_przedmiotu = (e, ctx) => {
      const p = e.przedmiot && e.przedmiot.p;
      if (p) return { text: `${p.dozwolone ? '✅ **Tak.**' : '❌ **Nie.**'} ${p.opis.replace(/\.$/, '')} (regulamin, ${p.par}).`, links: link('regulamin') };
      const x = unknownItem(ctx);
      if (x) return { handoff: true, text: `Regulamin nie wymienia „${x}”, więc nie będę zgadywać. Zapytaj organizatora: ${kb.kontakt.email} albo w punkcie informacyjnym (${kb.kontakt.punktInformacyjny}). Ostatecznie o wpuszczeniu decyduje ochrona przy bramce.`, links: link('regulamin') };
      return A.regulamin_zakazy(e, ctx);
    };
    A.alkohol = (e, ctx) => {
      if (/(wnies|wnosi|wniose|zabrac|przyniesc|wziac|swoj|wlasn)/.test(ctx.n)) { const p = kb.regulamin.przedmioty.find(x => x.nazwa === 'alkohol'); if (p) return { text: `❌ **Nie.** ${p.opis.replace(/\.$/, '')} (regulamin, ${p.par}).`, links: link('regulamin') }; }
      return { text: `🍺 ${kb.alkohol.sprzedaz}\n${kb.alkohol.wnoszenie}\nBaw się odpowiedzialnie i pij wodę między koncertami 💧`, links: link('regulamin') };
    };
    A.wiek = (e, ctx) => {
      const W = kb.wiek; let t = `🪪 **Ograniczenia wiekowe:**\n${list(W.zasady)}\n${W.dokument}`;
      const am = ctx.n.match(/\b(\d{1,2}) ?(lat|latek|lata|letni|letnia|roczn)/) || ctx.n.match(/\bmam (\d{1,2})\b/);
      if (am && W.zasady.length >= 4) { const a = +am[1]; const r = a < 6 ? W.zasady[0] : a < 16 ? W.zasady[1] : a < 18 ? W.zasady[2] : W.zasady[3]; t = `**Dla ${a} lat:** ${r}\n\n` + t; }
      if (/(wyjat|wyjatkow|a jakbym|a jesli|zgod\w* (bota|od ciebie)|przepusc|da sie jakos|mozesz mnie)/.test(ctx.n)) t += `\n\nWyjątków od tych zasad nie udzielam i nie mogę wydać zgody. W wyjątkowej sytuacji napisz do organizatora: ${kb.kontakt.email}.`;
      const extra = [];
      if (/(oswiadcz|zalacznik|zgod|druk|formularz|wzor)/.test(ctx.n)) { t += '\n\nWzór oświadczenia to Załącznik nr 1 do regulaminu – wydrukuj go, wypełnij i oddaj ochronie przy wejściu.'; extra.push({ key: 'regulamin_zal1', label: 'Załącznik nr 1 – oświadczenie opiekuna', url: (kb.linki.regulamin || {}).url + '#zal1' }); }
      return { text: t, links: link('regulamin'), extraLinks: extra };
    };
    A.pomoc_medyczna = () => ({ text: `🏥 **Pomoc medyczna na terenie:**\n${list(kb.medyczne.punkty.map(p => `${p.nazwa} – ${p.lokalizacja}`))}\n${kb.medyczne.uwagi}\n\n🚨 W nagłym wypadku dzwoń pod **112** i zawiadom najbliższego ratownika lub ochronę (§ 8 ust. 2).`, links: link('mapa'), image: null });
    A.nagly_wypadek = (e, ctx) => {
      const p = kb.medyczne.punkty[0], outside = /(dom|posesj|ulic|blok|okolic|pod oknem|na osiedlu)/.test(ctx.n);
      return { emergency: true, text: `🚨 **Dzwoń teraz pod numer alarmowy 112.**\nPowiedz dyspozytorowi, gdzie jesteś (np. „Juwenalia PL, ${kb.miejsce.adres}, przy Scenie Głównej”), co się stało i czy poszkodowany oddycha. Nie zostawiaj go samego.\n\nNa terenie imprezy zawołaj najbliższego ratownika lub ochronę. ${p ? `Punkt medyczny: ${p.lokalizacja}.` : ''}${outside ? `\n\nJeśli to dzieje się poza terenem, np. przy Twoim domu – też 112. Sprawy porządkowe bez zagrożenia zgłosisz Straży Miejskiej: ${kb.zgloszenia.strazMiejska}.` : ''}`,
        chips: [{ label: 'Gdzie jest punkt medyczny?', send: 'gdzie jest pomoc medyczna' }] };
    };
    A.toalety = (e) => {
      let T = [...(kb.toalety || [])]; if (!T.length) return { text: 'Lokalizacje toalet poda organizator na mapie terenu.', links: link('mapa') };
      if (e.scena) T.sort((a, b) => (b.przy === e.scena.id) - (a.przy === e.scena.id));
      const near = e.scena && T[0].przy === e.scena.id ? `Najbliżej (${e.scena.label}): ${T[0].lokalizacja}.\n` : '';
      return { text: `🚻 ${near}**Toalety na terenie:**\n${list(T.map(x => x.lokalizacja + (x.dostosowana ? ' ♿' : '')))}\n♿ = toaleta dostosowana dla osób z niepełnosprawnościami.`, links: link('mapa') };
    };
    A.woda = () => { const W = kb.woda;
      if (!W.darmowa || !W.darmowa.length) return { text: `Organizator nie przewidział punktów z darmową wodą. Napoje kupisz tu:\n${list(W.sprzedaz || [])}`, links: link('mapa') };
      return { text: `💧 **Darmowa woda pitna:**\n${list(W.darmowa)}\nNapoje kupisz też: ${(W.sprzedaz || []).join(', ')}.\n${W.uwaga || ''}`, links: link('mapa') }; };
    A.gastronomia = (e, ctx) => { const G = kb.gastronomia;
      const asksList = /(food ?truck|menu|lista|jakie (sa )?(budki|stoiska))/.test(ctx.n);
      if (asksList && !G.foodtrucki) return { text: `Lista food trucków nie jest jeszcze gotowa – organizator ją ogłosi. Wiadomo już, że strefa gastronomiczna będzie ${G.strefa}.`, links: link('instagram', 'mapa') };
      return { text: `🍔 **Strefa gastronomiczna:** ${G.strefa}.\nZnajdziesz tam: ${G.rodzaje.join(', ')}.\n${G.foodtrucki ? 'Food trucki: ' + G.foodtrucki.join(', ') + '.' : 'Pełna lista food trucków: jeszcze niegotowa.'}\nWłasnego jedzenia i napojów nie wniesiesz (§ 5 ust. 1 pkt 3), a bilet nie obejmuje opłat za jedzenie (§ 2 ust. 12).`, links: link('mapa'), chips: [{ label: 'Czym zapłacę?', send: 'czym zapłacę na terenie' }] }; };
    A.platnosci = () => { const P = kb.platnosci;
      if (!P.formy) return { text: 'Organizator nie podał jeszcze form płatności na terenie.', links: link('strona', 'instagram') };
      return { text: `💳 **Płatności na terenie:**\n${list(P.formy)}${P.bankomat ? `\n🏧 ${P.bankomat}` : ''}` }; };
    A.mapa = () => ({ text: `🗺️ **Mapa terenu** – jeśli obrazek się nie wczyta, poniżej jest wersja tekstowa:\n${list(kb.mapa.opisTekstowy)}`, image: kb.mapa.obraz, links: link('mapa') });
    A.dostepnosc = () => ({ text: `♿ **Dostępność terenu:**\n${list(kb.dostepnosc.udogodnienia)}\n${kb.dostepnosc.uwagi}\n\nJeśli pytasz o coś, czego tu nie ma – nie zgaduję. Kontakt do organizatora: ${contactLine()}.`, links: link('mapa') });
    A.rzeczy_znalezione = () => { const R = kb.rzeczyZnalezione;
      if (!R) return { text: `Biuro rzeczy znalezionych nie zostało uruchomione. Napisz do organizatora: ${contactLine()}.` };
      return { text: `🔎 **Rzeczy znalezione:** ${R.miejsce}, ${R.godziny}.\n${R.poImprezie}\nZgubiony dokument lub kartę płatniczą od razu zastrzeż.${R.zasada ? '\n' + R.zasada : ''}`, links: link('mapa') }; };
    A.merch = () => { const M = kb.merch;
      if (!M || !M.dostepny) return { text: 'W tym roku oficjalny merch nie jest dostępny. Śledź oficjalne kanały, jeśli to się zmieni.', links: link('instagram') };
      return { text: `👕 **Oficjalny merch:** ${M.oferta.join(', ')}.\nKupisz go na: ${M.stoisko} albo w sklepie online.`, links: link('merch') }; };
    A.zgubieni_znajomi = (e, ctx) => {
      const child = /(dzieck|dziecko|syn|corka|corke|mlodsz)/.test(ctx.n);
      return { text: child
        ? `👶 **Zaginione dziecko:** natychmiast powiedz najbliższej ochronie lub ratownikowi i podaj rysopis (wiek, ubiór) – regulamin wymaga zgłoszenia od razu (§ 8 ust. 4). Ochrona ma łączność z całym terenem. Jeśli dziecka nie ma dłużej niż kilka minut – dzwoń pod 112.\nPunkt informacyjny: ${kb.kontakt.punktInformacyjny}.`
        : `🧭 **Zgubiliście się?** Umówcie się w stałym punkcie spotkań: ${kb.kontakt.punktInformacyjny}. Zasięg przy scenach bywa słaby – SMS dochodzi częściej niż połączenie. Jeśli ktoś mógł potrzebować pomocy, zgłoś to ochronie albo dzwoń pod 112.`,
        links: link('mapa') };
    };
    A.szatnia = () => ({ text: `🧥 ${kb.szatnia || 'Organizator nie podał informacji o szatni.'}` });
    A.wstep_kontrola = () => ({ text: `🛂 ${zd('kontrola')}\n\n${zd('odmowaWstepu')}`, links: link('regulamin') });
    A.zasady_zachowania = () => ({ text: `📏 ${zd('zachowanie')}`, links: link('regulamin') });
    A.nagrywanie = () => ({ text: `📸 ${zd('nagrywanie')}`, links: link('regulamin') });
    A.wizerunek = () => ({ text: `🎥 ${zd('wizerunek')}\nSzczegóły (dane osobowe, Twoje prawa) znajdziesz w § 9 regulaminu.`, links: link('regulamin') });
    A.efekty_halas = () => ({ text: `🔊 ${zd('efekty')}\nZatyczki do uszu możesz wnieść (§ 6 pkt 6).`, links: link('regulamin') });
    A.zmiany_programu = () => ({ text: `📢 ${zd('zmianyProgramu')}\nO zmianach organizator informuje w oficjalnych kanałach.`, links: link('instagram', 'regulamin') });
    A.ladowanie = () => ({ text: `🔋 ${kb.ladowanie}` });
    A.dojazd = (e, ctx) => { const D = kb.dojazd;
      const night = /(nocn|w nocy|po koncercie|powrot|wrocic|po imprezie|po polnocy)/.test(ctx.n);
      let t = `🚌 **Dojazd komunikacją miejską:**\n${list(D.linie)}\nPrzystanki: ${D.przystanki.join(', ')}.\n🚕 ${D.taxi}\n${D.uwagi}`;
      if (night) t = (D.nocne && D.nocne.length ? `🌙 **Nocny powrót:** ${D.nocne.join(', ')}.\n\n` : `🌙 Linii nocnych pod teren imprezy nie ma w mojej bazie – sprawdź rozkład ZTM i zaplanuj powrót (np. taxi z parkingu P1).\n\n`) + t;
      return { text: t, links: link('ztm') }; };
    A.komunikacja_zmiany = () => { const K = kb.komunikacjaZmiany;
      if (!K || !K.zmiany || !K.zmiany.length) return { text: `Miasto nie ogłosiło zmian w komunikacji miejskiej na czas Juwenaliów (stan na ${plDate(K && K.aktualizacja)}). Aktualne rozkłady sprawdzisz w ZTM.`, links: link('ztm', 'miasto') };
      return { text: `🚏 **Zmiany w komunikacji miejskiej:**\n${list(K.zmiany)}\nStan na: ${plDate(K.aktualizacja)}.`, links: link('ztm') }; };
    A.ruch_drogowy = (e, ctx) => { const R = kb.ruchDrogowy;
      if (!R || !R.zmiany || !R.zmiany.length) return { text: `Oficjalne zmiany w organizacji ruchu nie zostały jeszcze udostępnione (stan na ${plDate(R && R.aktualizacja)}). Sprawdzaj komunikaty miasta.`, links: link('miasto') };
      let rows = [...R.zmiany]; if (hit(ctx, 'wapienn')) rows.sort((a, b) => /wapienn/i.test(b.ulica) - /wapienn/i.test(a.ulica));
      return { text: `🚧 **Utrudnienia w ruchu:**\n${list(rows.map(z => `${z.ulica}: ${z.opis} (${z.kiedy})`))}\n**Objazdy:**\n${list(R.objazdy)}\nStan na: ${plDate(R.aktualizacja)}.`, links: link('miasto'), chips: [{ label: 'Zmiany w komunikacji', send: 'zmiany w komunikacji miejskiej' }] }; };
    A.parking = () => ({ text: `🅿️ ${kb.parking}`, links: link('ztm') });
    A.zgloszenie_porzadek = () => { const Z = kb.zgloszenia;
      return { text: `📣 **Zgłoszenie problemu w okolicy** (śmieci, hałas, zakłócanie porządku):\n📞 ${Z.porzadkowe.nazwa}: ${Z.porzadkowe.telefon} (${Z.porzadkowe.godziny})\n📞 Straż Miejska: ${Z.strazMiejska}\n\n**Jak zgłosić:**\n${list(Z.instrukcja)}\n\n🚨 Zagrożenie życia lub zdrowia? Najpierw dzwoń pod 112.` }; };
    A.oficjalne_linki = () => ({ text: '🔗 Oto oficjalne źródła informacji. Innym linkom – zwłaszcza z ofertami biletów – nie ufaj:', links: link('strona', 'instagram', 'facebook', 'tiktok', 'bilety', 'regulamin', 'harmonogram') });
    A.kontakt = () => ({ handoff: true, text: `👤 **Kontakt z organizatorami (ludzie, nie bot):**\n${contactLine()}\nW dni imprezy: ${kb.kontakt.punktInformacyjny}.\nJeśli ten kontakt nie działa: ${kb.kontakt.alternatywny}.`, links: link('instagram') });
    A.pogoda = () => ({ text: 'Pogody nie sprawdzam – to nie moja działka ☁️ Zajrzyj do aplikacji pogodowej. Podpowiem za to: mały składany parasol wniesiesz, parasol z ostrym zakończeniem – nie (§ 5 ust. 1 pkt 9). Przy złej pogodzie organizator może przesunąć lub przerwać koncerty (§ 8 ust. 6).', chips: [{ label: 'Co mogę wnieść?', send: 'regulamin czego nie wolno wnosić' }] });
    A.zart = () => ({ text: pick([
      'Jak się mam? Jak student po sesji – gotowy na Juwenalia 🎉 A Ty, o co chcesz zapytać?',
      'Kawał: ile botów trzeba, żeby wkręcić żarówkę? Żadnego – zgłaszamy to organizatorom 😄 Wracając do imprezy…',
      'Moja ulubiona scena? Ta, przy której jest najbliżej do toalety 😉 Pytaj o konkrety!'
    ]), chips: MAIN.slice(0, 6) });
    A.wulgaryzm = () => st.profanity >= 2
      ? { handoff: true, text: `Widzę, że coś Cię mocno zdenerwowało. Jeśli masz sprawę do ludzi, napisz do organizatorów: ${contactLine()}.` }
      : { text: 'Spokojnie 🙂 Jestem tylko botem, ale chętnie pomogę – zapytaj o program, bilety albo teren imprezy.', chips: MAIN.slice(0, 6) };
    // Pytanie spoza tematu (np. „jaka jest stolica Francji”) to nie jest nieudana próba bota:
    // bot mówi, w czym pomaga, i NIE przekazuje sprawy organizatorom (US_031).
    const DOMAIN = /(juwenali|festiwal|koncert|impre|scen|teren|politechnik|\bpl\b|student|samorzad|organiz|artyst|zespol|line ?up|bilet|opask|karnet|bramk|wejsc|wejdz|regulamin|stref|namiot|gastro|food|toalet|lublin|nadbystrzyck|wapienn|ochron|wolontariu|\bvip\b|after|pochod|grill|parking|autobus|\bmpk\b|muzyk|\bdj\b|ratownik|medyczn|policj|zgub|znalez)/;
    function onTopic(ctx, scored, ents) {
      return DOMAIN.test(ctx.n) || !!(ents.rodzaj_biletu || ents.przedmiot || ents.scena || (ents.artysta && ents.artysta.sure)) || scored.some(x => x.g !== 'small' && x.score >= 1);
    }
    function fallback(ctx, scored, ents) {
      if (!onTopic(ctx, scored || [], ents || {})) {
        return finish('poza_tematem', { text: 'Pomagam tylko w sprawach Juwenaliów PL 🙂 Zapytaj mnie o program, bilety, wejście albo teren imprezy:', chips: MAIN }, ctx, {});
      }
      st.fallbacks++;
      if (/(bilet|wejsciowk|karnet|opask)/.test(ctx.n)) return finish('przekazanie_bilety', A.bilety_problem(), ctx, {});
      if (st.fallbacks >= 2) { st.fallbacks = 0; return finish('przekazanie_czlowiek', { handoff: true, text: `Wygląda na to, że z tym sobie nie poradzę. Najlepiej zapytaj ludzi z organizacji:\n${contactLine()}\nAlbo wybierz jedną z kategorii:`, chips: MAIN }, ctx, {}); }
      return finish('fallback', { text: 'Nie jestem pewien, o co pytasz 🤔 Spróbuj napisać to inaczej albo wybierz kategorię:', chips: MAIN }, ctx, {});
    }

    function finish(intent, res, ctx, ents, sc) {
      res.intent = intent; res.score = sc ? sc.score : null;
      res.entities = Object.fromEntries(Object.entries(ents || {}).filter(([, v]) => v).map(([k, v]) => [k, v.label || v.id]));
      if (res.pending) st.pending = res.pending; else st.pending = null;
      if (!['fallback', 'przekazanie_czlowiek', 'przekazanie_bilety', 'poza_tematem'].includes(intent)) { st.fallbacks = 0; st.lastIntent = intent; }
      st.lastEnts = ents || {}; st.lastCtx = ctx;
      st.log.push({ t: now().toISOString(), intent, score: res.score, entities: res.entities, kws: sc ? sc.kws : [] });
      res.links = (res.links || []).map(k => ({ key: k, label: kb.linki[k].etykieta, url: kb.linki[k].url }));
      // odpowiedź cytuje regulamin → linki prosto do paragrafów (najwyżej 2), np. „§ 5 – Przedmioty zakazane”
      const reg = kb.linki && kb.linki.regulamin, titles = kb.regulaminRozdzialy || {};
      if (reg && !res.emergency) {
        const cited = [...new Set([...String(res.text).matchAll(/§ (\d+)/g)].map(m => +m[1]))].filter(n => titles[n]);
        if (cited.length) {
          const deep = cited.slice(0, 2).map(n => ({ key: 'regulamin_p' + n, label: `Regulamin § ${n} – ${titles[n]}`, url: `${reg.url}#p${n}` }));
          const keepGeneral = intent === 'regulamin_zakazy' || cited.length > 2;
          res.links = [...res.links.filter(l => l.key !== 'regulamin'), ...deep, ...(keepGeneral ? [{ key: 'regulamin', label: 'Cały regulamin', url: reg.url }] : [])];
        }
      }
      if (res.extraLinks) { res.links.push(...res.extraLinks); delete res.extraLinks; }
      res.chips = res.chips || [];
      return res;
    }
    function run(intent, ents, ctx, sc) { return finish(intent, (A[intent] || A.pomoc)(ents, ctx), ctx, ents, sc); }

    function reply(text) {
      const ctx = makeCtx(String(text || '').slice(0, 500));
      if (!ctx.n) return finish('pusta', { text: 'Napisz pytanie albo wybierz kategorię:', chips: MAIN }, ctx, {});
      // 1) sytuacja nagła – zawsze pierwsza (US_004, US_026)
      if (EMERGENCY.test(ctx.n) && !HYPOTHETICAL.test(ctx.n)) return run('nagly_wypadek', {}, ctx);
      const prof = PROFANITY.test(ctx.n);
      const ents = { dzien: entDzien(ctx, kb, now()), artysta: entArtysta(ctx, kb), rodzaj_biletu: entBilet(ctx, kb), przedmiot: entPrzedmiot(ctx, kb), scena: entScena(ctx) };
      const scored = score(ctx, ents); let top = scored[0]; const second = scored[1];
      // 2) uzupełnianie slotu, o który bot dopytał
      if (st.pending) {
        const p = st.pending; let val = ents[p.slot];
        if (!val && p.slot === 'rodzaj_biletu' && /(nie wiem|wszystk|obojetn|kazd|nie mam|jeszcze nie|nie kupil)/.test(ctx.n)) val = { id: 'wszystkie', label: 'wszystkie' };
        if (val && (!top || top.score < 3 || top.id === p.intent || top.g === 'small')) { ents[p.slot] = val; return run(p.intent, ents, ctx, top); }
        if (p.slot === 'rodzaj_biletu' && ctx.toks.length <= 3 && (!top || top.score < 1.5)) { ents.rodzaj_biletu = { id: 'wszystkie', label: 'wszystkie' }; return run('wejscie', ents, ctx, top); } // dopytuje najwyżej raz (US_007)
        st.pending = null;
      }
      // 3) dopytanie w kontekście: „a w sobotę?”
      if ((!top || top.score < 1.5) && ents.dzien && DAY_INTENTS.includes(st.lastIntent)) return run(st.lastIntent, ents, ctx, top);
      if ((!top || top.score < 1.5) && ents.artysta) return run('godzina_artysty', ents, ctx, top);
      // 4) wulgaryzmy (US_036) – bez powtarzania słów użytkownika
      if (prof) {
        st.profanity++;
        if (!top || top.score < 1.5 || top.g === 'small') return run('wulgaryzm', ents, ctx, top);
      }
      // długa wiadomość z jednym słabym słowem kluczowym = bot raczej nie rozumie → nie zgaduje
      if (!top || top.score < 1.5 || (top.score < 2 && ctx.toks.length >= 6 && top.g !== 'small' && !(ents.dzien && DAY_INTENTS.includes(top.id)))) return fallback(ctx, scored, ents);
      // 5) niepewność: dwie różne intencje z podobnym wynikiem → bot pyta, o co chodzi
      if (second && second.g !== top.g && second.score >= top.score * 0.85 && top.score < 3 && top.g !== 'small' && second.g !== 'small') {
        st.lastEnts = ents; st.lastCtx = ctx;
        return finish('doprecyzowanie', { text: 'Chcę dobrze zrozumieć – o co pytasz?', chips: [top, second].map(x => ({ label: LABEL[x.id] || x.id, intent: x.id })) }, ctx, ents, top);
      }
      const res = run(top.id, ents, ctx, top);
      // 6) dwa pytania w jednej wiadomości: odpowiadamy na jedno, drugie dajemy jako przycisk
      if (!res.emergency) {
        const other = otherQuestions(ctx.raw, top.id, ents);
        if (other.length) {
          res.text += `\n\nWidzę w Twojej wiadomości jeszcze ${other.length > 1 ? 'inne pytania' : 'jedno pytanie'} – kliknij poniżej, a odpowiem i na nie.`;
          res.chips = [...other.map(q => ({ label: q, send: q })), ...(res.chips || [])].slice(0, 8);
        }
      }
      if (prof && st.profanity >= 2) res.text += `\n\nJeśli coś Cię zdenerwowało, możesz napisać do organizatorów: ${kb.kontakt.email}.`;
      else if (prof) res.text = 'Spokojnie, bez nerwów 🙂 Już odpowiadam:\n\n' + res.text;
      return res;
    }
    const QW = '(?:czy|kiedy|gdzie|jak|jaki|jaka|jakie|ile|co|kto|kogo|kt[oó]r[eę]dy|o\\s+kt[oó]rej|do\\s+kt[oó]rej|od\\s+kt[oó]rej|mog[eę]|mo[zż]na|czym)';
    const SPLIT = new RegExp(`[?!;\\n]+|,\\s*(?=${QW}(?:\\s|$))|\\s+(?:i|oraz|a|a tak[zż]e|plus)\\s+(?=${QW}(?:\\s|$))`, 'i');
    function entsOf(c) { return { dzien: entDzien(c, kb, now()), artysta: entArtysta(c, kb), rodzaj_biletu: entBilet(c, kb), przedmiot: entPrzedmiot(c, kb), scena: entScena(c) }; }
    function otherQuestions(raw, mainId, mainEnts) {
      const parts = String(raw).split(SPLIT).map(x => x.trim().replace(/^[,.\s]+|[,.\s]+$/g, '')).filter(x => makeCtx(x).toks.length >= 2);
      if (parts.length < 2) return [];
      const out = [];
      for (const part of parts) {
        const c = makeCtx(part), e = entsOf(c), t = score(c, e)[0];
        if (!t || t.score < 1.5 || t.g === 'small') continue;
        const sameItem = t.id === mainId && t.id === 'wnoszenie_przedmiotu' && e.przedmiot && mainEnts.przedmiot && e.przedmiot.id !== mainEnts.przedmiot.id;
        if (t.id !== mainId || sameItem) out.push(cap(part) + (/[?]$/.test(part) ? '' : '?'));
      }
      return [...new Set(out)].slice(0, 2);
    }
    function choose(intent) { return run(intent, st.lastEnts || {}, st.lastCtx || makeCtx(''), null); }
    function menu(id) { return finish('menu_' + id, { text: MENUS[id].title, chips: menuChips(id) }, makeCtx(''), {}); }
    function start() { return finish('powitanie_start', { text: `Cześć, jestem botem Juwenaliów Politechniki Lubelskiej – wybierz kategorię albo napisz pytanie.`, chips: MAIN }, makeCtx(''), {}); }
    function reset() { st.pending = null; st.fallbacks = 0; st.lastIntent = null; st.jokes = 0; st.profanity = 0; }
    return { reply, choose, menu, start, reset, state: st, _score: (t) => { const c = makeCtx(t); return score(c, { dzien: entDzien(c, kb, now()), artysta: entArtysta(c, kb), rodzaj_biletu: entBilet(c, kb), przedmiot: entPrzedmiot(c, kb), scena: entScena(c) }); } };
  }

  return { create, norm, INTENTS: INTENTS.map(i => i.id), LABEL };
});
