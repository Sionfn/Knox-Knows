// theme.js — Knox's looks: Light, Dark, Fall (seasonal) and Winter / Winter night.
//
// The look for each page load is set before first paint by the small inline
// script in each page's <head> (localStorage 'knoxTheme': 'light' | 'dark' |
// 'seasonal'). This file adds:
//   • window.knoxSetTheme(mode) / window.knoxTheme()
//   • the Appearance picker (window.toggleDarkMode opens it — the existing
//     Appearance buttons call that name)
//   • the fall decorations (falling leaves, pumpkins) in the app's welcome
//     screen and the landing page hero; seasonal.css shows them only in Fall
//   • a small "Fall mode is here" tip on the app's welcome screen
(function () {
  const root = document.documentElement;
  const MODES = [
    { id: 'light',    ki: 'sun', icon: '☀️', name: 'Light', note: 'Knox’s classic look' },
    { id: 'dark',     ki: 'moon', icon: '🌙', name: 'Dark',  note: 'Easy on the eyes at night' },
    { id: 'seasonal', ki: 'leaf', icon: '🍁', name: 'Fall harvest', note: 'Warm colors, autumn leaves & Thanksgiving' },
    { id: 'winter', ki: 'snowDay', icon: '❄️', name: 'Winter', note: 'Icy blue, falling snow and a snowman' },
    { id: 'winter-night', ki: 'snowNight', icon: '🌙', name: 'Winter night', note: 'The same snowy look, made dark' },
  ];
  const current = () => root.classList.contains('knox-winter') ? (root.getAttribute('data-theme') === 'dark' ? 'winter-night' : 'winter') : root.classList.contains('knox-christmas') ? (root.getAttribute('data-theme') === 'dark' ? 'christmas-night' : 'christmas') : root.classList.contains('knox-seasonal') ? 'seasonal' : root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  window.knoxTheme = current;

  // Fall mode is offered September through November. After that it rests
  // until next year: anyone still on it goes back to Light (once, with a note).
  // December update: Fall is over, so Light and Dark only (anyone on Fall goes back to Light).
  const fallSeason = () => false;
  if (!fallSeason()) MODES.splice(MODES.findIndex(m => m.id === 'seasonal'), 1);
  // January update: the Christmas looks are over (a saved one goes back to Light, or Dark for Christmas night).
  const christmasSeason = () => false;
  // Winter (winter.css) is offered in January and February; the private
  // preview and local copies always offer it, and ?winter=demo shows it any time.
  const winterSeason = () => new Date().getMonth() <= 1 || /preview|localhost|127\.0\.0\.1|^next\.knoxknowsapp\.com$/.test(location.hostname) || /[?&]winter=demo/.test(location.search);
  if (!winterSeason()) MODES.splice(MODES.findIndex(m => m.id === 'winter'), 2); // Winter and Winter night
  // "Snow while you chat" (January, an ambassador's idea): in the Winter looks the
  // snow keeps falling behind your answers, not just on the welcome screen.
  // On unless you turn it off in Appearance (saved on this device).
  const CHAT_SNOW = 'knoxChatSnow';
  const chatSnowOn = () => { try { return localStorage.getItem(CHAT_SNOW) !== '0'; } catch (e) { return true; } };
  root.classList.toggle('knox-chat-snow', chatSnowOn());
  const isWinter = () => root.classList.contains('knox-winter');
  window.knoxSetTheme = function (mode) {
    if (!MODES.some(m => m.id === mode)) mode = 'light';
    // Pause color transitions while the look changes (see .knox-theme-switching)
    // so every element switches in the same frame.
    root.classList.add('knox-theme-switching');
    // Fall is built on Dark (seasonal.css).
    // Winter is built on Light, Winter night on Dark (the same look made dark).
    if (mode === 'light' || mode === 'winter') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', 'dark');
    root.classList.toggle('knox-seasonal', mode === 'seasonal');
    root.classList.toggle('knox-winter', mode === 'winter' || mode === 'winter-night');
    if (mode === 'winter' || mode === 'winter-night') requestAnimationFrame(winterDecorate);
    try { localStorage.setItem('knoxTheme', mode); } catch (e) { /* best effort */ }
    syncIcons();
    syncMenu();
    void root.offsetHeight;
    setTimeout(() => root.classList.remove('knox-theme-switching'), 60);
  };

  // ── Appearance button icon shows the current look ───────────────────────
  const LEAF_ICON = '<svg id="darkModeIconLeaf" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="display:none;"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>';
  const TREE_ICON = '<svg id="darkModeIconTree" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="display:none;"><path d="M12 2l4 6h-2.5l4 6H15l4 6H5l4-6H6.5l4-6H8z"/><path d="M12 20v2"/></svg>';
  function syncIcons() {
    const mode = current();
    const btn = document.getElementById('darkModeToggle');
    if (btn && !document.getElementById('darkModeIconLeaf')) btn.querySelector('svg:last-of-type')?.insertAdjacentHTML('afterend', LEAF_ICON);
    if (btn && !document.getElementById('darkModeIconTree')) btn.querySelector('svg:last-of-type')?.insertAdjacentHTML('afterend', TREE_ICON);
    const show = { darkModeIconSun: mode === 'light', darkModeIconMoon: mode === 'dark', darkModeIconLeaf: mode === 'seasonal', darkModeIconTree: mode === 'christmas' };
    // The button shows the same Knox icon as the Appearance menu (knox-icons.js):
    // the yellow sun, the purple moon, the Christmas gift, the fall leaf.
    const ki = window.KI && window.KI({ light: 'sun', dark: 'moon', seasonal: 'leaf', christmas: 'snowDay', 'christmas-night': 'snowNight', winter: 'snowDay', 'winter-night': 'snowNight' }[mode]);
    let slot = document.getElementById('darkModeIconKnox');
    if (btn && ki) {
      if (!slot) { slot = document.createElement('span'); slot.id = 'darkModeIconKnox'; slot.className = 'theme-btn-icon'; slot.setAttribute('aria-hidden', 'true'); btn.prepend(slot); }
      slot.innerHTML = ki;
    }
    for (const [id, on] of Object.entries(show)) { const el = document.getElementById(id); if (el) el.style.display = on && !(btn && ki) ? '' : 'none'; }
    if (btn) {
      const name = MODES.find(m => m.id === mode).name;
      btn.title = `Appearance: ${name}`;
      btn.setAttribute('aria-label', `Appearance: ${name}. Change the look`);
      btn.setAttribute('aria-haspopup', 'menu');
    }
  }

  // ── The picker ──────────────────────────────────────────────────────────
  let menu = null, anchor = null;
  function buildMenu() {
    menu = document.createElement('div');
    menu.className = 'knox-theme-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Appearance');
    menu.hidden = true;
    menu.innerHTML = '<div class="ktm-title">Appearance</div>' + MODES.map(m =>
      `<button type="button" role="menuitemradio" data-mode="${m.id}"><span class="ktm-icon" aria-hidden="true">${window.KI ? window.KI(m.ki) : m.icon}</span><span class="ktm-text">${m.name}<small>${m.note}</small></span><span class="ktm-check" aria-hidden="true">✓</span></button>`).join('') +
      (MODES.some(m => m.id === 'winter') ? `<button type="button" role="menuitemcheckbox" class="ktm-snow" aria-checked="false" hidden><span class="ktm-icon" aria-hidden="true">${window.KI ? window.KI('snowDay') : '❄️'}</span><span class="ktm-text">Snow while you chat<small>Keeps falling behind your answers</small></span><span class="ktm-switch" aria-hidden="true"></span></button>` : '');
    menu.addEventListener('click', e => {
      if (e.target.closest('.ktm-snow')) { // a switch: the menu stays open
        const on = !chatSnowOn();
        try { localStorage.setItem(CHAT_SNOW, on ? '1' : '0'); } catch (err) { /* best effort */ }
        root.classList.toggle('knox-chat-snow', on);
        syncMenu();
        return;
      }
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      window.knoxSetTheme(b.dataset.mode);
      closeMenu(true);
    });
    menu.addEventListener('keydown', e => {
      const items = [...menu.querySelectorAll('[data-mode], .ktm-snow:not([hidden])')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
      if (e.key === 'Tab') closeMenu(false);
    });
    document.body.append(menu);
  }
  function syncMenu() {
    menu?.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === current())));
    const snow = menu?.querySelector('.ktm-snow');
    if (snow) { snow.hidden = !isWinter(); snow.setAttribute('aria-checked', String(chatSnowOn())); }
  }
  function place(keep) {
    if (!menu || menu.hidden || !anchor) return;
    const r = anchor.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight, gap = 8;
    // Redrawn while open (a Background tab or a swatch): stay put, only nudge back on screen.
    if (keep === true && menu.style.top) {
      menu.style.top = Math.max(8, Math.min(parseFloat(menu.style.top) || 8, innerHeight - 8 - h)) + 'px';
      return;
    }
    let top = r.bottom + gap;
    if (top + h > innerHeight - 8 && r.top - gap - h > 8) top = r.top - gap - h; // no room below: open upward
    const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    top = Math.min(top, innerHeight - 8 - h); // a tall menu (Background + Custom) stays on screen and scrolls
    menu.style.top = Math.max(8, top) + 'px';
    menu.style.left = left + 'px';
  }
  function openMenu(btn) {
    if (!menu) buildMenu();
    anchor = btn || document.getElementById('darkModeToggle');
    syncMenu();
    window.knoxModeBgMenu?.(menu); // the web app adds a Background section (mode-bg.js)
    menu.hidden = false;
    anchor?.setAttribute('aria-expanded', 'true');
    place();
    (menu.querySelector('[aria-checked="true"]') || menu.querySelector('[data-mode]')).focus({ preventScroll: true });
  }
  function closeMenu(refocus) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    anchor?.setAttribute('aria-expanded', 'false');
    if (refocus) anchor?.focus({ preventScroll: true });
  }
  // The Appearance buttons already call toggleDarkMode(): it now opens the picker.
  window.toggleDarkMode = function () {
    const btn = document.activeElement?.closest?.('#darkModeToggle, [onclick*="toggleDarkMode"]') || document.getElementById('darkModeToggle');
    if (menu && !menu.hidden) closeMenu(true); else openMenu(btn);
  };
  document.addEventListener('click', e => {
    if (!menu || menu.hidden) return;
    if (menu.contains(e.target) || e.target.closest('#darkModeToggle, [onclick*="toggleDarkMode"]')) return;
    if (window._knoxKeepLookMenu) return; // the Background tabs switch parts of Knox with the menu still open
    closeMenu(false);
  }, true);
  addEventListener('resize', place);
  window.knoxPlaceThemeMenu = () => place(true); // mode-bg.js redrew the menu: keep it where it is
  // "Appearance" in the profile menu (phones keep the top bar clear): opens the
  // look picker under the look button on desktop, or under the profile button on a phone.
  window.knoxCloseLook = () => closeMenu(false); // the January guide closes it after its step
  window.knoxWinterSeason = () => winterSeason();
  window.knoxOpenLook = function () {
    const desk = window.knoxDeskLayout ? window.knoxDeskLayout() : innerWidth > 900;
    const btn = desk ? document.getElementById('darkModeToggle') : (document.getElementById('appAccountBtn') || document.getElementById('darkModeToggle'));
    setTimeout(() => openMenu(btn), 0); // after the profile menu has closed
  };
  addEventListener('scroll', place, true);

  // ── Fall decorations ────────────────────────────────────────────────────
  // Original fall-theme maple leaves; scenery below stays unchanged.
  const LEAF = '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="COLOR" d="M20 2l3.2 7.4 6.6-3.1-1.6 7.6 7.9.5-5.4 5.6 5.8 4.1-7.4 1.6 1.9 7.2-6.9-3.6L20 38l-3.1-8.7-6.9 3.6 1.9-7.2-7.4-1.6 5.8-4.1-5.4-5.6 7.9-.5-1.6-7.6 6.6 3.1z"/><path d="M20 12v26" stroke="rgba(0,0,0,.25)" stroke-width="1.4" fill="none"/></svg>';
  const COLORS = ['#B95732', '#DEAB4D', '#CD7440', '#E7B65E', '#C88C39', '#C36B3A', '#D9A34A'];
  const FEW_LEAVES = matchMedia('(max-width: 768px)').matches || (navigator.hardwareConcurrency || 8) <= 4;
  function leaves(n) {
    let html = '';
    for (let i = 0; i < n; i++) {
      const x = ((i * 37 + 11) % 97) + '%';
      const size = 18 + ((i * 7) % 16);
      const dur = 11 + ((i * 5) % 9);
      const delay = -((i * 3.7) % dur).toFixed(1);
      const sway = 3 + ((i * 3) % 4);
      const rest = (8 + (i * 13) % 70) + '%';
      html += `<span class="fall-leaf" style="--x:${x};--s:${size}px;--d:${dur}s;--delay:${delay}s;--sway:${sway}s;--rest:${rest}"><svg viewBox="-36 -70 72 78" aria-hidden="true">${treeLeaf(0,0,0,1,COLORS[i % COLORS.length])}</svg></span>`;
    }
    return html;
  }
  const PUMPKIN = (x, y, s, body, dark) => `<g transform="translate(${x} ${y}) scale(${s})">
      <ellipse cx="22" cy="40" rx="20" ry="26" fill="${dark}"/><ellipse cx="58" cy="40" rx="20" ry="26" fill="${dark}"/>
      <ellipse cx="40" cy="40" rx="20" ry="28" fill="${body}"/>
      <path d="M40 13c-5 8-6 17-6 27s1 19 6 27M40 13c5 8 6 17 6 27s-1 19-6 27" stroke="rgba(0,0,0,.18)" stroke-width="2" fill="none"/>
      <path d="M38 14c0-6 1-10 5-13" stroke="#5B3A1A" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M43 9c8-6 16-4 19 1-7 3-13 3-19-1z" fill="#6B8E23"/></g>`;
  const HARVEST = `<svg class="fall-harvest SIDE" viewBox="0 0 200 110" aria-hidden="true" focusable="false">
      ${PUMPKIN(4, 30, 1.05, '#F07A1A', '#D9620B')}
      ${PUMPKIN(92, 52, .7, '#F2A93B', '#D98E1F')}
      <g transform="translate(152 76)"><ellipse cx="10" cy="16" rx="9" ry="11" fill="#A0622D"/><path d="M0 9c2-8 18-8 20 0z" fill="#6B4423"/><path d="M10 1v4" stroke="#4A2E14" stroke-width="2.5" stroke-linecap="round"/></g>
      <g transform="translate(176 86) rotate(20)"><ellipse cx="7" cy="12" rx="7" ry="9" fill="#8B5A2B"/><path d="M0 6c1-6 13-6 14 0z" fill="#5C3A1C"/></g>
    </svg>`;
  // One illustrated leaf recipe keeps every branch consistent: a shaded
  // half, central rib, fine side veins and a small attached stem.
  const treeLeaf = (x,y,angle,scale,color) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <path d="M0 0C-34-16-32-49 0-65C32-49 34-16 0 0Z" fill="${color}"/>
    <path d="M0 0C-34-16-32-49 0-65C-9-40-6-18 0 0Z" fill="#713B21" opacity=".12"/>
    <path d="M0 5Q-5-28 0-59M-2-15-18-26M-3-28-19-40M-2-42-12-51M-2-19 16-32M-3-33 16-45M-1-46 9-54" fill="none" stroke="#764622" stroke-width="1.5" stroke-linecap="round" opacity=".65"/>
    <path d="M7-52Q18-43 19-32" fill="none" stroke="#FFE1A1" stroke-width="2" stroke-linecap="round" opacity=".3"/>
  </g>`;
  function decorate() {
    const chat = document.getElementById('welcomeScreen') || document.getElementById('home');
    if (chat && !chat.querySelector('.harvest-turkey-track')) {
      chat.insertAdjacentHTML('beforeend', `<div class="harvest-turkey-track" aria-hidden="true"><svg class="harvest-turkey" viewBox="0 0 130 110" focusable="false"><ellipse cx="60" cy="101" rx="32" ry="4" fill="#795336" opacity=".12"/><g class="turkey-leg turkey-leg-back"><path d="M58 76v18l-12 5m12-5 10 5" fill="none" stroke="#C97837" stroke-width="5" stroke-linecap="round"/></g><g class="turkey-leg turkey-leg-front"><path d="M72 76v18l-12 5m12-5 10 5" fill="none" stroke="#D99732" stroke-width="5" stroke-linecap="round"/></g><g class="turkey-body"><g stroke="#FBF3E5" stroke-width="2"><ellipse cx="31" cy="48" rx="12" ry="28" fill="#B84F28" transform="rotate(-58 31 48)"/><ellipse cx="40" cy="36" rx="12" ry="29" fill="#D99732" transform="rotate(-30 40 36)"/><ellipse cx="56" cy="33" rx="12" ry="28" fill="#C97837"/><ellipse cx="71" cy="39" rx="11" ry="26" fill="#A5502A" transform="rotate(25 71 39)"/></g><ellipse cx="62" cy="65" rx="31" ry="23" fill="#89532E"/><path d="M45 59q29-14 32 11-20 15-32-11" fill="#C48745"/><path d="M80 62q-2-22 9-31" stroke="#89532E" stroke-width="17" fill="none" stroke-linecap="round"/><circle cx="95" cy="28" r="15" fill="#BA7141"/><path d="m108 27 15 6-15 5" fill="#E6AE43"/><path d="M108 38q5 15-3 15-6-3-2-14" fill="#B84F28"/><circle cx="100" cy="24" r="5" fill="#FFF9EF"/><circle cx="102" cy="24" r="2.5" fill="#382A20"/></g></svg></div>`);
    }
    const host = document.getElementById('welcomeScreen') || document.getElementById('home');
    if (!host || host.querySelector(':scope > .fall-sky')) return;
    host.insertAdjacentHTML('afterbegin',
      `<svg class="harvest-trunk" viewBox="0 0 70 700" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 0H29Q20 210 29 380T35 660L66 697H0Z" fill="#795336"/><path d="M7 0H15Q7 210 18 390T21 666L41 697H20Q5 610 8 470Z" fill="#A97C51"/><g fill="none" stroke="#62432D" stroke-width="2.5" stroke-linecap="round"><path d="M21 76l-5 85m3 89 5 70m-7 170 6 77m-7 46 9 70"/><ellipse cx="19" cy="422" rx="5" ry="16"/></g></svg>` +
      `<svg class="harvest-corn harvest-truck" viewBox="0 0 260 150" aria-hidden="true" focusable="false"><ellipse cx="130" cy="140" rx="112" ry="6" fill="#795336" opacity=".18"/><g stroke="#92612D" stroke-width="2" stroke-linejoin="round"><g transform="translate(34 15) rotate(-12 12 35)"><ellipse cx="12" cy="35" rx="10" ry="29" fill="#EDB843"/><path d="M8 12v44m8-44v44M3 23h18M2 34h20M3 45h18" fill="none" stroke="#CE922B"/><path d="M12 65Q-8 47-2 27Q8 39 12 65M12 65Q33 44 27 25Q17 39 12 65" fill="#829449" stroke="#64753A"/></g><g transform="translate(65 8) rotate(8 12 35)"><ellipse cx="12" cy="35" rx="10" ry="29" fill="#F4C653"/><path d="M8 12v44m8-44v44M3 23h18M2 34h20M3 45h18" fill="none" stroke="#CE922B"/><path d="M12 65Q-8 47-2 27Q8 39 12 65M12 65Q33 44 27 25Q17 39 12 65" fill="#8B9C50" stroke="#64753A"/></g><g transform="translate(96 20) rotate(24 12 35)"><ellipse cx="12" cy="35" rx="10" ry="29" fill="#EDB843"/><path d="M8 12v44m8-44v44M3 23h18M2 34h20M3 45h18" fill="none" stroke="#CE922B"/><path d="M12 65Q-8 47-2 27Q8 39 12 65M12 65Q33 44 27 25Q17 39 12 65" fill="#829449" stroke="#64753A"/></g></g><path d="M18 69h121v48H24a6 6 0 0 1-6-6Z" fill="#AD4D32" stroke="#793B2A" stroke-width="3"/><path d="M18 71h121M26 87h105M26 103h105" stroke="#D7854E" stroke-width="5"/><path d="M39 69v45m77-45v45" stroke="#793B2A" stroke-width="4"/><path d="M138 117V52q0-8 8-8h38q9 0 14 10l17 35 25 8q6 2 6 8v12Z" fill="#D87536" stroke="#9F4C29" stroke-width="3" stroke-linejoin="round"/><path d="M148 55h31q6 0 9 7l10 23h-50Z" fill="#C4E0DB" stroke="#9F4C29" stroke-width="3" stroke-linejoin="round"/><path d="m156 59 21 22" stroke="#ECF4E4" stroke-width="4" opacity=".8"/><path d="M145 92v20m7-18h10M21 118h224" stroke="#793B2A" stroke-width="3" stroke-linecap="round"/><rect x="234" y="98" width="12" height="10" rx="3" fill="#F8D674"/><rect x="236" y="115" width="17" height="7" rx="3" fill="#B8AA8A"/><g fill="#49392C" stroke="#332A23" stroke-width="3"><circle cx="57" cy="120" r="19"/><circle cx="204" cy="120" r="19"/></g><g fill="#D6C4A1" stroke="#9B825E" stroke-width="3"><circle cx="57" cy="120" r="9"/><circle cx="204" cy="120" r="9"/></g><path d="M167 105q8-11 16 0-8 11-16 0Z" fill="#F3C25D"/></svg>` +
      `<div class="fall-sky" aria-hidden="true"><div class="harvest-sun"></div>${leaves(FEW_LEAVES ? 4 : 10)}</div>` +
      `<svg class="harvest-bough" viewBox="0 0 340 250" aria-hidden="true" focusable="false"><g fill="none" stroke="#795336" stroke-linecap="round"><path d="M-20 12Q130 5 270 190M123 58Q210 40 306 100" stroke-width="6"/><path d="M42 19Q55 25 60 36M106 44L96 39M135 63L122 60M229 142Q213 132 204 122M208 61L211 66M275 84L261 91" stroke-width="3"/></g>${treeLeaf(60,36,205,.95,'#B95732')}${treeLeaf(122,60,185,1.05,'#CD7440')}${treeLeaf(204,122,215,.95,'#B95732')}${treeLeaf(96,39,65,1.05,'#DEAB4D')}${treeLeaf(211,66,65,.9,'#E7B65E')}${treeLeaf(261,91,115,.9,'#C88C39')}</svg>` +
      HARVEST.replace('SIDE', 'left') + HARVEST.replace('SIDE', 'right') +
      `<svg class="harvest-wheat" viewBox="0 0 120 190" aria-hidden="true" focusable="false"><g fill="none" stroke="#C99543" stroke-width="3" stroke-linecap="round"><path d="M60 190L56 24M60 190L20 61M60 190L100 51"/></g><g fill="#D8AD60"><ellipse cx="47" cy="43" rx="7" ry="16" transform="rotate(-30 47 43)"/><ellipse cx="65" cy="57" rx="7" ry="16" transform="rotate(30 65 57)"/><ellipse cx="47" cy="77" rx="7" ry="16" transform="rotate(-30 47 77)"/><ellipse cx="65" cy="92" rx="7" ry="16" transform="rotate(30 65 92)"/><ellipse cx="17" cy="79" rx="7" ry="16" transform="rotate(-35 17 79)"/><ellipse cx="32" cy="104" rx="7" ry="16" transform="rotate(10 32 104)"/><ellipse cx="99" cy="74" rx="7" ry="16" transform="rotate(30 99 74)"/><ellipse cx="84" cy="101" rx="7" ry="16" transform="rotate(-10 84 101)"/></g></svg>`);
  }

  // Keep harvest scenery after the content, including on short scrolling screens.
  function arrangeHarvest() {
    const host = document.getElementById('welcomeScreen') || document.getElementById('home');
    if (!host || host.querySelector('.harvest-footer')) return;
    const footer = document.createElement('div');
    footer.className = 'harvest-footer';
    footer.setAttribute('aria-hidden', 'true');
    host.querySelectorAll(':scope > .harvest-turkey-track, :scope > .harvest-corn, :scope > .fall-harvest').forEach(el => footer.appendChild(el));
    host.appendChild(footer);
    host.insertAdjacentHTML('afterbegin', `<svg class="harvest-tree-branches" viewBox="0 0 220 310" aria-hidden="true" focusable="false">
      <g fill="none" stroke="#795336" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 281Q24 182 145 141M14 164Q39 105 116 76M15 92Q58 48 173 26" stroke-width="9"/>
        <path d="M49 211 65 174M89 163 105 188M101 83 127 52M57 114 61 85M119 39 141 63M146 141 175 116" stroke-width="3"/>
      </g>
      ${treeLeaf(65,174,12,.85,'#D9A34A')}
      ${treeLeaf(127,52,68,.8,'#E4B052')}
      ${treeLeaf(175,116,60,.74,'#D18D39')}
      ${treeLeaf(105,188,145,.78,'#B95732')}
      ${treeLeaf(61,85,-24,.85,'#C36B3A')}
      ${treeLeaf(141,63,118,.75,'#B95732')}
      ${treeLeaf(173,26,70,.7,'#D59944')}
    </svg>`);
  }

  // ── "Fall mode is here" tip (app welcome screen; dismissible) ──────────
  function tip() {
    const ws = document.getElementById('welcomeScreen'), badge = ws?.querySelector('.welcome-badge');
    if (!badge || ws.querySelector('.fall-tip')) return;
    try { if (localStorage.getItem('knoxFallTip') === 'hidden') return; } catch (e) {}
    const el = document.createElement('div');
    el.className = 'fall-tip';
    el.setAttribute('role', 'note');
    el.innerHTML = '<span aria-hidden="true">🍁</span><span class="ft-text">A fresh fall look. Make yourself at home.</span><button type="button" class="ft-btn">Try it</button><button type="button" class="ft-x" aria-label="Hide this tip" title="Hide">×</button>';
    el.querySelector('.ft-btn').addEventListener('click', () => window.knoxSetTheme('seasonal'));
    el.querySelector('.ft-x').addEventListener('click', () => { el.remove(); try { localStorage.setItem('knoxFallTip', 'hidden'); } catch (e) {} });
    badge.before(el);
  }

  function fallResting() {
    let saved = null; try { saved = localStorage.getItem('knoxTheme'); } catch (e) {}
    if (fallSeason() || saved !== 'seasonal') return;
    window.knoxSetTheme('light');
    const n = document.createElement('div');
    n.className = 'fall-tip fall-rest-note'; n.setAttribute('role', 'status');
    n.innerHTML = '<span class="ft-text">Fall mode is resting until next year. Back to Light for now.</span><button type="button" class="ft-x" aria-label="Close">×</button>';
    n.querySelector('.ft-x').addEventListener('click', () => n.remove());
    document.body.appendChild(n);
    setTimeout(() => n.remove(), 7000);
  }
  // After December, anyone still on Christmas goes back to Light.
  function christmasResting() {
    let saved = null; try { saved = localStorage.getItem('knoxTheme'); } catch (e) {}
    if ((saved === 'christmas' || saved === 'christmas-night') && !christmasSeason()) window.knoxSetTheme(winterSeason() ? (saved === 'christmas-night' ? 'winter-night' : 'winter') : saved === 'christmas-night' ? 'dark' : 'light');
  }
  // After February, anyone still on Winter goes back to Light (Winter night to Dark).
  function winterResting() {
    let saved = null; try { saved = localStorage.getItem('knoxTheme'); } catch (e) {}
    if ((saved === 'winter' || saved === 'winter-night') && !winterSeason()) window.knoxSetTheme(saved === 'winter-night' ? 'dark' : 'light');
  }

  // ── Winter decorations (winter.css shows them only in the Winter looks) ──
  // Flat Knox shapes: snow clouds, slow snow, and
  // snowy hills with pines, a sled and a snowman. Winter night uses the very
  // same scene (only the page around it is dark).
  const W_FLAKE = c => `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="M9.2 3.8 12 6l2.8-2.2M9.2 20.2 12 18l2.8 2.2M3.6 10.4l3.4-.6-1.2-3.3M20.4 13.6l-3.4.6 1.2 3.3M3.6 13.6l3.4.6-1.2 3.3M20.4 10.4l-3.4-.6 1.2-3.3"/></g></svg>`;
  function wSnow(n) {
    let html = '';
    for (let i = 0; i < n; i++) {
      const flake = i % 3 !== 2, size = flake ? 12 + (i * 7) % 14 : 6 + (i * 5) % 7;
      html += `<span class="wn-flake${flake ? ' is-flake' : ''}" style="--x:${(i * 41 + 7) % 99}%;--s:${size}px;--d:${12 + (i * 7) % 14}s;--delay:-${((i * 4.3) % 24).toFixed(1)}s;--drift:${(i % 2 ? 1 : -1) * (14 + (i * 3) % 26)}px;--rest:${(4 + (i * 17) % 88)}%">${flake ? W_FLAKE(i % 2 ? '#8FC1E3' : '#B7D8EE') : ''}</span>`;
    }
    return html;
  }
  // Flat snow clouds (top left and top right), in the sky where the snow comes from.
  // Puffy flat clouds with a level bottom (no tilt): one big, one smaller and a little lower.
  const CLOUD = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="wn-cloud-body" d="M18 68C8 68 2 61 2 52C2 43 9 36 18 36C19 20 30 8 46 8C58 8 67 15 70 25C73 23 77 22 81 22C92 22 100 30 100 40C108 41 114 47 114 54C114 62 107 68 98 68Z" fill="#FFFFFF" stroke="#C9DDEC" stroke-width="3" stroke-linejoin="round"/><path class="wn-cloud-fold" d="M26 56c6-4 14-4 20 0M70 52c5-3 11-3 16 0" fill="none" stroke="#DCE9F3" stroke-width="3" stroke-linecap="round"/></g>`;
  const W_CLOUDS = `<svg class="wn-clouds" viewBox="0 0 240 100" aria-hidden="true" focusable="false">${CLOUD(2, 0, 1)}${CLOUD(136, 30, .76)}</svg>`;
  // The same on the right, mirrored: the smaller one lower on the left, the big one higher on the right.
  const W_CLOUDS_R = `<svg class="wn-clouds-r" viewBox="0 0 240 100" aria-hidden="true" focusable="false">${CLOUD(0, 34, .7)}${CLOUD(112, 4, .98)}</svg>`;
  // Snowy hills (stretch to any width).
  const W_HILLS = '<svg class="wn-hills" viewBox="0 0 1200 170" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="wh-back" d="M0 62C160 14 300 24 450 56S760 104 900 64 1120 24 1200 44V170H0Z" fill="#E4EFF7"/><path class="wh-mid" d="M0 92C200 52 360 62 520 88S820 122 980 90 1140 68 1200 76V170H0Z" fill="#FFFFFF" stroke="#D3E4F0" stroke-width="3"/><path class="wh-front" d="M0 132C150 112 320 118 480 130S800 146 960 132 1130 118 1200 124V170H0Z" fill="#FFFFFF" stroke="#DCE9F3" stroke-width="2.5"/></svg>';
  // Snowy pines.
  const W_PINE = (x, s, c = '#1FA45A', d = '#157A41') => `<g transform="translate(${x} 0) scale(${s})"><rect x="-6" y="78" width="12" height="14" rx="3" fill="#A5673A"/><path d="M0 0 26 36H-26Z M0 22 32 62H-32Z M0 44 38 84H-38Z" fill="${c}" stroke="${d}" stroke-width="3.5" stroke-linejoin="round"/><path d="M-12 18 0 12 12 18M-16 42 0 35 16 42M-20 66 0 58 20 66" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/></g>`;
  const W_PINES = `<svg class="wn-pines" viewBox="-40 -6 240 100" aria-hidden="true" focusable="false">${W_PINE(0, 1)}${W_PINE(80, .78, '#28B565', '#157A41')}${W_PINE(146, .6)}</svg>`;
  const W_PINES_R = `<svg class="wn-pines-r" viewBox="-40 -6 160 100" aria-hidden="true" focusable="false">${W_PINE(0, .72, '#28B565', '#157A41')}${W_PINE(70, 1)}</svg>`;
  // A wooden sled with its pull rope (no scarf: it read as a "blue thing").
  const W_SLED = '<svg class="wn-sled" viewBox="0 0 150 56" aria-hidden="true" focusable="false"><path d="M6 44h96c8 0 12-6 12-12" fill="none" stroke="#0A85C2" stroke-width="5" stroke-linecap="round"/><path d="M24 44v-10M84 44v-10" stroke="#0A85C2" stroke-width="4" stroke-linecap="round"/><rect x="10" y="24" width="96" height="12" rx="4" fill="#E9A15B" stroke="#A5673A" stroke-width="3"/><path d="M34 24v12M58 24v12M82 24v12" stroke="#A5673A" stroke-width="2"/><path d="M113 31c9 3 15 10 22 13c4 2 8 1 10-2" fill="none" stroke="#A5673A" stroke-width="3" stroke-linecap="round"/></svg>';
  // A snowman in a blue hat and scarf (no Christmas things).
  const W_SNOWMAN = '<svg class="wn-snowman" viewBox="0 -22 110 172" aria-hidden="true" focusable="false"><g fill="#FFFFFF" stroke="#D3E4F0" stroke-width="3.5"><circle cx="55" cy="112" r="34"/><circle cx="55" cy="66" r="24"/><circle cx="55" cy="32" r="18"/></g><path d="M37 16c0-18 8-28 18-28s18 10 18 28Z" fill="#1CB0F6" stroke="#0A85C2" stroke-width="3" stroke-linejoin="round"/><rect x="34" y="10" width="42" height="9" rx="4" fill="#FFFFFF" stroke="#0A85C2" stroke-width="2.5"/><circle cx="55" cy="-13" r="6" fill="#FFFFFF" stroke="#0A85C2" stroke-width="2.5"/><circle cx="48" cy="29" r="2.6" fill="#3C3C3C"/><circle cx="62" cy="29" r="2.6" fill="#3C3C3C"/><path d="M55 34l16 4-16 3Z" fill="#FF8A3D" stroke="#CC5500" stroke-width="1.5" stroke-linejoin="round"/><path d="M33 48c14 7 30 7 44 0l3 8c-16 8-34 8-50 0Z" fill="#A560F2" stroke="#7C3AED" stroke-width="2.5" stroke-linejoin="round"/><path d="M66 52l6 20 8-3-5-17" fill="#A560F2" stroke="#7C3AED" stroke-width="2.5" stroke-linejoin="round"/><g fill="#3C3C3C"><circle cx="55" cy="60" r="2.6"/><circle cx="55" cy="72" r="2.6"/><circle cx="55" cy="104" r="2.6"/></g><path d="M31 66 8 52M79 66l22-12" stroke="#8A5A2B" stroke-width="4" stroke-linecap="round"/></svg>';
  // The snowman stands in front of the right-hand pines, clear of the topic cards
  // (they covered his hat when he stood further in).
  const W_GROUND = `<div class="wn-ground">${W_HILLS}${W_PINES}${W_SLED}${W_PINES_R}${W_SNOWMAN}</div>`;
  function sizeWinterSnow(layer) { const h = layer.clientHeight; if (!h) return; layer.style.setProperty('--fall', h + 'px'); layer.style.setProperty('--dm', Math.max(1, h / 800).toFixed(2)); }
  const winterSnowRO = 'ResizeObserver' in window ? new ResizeObserver(es => es.forEach(e => sizeWinterSnow(e.target))) : null;
  const winterSnowIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('wn-run', e.isIntersecting))) : null;
  // Learn's "Review from your lessons" (learn-review.js) can make the welcome screen
  // taller than the window. The scene then covers the whole scrolling page with the
  // ground at the very bottom (winter.css keeps room for it), instead of staying
  // window-sized and ending up behind the panel (user, Dec 9).
  function fitWinterScene() {
    const ws = document.getElementById('welcomeScreen'); if (!ws) return;
    ws.style.removeProperty('--wn-page-h');
    // Any time it scrolls (a short phone too, not only with Learn's review panel),
    // so scrolling never lifts the ground off the bottom (Dec 9 2026).
    if (!isWinter()) return;
    const h = ws.scrollHeight; // measured with the scene back at the window's height
    if (h > ws.clientHeight + 1) ws.style.setProperty('--wn-page-h', h + 'px');
  }
  const winterFitRO = 'ResizeObserver' in window ? new ResizeObserver(() => fitWinterScene()) : null;
  function winterDecorate() {
    if (!root.classList.contains('knox-winter')) return; // only built when a Winter look is on
    const host = document.getElementById('welcomeScreen') || document.getElementById('home');
    if (host && !host.querySelector(':scope > .wn-deco')) {
      host.insertAdjacentHTML('afterbegin', `<div class="wn-deco" aria-hidden="true"><div class="wn-snow">${wSnow(FEW_LEAVES ? 16 : 30)}</div>${W_CLOUDS}${W_CLOUDS_R}${W_GROUND}</div>`);
    }
    if (host?.id === 'welcomeScreen' && winterFitRO && !host.dataset.wnFit) {
      host.dataset.wnFit = '1';
      winterFitRO.observe(host);
      for (const el of host.children) if (!el.classList.contains('wn-deco')) winterFitRO.observe(el);
    }
    const col = document.getElementById('chatColumn'); // behind the chat (winter.css shows it once you've asked something)
    if (col && !col.querySelector(':scope > .wn-chat-snow')) col.insertAdjacentHTML('afterbegin', `<div class="wn-chat-snow" aria-hidden="true"><div class="wn-snow">${wSnow(FEW_LEAVES ? 12 : 22)}</div></div>`);
    const fin = document.querySelector('.kl-final');
    if (fin && !fin.querySelector(':scope > .wn-deco')) fin.insertAdjacentHTML('afterbegin', `<div class="wn-deco" aria-hidden="true"><div class="wn-snow">${wSnow(FEW_LEAVES ? 12 : 24)}</div>${W_GROUND}</div>`);
    // Landing sections: snow in nearly every one (not Pricing or the FAQ, so the small print stays easy to read), and a snowy top edge.
    document.querySelectorAll('section.kl-section:not(#home):not(.kl-final):not(#pricing):not(#faq)').forEach(sec => {
      if (sec.querySelector(':scope > .wn-snow-sec')) return;
      sec.insertAdjacentHTML('afterbegin', `<div class="wn-snow-sec" aria-hidden="true">${wSnow(FEW_LEAVES ? 12 : 26)}</div>`);
      const layer = sec.firstElementChild;
      winterSnowRO?.observe(layer); winterSnowIO?.observe(layer); sizeWinterSnow(layer);
    });
    document.querySelectorAll('section.kl-section:not(#home)').forEach(sec => { if (!sec.querySelector(':scope > .wn-edge')) sec.insertAdjacentHTML('afterbegin', '<div class="wn-edge" aria-hidden="true"></div>'); });
  }
  // "Winter mode is here" tip (app welcome screen, January–February, dismissible).
  function winterTip() {
    const ws = document.getElementById('welcomeScreen'), badge = ws?.querySelector('.welcome-badge');
    if (!badge || ws.querySelector('.fall-tip') || current().startsWith('winter')) return;
    try { if (localStorage.getItem('knoxWinterTip') === 'hidden') return; } catch (e) {}
    const el = document.createElement('div');
    el.className = 'fall-tip';
    el.setAttribute('role', 'note');
    el.innerHTML = '<span aria-hidden="true">❄️</span><span class="ft-text">Winter mode is here! Icy blue and a little snow.</span><button type="button" class="ft-btn">Try it</button><button type="button" class="ft-x" aria-label="Hide this tip" title="Hide">×</button>';
    const hide = () => { el.remove(); try { localStorage.setItem('knoxWinterTip', 'hidden'); } catch (e) {} };
    el.querySelector('.ft-btn').addEventListener('click', () => { window.knoxSetTheme(current() === 'dark' ? 'winter-night' : 'winter'); hide(); });
    el.querySelector('.ft-x').addEventListener('click', hide);
    badge.before(el);
  }
  function ready() { fallResting(); christmasResting(); winterResting(); syncIcons(); if (fallSeason()) { decorate(); arrangeHarvest(); } winterDecorate(); if (fallSeason()) tip(); else if (winterSeason()) winterTip(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
