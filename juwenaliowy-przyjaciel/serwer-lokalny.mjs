/* Serwer do testów na własnym komputerze – strona + API, bez konta Netlify.
   Uruchom:  node serwer-lokalny.mjs        → otwórz http://localhost:8888
   Statystyki trzymane są w pamięci (znikają po zamknięciu serwera).
   Opcja --bez-api udaje stronę bez funkcji (sprawdza przejście w tryb lokalny). */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import czat from './netlify/functions/czat.mjs';
import statystyki from './netlify/functions/statystyki.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 8888;
const BEZ_API = process.argv.includes('--bez-api');
const TYPY = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const API = { '/api/czat': czat, '/api/statystyki': statystyki };

// nagłówki bezpieczeństwa z public/_headers (jak na Netlify)
const naglowki = {};
(await readFile(join(ROOT, '_headers'), 'utf8')).split('\n').forEach(l => { const m = l.match(/^\s+([\w-]+):\s*(.+)$/); if (m) naglowki[m[1]] = m[2]; });

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (API[url.pathname] && !BEZ_API) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
      const odp = await API[url.pathname](new Request(url, { method: req.method, headers: req.headers, body }));
      res.writeHead(odp.status, Object.fromEntries(odp.headers)); res.end(Buffer.from(await odp.arrayBuffer()));
      return;
    }
    let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p.endsWith('/')) p += 'index.html';
    const plik = await readFile(join(ROOT, p));
    res.writeHead(200, { 'content-type': TYPY[extname(p)] || 'application/octet-stream', ...naglowki }); res.end(plik);
  } catch (e) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Nie znaleziono');
  }
}).listen(PORT, () => console.log(`Chatbot: http://localhost:${PORT}${BEZ_API ? '  (tryb bez API)' : '  (strona + API)'}`));
