(function () {
  let revision = 0, pending = null;
  // Last answer per account, kept on this device too: the panel shows at once
  // when Learn opens (even right after signing in), then quietly updates when
  // the server answers. It's fetched while the loading screen is still up.
  const mem = new Map();
  const cacheKey = uid => 'knoxReviewCache.' + uid;
  const cache = {
    get(uid) { if (mem.has(uid)) return mem.get(uid); try { const v = JSON.parse(localStorage.getItem(cacheKey(uid)) || 'null'); if (v && Array.isArray(v.items)) { mem.set(uid, v); return v; } } catch {} return undefined; },
    set(uid, v) { mem.set(uid, v); try { localStorage.setItem(cacheKey(uid), JSON.stringify(v)); } catch {} },
  };
  // Each topic wears an icon for its subject (knox-icons.js), checked in order.
  const SUBJECTS = [
    [/essay|\bthesis\b|writing|paragraph|grammar|sentence|punctuation|citation|spelling/i, 'pencil'],
    [/reading|novel|poem|poetry|story|character|theme|literature|shakespeare|author|vocab/i, 'book'],
    [/\b(dna|genes?|genetic|heredity|chromosome|cells?|mitosis)\b/i, 'dna'],
    [/circuit|electric|current|voltage|batter|bulb|magnet|energy|force|motion|physics|gravity|wave/i, 'bulb'],
    [/\bmaps?\b|continent|countr|climate|weather|water cycle|evapor|condens|precipit|geograph|earth|ocean|region/i, 'globe'],
    [/atom|molecule|chemical|reaction|element|compound|acid|chem|\bions?\b/i, 'flask'],
    [/planet|space|solar|\bstars?\b|orbit|galax/i, 'rocket'],
    [/plant|photosynth|ecosystem|biolog|animal|organism|food (chain|web)|habitat/i, 'leaf'],
    [/heart|human body|body system|digest|organs?\b|blood|muscle|lung|health|nutrition/i, 'heart'],
    [/\bwars?\b|history|revolution|empire|ancient|government|constitution|civil|president|amendment|treaty|colon/i, 'columns'],
    [/\bdata\b|statistic|mean|median|mode\b|survey|probab/i, 'chart'],
    [/fraction|denominator|numerator|equation|algebra|math|number|percent|ratio|decimal|geometr|angle|triangle|area|slope|integer|multipl|divi|exponent|calculus|derivative|graph/i, 'math'],
  ];
  const topicIcon = item => (SUBJECTS.find(([re]) => re.test(item.label + ' ' + item.focus)) || [, 'brain'])[1];
  const field = () => document.getElementById('appChatInput');
  function hide() {
    revision++; pending = null;
    document.querySelector('dialog.lr-dialog[open]')?.close();
    entries(null);
  }
  function same(uid, view, rev) {
    return revision === rev && window.currentUser?.uid === uid && window._appViewVersion === view && window._learnModeActive;
  }
  async function request(user, body) {
    const token = await user.getIdToken();
    const response = await fetch('/api/me?route=learn-review', {
      method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type':'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Review topics could not be loaded.');
    return {items:Array.isArray(data.items) ? data.items : [],enabled:data.enabled!==false};
  }
  // Knox's own icon (knox-icons.js), not the system emoji.
  function icon() {
    const tile = document.createElement('span'); tile.className = 'lr-icon'; tile.setAttribute('aria-hidden', 'true');
    tile.innerHTML = window.KI ? window.KI('refresh') : '';
    return tile;
  }
  // Where Review lives (user, Dec 16: "remove it, put it somewhere else"): not on the home screen,
  // but a Review button in Learn's top banner (with how many topics) and "Review from your lessons"
  // in the + menu, which is there even if the banner was hidden. Both open the list in a pop-up,
  // where each topic starts a review and review memory turns off (the privacy page promises that).
  const CLOSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sorted = items => [...items].sort((a, b) => a.dueAt - b.dueAt);
  const whenText = item => item.dueAt <= Date.now() ? 'Ready now' : new Date(item.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const topics = n => n + (n === 1 ? ' topic' : ' topics');
  function entries(data) {
    const n = data ? data.items.length : 0, on = !!data && !!window.currentUser && window._learnModeActive;
    const btn = document.getElementById('lrBannerBtn');
    if (btn) {
      if (!btn.dataset.ready && window.KI) { btn.dataset.ready = '1'; btn.insertAdjacentHTML('afterbegin', window.KI('refresh', { tint: false })); }
      btn.hidden = !on || (data.enabled && !n); // nothing to review: just the + menu has it
      const count = btn.querySelector('.lr-n'); count.textContent = n ? String(n) : 'Off'; count.hidden = !n && data?.enabled !== false;
      btn.setAttribute('aria-label', 'Review from your lessons' + (n ? ': ' + topics(n) : data && !data.enabled ? ' (review memory is off)' : ''));
    }
    const item = document.querySelector('#appPlusMenu [data-cb="review"]');
    if (item) {
      item.hidden = !on;
      const small = item.querySelector('small');
      if (small && data) small.textContent = !data.enabled ? 'Review memory is off' : n ? topics(n) + ' to practice' : 'Tricky skills show up here';
    }
  }
  function startReview(item, user, view, rev) {
    if (!same(user.uid, view, rev)) return;
    document.querySelector('dialog.lr-dialog[open]')?.close();
    window.openLearnMode(); window._learnStyle = 'quiz';
    const text = 'Help me review ' + item.label + '. Start with one fresh application question, then adapt to my answer.';
    const input = field(); if (!input) return;
    input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus();
    pending = { uid: user.uid, sessionId: window._learnSessionId, id: item.id, text };
  }
  function render(data, user, view, rev) {
    cache.set(user.uid, data);
    if (!same(user.uid, view, rev)) return;
    entries(data);
    const d = document.querySelector('dialog.lr-dialog[open]');
    if (d) fillList(d, data, user, view, rev);
  }
  // The whole list, in a pop-up over the home (Knox's look: a card with a darker edge, one X).
  function openList(user, view, rev) {
    if (!same(user.uid, view, rev)) return;
    let d = document.querySelector('dialog.lr-dialog');
    if (!d) {
      d = el('dialog', 'lr-dialog'); d.setAttribute('aria-labelledby', 'lrDialogTitle');
      d.addEventListener('click', e => { if (e.target === d) d.close(); }); // a tap outside the card closes it
      document.body.append(d);
    }
    fillList(d, cache.get(user.uid) || { items: [], enabled: true }, user, view, rev);
    if (!d.open) d.showModal();
  }
  function fillList(d, data, user, view, rev) {
    const { items, enabled } = data;
    const card = el('div', 'lr-card');
    const head = el('div', 'lr-head'), title = el('h2', 'lr-title', 'Review from your lessons'); title.id = 'lrDialogTitle';
    const x = el('button', 'lr-x'); x.type = 'button'; x.innerHTML = CLOSE; x.setAttribute('aria-label', 'Close'); x.onclick = () => d.close();
    head.append(icon(), title, x);
    const intro = el('p', 'lr-intro', !enabled ? 'Review memory is off. Learn still works normally.' : items.length
      ? 'Skills that were tricky last time. Knox asks you a fresh question on one.'
      : 'Skills that need another try will show up here, so you can practice them later.');
    const status = el('p', 'lr-status'); status.setAttribute('role', 'status');
    const list = el('div', 'lr-items');
    for (const item of sorted(items)) {
      const row = el('div', 'lr-item'), copy = el('div', 'lr-copy');
      const due = item.dueAt <= Date.now();
      copy.append(el('strong', '', item.label), el('p', '', item.focus), el('small', due ? 'due' : '', due ? 'Ready now' : 'Next review ' + whenText(item)));
      const badge = el('span', 'lr-item-icon'); badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = window.KI ? window.KI(topicIcon(item), { tint: false }) : '';
      const actions = el('div', 'lr-actions');
      const review = el('button', 'lr-start', 'Review →'); review.type = 'button'; review.setAttribute('aria-label', 'Review ' + item.label);
      review.onclick = () => startReview(item, user, view, rev);
      const remove = el('button', 'lr-remove', '×'); remove.type = 'button'; remove.setAttribute('aria-label', 'Remove ' + item.label + ' from review');
      remove.onclick = async () => {
        if (!same(user.uid, view, rev)) return;
        remove.disabled = true; review.disabled = true;
        try { render(await request(user, { remove: item.id }), user, view, rev); }
        catch { if (same(user.uid, view, rev)) { status.textContent = 'Could not remove this topic. Try again.'; remove.disabled = false; review.disabled = false; } }
      };
      actions.append(review); row.append(badge, copy, actions, remove); list.append(row);
    }
    const toggle = el('button', 'lr-toggle'); toggle.type = 'button';
    toggle.innerHTML = (window.KI ? window.KI(enabled ? 'xcircle' : 'refresh', { tint: false }) : '') + '<span>' + (enabled ? 'Turn off review memory' : 'Turn on review memory') + '</span>';
    toggle.onclick = async () => {
      if (!same(user.uid, view, rev)) return; toggle.disabled = true;
      try { render(await request(user, { enabled: !enabled }), user, view, rev); }
      catch { if (same(user.uid, view, rev)) { status.textContent = 'Could not update review memory. Try again.'; toggle.disabled = false; } }
    };
    card.append(head, intro, list, toggle, status);
    d.replaceChildren(card);
  }
  async function refresh() {
    const user = window.currentUser, view = window._appViewVersion, rev = ++revision;
    if (!user || !window._learnModeActive) { hide(); return; }
    let known = cache.get(user.uid), fresh = false;
    if (!known && prefetching?.uid === user.uid) { known = await prefetching.promise.catch(() => null); fresh = !!known; }
    if (!same(user.uid, view, rev)) return;
    // Known topics show at once; with nothing known yet, nothing shows until
    // the answer (no placeholder that appears and then changes or vanishes).
    if (known) render(known, user, view, rev);
    if (fresh) return; // just fetched at sign-in
    try { const data = await request(user); cache.set(user.uid, data); render(data, user, view, rev); }
    catch {} // keeps what it showed
  }
  window.learnReviewUI = {
    refresh, hide,
    open: () => { const u = window.currentUser; if (u && window._learnModeActive) openList(u, window._appViewVersion, revision); },
    targetFor: (text,uid,sessionId) => pending?.uid === uid && pending.sessionId === sessionId && pending.text === text ? pending.id : undefined,
    used: (id,uid,sessionId) => { if(pending?.id===id && pending.uid===uid && pending.sessionId===sessionId) pending=null; },
  };
  // As soon as the account is known (during the loading screen), get its topics.
  let prefetching = null;
  function prefetch() {
    const user = window.currentUser; if (!user) { prefetching = null; return; }
    const promise = request(user).then(data => { cache.set(user.uid, data); return data; });
    prefetching = { uid: user.uid, promise };
    promise.catch(() => {});
  }
  window.addEventListener('knox-auth-changed', () => { hide(); prefetch(); if(window.currentUser && window._learnModeActive) refresh(); });
})();
