// knox-look.js — the "Knox" background for Light and Dark (January 2027).
//
// The user (Dec 16): Light and Dark still had "the old look with the basic dots". After trying
// scenes and shapes, the pick: the real Knox logo peeking up from the bottom corner of the home
// screens (Ask Knox, Learn, Whiteboard), big, in front of Knox's circles ("shouldnt he be bigger
// … maybe add the circles back"), and his eyes follow your mouse ("i would use my real logo and
// move the eyes"). While you type a question, he looks at the ask box. The circles alone are
// "OG" in Appearance → Background (mode-bg.js).
// knox-look.css shows him only with the Knox background, never in Winter.
//
// The logo is knox-face.webp (the user's own logo, cropped to the face). Only the pupils are
// drawn on top, in the logo's own pixels, so they can move inside the eye whites. At rest they
// sit exactly where the logo has them.
(function () {
  const W = 782, H = 804;  // knox-face.webp's frame
  const SHOW = 0.88;       // how much of him shows: down to just under his smile (knox-look.css: bottom)
  // The eye whites, and the pupils with their shine where the logo has them.
  const EYES = [
    { cx: 255, cy: 475, rx: 105, ry: 120, px: 286, py: 480, prx: 53, pry: 68, hx: 297, hy: 446, hr: 16 },
    { cx: 526.5, cy: 475, rx: 104, ry: 120, px: 506, py: 482, prx: 51, pry: 67, hx: 514, hy: 446, hr: 15 },
  ];
  const REACH = 46;        // how far a pupil travels from the middle of its eye white
  const clip = (e, i) => `<clipPath id="kxEye${i}"><ellipse cx="${e.cx}" cy="${e.cy}" rx="${e.rx - 3}" ry="${e.ry - 3}"/></clipPath>`;
  const eye = (e, i) => `<g clip-path="url(#kxEye${i})"><ellipse cx="${e.px}" cy="${e.py}" rx="${e.prx + 9}" ry="${e.pry + 9}" fill="#fff"/>` +
    `<g class="kx-pupil"><ellipse cx="${e.px}" cy="${e.py}" rx="${e.prx}" ry="${e.pry}" fill="#5F2B0D"/><circle cx="${e.hx}" cy="${e.hy}" r="${e.hr}" fill="#fff"/></g></g>`;
  const PEEK = `<div class="kx-deco" aria-hidden="true"><svg class="kx-peek" viewBox="0 0 ${W} ${H}" focusable="false">` +
    `<defs>${EYES.map(clip).join('')}</defs><image href="/knox-face.webp?v=1" width="${W}" height="${H}"/>${EYES.map(eye).join('')}</svg></div>`;

  let svg = null, pupils = [];
  const $ = id => document.getElementById(id);
  const shown = () => !!svg && svg.getClientRects().length > 0;

  // Size him to the room under the ask box, or beside it; leave him out when there's none.
  function fit() {
    if (!svg) return;
    const deco = svg.parentNode, main = $('chatAndInput'), outer = $('inputOuter'), box = $('inputBox');
    if (!main || !outer || !box || !deco.getClientRects().length) return;
    const m = main.getBoundingClientRect(), below = m.bottom - outer.getBoundingClientRect().bottom - 8;
    const beside = box.getBoundingClientRect().left - m.left - 84 - 64; // knox-look.css: left 84px; clear of Knox's little avatar too
    let w = 0;
    for (let t = 300; t >= 130; t -= 10) if (t * H / W * SHOW <= below || t <= beside) { w = t; break; }
    deco.style.setProperty('--kx-w', w + 'px');
    deco.classList.toggle('kx-none', !w);
    aim();
  }

  // The eyes: toward the mouse, or back to the logo's own look.
  let want = null, queued = false;
  function look(x, y) {
    want = x == null ? null : [x, y];
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; aim(); }); }
  }
  function aim() {
    if (!shown()) return;
    const r = svg.getBoundingClientRect(), k = r.width / W;
    EYES.forEach((e, i) => {
      let dx = 0, dy = 0;
      if (want) {
        const vx = want[0] - (r.left + e.cx * k), vy = want[1] - (r.top + e.cy * k), d = Math.hypot(vx, vy) || 1;
        const reach = REACH * Math.min(1, d / 220);
        dx = e.cx + vx / d * reach - e.px; dy = e.cy + vy / d * reach - e.py;
      }
      pupils[i].style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    });
  }

  function mount() {
    const host = $('welcomeScreen');
    if (!host || host.querySelector(':scope > .kx-deco')) return;
    host.insertAdjacentHTML('afterbegin', PEEK);
    svg = host.querySelector('.kx-peek');
    pupils = [...svg.querySelectorAll('.kx-pupil')];
    fit();
    let pending = false;
    const refit = () => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; fit(); }); } };
    addEventListener('resize', refit);
    // Home screen shown or left, background or mode changed.
    new MutationObserver(refit).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-mb'] });
    new MutationObserver(refit).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    document.addEventListener('pointermove', ev => { if (ev.pointerType !== 'touch' && shown()) look(ev.clientX, ev.clientY); }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => look(null));
    addEventListener('blur', () => look(null));
    // Typing a question: he looks at the ask box.
    document.addEventListener('input', ev => {
      if (ev.target && ev.target.id === 'appChatInput' && shown()) {
        const b = $('inputBox').getBoundingClientRect();
        look(b.left + Math.min(b.width * .35, 260), b.top + b.height / 2);
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
