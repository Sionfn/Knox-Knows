// chatbar.js — the Ask Knox bar, laid out like the iPhone app's:
//   [+]  Ask Knox anything...  [mic] [send]
// + opens a small menu (Take a photo on phones, Photo or file, Calculator), so
// the bar no longer shows unlabeled icons. The mic types what you say, using
// the browser's own dictation (no AI cost). Browsers without it (Firefox,
// Brave) just don't show the mic.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const plus = $('appPlusBtn'), menu = $('appPlusMenu'), input = $('appChatInput'), box = $('inputBox'), mic = $('appMicBtn');
  if (!plus || !menu || !input) return;

  // ── The + menu ──────────────────────────────────────────────
  // "Take a photo" opens the camera straight away, which only phones and
  // tablets can do (computers would just show the file picker twice).
  const touch = window.matchMedia ? matchMedia('(hover: none) and (pointer: coarse)') : { matches: false };
  const cam = menu.querySelector('[data-cb="camera"]');
  const syncCamera = () => { if (cam) cam.hidden = !touch.matches; };
  syncCamera();
  touch.addEventListener?.('change', syncCamera);

  const items = () => [...menu.querySelectorAll('.cb-item')].filter(b => !b.hidden);
  function openMenu(focusFirst) {
    stopVoice(true);
    menu.hidden = false;
    plus.setAttribute('aria-expanded', 'true');
    if (focusFirst) items()[0]?.focus();
  }
  function closeMenu(refocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    plus.setAttribute('aria-expanded', 'false');
    if (refocus) plus.focus();
  }
  // A keyboard press (detail 0) moves focus into the menu; a tap leaves it on +.
  plus.addEventListener('click', e => { if (menu.hidden) openMenu(e.detail === 0); else closeMenu(); });
  plus.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); openMenu(true); }
  });
  menu.addEventListener('click', e => {
    const it = e.target.closest('.cb-item');
    if (!it) return;
    closeMenu();
    // Still inside the tap, so the browser lets the file picker / camera open.
    if (it.dataset.cb === 'camera') $('appCameraInput')?.click();
    else if (it.dataset.cb === 'file') $('appFileInput')?.click();
    else if (it.dataset.cb === 'calc') window.openCalc?.();
    else if (it.dataset.cb === 'review') window.learnReviewUI?.open(); // Learn only (learn-review.js)
  });
  menu.addEventListener('keydown', e => {
    const list = items(), i = list.indexOf(document.activeElement);
    const go = k => { e.preventDefault(); list[(k + list.length) % list.length]?.focus(); };
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Tab') closeMenu();
  });
  // Tapping anywhere else closes it.
  document.addEventListener('pointerdown', e => {
    if (!menu.hidden && !menu.contains(e.target) && !plus.contains(e.target)) closeMenu();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeMenu(true); });
  addEventListener('resize', () => closeMenu());

  // ── Voice typing ────────────────────────────────────────────
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const LISTEN = 'Listening… say your question';
  const IDLE = 'Talk instead of typing', ON = 'Stop listening';
  let rec = null, base = '', said = '', quiet = 0, prevPh = '';
  // Brave has the API but always fails, so it's treated like Firefox.
  const works = !!SR && !navigator.brave;
  if (mic && works) mic.hidden = false;

  let noteT = 0;
  function note(text) {
    let n = $('appVoiceNote');
    if (!n) {
      n = document.createElement('div');
      n.id = 'appVoiceNote'; n.className = 'kx-photo-note'; n.setAttribute('role', 'status');
      box?.before(n);
    }
    n.textContent = text; n.hidden = false;
    clearTimeout(noteT); noteT = setTimeout(() => { n.hidden = true; }, 6000);
  }

  function write() {
    const words = said ? said.charAt(0).toUpperCase() + said.slice(1) : '';
    const text = base ? base + (words && !/\s$/.test(base) ? ' ' : '') + (said || '') : words;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true })); // grows the box like typing does
  }
  // Stops by itself after a quiet stretch, so it never keeps listening in the background.
  const bump = () => { clearTimeout(quiet); quiet = setTimeout(() => stopVoice(false), 7000); };

  function finish() {
    clearTimeout(quiet);
    rec = null;
    if (!mic) return;
    mic.classList.remove('is-on');
    mic.setAttribute('aria-pressed', 'false');
    mic.setAttribute('aria-label', IDLE);
    box?.classList.remove('cb-listening');
    if (input.placeholder === LISTEN) input.placeholder = prevPh;
  }
  // drop: the question is being sent, so late words must not refill the box.
  function stopVoice(drop) {
    if (!rec) return;
    const r = rec;
    if (drop) { r.onresult = null; finish(); }
    try { drop ? r.abort() : r.stop(); } catch (_) { finish(); }
  }
  function startVoice() {
    if (rec || !works) return;
    closeMenu();
    let r;
    try { r = new SR(); } catch (_) { return; }
    r.lang = navigator.language || 'en-US';
    // Chrome on Android repeats earlier words in continuous mode; one sentence at a time there.
    r.continuous = !/Android/i.test(navigator.userAgent || '');
    r.interimResults = true;
    r.onresult = e => {
      if (rec !== r) return;
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      said = text.replace(/\s+/g, ' ').trim();
      write();
      bump();
    };
    r.onerror = e => {
      if (rec !== r) return;
      const err = e && e.error;
      if (err === 'not-allowed') note('Knox needs your microphone to hear you. Allow it for this site in your browser settings, then tap the mic again.');
      else if (err === 'audio-capture') note('No microphone found. You can still type your question.');
      else if (err === 'network') note('Voice typing couldn’t connect. Check your internet and try again.');
      else if (err === 'service-not-allowed' || err === 'language-not-supported') {
        if (mic) mic.hidden = true; // this browser can't do it, so stop offering it
        note('Voice typing doesn’t work in this browser. You can still type your question.');
      }
      // 'no-speech' and 'aborted' just end quietly.
    };
    r.onend = () => { if (rec === r) finish(); };
    base = input.value; said = '';
    try { r.start(); } catch (_) { return; }
    rec = r;
    mic.classList.add('is-on');
    mic.setAttribute('aria-pressed', 'true');
    mic.setAttribute('aria-label', ON);
    box?.classList.add('cb-listening');
    prevPh = input.placeholder;
    if (!input.value) input.placeholder = LISTEN;
    bump();
  }

  if (mic && works) {
    input.addEventListener('beforeinput', () => stopVoice(true));
    document.addEventListener('pointerdown', e => {
      if (rec && !box?.contains(e.target)) stopVoice(true);
    }, true);
    document.addEventListener('focusin', e => {
      if (rec && !box?.contains(e.target)) stopVoice(true);
    });
    window.addEventListener('popstate', () => stopVoice(true));
    window.addEventListener('knox-auth-changed', () => stopVoice(true));
    mic.addEventListener('click', () => { if (rec) stopVoice(false); else startVoice(); });
    // Sending (the button or Enter) ends listening first, before the box is cleared.
    document.addEventListener('click', e => { if (rec && e.target.closest?.('#appSendBtn')) stopVoice(true); }, true);
    document.addEventListener('keydown', e => {
      if (rec && e.target === input && e.key === 'Enter' && !e.shiftKey && !e.isComposing) stopVoice(true);
    }, true);
    // Leaving the tab or app turns the mic off.
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopVoice(true); });
  }
})();
