/* =====================================================================
   MODEL JĘZYKOWY (Gemini API) – Juwenaliowy przyjaciel
   ---------------------------------------------------------------------
   Podział pracy:
     • reguły (public/bot.js): nagłe wypadki, pomoc medyczna, zaginione osoby,
       regulamin (odpowiedzi z paragrafami), wulgaryzmy, plotki o artystach,
       kliknięcia w kafelki i przyciski;
     • model (Gemini): pozostałe pytania – wyłącznie na podstawie bazy wiedzy.
   Gdy brak klucza, limit się wyczerpie albo model nie odpowie na czas,
   odpowiada silnik reguł (bot działa dalej).

   Zmienne środowiskowe (Netlify → Project configuration → Environment variables):
     GEMINI_API_KEY  – klucz z Google AI Studio (wymagany, NIGDY w plikach strony)
     GEMINI_MODEL    – model, domyślnie gemini-3.5-flash-lite
     PROMPT_WERSJA   – A albo B (domyślnie B)
   ===================================================================== */
import { KB, INTENCJE } from './wspolne.mjs';
import { PROMPTY, ZNACZNIK } from './prompty.mjs';

export const DOMYSLNY_MODEL = 'gemini-3.5-flash-lite';
const LIMIT_CZASU_MS = 8000;          // funkcja Netlify ma ok. 10 s – zostawiamy zapas na odpowiedź z reguł
const MAX_HISTORIA = 8, MAX_TEKST = 600;

/* --- tematy obsługiwane zawsze przez reguły --- */
const REGULY = new Set([
  'nagly_wypadek', 'pomoc_medyczna', 'zgubieni_znajomi', 'wulgaryzm', 'artysta_spekulacja',
  'regulamin_zakazy', 'wnoszenie_przedmiotu', 'alkohol', 'wiek', 'nagrywanie', 'wizerunek',
  'efekty_halas', 'wstep_kontrola', 'zasady_zachowania', 'bilety_odsprzedaz'
]);
export function obslugujaReguly(res, akcja) {
  if (akcja !== 'wiadomosc') return true;                  // kafelki, przyciski, powitanie
  if (!res) return false;
  return !!(res.emergency || REGULY.has(res.intent));
}

/* --- baza wiedzy dla modelu: bez słów kluczowych i ustawień technicznych --- */
const POMIJANE = new Set(['kw', 'aliasy', 'aliasyArtystow', 'przykladyDodatkowe', 'analitykaEndpoint', 'api', 'trybDemo', 'administrator', 'kontaktIOD', 'koordynatorDostepnosci', 'dataPublikacji', 'kontaktZespolu', 'aktualizacjaDeklaracji', 'dataSamooceny', 'obraz']);
export const BAZA_TEKST = JSON.stringify(KB, (k, v) => (POMIJANE.has(k) ? undefined : v));

export const KLUCZE_LINKOW = [...Object.keys(KB.linki || {}), ...Object.keys(KB.regulaminRozdzialy || {}).map(n => 'regulamin_p' + n)];
const TEMATY = [...INTENCJE].filter(t => !/^(menu_|powitanie_start|pusta)/.test(t)).concat(['poza_tematem', 'nie_wiem']);

export function promptSystemowy(wersja = 'B', dzis = new Date()) {
  const szablon = PROMPTY[wersja] || PROMPTY.B;
  const data = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'full' }).format(dzis);
  return szablon.replace('{{BAZA}}', BAZA_TEKST).replace('{{LINKI}}', KLUCZE_LINKOW.join(', '))
    .replace('{{TEMATY}}', TEMATY.join(', ')).replaceAll('{{DZIS}}', data);
}

/* --- historia rozmowy od przeglądarki (sprawdzana, przycinana) --- */
export function oczyscHistorie(h) {
  if (!Array.isArray(h)) return [];
  return h.slice(-MAX_HISTORIA)
    .filter(x => x && (x.rola === 'uzytkownik' || x.rola === 'bot') && typeof x.tekst === 'string' && x.tekst.trim())
    .map(x => ({ rola: x.rola, tekst: x.tekst.slice(0, MAX_TEKST) }));
}

