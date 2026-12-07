// knox-make.js — Mega Knox: Knox makes study pictures and printable worksheets
// (January 2027). The server side is api/_make.js, reached through
// /api/generate-flashcards with { make: 'image' | 'worksheet', … }.
//
//   knoxMake.picture({ prompt, use: 'card' | 'answer', context, onUse })
//     A window to make a study picture: Download it, or (Flashcards) put it on a card.
//   knoxMake.worksheet({ topic, context })
//     A window to make a worksheet, then the printable sheet with an answer key.
//
// Under each Ask Knox answer, the 🎨 and 📝 buttons call appMakePicture /
// appMakeWorksheet with that answer. Free and Plus members see what Mega
// Knox can do instead (no See the plans button in the iPhone app).
(() => {
  const API = '/api/generate-flashcards';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const oneLine = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const inApp = () => document.documentElement.classList.contains('native-app');
  const BADGE = '<div class="km-badge"><span>💎 Mega Knox</span></div>';
  const X = '<button type="button" class="km-x" data-km="close" aria-label="Close">✕</button>';
  let closeOpen = null; // closes whichever Knox makes window is open

  // A Knox pop-up (the same card as Flashcards' dialogs, in Mega purple).
  function modal(html, { onClose } = {}) {
    closeOpen?.();
    const prev = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'fc-modal km-modal';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'kmTitle');
    wrap.innerHTML = `<div class="fc-modal-card km-card">${X}${html}</div>`;
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    function close() {
      if (!wrap.isConnected) return;
      wrap.remove(); document.removeEventListener('keydown', onKey, true);
      if (closeOpen === close) closeOpen = null;
      onClose?.(); prev?.focus?.({ preventScroll: true });
    }
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('click', e => { if (e.target.closest('[data-km="close"]')) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    closeOpen = close;
    return { wrap, close, $: s => wrap.querySelector(s) };
  }

  function upsell(kind) {
    const m = modal(`${BADGE}<h2 id="kmTitle">${kind === 'image' ? 'Knox can draw it for you' : 'Knox can make you a worksheet'}</h2>
      <p class="km-sub">With <b>Mega Knox</b>, Knox draws study pictures for your notes and flashcards, and makes printable practice worksheets on exactly what you’re working on, with an answer key.</p>
      <div class="fc-modal-actions">${inApp() ? '<button type="button" class="fc-btn primary" data-km="close">OK</button>'
        : '<button type="button" class="fc-btn" data-km="close">Not now</button><button type="button" class="fc-btn primary" data-km="plans">See the plans</button>'}</div>`);
    m.wrap.addEventListener('click', e => { if (e.target.closest('[data-km="plans"]')) { m.close(); window.goToPricing?.(); } });
    m.$('.fc-btn.primary')?.focus();
  }

  // Signed in and Mega Knox? Otherwise sign up, or see what Mega Knox does.
  function ready(kind) {
    if (!window.currentUser?.getIdToken) { window.openAuthModal?.('signup'); return false; }
    if (window.userTier !== 'mega') { upsell(kind); return false; }
    return true;
  }

  async function request(body, signal) {
    const token = await window.currentUser.getIdToken();
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body), signal });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const err = Error(data.error || 'Knox couldn’t make that right now. Please try again.'); err.mega = data.mega === true; throw err; }
    return data;
  }

  // Shared by both windows: the loading box, the error line and a request
  // that can be cancelled (closing the window cancels it).
  function runner(m, kind, onDone) {
    let busy = null;
    const error = text => { const e = m.$('#kmError'); e.textContent = text || ''; e.hidden = !text; };
    async function run(body, loading) {
      busy?.abort();
      const ctrl = busy = new AbortController();
      error(''); m.wrap.classList.add('km-busy'); m.$('#kmStage').innerHTML = loading; m.$('#kmStage').hidden = false;
      const timer = setTimeout(() => ctrl.abort(), 70000);
      try { const data = await request(body, ctrl.signal); if (busy === ctrl) onDone(data); }
      catch (err) {
        if (busy !== ctrl || !m.wrap.isConnected) return;
        if (err.mega) { m.close(); upsell(kind); return; }
        m.$('#kmStage').hidden = true;
        error(err.name === 'AbortError' ? 'Knox took too long on that one. Please try again.' : err.message);
      } finally {
        clearTimeout(timer);
        if (busy === ctrl) { busy = null; m.wrap.classList.remove('km-busy'); }
      }
    }
    return { run, error, cancel: () => busy?.abort() };
  }
  const loadingHtml = (title, note) => `<div class="km-loading"><span class="km-spin" aria-hidden="true"></span><b>${title}</b><span>${note}</span></div>`;
  const fileName = s => 'knox-' + (oneLine(s, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'picture');

  // ── Pictures ──────────────────────────────────────────────────────────
  function picture({ prompt = '', use = 'answer', context = '', onUse = null, useLabel = 'Use on this card' } = {}) {
    if (!ready('image')) return;
    let image = '', job;
    const m = modal(`${BADGE}<h2 id="kmTitle">Make a picture</h2>
      <p class="km-sub">Tell Knox what to show. It draws a clear, textbook-style study picture${use === 'card' ? ' for this card' : ''}.</p>
      <textarea class="km-input" id="kmPrompt" rows="3" maxlength="600" aria-label="What the picture should show" placeholder="e.g. the parts of a plant cell, labeled">${esc(oneLine(prompt, 600))}</textarea>
      <div class="km-stage" id="kmStage" aria-live="polite" hidden></div>
      <p class="km-error" id="kmError" role="alert" hidden></p>
      <div class="fc-modal-actions" id="kmActions"></div>`, { onClose: () => job?.cancel() });
    const actions = () => {
      m.$('#kmActions').innerHTML = !image
        ? '<button type="button" class="fc-btn primary" data-km="make">🎨 Make it</button>'
        : `<button type="button" class="fc-btn" data-km="make">Try again</button><a class="fc-btn${onUse ? '' : ' primary'}" data-km="download" download="${fileName(m.$('#kmPrompt').value)}.jpg">Download</a>${onUse ? `<button type="button" class="fc-btn primary" data-km="use">${esc(useLabel)}</button>` : ''}`;
      const a = m.$('[data-km="download"]'); if (a) a.href = image;
    };
    job = runner(m, 'image', data => {
      image = data.image;
      m.$('#kmStage').innerHTML = '<img class="km-pic" alt="">';
      const img = m.$('.km-pic'); img.src = image; img.alt = 'Knox’s picture of ' + oneLine(m.$('#kmPrompt').value, 120);
      actions();
    });
    m.wrap.addEventListener('click', async e => {
      const b = e.target.closest('[data-km]'); if (!b) return;
      if (b.dataset.km === 'make') {
        const text = m.$('#kmPrompt').value.trim();
        if (text.length < 3) { job.error('Tell Knox what the picture should show.'); m.$('#kmPrompt').focus(); return; }
        image = ''; actions();
        job.run({ make: 'image', prompt: text, use, ...(context ? { context: String(context).slice(0, 3000) } : {}) },
          loadingHtml('Knox is drawing your picture…', 'This takes about 20 seconds.'));
      }
      if (b.dataset.km === 'use' && onUse) {
        b.disabled = true;
        try { await onUse(image); m.close(); }
        catch (err) { job.error(err.message || 'Knox couldn’t use that picture.'); b.disabled = false; }
      }
    });
    m.$('#kmPrompt').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); m.$('[data-km="make"]')?.click(); } });
    actions();
    const box = m.$('#kmPrompt'); box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  }

  // ── Worksheets ────────────────────────────────────────────────────────
  function worksheet({ topic = '', context = '', count = 10 } = {}) {
    if (!ready('worksheet')) return;
    let job;
    const m = modal(`${BADGE}<h2 id="kmTitle">Make a worksheet</h2>
      <p class="km-sub">Knox writes practice problems on what you’re working on, with an answer key. Print it or save it as a PDF.</p>
      <textarea class="km-input" id="kmTopic" rows="3" maxlength="600" aria-label="What the worksheet is on" placeholder="e.g. solving two-step equations">${esc(oneLine(topic, 600))}</textarea>
      <div class="km-field"><span class="km-label">How many problems?</span><div class="km-chips" role="group" aria-label="How many problems">${[5, 10, 15, 20].map(n => `<button type="button" class="km-chip${n === count ? ' on' : ''}" data-count="${n}" aria-pressed="${n === count}">${n}</button>`).join('')}</div></div>
      <div class="km-stage" id="kmStage" aria-live="polite" hidden></div>
      <p class="km-error" id="kmError" role="alert" hidden></p>
      <div class="fc-modal-actions"><button type="button" class="fc-btn primary" data-km="make">📝 Make it</button></div>`, { onClose: () => job?.cancel() });
    job = runner(m, 'worksheet', data => {
      const text = m.$('#kmTopic').value.trim();
      m.close();
      showSheet(data.worksheet, { topic: text, context, count });
    });
    m.wrap.addEventListener('click', e => {
      const chip = e.target.closest('[data-count]');
      if (chip) {
        count = +chip.dataset.count;
        m.wrap.querySelectorAll('[data-count]').forEach(c => { const on = c === chip; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
        return;
      }
      if (!e.target.closest('[data-km="make"]')) return;
      const text = m.$('#kmTopic').value.trim();
      if (text.length < 3) { job.error('Tell Knox what the worksheet is on.'); m.$('#kmTopic').focus(); return; }
      job.run({ make: 'worksheet', topic: text, count, ...(context ? { context: String(context).slice(0, 3000) } : {}) },
        loadingHtml('Knox is writing your worksheet…', count > 10 ? 'This takes about 30 seconds.' : 'This takes about 20 seconds.'));
    });
    m.$('#kmTopic').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); m.$('[data-km="make"]')?.click(); } });
    const box = m.$('#kmTopic'); box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  }

  const spaceHtml = p => p.choices.length ? `<ol class="km-choices" type="A">${p.choices.map(c => `<li>${esc(c)}</li>`).join('')}</ol>`
    : p.space === 'line' ? '<div class="km-write line"><span>Answer:</span><i></i></div>'
    : p.space === 'box' ? '<div class="km-write box" aria-label="Show your work"></div>'
    : '<div class="km-write lines"><i></i><i></i><i></i></div>';

  // The worksheet, on a sheet of paper. Print prints only the sheet (and the
  // answer key on its own page, if it's on).
  function showSheet(ws, again) {
    closeOpen?.();
    const prev = document.activeElement, title = document.title;
    const wrap = document.createElement('div');
    wrap.className = 'km-sheet-wrap';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Your worksheet');
    wrap.innerHTML = `<div class="km-sheet-bar">
        <button type="button" class="fc-btn small" data-km="close">✕ Close</button>
        <span class="km-sheet-gap"></span>
        <label class="km-key-toggle"><input type="checkbox" id="kmKey" checked> Answer key</label>
        <button type="button" class="fc-btn small" data-km="again">Make another</button>
        <button type="button" class="fc-btn small primary" data-km="print">🖨️ Print or save PDF</button>
      </div>
      <div class="km-sheet-scroll"><article class="km-sheet">
        <div class="km-sheet-who"><span>Name<i></i></span><span>Date<i></i></span></div>
        <h1>${esc(ws.title)}</h1>
        ${ws.subject ? `<p class="km-sheet-subject">${esc(ws.subject)}</p>` : ''}
        ${ws.instructions ? `<p class="km-sheet-inst">${esc(ws.instructions)}</p>` : ''}
        <ol class="km-problems">${ws.problems.map(p => `<li><div class="km-q">${esc(p.question)}</div>${spaceHtml(p)}</li>`).join('')}</ol>
        <section class="km-key"><h2>Answer key</h2><ol>${ws.problems.map(p => `<li>${esc(p.answer)}</li>`).join('')}</ol></section>
        <p class="km-sheet-foot">Made with Knox Knows</p>
      </article></div>`;
    const html = document.documentElement;
    const afterPrint = () => { html.classList.remove('km-printing'); document.title = title; };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    function close() {
      if (!wrap.isConnected) return;
      wrap.remove(); afterPrint();
      document.removeEventListener('keydown', onKey, true); removeEventListener('afterprint', afterPrint);
      if (closeOpen === close) closeOpen = null;
      prev?.focus?.({ preventScroll: true });
    }
    wrap.addEventListener('change', e => { if (e.target.id === 'kmKey') wrap.classList.toggle('km-no-key', !e.target.checked); });
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-km]'); if (!b) return;
      if (b.dataset.km === 'close') close();
      if (b.dataset.km === 'again') { close(); worksheet(again); }
      if (b.dataset.km === 'print') {
        html.classList.add('km-printing');
        document.title = ws.title; // the PDF's file name
        addEventListener('afterprint', afterPrint, { once: true });
        window.print();
      }
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    closeOpen = close;
    wrap.querySelector('[data-km="print"]').focus();
  }

  // Under an Ask Knox answer: make a picture or a worksheet from that answer.
  const fromAnswer = fbId => {
    const p = window._fbPayloads?.[fbId] || {};
    return { what: oneLine(p.question, 300), context: String(p.answer || '').slice(0, 3000) };
  };
  window.appMakePicture = fbId => { const a = fromAnswer(fbId); picture({ prompt: a.what, use: 'answer', context: a.context }); };
  window.appMakeWorksheet = fbId => { const a = fromAnswer(fbId); worksheet({ topic: a.what, context: a.context }); };

  window.knoxMake = { picture, worksheet, showSheet };
})();
