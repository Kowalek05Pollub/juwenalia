/* =====================================================================
   WSPÓLNY KOD API – Juwenaliowy przyjaciel
   ---------------------------------------------------------------------
   Serwer używa TEGO SAMEGO silnika (public/bot.js) i TEJ SAMEJ bazy wiedzy
   (public/baza-wiedzy.js) co strona. Zmieniasz bazę w jednym miejscu.

   Prywatność: serwer NIE zapisuje treści wiadomości. Zapisuje tylko zbiorcze
   liczniki: temat (intencję), słowa kluczowe ze słownika bota i oceny 👍/👎.
   ===================================================================== */
import '../../public/baza-wiedzy.js';          // ustawia globalThis.BAZA
import JuwenaliaBot from '../../public/bot.js';

export const KB = globalThis.BAZA;
export const INTENCJE = new Set(JuwenaliaBot.INTENTS);
export const MAX_DLUGOSC = 500;               // maks. długość wiadomości (znaki)

/* --- stan rozmowy ---------------------------------------------------
   Serwer jest „bezstanowy”: stan rozmowy (np. o który dzień pytaliśmy)
   trzyma przeglądarka i odsyła go z każdym pytaniem. Dzięki temu serwer
   nie musi przechowywać rozmów. */
const POLA_STANU = ['pending', 'fallbacks', 'lastIntent', 'lastEnts', 'lastCtx', 'jokes', 'profanity', 'lastSpec'];

export function nowyBot(stan) {
  const bot = JuwenaliaBot.create(KB);
  if (stan && typeof stan === 'object' && JSON.stringify(stan).length < 8000) {
    for (const k of POLA_STANU) if (k in stan) bot.state[k] = stan[k];
  }
  return bot;
}
export function stanBota(bot) {
  const s = {}; for (const k of POLA_STANU) if (k in bot.state) s[k] = bot.state[k];
  return s;
}

/* --- odpowiedzi HTTP --- */
export function json(dane, status = 200) {
  return new Response(JSON.stringify(dane), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

/* --- magazyn statystyk: Netlify Blobs, a lokalnie (testy) pamięć --- */
let magazyn = null;
function pamiec() {
  const m = new Map();
  return {
    rodzaj: 'pamiec',
    async get(k) { return m.has(k) ? JSON.parse(m.get(k)) : null; },
    async setJSON(k, v) { m.set(k, JSON.stringify(v)); }
  };
}
export async function sklep() {
  if (magazyn) return magazyn;
  try {
    const { getStore } = await import('@netlify/blobs');
    magazyn = getStore({ name: 'statystyki', consistency: 'strong' });
  } catch (e) {
    magazyn = pamiec();                         // brak Netlify Blobs → statystyki tylko w pamięci
  }
  return magazyn;
}
export function _ustawSklepDoTestow(s) { magazyn = s || pamiec(); }

/* --- czas polski (Europe/Warsaw) --- */
export function czasPL(d = new Date()) {
  const s = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  const [dzien, godz] = s.split(' ');                      // „2027-05-14”, „18:07”
  const [h, m] = godz.split(':').map(Number);
  return { dzien, kubelek: h * 6 + Math.floor(m / 10) };  // 10-minutowe przedziały 0–143
}

const POMIJANE = /^(menu_|powitanie_start|pusta)/;
export const NIEROZPOZNANE = /fallback|przekazanie|nie_wiem/;

function pustyDzien(dzien) {
  return { dzien, pytania: 0, nierozpoznane: 0, intencje: {}, zrodla: {}, slowa: {}, oceny: { dobrze: 0, zle: 0 }, ocenyIntencji: {} };
}
async function zmienDzien(d, fn) {
  const s = await sklep(), klucz = 'dzien-' + d;
  const doc = (await s.get(klucz, { type: 'json' })) || pustyDzien(d);
  fn(doc);
  await s.setJSON(klucz, doc);
}
const plus = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; if (o[k] <= 0) delete o[k]; };

/* zapis jednej odpowiedzi bota (wywołuje /api/czat) */
export async function zapiszOdpowiedz(wpis, teraz = new Date()) {
  if (!wpis || POMIJANE.test(wpis.intent)) return;
  const { dzien, kubelek } = czasPL(teraz);
  await zmienDzien(dzien, doc => {
    doc.pytania++;
    if (NIEROZPOZNANE.test(wpis.intent)) doc.nierozpoznane++;
    plus(doc.intencje, wpis.intent);
    plus(doc.zrodla || (doc.zrodla = {}), wpis.zrodlo || 'reguly');
    const b = doc.slowa[kubelek] || (doc.slowa[kubelek] = {});
    (wpis.kws || []).slice(0, 10).forEach(k => plus(b, String(k).slice(0, 40)));
  });
}

/* zapis oceny 👍/👎 – liczy się ostatnie kliknięcie (US_021) */
export async function zapiszOcene({ intencja, ocena, poprzednia }, teraz = new Date()) {
  const { dzien } = czasPL(teraz);
  await zmienDzien(dzien, doc => {
    const oi = doc.ocenyIntencji[intencja] || (doc.ocenyIntencji[intencja] = { dobrze: 0, zle: 0 });
    if (poprzednia === 'dobrze' || poprzednia === 'zle') { doc.oceny[poprzednia] = Math.max(0, doc.oceny[poprzednia] - 1); oi[poprzednia] = Math.max(0, oi[poprzednia] - 1); }
    doc.oceny[ocena]++; oi[ocena]++;
  });
}

/* zestawienie dla panelu organizatora (US_027) */
export async function zestawienie(dzien, teraz = new Date()) {
  const s = await sklep(), akt = czasPL(teraz);
  dzien = dzien || akt.dzien;
  const doc = (await s.get('dzien-' + dzien, { type: 'json' })) || pustyDzien(dzien);
  const top = (o, n = 10) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  const slowa = {};
  if (dzien === akt.dzien) {
    for (let k = akt.kubelek - 5; k <= akt.kubelek; k++) Object.entries(doc.slowa[k] || {}).forEach(([w, n]) => plus(slowa, w, n));
  }
  return {
    dzien: doc.dzien,
    wygenerowano: teraz.toISOString(),
    pytania: doc.pytania,
    nierozpoznane: doc.nierozpoznane,
    rozwiazane: doc.pytania ? Math.round((1 - doc.nierozpoznane / doc.pytania) * 100) : 0,
    intencje: top(doc.intencje),
    zrodla: doc.zrodla || {},
    slowaOstatniaGodzina: top(slowa),
    oceny: doc.oceny,
    ocenyIntencji: doc.ocenyIntencji
  };
}