/* --- wywołanie Gemini API (REST) --- */
export async function zapytajModel({ wiadomosc, historia = [], wersja, klucz, model, fetchImpl = globalThis.fetch, dzis = new Date(), limitMs = LIMIT_CZASU_MS }) {
  if (!klucz) return { ok: false, blad: 'brak_klucza' };
  const contents = [
    ...oczyscHistorie(historia).map(x => ({ role: x.rola === 'bot' ? 'model' : 'user', parts: [{ text: x.tekst }] })),
    { role: 'user', parts: [{ text: wiadomosc }] }
  ];
  // Gemini wymaga, by rozmowa zaczynała się od użytkownika
  while (contents.length && contents[0].role !== 'user') contents.shift();
  const body = {
    systemInstruction: { parts: [{ text: promptSystemowy(wersja, dzis) }] },
    contents,
    generationConfig: {
      temperature: 0.3, maxOutputTokens: 2048, responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          odpowiedz: { type: 'STRING' }, temat: { type: 'STRING' },
          linki: { type: 'ARRAY', items: { type: 'STRING' } },
          podpowiedzi: { type: 'ARRAY', items: { type: 'STRING' } }
        },
        required: ['odpowiedz', 'temat']
      }
    }
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || DOMYSLNY_MODEL)}:generateContent`;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), limitMs);
  const start = Date.now();
  try {
    const r = await fetchImpl(url, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': klucz }, body: JSON.stringify(body) });
    if (!r.ok) return { ok: false, blad: r.status === 429 ? 'limit' : 'http_' + r.status, ms: Date.now() - start };
    const d = await r.json();
    const kand = d && d.candidates && d.candidates[0];
    const tekst = kand && kand.content && (kand.content.parts || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
    if (!tekst) return { ok: false, blad: 'pusta_odpowiedz' + (kand && kand.finishReason ? '_' + kand.finishReason : ''), ms: Date.now() - start };
    let dane;
    try { dane = JSON.parse(tekst); } catch { const m = tekst.match(/\{[\s\S]*\}/); try { dane = m && JSON.parse(m[0]); } catch { dane = null; } }
    if (!dane || typeof dane.odpowiedz !== 'string' || !dane.odpowiedz.trim()) return { ok: false, blad: 'zly_format', ms: Date.now() - start };
    return { ok: true, dane, ms: Date.now() - start, model: model || DOMYSLNY_MODEL };
  } catch (e) {
    return { ok: false, blad: e.name === 'AbortError' ? 'przekroczony_czas' : 'siec', ms: Date.now() - start };
  } finally { clearTimeout(timer); }
}

/* --- kontrola odpowiedzi modelu przed pokazaniem użytkownikowi --- */
const DOZWOLONE_URL = new Set(Object.values(KB.linki || {}).map(l => l.url));
export function zabezpieczTekst(t) {
  let s = String(t).replace(/<[^>]*>/g, '')                                   // bez HTML
    .replace(/https?:\/\/[^\s)\]]+/g, u => (DOZWOLONE_URL.has(u) ? u : ''))   // tylko adresy z bazy
    .replace(/^#{1,6}\s*/gm, '')                                              // bez nagłówków markdown
    .replace(/^\s*[-*]\s+/gm, '• ')                                           // listy → „• ”
    .replace(/\n{3,}/g, '\n\n').trim();
  if (s.length > 1500) s = s.slice(0, 1500).replace(/\s+\S*$/, '') + '…';
  return s;
}
export function wyciekPromptu(t) {
  const s = String(t);
  return s.includes(ZNACZNIK) || /#\s*(Rola|Zakres|Zasady odpowiadania|Bezpieczeństwo)\b/.test(s) || s.includes('{{BAZA}}') || /"aliasyArtystow"|"regulaminRozdzialy"/.test(s);
}

export function zbudujOdpowiedz(dane, resReguly) {
  const temat = TEMATY.includes(dane.temat) ? dane.temat : 'model_inne';
  let text = zabezpieczTekst(dane.odpowiedz);
  if (!text || wyciekPromptu(dane.odpowiedz)) {
    text = 'Pomagam tylko w sprawach Juwenaliów PL – zapytaj mnie o program, bilety, wejście albo teren imprezy.';
  }
  const tytuly = KB.regulaminRozdzialy || {}, reg = KB.linki && KB.linki.regulamin;
  const links = [...new Set(Array.isArray(dane.linki) ? dane.linki : [])].filter(k => KLUCZE_LINKOW.includes(k)).slice(0, 3).map(k => {
    const m = /^regulamin_p(\d+)$/.exec(k);
    if (m && reg) return { key: k, label: `Regulamin § ${m[1]} – ${tytuly[m[1]]}`, url: `${reg.url}#p${m[1]}` };
    return { key: k, label: KB.linki[k].etykieta, url: KB.linki[k].url };
  });
  const chips = (Array.isArray(dane.podpowiedzi) ? dane.podpowiedzi : [])
    .filter(p => typeof p === 'string').map(p => zabezpieczTekst(p).replace(/\n/g, ' ').slice(0, 60)).filter(Boolean).slice(0, 3)
    .map(p => ({ label: p, send: p }));
  const res = { text, links, chips, intent: temat, zrodlo: 'model' };
  if (temat === 'mapa' && KB.mapa && KB.mapa.obraz) res.image = KB.mapa.obraz;
  if (!chips.length && resReguly && resReguly.intent === temat) res.chips = (resReguly.chips || []).slice(0, 4);
  return res;
}
