/* /api/statystyki – zbiorcze statystyki dla organizatorów (US_021, US_027)
   GET  /api/statystyki[?dzien=2027-05-14]  → zestawienie dnia (domyślnie dziś, czas polski)
   POST /api/statystyki  { "typ": "ocena", "intencja": "wejscie", "ocena": "dobrze"|"zle", "poprzednia": null|"dobrze"|"zle" }

   Ochrona panelu: jeśli w Netlify ustawicie zmienną środowiskową PANEL_KLUCZ
   (Project configuration → Environment variables), GET wymaga nagłówka
   „x-panel-klucz” z tą wartością. Bez zmiennej panel jest otwarty (tryb demo). */
import { json, zapiszOcene, zestawienie, INTENCJE } from '../lib/wspolne.mjs';

const OCENY = new Set(['dobrze', 'zle']);

export default async (req) => {
  if (req.method === 'GET') {
    const klucz = process.env.PANEL_KLUCZ;
    if (klucz && req.headers.get('x-panel-klucz') !== klucz) return json({ blad: 'Podaj klucz organizatora.' }, 401);
    const dzien = new URL(req.url).searchParams.get('dzien');
    if (dzien && !/^\d{4}-\d{2}-\d{2}$/.test(dzien)) return json({ blad: 'Data w formacie RRRR-MM-DD.' }, 400);
    try { return json(await zestawienie(dzien)); }
    catch (e) { console.error(e.message); return json({ blad: 'Statystyki są chwilowo niedostępne.' }, 503); }
  }

  if (req.method === 'POST') {
    let d;
    try { d = JSON.parse(await req.text()); } catch { return json({ blad: 'Niepoprawny JSON.' }, 400); }
    if (!d || d.typ !== 'ocena' || !INTENCJE.has(d.intencja) || !OCENY.has(d.ocena) || (d.poprzednia != null && !OCENY.has(d.poprzednia)))
      return json({ blad: 'Niepoprawna ocena.' }, 400);
    if (d.poprzednia === d.ocena) return json({ ok: true });
    try { await zapiszOcene(d); return json({ ok: true }); }
    catch (e) { console.error(e.message); return json({ blad: 'Nie udało się zapisać oceny.' }, 503); }
  }

  return json({ blad: 'Użyj GET albo POST.' }, 405);
};

export const config = { path: '/api/statystyki' };
