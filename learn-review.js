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
  // × hides the panel until a new topic shows up (per account, this device).
  const hideKey = uid => 'knoxReviewHidden.' + uid;
  const topicsSig = items => items.map(i => i.id).sort().join(',') || 'none';
  const hiddenFor = (uid, items) => { try { return localStorage.getItem(hideKey(uid)) === topicsSig(items); } catch { return false; } };
  const panel = () => document.getElementById('learnReviewPanel');
  const field = () => document.getElementById('appChatInput');
  function hide() {
    revision++; pending = null;
    document.querySelector('dialog.lr-dialog[open]')?.close();
    const p = panel(); if (p) { p.hidden = true; p.replaceChildren(); }
    document.getElementById('welcomeScreen')?.classList.remove('has-learn-review');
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
  // Learn's review card is one row, like Ask Knox's "Pick up" (user, Dec 16: "just do what Ask
  // Knox does"): Review · the next topic · Ready now → ×. One tap starts that review. "2 topics"
  // opens the whole list in a pop-up (each topic's Review and remove, and turning review memory
  // off: the privacy page promises those are here), so the home never grows or needs scrolling.
  const ARROW = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const CLOSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sorted = items => [...items].sort((a, b) => a.dueAt - b.dueAt);
  const whenText = item => item.dueAt <= Date.now() ? 'Ready now' : new Date(item.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  function startReview(item, user, view, rev) {
    if (!same(user.uid, view, rev)) return;
    document.querySelector('dialog.lr-dialog[open]')?.close();
    window.openLearnMode(); window._learnStyle = 'quiz';
    const text = 'Help me review ' + item.label + '. Start with one fresh application question, then adapt to my answer.';
    const input = field(); if (!input) return;
    input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus();
    pending = { uid: user.uid, sessionId: window._learnSessionId, id: item.id, text };
  }
  // The row's frame: the same pill as Pick up (knox-memory.css), in Learn's purple.
  function rowFrame(p) {
    p.replaceChildren(); p.hidden = false;
    document.getElementById('welcomeScreen')?.classList.add('has-learn-review');
    const wrap = el('div', 'kmem-pick learn lr-row'), inner = el('div', 'kmem-pick-in'), pill = el('div', 'kmem-pick-pill');
    inner.append(pill); wrap.append(inner); p.append(wrap);
    return pill;
  }
  const lead = () => { const f = document.createDocumentFragment(); const ic = el('span', 'kmem-pick-ic'); ic.innerHTML = window.KI ? window.KI('refresh', { tint: false }) : ''; f.append(ic, el('span', 'kmem-pick-lead', 'Review')); return f; };
  // While the topics load: the same row, gently pulsing, nothing to tap yet.
  function placeholder(user, view, rev) {
    const p = panel(); if (!p || !same(user.uid, view, rev)) return;
    const pill = rowFrame(p); pill.classList.add('lr-loading');
    const go = el('div', 'kmem-pick-go'); go.append(lead(), el('b', 'kmem-pick-title', 'Review from your lessons'));
    pill.append(go);
  }
  // Hidden with ×: a small pill in the same spot brings the row back.
  function peek(data, user, view, rev) {
    const p = panel(); if (!p) return;
    p.replaceChildren(); document.getElementById('welcomeScreen')?.classList.remove('has-learn-review');
    const n = data.items.length;
    if (!n) { p.hidden = true; return; }
    p.hidden = false;
    const b = el('button', 'lr-peek'); b.type = 'button';
    b.setAttribute('aria-label', 'Show Review from your lessons');
    b.append(icon(), el('span', '', n + (n === 1 ? ' review topic' : ' review topics')));
    b.onclick = () => {
      if (!same(user.uid, view, rev)) return;
      try { localStorage.removeItem(hideKey(user.uid)); } catch {}
      render(data, user, view, rev);
      panel()?.querySelector('.kmem-pick-go')?.focus({ preventScroll: true });
    };
    p.append(b);
  }
  function render(data, user, view, rev) {
    cache.set(user.uid, data);
    const { items, enabled } = data;
    const p = panel(); if (!p || !same(user.uid, view, rev)) return;
    if (document.querySelector('dialog.lr-dialog[open]')) fillList(document.querySelector('dialog.lr-dialog[open]'), data, user, view, rev);
    // Nothing to review (like Pick up with no recent chat): no row.
    if (enabled && !items.length) { p.hidden = true; p.replaceChildren(); document.getElementById('welcomeScreen')?.classList.remove('has-learn-review'); return; }
    if (hiddenFor(user.uid, items)) { peek(data, user, view, rev); return; }
    const pill = rowFrame(p);
    const next = sorted(items)[0];
    const go = el('button', 'kmem-pick-go'); go.type = 'button';
    if (next) {
      go.append(lead(), el('b', 'kmem-pick-title', next.label), el('span', 'kmem-pick-when', whenText(next)));
      go.insertAdjacentHTML('beforeend', ARROW);
      go.setAttribute('aria-label', 'Review ' + next.label + ', ' + whenText(next));
      go.onclick = () => startReview(next, user, view, rev);
    } else { // review memory is off: the row opens the list, where it turns back on
      go.append(lead(), el('b', 'kmem-pick-title lr-off', 'Review memory is off'));
      go.onclick = () => openList(user, view, rev);
    }
    const count = el('button', 'lr-count', items.length ? items.length + (items.length === 1 ? ' topic' : ' topics') : 'Turn on');
    count.type = 'button';
    count.setAttribute('aria-label', items.length ? 'See all review topics' : 'Turn review memory back on');
    count.onclick = () => openList(user, view, rev);
    const x = el('button', 'kmem-pick-x'); x.type = 'button'; x.innerHTML = CLOSE;
    x.title = 'Hide'; x.setAttribute('aria-label', 'Hide Review from your lessons');
    x.onclick = () => {
      try { localStorage.setItem(hideKey(user.uid), topicsSig(items)); } catch {}
      peek(data, user, view, rev);
      field()?.focus();
    };
    pill.append(go, count, x);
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
    catch { if (same(user.uid,view,rev)) { const p=panel(); if(p) p.hidden=true; document.getElementById('welcomeScreen')?.classList.remove('has-learn-review'); } }
  }
  window.learnReviewUI = {
    refresh, hide,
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
