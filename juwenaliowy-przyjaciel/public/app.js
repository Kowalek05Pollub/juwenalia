/* Interfejs czatu – Juwenaliowy przyjaciel. Bez zapisu w pamięci urządzenia, bez zewnętrznych zasobów.
   Odpowiedzi: najpierw API (/api/czat), a gdy serwer nie odpowie – ten sam silnik lokalnie w przeglądarce. */
(function () {
  'use strict';
  const kb = window.BAZA, bot = window.JuwenaliaBot.create(kb);
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const log = $('#log'), input = $('#q'), sendBtn = $('#send'), form = $('#composer');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const feedback = new Map();             // id odpowiedzi → {t, pytanie, intencja, ocena}
  const NO_FB = /^(menu_|powitanie_start|doprecyzowanie|pusta)/;
  let lastQuestion = '', msgId = 0, started = false, busy = false, gen = 0;
  const noJs = $('#noJs'); if (noJs) noJs.remove();   // skrypty działają – ukryj ostrzeżenie
  const startCardHTML = $('#startCard').outerHTML;

  /* --- dane z bazy do tekstów prawnych --- */
  $$('[data-kb]').forEach(el => { const v = el.dataset.kb.split('.').reduce((o, k) => o && o[k], kb); if (v != null && v !== '') el.textContent = v; });
  if (kb.meta.trybDemo) $('#demoBar').hidden = false;
  /* --- API (Netlify Functions). Brak odpowiedzi serwera → tryb lokalny do końca wizyty --- */
  const API = String(kb.meta.api || '').replace(/\/$/, '');
  let apiOn = !!API && /^https?:$/.test(location.protocol), apiUsed = false;
  function showPrivacyMode() {
    const srv = apiOn;
    $$('[data-tryb="serwer"]').forEach(e => { e.hidden = !srv; });
    $$('[data-tryb="lokalny"]').forEach(e => { e.hidden = srv; });
    const stats = srv || !!kb.meta.analitykaEndpoint;
    $('#analyticsOn').hidden = !stats; $('#analyticsOff').hidden = stats;
  }
  showPrivacyMode();
  function apiOff(why) { if (apiOn) console.info('API niedostępne (' + why + ') – działam w trybie lokalnym.'); apiOn = false; showPrivacyMode(); }
  async function apiFetch(path, opts, ms) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms || 6000);
    try { return await fetch(API + path, Object.assign({ signal: ctl.signal }, opts)); } finally { clearTimeout(timer); }
  }
  let history = [];                                       // ostatnie wiadomości dla modelu (tylko w pamięci karty)
  function remember(rola, tekst) { if (tekst) { history.push({ rola, tekst: String(tekst).slice(0, 600) }); history = history.slice(-8); } }
  function botState() { const s = {}; Object.keys(bot.state).forEach(k => { if (k !== 'log') s[k] = bot.state[k]; }); return s; }
  // payload: {akcja, wiadomosc?, id?}; local: ta sama odpowiedź policzona w przeglądarce
  async function ask(payload, local) {
    if (apiOn && payload) {
      try {
        const r = await apiFetch('/czat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ stan: botState(), historia: payload.akcja === 'wiadomosc' ? history : [] }, payload)) }, 15000);
        if (r.status === 400) { const d = await r.json().catch(() => ({})); return { intent: 'blad', text: d.blad || 'Nie udało się przetworzyć wiadomości.', chips: [] }; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const d = await r.json();
        if (!d || !d.odpowiedz || typeof d.odpowiedz.text !== 'string') throw new Error('zła odpowiedź');
        Object.assign(bot.state, d.stan || {});
        if (d.wpis) bot.state.log.push(d.wpis);      // panel tej karty też widzi pytanie
        apiUsed = true;
        return d.odpowiedz;
      } catch (e) { apiOff(e.message || e.name); }
    }
    return local();
  }

  /* --- anonimowa analityka (tylko gdy organizator ustawi endpoint) --- */
  function track(payload) {
    const url = kb.meta.analitykaEndpoint; if (!url) return;   // (przy działającym API statystyki zapisuje serwer)
    try { navigator.sendBeacon(url, new Blob([JSON.stringify(Object.assign({ t: new Date().toISOString() }, payload))], { type: 'text/plain' })); } catch (e) { /* brak sieci – trudno */ }
  }

  /* --- formatowanie odpowiedzi: **pogrubienie**, linie „• ” jako lista --- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function md(text) {
    let html = '', ul = false;
    for (const line of esc(text).split('\n')) {
      const l = line.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      if (/^• /.test(line)) { if (!ul) { html += '<ul>'; ul = true; } html += '<li>' + l.slice(2) + '</li>'; }
      else { if (ul) { html += '</ul>'; ul = false; } if (l.trim()) html += '<p>' + l + '</p>'; }
    }
    return html + (ul ? '</ul>' : '');
  }
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const scroll = () => { log.scrollTop = log.scrollHeight; };

  /* --- wyświetlanie odpowiedzi słowo po słowie (efekt „pisania”) --- */
  let streaming = null;                                   // bieżąca animacja – można ją dokończyć od razu
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 140;
  function streamInto(target, html, instant, done) {
    const tpl = document.createElement('template'); tpl.innerHTML = html;
    if (instant) { target.append(tpl.content); done(); return; }
    // plan: lista kroków – tworzenie elementów (akapit, lista, pogrubienie) i dopisywanie kolejnych słów
    const ops = [];
    (function plan(src, getDst) {
      src.childNodes.forEach(n => {
        if (n.nodeType === 3) {
          let tn = null;
          (n.textContent.match(/\S+\s*|\s+/g) || []).forEach(w => ops.push({
            word: /\S/.test(w), pause: /[.!?:]\s*$/.test(w),
            run: () => { if (!tn) { tn = document.createTextNode(''); getDst().append(tn); } tn.textContent += w; }
          }));
        } else if (n.nodeType === 1) {
          let c = null; const get = () => { if (!c) { c = n.cloneNode(false); getDst().append(c); } return c; };
          ops.push({ run: get }); plan(n, get);
        }
      });
    })(tpl.content, () => target);
    const words = ops.filter(o => o.word).length || 1;
    const base = Math.max(16, Math.min(55, 3200 / words));  // krótkie odpowiedzi wolniej, długie szybciej (maks. ok. 3–4 s)
    // czytniki ekranu dostają od razu całą odpowiedź, a animowany dymek jest przed nimi ukryty
    const sr = el('span', 'sr-only'); sr.textContent = tpl.content.textContent;
    target.before(sr); target.setAttribute('aria-hidden', 'true'); target.classList.add('streaming');
    let i = 0, timer = null, ended = false;
    const end = () => {
      if (ended) return; ended = true; clearTimeout(timer);
      if (streaming === handle) streaming = null;
      target.classList.remove('streaming'); target.removeAttribute('aria-hidden'); sr.remove();
      target.removeEventListener('click', finish); done();
    };
    const finish = () => { if (ended) return; clearTimeout(timer); const stick = nearBottom(); while (i < ops.length) ops[i++].run(); end(); if (stick) scroll(); };
    const step = () => {
      const stick = nearBottom(); let op = null;
      while (i < ops.length) { op = ops[i++]; op.run(); if (op.word) break; }
      if (stick) scroll();
      if (i >= ops.length) return end();
      timer = setTimeout(step, base * (0.7 + Math.random() * 0.6) + (op && op.pause ? 140 : 0));
    };
    const handle = { finish }; streaming = handle;
    target.title = 'Kliknij, aby wyświetlić całą odpowiedź'; target.addEventListener('click', finish);
    step();
  }

  function addUser(text) {
    const m = el('div', 'msg user'), col = el('div', 'col');
    col.append(el('span', 'who sr-only', 'Ty:'));
    const b = el('div', 'bubble'); b.textContent = text; col.append(b); m.append(col); log.append(m); scroll();
  }
  function addBot(res) {
    const id = ++msgId, m = el('article', 'msg bot' + (res.emergency ? ' sos' : '')), col = el('div', 'col');
    m.setAttribute('aria-label', 'Odpowiedź chatbota AI');
    m.append(el('div', 'avatar', 'AI'));
    col.append(el('span', 'who', 'Chatbot AI'));
    const bubble = el('div', 'bubble'); col.append(bubble);
    const after = document.createDocumentFragment();   // pokaże się po wyświetleniu całego tekstu
    if (res.emergency) { const a = el('a', 'call', '📞 Zadzwoń pod 112'); a.href = 'tel:112'; after.append(a); }
    if (res.image) {
      const f = el('figure', 'map'), img = new Image();
      img.src = res.image; img.alt = 'Mapa terenu Juwenaliów: sceny, strefa gastronomiczna, punkt medyczny, toalety i bramki. Opis tekstowy znajduje się powyżej.';
      img.loading = 'lazy'; img.width = 640; img.height = 480;
      img.onerror = () => { f.replaceWith(el('p', 'img-error', 'Nie udało się wczytać obrazu mapy. Skorzystaj z wersji tekstowej powyżej albo z linku poniżej.')); };
      f.append(img, el('figcaption', null, 'Schemat terenu – szczegóły w wersji tekstowej')); after.append(f);
    }
    if (res.links && res.links.length) {
      const L = el('div', 'links');
      res.links.forEach(l => { const a = el('a'); a.href = l.url; a.textContent = l.label; a.target = '_blank'; a.rel = 'noopener noreferrer'; L.append(a); });
      after.append(L);
    }
    if (res.chips && res.chips.length) {
      const tiles = res.chips.every(c => c.menu);   // kategorie główne jako kafelki
      const C = el('div', 'chips' + (tiles ? ' tiles' : '')); C.setAttribute('role', 'group'); C.setAttribute('aria-label', tiles ? 'Kategorie' : 'Podpowiedzi');
      res.chips.forEach(c => {
        const b = el('button', 'chip' + (tiles ? ' tile' : '')); b.type = 'button';
        const m = tiles && c.label.match(/^(\S+)\s+(.*)$/);
        if (m) { b.append(el('span', 'ico', m[1]), el('span', null, esc(m[2]))); b.querySelector('.ico').setAttribute('aria-hidden', 'true'); } else b.textContent = c.label;
        b.addEventListener('click', () => onChip(c)); C.append(b);
      });
      after.append(C);
    }
    if (!NO_FB.test(res.intent)) {
      const F = el('div', 'fb'); F.append(el('span', null, 'Pomogło?'));
      const q = lastQuestion;
      [['👍', 'dobrze', 'Odpowiedź pomogła'], ['👎', 'zle', 'Odpowiedź nie pomogła']].forEach(([emo, val, lab]) => {
        const b = el('button'); b.type = 'button'; b.textContent = emo; b.setAttribute('aria-label', lab); b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', () => {
          const prev = (feedback.get(id) || {}).ocena || null;
          F.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          feedback.set(id, { t: new Date().toISOString(), pytanie: q, intencja: res.intent, ocena: val }); // zapisuje tylko ostatnią ocenę (US_021)
          let thx = F.querySelector('.thx'); if (!thx) { thx = el('span', 'thx'); F.append(thx); } thx.textContent = 'Dziękuję za ocenę!';
          track({ typ: 'ocena', intencja: res.intent, ocena: val });
          if (apiOn && apiUsed && prev !== val) apiFetch('/statystyki', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ typ: 'ocena', intencja: res.intent, ocena: val, poprzednia: prev }) }).catch(() => {});
        });
        F.append(b);
      });
      after.append(F);
    }
    m.append(col); log.append(m); scroll();
    const instant = reduce || !!res.emergency;          // komunikat alarmowy (112) zawsze od razu, w całości
    streamInto(bubble, md(res.text), instant, () => {
      const stick = nearBottom();
      [...after.children].forEach(x => { if (!instant) x.classList.add('appear'); });
      col.append(after); if (stick || instant) scroll();
    });
    track({ typ: 'odpowiedz', intencja: res.intent, slowa: (bot.state.log[bot.state.log.length - 1] || {}).kws || [] });
  }
  function respond(fn, payload) {
    if (busy) return; busy = true;
    if (streaming) streaming.finish();
    const myGen = gen;
    const t = el('div', 'msg bot typing'); t.setAttribute('aria-hidden', 'true');
    t.innerHTML = '<div class="avatar">AI</div><div class="col"><span class="who">Chatbot pisze…</span><div class="bubble"><i></i><i></i><i></i></div></div>';
    log.append(t); scroll();
    const minDelay = new Promise(r => setTimeout(r, reduce ? 50 : 380 + Math.random() * 300));
    const answer = ask(payload, fn).catch(e => { console.error(e); return { intent: 'blad', text: 'Ups, coś poszło nie tak po mojej stronie. Spróbuj zapytać inaczej albo napisz do organizatorów: ' + kb.kontakt.email, chips: [] }; });
    Promise.all([answer, minDelay]).then(([res]) => {
      t.remove(); if (myGen !== gen) return;
      if (payload && payload.akcja === 'wiadomosc') { remember('uzytkownik', payload.wiadomosc); remember('bot', res.text); }
      addBot(res); busy = false;
    });
  }
  function onChip(c) {
    if (!started || busy) return;
    const shown = c.menu ? c.label.replace(/^\S+\s+/, '') : c.label; addUser(shown); lastQuestion = shown;
    if (c.menu) respond(() => bot.menu(c.menu), { akcja: 'menu', id: c.menu });
    else if (c.intent) respond(() => bot.choose(c.intent), { akcja: 'wybor', id: c.intent });
    else respond(() => bot.reply(c.send || c.label), { akcja: 'wiadomosc', wiadomosc: c.send || c.label });
  }
  function start() {
    started = true; const sc = $('#startCard'); if (sc) sc.remove();
    input.disabled = false; sendBtn.disabled = false; input.placeholder = 'Zapytaj o Juwenalia…';
    respond(() => bot.start(), { akcja: 'start' }); setTimeout(() => input.focus(), 50);
  }
  document.addEventListener('click', e => { if (e.target.closest('#startBtn')) start(); });
  form.addEventListener('submit', e => {
    e.preventDefault(); const text = input.value.trim(); if (!text || !started || busy) return;
    addUser(text); lastQuestion = text; input.value = ''; respond(() => bot.reply(text), { akcja: 'wiadomosc', wiadomosc: text });
  });
  $('#btnNew').addEventListener('click', () => {
    if (streaming) streaming.finish();
    gen++; history = []; bot.reset(); feedback.clear(); log.innerHTML = startCardHTML; started = false; busy = false;
    input.disabled = true; sendBtn.disabled = true; input.value = ''; input.placeholder = 'Najpierw kliknij „Rozpocznij”';
    const b = $('#startBtn'); if (b) b.focus();
  });

  /* --- okno informacji prawnych --- */
  const info = $('#info');
  function openInfo(tab) {
    $$('#info [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $$('#info [data-sec]').forEach(s => { s.hidden = s.dataset.sec !== tab; });
    if (!info.open) info.showModal();
    info.querySelector('.dlg-body').scrollTop = 0;
  }
  document.addEventListener('click', e => {
    const o = e.target.closest('[data-open]'); if (o) { openInfo(o.dataset.open); return; }
    const t = e.target.closest('#info [data-tab]'); if (t) { openInfo(t.dataset.tab); return; }
    const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close();
  });
  $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

  /* --- panel organizatora: statystyki tej sesji (US_027) --- */
  const panel = $('#panel'); let panelTimer = null;
  let panelKey = '';                                       // klucz organizatora tylko w pamięci karty
  async function renderPanel() {
    if (!apiOn) return renderLocal();
    let r;
    try { r = await apiFetch('/statystyki', { headers: panelKey ? { 'x-panel-klucz': panelKey } : {} }); }
    catch (e) { return renderLocal('Serwer statystyk nie odpowiada – pokazuję dane tylko z tej karty.'); }
    if (r.status === 401) {
      $('#panelBody').innerHTML = `<p>Statystyki od wszystkich uczestników są chronione kluczem organizatora.</p>
        <form id="keyForm" class="keyform"><label for="panelKey">Klucz organizatora</label> <input id="panelKey" type="password" autocomplete="off" required> <button class="btn" type="submit">Pokaż</button></form>
        ${panelKey ? '<p role="alert">Nieprawidłowy klucz.</p>' : ''}`;
      $('#keyForm').addEventListener('submit', e => { e.preventDefault(); panelKey = $('#panelKey').value.trim(); renderPanel(); });
      return;
    }
    if (!r.ok) return renderLocal('Serwer statystyk jest chwilowo niedostępny – pokazuję dane tylko z tej karty.');
    const d = await r.json();
    const bars = (rows) => { const max = rows.length ? rows[0][1] : 1; return '<div class="bars">' + rows.map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><i style="width:${Math.max(6, v / max * 100)}%"></i><b>${v}</b></div>`).join('') + '</div>'; };
    const oi = Object.entries(d.ocenyIntencji || {}).filter(([, v]) => v.dobrze || v.zle).sort((a, b) => b[1].zle - a[1].zle);
    $('#panelBody').innerHTML = `
      <p class="note">Dane zbiorcze <b>od wszystkich uczestników</b> z dnia ${esc(d.dzien)} (czas polski), zapisywane przez API. Bez treści wiadomości – tylko tematy, słowa kluczowe ze słownika bota i oceny. Odświeża się co minutę.</p>
      ${d.pytania ? `
      <div class="stats"><div class="stat"><b>${d.pytania}</b><span>pytań</span></div><div class="stat"><b>${d.rozwiazane}%</b><span>rozwiązanych przez bota</span></div><div class="stat"><b>${d.nierozpoznane}</b><span>przekazanych / niezrozumianych</span></div><div class="stat"><b>${d.oceny.dobrze} / ${d.oceny.zle}</b><span>ocen 👍 / 👎</span></div></div>
      <h3>10 najczęstszych słów kluczowych (ostatnia godzina)</h3>${d.slowaOstatniaGodzina.length ? bars(d.slowaOstatniaGodzina) : '<p>Brak słów kluczowych w ostatniej godzinie.</p>'}
      <h3>Kto odpowiadał</h3><p>Model AI (Gemini): <b>${(d.zrodla || {}).model || 0}</b> · reguły: <b>${(d.zrodla || {}).reguly || 0}</b> · reguły zamiast modelu (limit lub błąd API): <b>${(d.zrodla || {}).reguly_awaria || 0}</b></p>
      <h3>Najczęstsze tematy (intencje)</h3>${bars(d.intencje)}
      <h3>Oceny według tematów</h3>${oi.length ? '<ul>' + oi.map(([k, v]) => `<li><b>${esc(k)}</b>: 👍 ${v.dobrze} / 👎 ${v.zle}</li>`).join('') + '</ul>' : '<p>Brak ocen.</p>'}
      <p><button type="button" class="btn ghost" id="exportBtn">Pobierz statystyki (JSON)</button></p>`
      : '<p><b>Brak danych z dzisiaj.</b> Nikt jeszcze nie zadał pytania.</p>'}
      <p style="font-size:.8rem;color:var(--muted)">Ostatnie odświeżenie: ${new Date().toLocaleTimeString('pl-PL')}</p>`;
    const ex = $('#exportBtn');
    if (ex) ex.addEventListener('click', () => download(d));
  }
  function download(data) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'statystyki_juwenaliowy_przyjaciel.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function renderLocal(warn) {
    const L = bot.state.log.filter(x => !/^(menu_|powitanie_start|pusta)/.test(x.intent));
    const hourAgo = Date.now() - 3600e3, recent = L.filter(x => Date.parse(x.t) >= hourAgo);
    const count = arr => { const m = {}; arr.forEach(k => { m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    const words = count(recent.flatMap(x => x.kws || [])).slice(0, 10), intents = count(L.map(x => x.intent)).slice(0, 10);
    const fails = L.filter(x => /fallback|przekazanie|nie_wiem/.test(x.intent)).length, fb = [...feedback.values()];
    const bars = (rows) => { const max = rows.length ? rows[0][1] : 1; return '<div class="bars">' + rows.map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><i style="width:${Math.max(6, v / max * 100)}%"></i><b>${v}</b></div>`).join('') + '</div>'; };
    $('#panelBody').innerHTML = `
      ${warn ? `<p class="note" role="status">${esc(warn)}</p>` : ''}
      <p class="note">Tryb lokalny: dane <b>tylko z tej karty przeglądarki</b>, odświeżane co minutę. Zbiorcze dane od wszystkich uczestników pokazuje wersja z API (README → „Wersja z API”).</p>
      ${L.length ? `
      <div class="stats"><div class="stat"><b>${L.length}</b><span>pytań</span></div><div class="stat"><b>${L.length ? Math.round((1 - fails / L.length) * 100) : 0}%</b><span>rozwiązanych przez bota</span></div><div class="stat"><b>${fails}</b><span>przekazanych / niezrozumianych</span></div><div class="stat"><b>${fb.filter(f => f.ocena === 'dobrze').length} / ${fb.filter(f => f.ocena === 'zle').length}</b><span>ocen 👍 / 👎</span></div></div>
      <h3>10 najczęstszych słów kluczowych (ostatnia godzina)</h3>${words.length ? bars(words) : '<p>Brak słów kluczowych w ostatniej godzinie.</p>'}
      <h3>Najczęstsze tematy (intencje)</h3>${bars(intents)}
      <h3>Oceny odpowiedzi</h3>${fb.length ? '<ul>' + fb.map(f => `<li>${f.ocena === 'dobrze' ? '👍' : '👎'} <b>${esc(f.intencja)}</b> – „${esc(f.pytanie)}”</li>`).join('') + '</ul>' : '<p>Brak ocen.</p>'}
      <p><button type="button" class="btn ghost" id="exportBtn">Pobierz statystyki (JSON)</button></p>`
      : '<p><b>Brak danych.</b> Nikt jeszcze nie zadał pytania w tej sesji albo bot był niedostępny.</p>'}
      <p style="font-size:.8rem;color:var(--muted)">Ostatnie odświeżenie: ${new Date().toLocaleTimeString('pl-PL')}</p>`;
    const ex = $('#exportBtn');
    if (ex) ex.addEventListener('click', () => {
      download({ wygenerowano: new Date().toISOString(), pytania: L.map(x => ({ czas: x.t, intencja: x.intent, encje: x.entities, slowa: x.kws })), oceny: fb });
    });
  }
  function openPanel() { renderPanel(); if (!panel.open) panel.showModal(); clearInterval(panelTimer); panelTimer = setInterval(renderPanel, 60000); }
  panel.addEventListener('close', () => { clearInterval(panelTimer); if (location.hash === '#panel') history.replaceState(null, '', location.pathname + location.search); });
  $('#btnPanel').addEventListener('click', openPanel);
  if (location.hash === '#panel') openPanel();
})();
