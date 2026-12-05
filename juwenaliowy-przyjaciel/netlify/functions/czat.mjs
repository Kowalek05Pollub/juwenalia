/* POST /api/czat – odpowiedź chatbota
   Wejście (JSON):
     { "akcja": "wiadomosc", "wiadomosc": "czy mogę wnieść plecak?", "stan": {…} }
     { "akcja": "start" }                     – powitanie
     { "akcja": "menu",  "id": "bilety" }     – kafelek kategorii
     { "akcja": "wybor", "id": "wejscie" }    – podpowiedź z konkretnym tematem
   Wyjście (JSON):
     { "odpowiedz": { "text", "chips", "links", "intent", … }, "stan": {…}, "wpis": {…} } */
import { nowyBot, stanBota, json, zapiszOdpowiedz, INTENCJE, MAX_DLUGOSC } from '../lib/wspolne.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ blad: 'Użyj metody POST.' }, 405);

  let dane;
  try { dane = await req.json(); } catch { return json({ blad: 'Niepoprawny JSON.' }, 400); }
  const { akcja = 'wiadomosc', wiadomosc = '', id = '', stan = null } = dane || {};

  if (typeof wiadomosc !== 'string' || wiadomosc.length > MAX_DLUGOSC)
    return json({ blad: `Wiadomość może mieć najwyżej ${MAX_DLUGOSC} znaków.` }, 400);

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

  const wpis = bot.state.log[bot.state.log.length - 1] || null;
  try { await zapiszOdpowiedz(wpis); } catch (e) { console.error('statystyki:', e.message); } // błąd statystyk nie blokuje odpowiedzi

  return json({ odpowiedz, stan: stanBota(bot), wpis });
};

export const config = { path: '/api/czat' };
