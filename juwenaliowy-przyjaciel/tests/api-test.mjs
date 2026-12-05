/* Testy API bez Netlify: wywołujemy funkcje bezpośrednio, statystyki trzymamy w pamięci.
   Uruchom: node tests/api-test.mjs */
import czat from '../netlify/functions/czat.mjs';
import statystyki from '../netlify/functions/statystyki.mjs';
import { _ustawSklepDoTestow, KB } from '../netlify/lib/wspolne.mjs';
import JB from '../public/bot.js';

_ustawSklepDoTestow();
Math.random = () => 0.42;   // bot losuje warianty niektórych odpowiedzi – w teście stała wartość
let ok = 0, bad = 0;
const check = (name, cond, info = '') => { if (cond) ok++; else { bad++; console.log('✗', name, info); } };
const post = (url, body, raw) => new Request('http://localhost' + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ?? JSON.stringify(body) });
const get = (url, headers = {}) => new Request('http://localhost' + url, { headers });

/* 1. API daje te same odpowiedzi co silnik w przeglądarce (stan przechodzi przez JSON) */
const rozmowy = [
  ['ile kosztuje bilet', 'studencki'],
  ['kto gra w sobotę', 'a w piątek?'],
  ['jak wejść na teren', 'karnet dwudniowy'],
  ['harmonogram', 'sobota'],
  ['czy zagra Taylor Swift', 'a Taylor Swift?'],
  ['czy mogę wnieść plecak', 'a powerbank?'],
  ['mam 17 lat czy mogę wejść'],
  ['o której gra kazik'],
  ['gdzie jest toaleta', 'dzięki', 'pa'],
];
for (const r of rozmowy) {
  const lokalny = JB.create(KB);
  let stan = null;
  for (const w of r) {
    const L = lokalny.reply(w);
    const res = await czat(post('/api/czat', { akcja: 'wiadomosc', wiadomosc: w, stan }));
    const d = await res.json();
    check(`200 dla „${w}”`, res.status === 200, res.status);
    check(`ta sama odpowiedź: „${w}”`, d.odpowiedz && d.odpowiedz.text === L.text && d.odpowiedz.intent === L.intent, `\n  API: ${d.odpowiedz && d.odpowiedz.intent}\n  lok: ${L.intent}`);
    check(`linki „${w}”`, JSON.stringify(d.odpowiedz.links || []) === JSON.stringify(L.links || []));
    stan = JSON.parse(JSON.stringify(d.stan));
  }
}

/* 2. start, menu, wybór */
let d = await (await czat(post('/api/czat', { akcja: 'start' }))).json();
check('start = powitanie', d.odpowiedz.intent === 'powitanie_start' && d.odpowiedz.chips.length > 3);
const menuId = d.odpowiedz.chips.find(c => c.menu).menu;
d = await (await czat(post('/api/czat', { akcja: 'menu', id: menuId }))).json();
check('menu działa', typeof d.odpowiedz.text === 'string' && d.odpowiedz.text.length > 0);
d = await (await czat(post('/api/czat', { akcja: 'wybor', id: 'wejscie' }))).json();
check('wybór tematu', d.odpowiedz.intent === 'wejscie');

/* 3. walidacja wejścia */
check('GET na /api/czat → 405', (await czat(get('/api/czat'))).status === 405);
check('zły JSON → 400', (await czat(post('/api/czat', null, '{nie json'))).status === 400);
check('za długa wiadomość → 400', (await czat(post('/api/czat', { wiadomosc: 'a'.repeat(501) }))).status === 400);
check('pusta wiadomość → 400', (await czat(post('/api/czat', { wiadomosc: '   ' }))).status === 400);
check('nieznany temat → 400', (await czat(post('/api/czat', { akcja: 'wybor', id: 'hakowanie' }))).status === 400);
check('nieznane menu → 400', (await czat(post('/api/czat', { akcja: 'menu', id: 'xyz' }))).status === 400);
check('nieznana akcja → 400', (await czat(post('/api/czat', { akcja: 'usun' }))).status === 400);
check('zbyt duży stan jest ignorowany', (await czat(post('/api/czat', { wiadomosc: 'bilety', stan: { lastCtx: 'x'.repeat(9000) } }))).status === 200);
const c112 = await (await czat(post('/api/czat', { wiadomosc: 'kolega zemdlał i nie oddycha' }))).json();
check('sytuacja nagła → 112 przez API', /112/.test(c112.odpowiedz.text) && c112.odpowiedz.emergency);

/* 4. statystyki */
let s = await (await statystyki(get('/api/statystyki'))).json();
check('statystyki liczą pytania (bez powitań i menu)', s.pytania > 15 && s.pytania < 40, s.pytania);
check('statystyki mają intencje', s.intencje.length > 0 && s.intencje[0][1] >= 1);
check('słowa kluczowe z ostatniej godziny', s.slowaOstatniaGodzina.length > 0);
check('statystyki nie zawierają treści wiadomości', !JSON.stringify(s).includes('kolega zemdlał'));
check('ocena 👍', (await statystyki(post('/api/statystyki', { typ: 'ocena', intencja: 'wejscie', ocena: 'dobrze', poprzednia: null }))).status === 200);
check('zmiana oceny na 👎', (await statystyki(post('/api/statystyki', { typ: 'ocena', intencja: 'wejscie', ocena: 'zle', poprzednia: 'dobrze' }))).status === 200);
s = await (await statystyki(get('/api/statystyki'))).json();
check('liczy się ostatnia ocena', s.oceny.dobrze === 0 && s.oceny.zle === 1 && s.ocenyIntencji.wejscie.zle === 1, JSON.stringify(s.oceny));
check('zła ocena → 400', (await statystyki(post('/api/statystyki', { typ: 'ocena', intencja: 'wejscie', ocena: 'super' }))).status === 400);
check('ocena nieznanego tematu → 400', (await statystyki(post('/api/statystyki', { typ: 'ocena', intencja: '<script>', ocena: 'zle' }))).status === 400);
check('zły format daty → 400', (await statystyki(get('/api/statystyki?dzien=wczoraj'))).status === 400);
check('inny dzień → puste dane', (await (await statystyki(get('/api/statystyki?dzien=2020-01-01'))).json()).pytania === 0);
check('DELETE → 405', (await statystyki(new Request('http://localhost/api/statystyki', { method: 'DELETE' }))).status === 405);

/* 5. klucz organizatora */
process.env.PANEL_KLUCZ = 'tajne123';
check('bez klucza → 401', (await statystyki(get('/api/statystyki'))).status === 401);
check('zły klucz → 401', (await statystyki(get('/api/statystyki', { 'x-panel-klucz': 'zly' }))).status === 401);
check('dobry klucz → 200', (await statystyki(get('/api/statystyki', { 'x-panel-klucz': 'tajne123' }))).status === 200);
check('oceny działają bez klucza', (await statystyki(post('/api/statystyki', { typ: 'ocena', intencja: 'woda', ocena: 'dobrze' }))).status === 200);
delete process.env.PANEL_KLUCZ;

console.log(`API: ${ok} OK, ${bad} błędów`);
process.exit(bad ? 1 : 0);
