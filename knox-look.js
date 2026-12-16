// knox-look.js — Knox's own look for Light and Dark (January 2027).
//
// The user (Dec 16): Light and Dark still had "the old look with the basic dots",
// while everything else had been updated: "make the best Knox Knows looking design".
// So the Knox background (mode-bg.js 'classic', the default) is now Knox's world:
// Knox himself, in his logo's style, reading on a green hill, a stack of books in
// the mode colors (orange Ask, purple Learn, blue Flashcards, green Binder) with an
// apple and a pencil, round trees, a paper plane, clouds and the sun (Dark: the
// same at night, with the moon and stars). The old two circles are kept as "OG"
// in Appearance → Background.
//
// The scene is drawn once into the home screen (#welcomeScreen); knox-look.css
// shows it only with the Knox background, never in Winter. Behind chats and the
// other parts, the sun (or the moon) sits in the corner (knox-look.css).
(function () {
  // Knox: the logo's face (flat orange, a darker edge, cream cheeks, big eyes),
  // sitting with an open book. The book's cover takes the mode's color.
  const O = '#FF7A00', EDGE = '#B9470A', CREAM = '#FFF1E2', BROWN = '#5A2A0E';
  const HEAD = `<g transform="translate(17 4) scale(.98)">
    <path d="M50 34C56 27 63 20 70 13C75 8 80 4 85 2C90 14 93 33 92 53L99 66C96 87 76 101 50 101C24 101 4 87 1 66L8 53C7 33 10 14 15 2C20 4 25 8 30 13C37 20 44 27 50 34Z" fill="${O}" stroke="${EDGE}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M65 21C71 14 77 10 82 9C85 18 87 30 86 40C80 32 72 26 65 21Z M35 21C29 14 23 10 18 9C15 18 13 30 14 40C20 32 28 26 35 21Z" fill="${CREAM}"/>
    <path d="M5 64L15 59L13 66L25 63C33 70 41 74 50 74C59 74 67 70 75 63L87 66L85 59L95 64C92 85 73 98 50 98C27 98 8 85 5 64Z" fill="${CREAM}"/>
    <ellipse cx="33" cy="61" rx="12.5" ry="13.5" fill="#fff"/><ellipse cx="67" cy="61" rx="12.5" ry="13.5" fill="#fff"/>
    <ellipse cx="35.5" cy="65" rx="6.5" ry="8" fill="${BROWN}"/><ellipse cx="64.5" cy="65" rx="6.5" ry="8" fill="${BROWN}"/>
    <circle cx="37.6" cy="61.2" r="2.3" fill="#fff"/><circle cx="66.6" cy="61.2" r="2.3" fill="#fff"/>
    <path d="M23 45C28 41 35 40 41 43M59 41C65 37 72 38 77 42" fill="none" stroke="${BROWN}" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M43.5 75Q50 72 56.5 75Q55 81.5 50 82.5Q45 81.5 43.5 75Z" fill="${BROWN}"/>
    <path d="M47 88Q58 91 65 83" fill="none" stroke="${BROWN}" stroke-width="3" stroke-linecap="round"/>
  </g>`;
  const KNOX = `<svg class="kx-knox" viewBox="0 0 150 172" aria-hidden="true" focusable="false">
    <path d="M96 158C128 160 146 132 141 102C138 84 126 76 117 82C126 102 122 128 100 138Z" fill="${O}"/>
    <path d="M117 82C126 76 138 84 141 102C134 99 127 96 121 92C120 88 119 85 117 82Z" fill="${CREAM}"/>
    <path d="M96 158C128 160 146 132 141 102C138 84 126 76 117 82C126 102 122 128 100 138Z" fill="none" stroke="${EDGE}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M36 162C30 128 42 100 66 98C90 100 102 128 96 162Z" fill="${O}" stroke="${EDGE}" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="66" cy="113" rx="15" ry="10" fill="${CREAM}"/>
    ${HEAD}
    <path class="kx-cover" d="M14 124L66 131L118 124L120 160L66 167L12 160Z" stroke-width="4" stroke-linejoin="round"/>
    <path d="M18 119L64 126L64 161L18 155Z M114 119L68 126L68 161L114 155Z" fill="#fff" stroke="#E2D8CA" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M25 131L56 135.5M25 139L56 143.5M25 147L46 150M107 131L76 135.5M107 139L76 143.5M107 147L86 150" stroke="#D9CFC1" stroke-width="2.5" stroke-linecap="round"/>
    <ellipse cx="20" cy="122" rx="9" ry="8" fill="${O}" stroke="${EDGE}" stroke-width="3.5"/><ellipse cx="112" cy="122" rx="9" ry="8" fill="${O}" stroke="${EDGE}" stroke-width="3.5"/>
  </svg>`;
  // A stack of books in the four mode colors, an apple on top and a pencil leaning on it.
  const BOOK = (x, y, w, h, rot, c, d, band) => `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${c}" stroke="${d}" stroke-width="4"/><rect x="${x + w - 18}" y="${y + 5}" width="11" height="${h - 10}" rx="2.5" fill="#FFF8EE" stroke="${d}" stroke-width="2"/><rect x="${x + 16}" y="${y + h / 2 - 4}" width="${Math.round(w * .38)}" height="8" rx="4" fill="${band}"/></g>`;
  const BOOKS = `<svg class="kx-books" viewBox="0 0 210 150" aria-hidden="true" focusable="false">
    ${BOOK(8, 116, 152, 28, 0, '#58CC02', '#3F9A00', '#8EE04F')}
    ${BOOK(20, 89, 132, 26, -2, '#1CB0F6', '#0A85C2', '#7AD3FB')}
    ${BOOK(12, 64, 138, 24, 1.5, '#A560F2', '#7C3AED', '#C9A2F8')}
    ${BOOK(28, 40, 116, 24, -3, '#FF6B00', '#CC5500', '#FFAA66')}
    <path d="M86 26C80 21 70 23 70 34C70 44 78 50 86 48C94 50 102 44 102 34C102 23 92 21 86 26Z" fill="#FF4B4B" stroke="#C62828" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M86 26C86 21 88 18 91 16" fill="none" stroke="#8A5A2B" stroke-width="3" stroke-linecap="round"/>
    <path d="M89 20C94 15 101 16 103 19C99 23 93 23 89 20Z" fill="#58CC02" stroke="#3F9A00" stroke-width="2" stroke-linejoin="round"/>
    <g transform="translate(176 22) rotate(13)">
      <rect x="0" y="0" width="14" height="96" rx="2" fill="#FFC800" stroke="#D9A400" stroke-width="3"/>
      <path d="M4.7 2V94M9.3 2V94" stroke="#E5B200" stroke-width="1.5"/>
      <rect x="-.5" y="-16" width="15" height="12" rx="3" fill="#FF9AB8" stroke="#E0679A" stroke-width="3"/>
      <rect x="-.5" y="-6" width="15" height="7" fill="#C9CED6" stroke="#9AA1AB" stroke-width="2"/>
      <path d="M0 96L7 116L14 96Z" fill="#F3C892" stroke="#C98F4E" stroke-width="3" stroke-linejoin="round"/>
      <path d="M4.6 109.5L7 116L9.4 109.5Z" fill="#3C3C3C"/>
    </g>
  </svg>`;
  // Round trees, Knox style.
  const TREE = cls => `<svg class="${cls}" viewBox="0 0 90 132" aria-hidden="true" focusable="false"><rect x="38" y="70" width="14" height="60" rx="4" fill="#B9773F" stroke="#8A5A2B" stroke-width="3"/><circle class="kx-leaf" cx="45" cy="46" r="40" fill="#6ED12B" stroke="#46A302" stroke-width="4"/><circle class="kx-leaf-hi" cx="31" cy="33" r="12" fill="#92E256"/></svg>`;
  // Flat clouds (the Winter clouds' shape, in warm white).
  const CLOUD = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="kx-cloud-body" d="M18 68C8 68 2 61 2 52C2 43 9 36 18 36C19 20 30 8 46 8C58 8 67 15 70 25C73 23 77 22 81 22C92 22 100 30 100 40C108 41 114 47 114 54C114 62 107 68 98 68Z" stroke-width="3" stroke-linejoin="round"/><path class="kx-cloud-fold" d="M26 56c6-4 14-4 20 0M70 52c5-3 11-3 16 0" fill="none" stroke-width="3" stroke-linecap="round"/></g>`;
  const CLOUDS = `<svg class="kx-clouds" viewBox="0 0 240 100" aria-hidden="true" focusable="false">${CLOUD(2, 0, 1)}${CLOUD(136, 30, .76)}</svg>`;
  // The sun (Light) and the moon with stars (Dark), top right, with a little cloud.
  const SUN = `<svg class="kx-sky" viewBox="0 0 200 170" aria-hidden="true" focusable="false">
    <g class="kx-sun"><path d="M110 4V16M110 124V136M46 70H58M162 70H174M65 25L73.5 33.5M146.5 106.5L155 115M65 115L73.5 106.5M146.5 33.5L155 25" stroke="#FFC800" stroke-width="7" stroke-linecap="round"/><circle cx="110" cy="70" r="44" fill="#FFD43B" stroke="#F0B400" stroke-width="4"/></g>
    <g class="kx-moon"><circle cx="110" cy="70" r="44" fill="#F4E6BF" stroke="#CDB97C" stroke-width="4"/><circle cx="94" cy="56" r="9" fill="#E6D4A2"/><circle cx="126" cy="86" r="7" fill="#E6D4A2"/><circle cx="102" cy="96" r="5" fill="#E6D4A2"/></g>
    ${CLOUD(4, 92, .62)}
  </svg>`;
  const STAR = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10C1.2 -3 3 -1.2 10 0C3 1.2 1.2 3 0 10C-1.2 3 -3 1.2 -10 0C-3 -1.2 -1.2 -3 0 -10Z"/>`;
  const STARS = `<svg class="kx-stars" viewBox="0 0 1200 240" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false"><g fill="#FFD84D">${[[70, 170, .8], [210, 40, .6], [330, 120, .9], [450, 30, .55], [560, 200, .5], [690, 60, .7], [780, 150, .55], [880, 34, .9], [960, 210, .6], [1150, 190, .7]].map(a => STAR(...a)).join('')}</g></svg>`;
  // A paper plane looping across the sky.
  const PLANE = `<svg class="kx-plane" viewBox="0 0 200 80" aria-hidden="true" focusable="false"><path class="kx-trail" d="M6 62C40 74 62 22 92 40C112 52 122 34 140 30" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 9"/><path class="kx-plane-body" d="M140 30L192 10L168 54L158 39Z" stroke-width="3" stroke-linejoin="round"/><path class="kx-plane-fold" d="M158 39L192 10" fill="none" stroke-width="2.5" stroke-linecap="round"/></svg>`;
  // Green hills: the back two behind everything, the front one in front of the books and Knox.
  const HILLS = '<svg class="kx-hills" viewBox="0 0 1200 170" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="kx-hb" d="M0 62C160 14 300 24 450 56S760 104 900 64 1120 24 1200 44V170H0Z"/><path class="kx-hm" d="M0 92C200 52 360 62 520 88S820 122 980 90 1140 68 1200 76V170H0Z" stroke-width="3"/></svg>';
  const FRONT = '<svg class="kx-front" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="kx-hf" d="M0 26C160 12 330 18 500 26S820 38 980 24 1130 12 1200 18V60H0Z" stroke-width="2.5"/></svg>';
  const SCENE = `<div class="kx-deco" aria-hidden="true">${STARS}${CLOUDS}${PLANE}${SUN}<div class="kx-ground">${HILLS}${TREE('kx-tree-l')}${BOOKS}${KNOX}${TREE('kx-tree-r')}${FRONT}</div></div>`;

  function decorate() {
    const host = document.getElementById('welcomeScreen');
    if (host && !host.querySelector(':scope > .kx-deco')) host.insertAdjacentHTML('afterbegin', SCENE);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorate); else decorate();
})();
