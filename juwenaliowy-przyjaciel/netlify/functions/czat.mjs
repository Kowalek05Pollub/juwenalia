/* POST /api/czat – odpowiedź chatbota
   Wejście (JSON):
     { "akcja": "wiadomosc", "wiadomosc": "czy mogę wnieść plecak?", "stan": {…}, "historia": [{ "rola": "uzytkownik"|"bot", "tekst": "…" }] }
     { "akcja": "start" }                     – powitanie
     { "akcja": "menu",  "id": "bilety" }     – kafelek kategorii
     { "akcja": "wybor", "id": "wejscie" }    – podpowiedź z konkretnym tematem
   Wyjście (JSON):
     { "odpowiedz": { "text", "chips", "links", "intent", "zrodlo": "model"|"reguly" }, "stan": {…}, "wpis": {…} }

   Kto odpowiada: reguły (nagłe wypadki, regulamin, przyciski…) albo model Gemini
   (pozostałe pytania, tylko na podstawie bazy wiedzy) – szczegóły w netlify/lib/model.mjs.
   Strona porównania promptów może wymusić wersję nagłówkiem „x-prompt-wersja: A|B|R”
   (R = same reguły), ale tylko z prawidłowym kluczem organizatora („x-panel-klucz”). */
import { nowyBot, stanBota, json, zapiszOdpowiedz, INTENCJE, MAX_DLUGOSC } from '../lib/wspolne.mjs';
import { obslugujaReguly, zapytajModel, zbudujOdpowiedz, DOMYSLNY_MODEL } from '../lib/model.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ blad: 'Użyj metody POST.' }, 405);

  let dane;
  try { dane = await req.json(); } catch { return json({ blad: 'Niepoprawny JSON.' }, 400); }
  const { akcja = 'wiadomosc', wiadomosc = '', id = '', stan = null, historia = [] } = dane || {};

  if (typeof wiadomosc !== 'string' || wiadomosc.length > MAX_DLUGOSC)
    return json({ blad: `Wiadomość może mieć najwyżej ${MAX_DLUGOSC} znaków.` }, 400);

  // tryb testowy (porównanie promptów) – tylko z kluczem organizatora
  const kluczPanelu = process.env.PANEL_KLUCZ;
  const admin = !!kluczPanelu && req.headers.get('x-panel-klucz') === kluczPanelu;
  const wymuszona = admin ? (req.headers.get('x-prompt-wersja') || '').toUpperCase() : '';
  const wersja = ['A', 'B'].includes(wymuszona) ? wymuszona : ((process.env.PROMPT_WERSJA || 'B').toUpperCase() === 'A' ? 'A' : 'B');

  // 1) silnik reguł – zawsze (stan rozmowy, bezpieczeństwo, odpowiedź zapasowa)
  const bot = nowyBot(stan);
  let odpowiedz;
  try {
    if (akcja === 'start') odpowiedz = bot.start();
    else if (akcja === 'menu') odpowiedz = bot.menu(String(id));
    else if (akcja === 'wybor') {
      if (!INTENCJE.has(id)) return json({ blad: 'Nieznany temat.' }, 400);
      odpowiedz = bot.choose(id);
    } else if (akcja === 'wiadomosc') {
      if (!wiadomosc.trim()) return json({ blad: 'Pusta wiadomość.' }, 400);
      odpowiedz = bot.reply(wiadomosc);
    } else return json({ blad: 'Nieznana akcja.' }, 400);
  } catch (e) {
    return json({ blad: 'Nie udało się przygotować odpowiedzi.' }, 400);
  }
  odpowiedz.zrodlo = 'reguly';
  let wpis = bot.state.log[bot.state.log.length - 1] || null;
  let diagnostyka = null;

  // 2) model językowy – dla pytań, których nie obsługują reguły
  if (!obslugujaReguly(odpowiedz, akcja) && wymuszona !== 'R') {
    const m = await zapytajModel({ wiadomosc, historia, wersja, klucz: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || DOMYSLNY_MODEL });
    diagnostyka = { wersja, model: process.env.GEMINI_MODEL || DOMYSLNY_MODEL, ms: m.ms ?? null, blad: m.ok ? null : m.blad };
    if (m.ok) {
      odpowiedz = zbudujOdpowiedz(m.dane, odpowiedz);
      bot.state.pending = null;                                   // model odpowiedział – reguły nie czekają na dopowiedzenie
      if (odpowiedz.intent !== 'nie_wiem') bot.state.fallbacks = 0;
      wpis = wpis ? { ...wpis, intent: odpowiedz.intent, zrodlo: 'model' } : null;
    } else if (wpis) {
      wpis = { ...wpis, zrodlo: m.blad === 'brak_klucza' ? 'reguly' : 'reguly_awaria' };
    }
  } else if (wpis) wpis = { ...wpis, zrodlo: 'reguly' };

  try { await zapiszOdpowiedz(wpis); } catch (e) { console.error('statystyki:', e.message); } // błąd statystyk nie blokuje odpowiedzi

  const wynik = { odpowiedz, stan: stanBota(bot), wpis };
  if (admin) wynik.diagnostyka = diagnostyka || { wersja: 'reguły', model: null, ms: 0, blad: null };
  return json(wynik);
};

export const config = { path: '/api/czat' };
