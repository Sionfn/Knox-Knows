// whiteboard-pics.js — real pictures for Whiteboard (whiteboard.js), drawn ahead of time in the
// Knox look (user, Dec 15: Knox "doesn't draw the real thing, it always shapes"). The AI never
// places anything by numbers: it says "diagram heart", then "part Left ventricle" in the step
// where it explains that part, and Knox draws it line by line, lights it up and labels it.
// Parts nobody names are drawn with the picture.
//
// Each picture is 400 wide and h tall. Its parts are listed back to front:
//   n  the label (what the AI names)       also  other names for it
//   c  Knox color                          d     its shape (filled, outlined)
//   l  extra lines drawn with it           o: 0  fill only, no outline
//   t  [x, y] where its label points        s  'l' | 'r' | 't' | 'b': which side its label goes
//   b: 1  always drawn with the picture    w: 1 | 3  thin or thick lines   a: 1  an arrow
//   f  one line about it, shown when it's tapped (FACTS, at the end)
// The board scales each picture into its middle and stacks the labels at the sides (wide: 1
// puts them above and below instead; fit: [w, h] sets how big it's drawn). Paths use only absolute M L C Q Z.
// api/_whiteboard.js lists the same names for the AI (tests/whiteboard.mjs keeps them matched).
(function () {
  const P = {};
  // Drawing helpers: they only write absolute M L C Z, like the hand-drawn parts.
  const q = v => Math.round(v * 10) / 10, at = (x, y) => q(x) + ' ' + q(y);
  const rad = d => d * Math.PI / 180;
  // An ellipse (turned by deg).
  function E(cx, cy, rx, ry = rx, deg = 0) {
    const k = 0.5523, c = Math.cos(rad(deg)), s = Math.sin(rad(deg)), p = (x, y) => at(cx + x * c - y * s, cy + x * s + y * c);
    return 'M' + p(rx, 0) + 'C' + p(rx, k * ry) + ' ' + p(k * rx, ry) + ' ' + p(0, ry) + 'C' + p(-k * rx, ry) + ' ' + p(-rx, k * ry) + ' ' + p(-rx, 0) +
      'C' + p(-rx, -k * ry) + ' ' + p(-k * rx, -ry) + ' ' + p(0, -ry) + 'C' + p(k * rx, -ry) + ' ' + p(rx, -k * ry) + ' ' + p(rx, 0) + 'Z';
  }
  // A rectangle with round corners.
  function R(x, y, w, h, r = 0) {
    if (!r) return 'M' + at(x, y) + 'L' + at(x + w, y) + 'L' + at(x + w, y + h) + 'L' + at(x, y + h) + 'Z';
    const k = r * 0.45;
    return 'M' + at(x + r, y) + 'L' + at(x + w - r, y) + 'C' + at(x + w - k, y) + ' ' + at(x + w, y + k) + ' ' + at(x + w, y + r) + 'L' + at(x + w, y + h - r) +
      'C' + at(x + w, y + h - k) + ' ' + at(x + w - k, y + h) + ' ' + at(x + w - r, y + h) + 'L' + at(x + r, y + h) + 'C' + at(x + k, y + h) + ' ' + at(x, y + h - k) + ' ' + at(x, y + h - r) +
      'L' + at(x, y + r) + 'C' + at(x, y + k) + ' ' + at(x + k, y) + ' ' + at(x + r, y) + 'Z';
  }
  // Part of a circle from a0 to a1 degrees (0 = right, 90 = down); `go` starts it with M.
  function arc(cx, cy, r, a0, a1, go = true) {
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 90)), st = (a1 - a0) / n, k = 4 / 3 * Math.tan(rad(st) / 4);
    const p = a => [cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a))];
    let d = go ? 'M' + at(...p(a0)) : 'L' + at(...p(a0));
    for (let i = 0; i < n; i++) {
      const b0 = a0 + st * i, b1 = b0 + st, [x0, y0] = p(b0), [x1, y1] = p(b1);
      d += 'C' + at(x0 - k * r * Math.sin(rad(b0)), y0 + k * r * Math.cos(rad(b0))) + ' ' + at(x1 + k * r * Math.sin(rad(b1)), y1 - k * r * Math.cos(rad(b1))) + ' ' + at(x1, y1);
    }
    return d;
  }
  const sector = (cx, cy, r, a0, a1) => 'M' + at(cx, cy) + arc(cx, cy, r, a0, a1, false) + 'Z';
  const band = (cx, cy, r0, r1, a0, a1) => arc(cx, cy, r1, a0, a1) + arc(cx, cy, r0, a1, a0, false) + 'Z';
  // An arrowhead at x y pointing toward deg; and a straight arrow.
  const head = (x, y, deg, n = 9) => 'M' + at(x - n * Math.cos(rad(deg - 35)), y - n * Math.sin(rad(deg - 35))) + 'L' + at(x, y) + 'L' + at(x - n * Math.cos(rad(deg + 35)), y - n * Math.sin(rad(deg + 35)));
  const arrow = (x0, y0, x1, y1, n) => 'M' + at(x0, y0) + 'L' + at(x1, y1) + head(x1, y1, Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI, n);
  // A sine wave from x0 to x1 around y (starting upward), drawn with curves.
  function sine(x0, x1, y, amp, len) {
    let d = 'M' + at(x0, y);
    for (let x = x0; x < x1 - 0.1; x += len / 2) {
      const up = Math.round((x - x0) / (len / 2)) % 2 === 0 ? -1 : 1, h = len / 2;
      d += 'C' + at(x + h * 0.36, y + up * amp * 1.33) + ' ' + at(x + h * 0.64, y + up * amp * 1.33) + ' ' + at(x + h, y);
    }
    return d;
  }
  // A smooth curve through points.
  function thru(pts) {
    let d = 'M' + at(...pts[0]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += 'C' + at(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6) + ' ' + at(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6) + ' ' + at(...p2);
    }
    return d;
  }
  const each = (list, f) => list.map(f).filter(Boolean).join(' ');
  const dots = (list, r = 2.6) => each(list, ([x, y]) => E(x, y, r));

  // The heart, from the front (so its right side is on your left), cut open to show the chambers.
  P.heart = { name: 'The heart', also: ['human heart', 'heart chambers', 'how the heart works', 'circulatory system', 'how the heart pumps blood'], parts: [
    { n: 'Vena cava', also: ['vena cavae', 'superior vena cava', 'inferior vena cava'], c: 'blue',
      d: 'M134 28L160 28L160 120L134 120Z M130 214L156 214L156 322L130 322Z', t: [147, 60] },
    { n: 'Pulmonary veins', also: ['pulmonary vein'], c: 'red',
      d: 'M282 124L352 116L354 132L284 140Z M286 150L354 150L354 166L286 166Z', t: [330, 158] },
    { n: 'Heart muscle', also: ['heart wall', 'muscle', 'the heart'], c: 'pink', b: 1,
      d: 'M146 108C124 128 114 172 128 212C142 252 184 284 236 304C264 272 294 232 302 190C309 150 300 116 278 102C258 90 236 94 222 104C202 94 168 92 146 108Z' },
    { n: 'Right atrium', also: ['right atria'], c: 'blue',
      d: 'M150 124C138 142 140 174 156 186C172 196 194 188 198 170C202 150 194 128 178 120C168 116 156 118 150 124Z', t: [168, 150] },
    { n: 'Left atrium', also: ['left atria'], c: 'red',
      d: 'M236 124C232 142 240 162 258 166C274 168 288 156 289 140C290 124 278 114 264 114C252 114 242 118 236 124Z', t: [262, 140] },
    { n: 'Right ventricle', c: 'blue',
      d: 'M158 202C158 230 178 260 214 284C222 264 224 234 220 206C218 196 208 192 196 194C182 196 168 196 158 202Z', t: [190, 232] },
    { n: 'Left ventricle', c: 'red',
      d: 'M230 188C228 222 232 256 240 286C262 264 282 234 289 200C292 186 282 178 268 178C254 178 238 180 230 188Z', t: [266, 214] },
    { n: 'Septum', also: ['wall between the sides', 'middle wall'], c: 'pink', o: 0, w: 1, s: 'r',
      l: 'M224 188L228 284', t: [226, 262] },
    { n: 'Valves', also: ['valve', 'heart valves'], c: 'gray', w: 1, s: 'l',
      l: 'M164 194L178 202M196 192L182 202M238 182L252 190M272 180L256 190', t: [172, 197] },
    { n: 'Aorta', c: 'red',
      d: 'M196 132L196 66C196 36 222 20 252 22C282 24 302 44 302 72L302 104L280 104L280 74C280 56 268 46 252 46C234 46 220 56 220 70L220 132Z M232 25L230 6L242 6L244 23Z M254 22L254 3L266 3L264 23Z M276 28L280 9L292 11L286 32Z',
      t: [291, 60] },
    { n: 'Pulmonary artery', also: ['pulmonary arteries'], c: 'blue',
      d: 'M226 142C228 122 230 108 232 98L118 98L118 84L238 82C242 80 246 80 250 82L340 82L340 96L256 98C254 112 252 126 250 142Z',
      t: [322, 89] },
    // How the blood goes round: in from the body, out to the lungs, back from the lungs, out to the body.
    { n: 'From the body', also: ['blood from the body', 'from body'], c: 'blue', a: 1, w: 3,
      l: 'M147 -24L147 20M139 11L147 21L155 11 M143 352L143 330M135 339L143 329L151 339', t: [143, 342] },
    { n: 'To the lungs', also: ['blood to the lungs', 'to lungs'], c: 'blue', a: 1, w: 3,
      l: 'M112 91L84 91M93 83L83 91L93 99 M346 89L376 89M367 81L377 89L367 97', t: [88, 91] },
    { n: 'From the lungs', also: ['blood from the lungs', 'from lungs'], c: 'red', a: 1, w: 3,
      l: 'M392 124L362 124M371 116L361 124L371 132 M392 158L362 158M371 150L361 158L371 166', t: [380, 124] },
    { n: 'To the body', also: ['blood to the body', 'to body'], c: 'red', a: 1, w: 3,
      l: 'M260 -2L260 -26M252 -17L260 -27L268 -17', t: [262, -16] },
  ] };


  // A plant cell: a stiff wall, a big vacuole, and chloroplasts.
  P.plantcell = { name: 'A plant cell', also: ['plant cells', 'plant cell structure', 'parts of a plant cell'], parts: [
    { n: 'Cell wall', also: ['wall'], c: 'green', b: 1, d: R(10, 10, 280, 200, 18), t: [13, 70], s: 'l' },
    { n: 'Cytoplasm', c: 'yellow', o: 0, b: 1, d: R(21, 21, 258, 178, 12), t: [40, 186] },
    { n: 'Cell membrane', also: ['membrane', 'plasma membrane'], c: 'orange', w: 1, l: R(21, 21, 258, 178, 12), t: [21, 112], s: 'l' },
    { n: 'Vacuole', also: ['large vacuole', 'central vacuole', 'cell sap'], c: 'blue', d: 'M100 60C130 44 200 44 222 62C244 80 246 126 230 148C212 170 132 172 104 152C82 136 78 80 100 60Z', t: [170, 104] },
    { n: 'Nucleus', c: 'purple', d: E(60, 150, 26, 24), t: [46, 158] },
    { n: 'Nucleolus', c: 'purple', d: E(66, 145, 8, 7), t: [66, 145] },
    { n: 'Chloroplasts', also: ['chloroplast', 'chlorophyll'], c: 'green', d: E(56, 56, 17, 9, -20) + E(252, 52, 17, 9, 20) + E(260, 112, 9, 17) + E(176, 184, 17, 9) + E(116, 186, 15, 8, 10),
      l: each([[56, 56], [252, 52], [176, 184], [116, 186]], ([x, y]) => 'M' + at(x - 8, y) + 'L' + at(x + 8, y) + 'M' + at(x - 5, y - 4) + 'L' + at(x + 5, y - 4) + 'M' + at(x - 5, y + 4) + 'L' + at(x + 5, y + 4)), t: [252, 52] },
    { n: 'Mitochondria', also: ['mitochondrion'], c: 'orange', d: E(246, 166, 14, 7, -25) + E(146, 32, 13, 6, 5),
      l: each([[246, 166], [146, 32]], ([x, y]) => 'M' + at(x - 8, y) + 'L' + at(x - 5, y - 3) + 'L' + at(x - 2, y + 3) + 'L' + at(x + 1, y - 3) + 'L' + at(x + 4, y + 3) + 'L' + at(x + 7, y)), t: [250, 164] },
    { n: 'Ribosomes', also: ['ribosome'], c: 'brown', w: 1, d: dots([[42, 96], [50, 104], [38, 112], [206, 178], [214, 186], [96, 32], [104, 26]]), t: [50, 104] },
  ] };

  // An animal cell: no wall, a round nucleus, and lots of small parts.
  P.animalcell = { name: 'An animal cell', also: ['animal cells', 'human cell', 'cell', 'cells', 'parts of a cell', 'parts of an animal cell', 'cell structure'], parts: [
    { n: 'Cytoplasm', c: 'pink', o: 0, b: 1, d: 'M150 10C210 8 268 40 284 96C298 150 270 200 214 218C160 234 88 226 46 188C10 156 6 96 36 56C62 22 104 12 150 10Z', t: [82, 204] },
    { n: 'Cell membrane', also: ['membrane', 'plasma membrane'], c: 'pink', l: 'M150 10C210 8 268 40 284 96C298 150 270 200 214 218C160 234 88 226 46 188C10 156 6 96 36 56C62 22 104 12 150 10Z', t: [36, 56] },
    { n: 'Endoplasmic reticulum', also: ['er', 'rough er', 'rough endoplasmic reticulum'], c: 'blue', l: 'M198 72C214 86 222 106 220 130M208 62C230 78 238 106 232 134M218 54C244 72 252 104 246 140', t: [232, 100] },
    { n: 'Nucleus', c: 'purple', d: E(150, 116, 42, 36), t: [124, 92] },
    { n: 'Nucleolus', c: 'purple', d: E(160, 110, 12, 10), t: [160, 110] },
    { n: 'Mitochondria', also: ['mitochondrion'], c: 'orange', d: E(78, 88, 22, 10, -30) + E(222, 178, 22, 10, 20),
      l: each([[78, 88, -30], [222, 178, 20]], ([x, y, g]) => { const c = Math.cos(rad(g)), s = Math.sin(rad(g)), p = (u, v) => at(x + u * c - v * s, y + u * s + v * c); return 'M' + p(-13, 0) + 'L' + p(-9, -4) + 'L' + p(-4, 4) + 'L' + p(1, -4) + 'L' + p(6, 4) + 'L' + p(11, -3) + 'L' + p(13, 0); }), t: [222, 178] },
    { n: 'Golgi apparatus', also: ['golgi', 'golgi body', 'golgi bodies'], c: 'yellow', d: each([0, 1, 2], i => { const y = 166 + i * 10; return 'M' + at(58, y) + 'C' + at(76, y - 10) + ' ' + at(104, y - 10) + ' ' + at(122, y) + 'C' + at(104, y - 5) + ' ' + at(76, y - 5) + ' ' + at(58, y) + 'Z'; }), t: [90, 176] },
    { n: 'Lysosome', also: ['lysosomes'], c: 'green', d: E(112, 50, 9), t: [112, 50] },
    { n: 'Ribosomes', also: ['ribosome'], c: 'brown', w: 1, d: dots([[204, 66], [222, 92], [228, 120], [238, 64], [250, 118], [60, 128], [70, 140], [182, 196]]), t: [222, 92] },
  ] };

  // The water cycle: the Sun warms the sea, clouds form, rain falls, and the water runs back.
  P.watercycle = { name: 'The water cycle', also: ['water cycle', 'hydrological cycle', 'hydrologic cycle', 'rain cycle'], wide: 1, parts: [
    { n: 'Sun', also: ['the sun', 'heat'], c: 'yellow', d: E(46, 42, 20), l: each([0, 45, 90, 135, 180, 225, 270, 315], a => 'M' + at(46 + 26 * Math.cos(rad(a)), 42 + 26 * Math.sin(rad(a))) + 'L' + at(46 + 34 * Math.cos(rad(a)), 42 + 34 * Math.sin(rad(a)))), t: [46, 42] },
    { n: 'Land', also: ['ground', 'mountains', 'mountain'], c: 'green', b: 1, d: 'M150 240L176 196C206 188 214 166 230 140L262 84C268 74 276 74 282 84L330 160C340 176 364 186 400 192L400 240Z', t: [300, 214] },
    { n: 'Snow', also: ['snow cap'], c: 'white', b: 1, d: 'M252 101L262 84C268 74 276 74 282 84L292 101L283 96L273 104L262 96Z' },
    { n: 'Trees', also: ['plants', 'tree'], c: 'green', b: 1, d: E(362, 148, 15, 19) + R(359, 166, 6, 16, 1) },
    { n: 'Collection', also: ['ocean', 'sea', 'lake', 'water collects', 'collects', 'oceans'], c: 'blue', d: 'M0 196C24 190 50 202 76 196C102 190 128 202 154 196L176 200L150 240L0 240Z',
      l: 'M14 216C22 212 30 220 38 216M70 226C78 222 86 230 94 226M110 212C118 208 126 216 134 212', t: [86, 222] },
    { n: 'Evaporation', also: ['evaporates', 'water vapor', 'water vapour', 'evaporate'], c: 'orange', a: 1, w: 3,
      l: 'M70 184C62 170 78 160 70 146C62 132 78 122 70 108M62 118L70 106L78 118M112 184C104 170 120 160 112 146C104 132 120 122 112 108M104 118L112 106L120 118', t: [112, 146] },
    { n: 'Condensation', also: ['condenses', 'condense'], c: 'gray', a: 1, w: 3, l: 'M124 96C136 76 154 64 180 60M170 53L181 60L171 67', t: [146, 72] },
    { n: 'Clouds', also: ['cloud'], c: 'white', d: 'M196 76C182 76 178 60 192 56C190 40 210 34 220 44C226 28 252 28 258 44C272 36 290 46 284 60C298 62 296 78 280 78Z', t: [240, 44] },
    { n: 'Precipitation', also: ['rain', 'rainfall', 'snowfall', 'precipitates', 'raining'], c: 'blue', a: 1, w: 3,
      l: each([206, 222, 238, 254, 270], x => 'M' + at(x, 86) + 'L' + at(x - 6, 100) + 'M' + at(x - 10, 110) + 'L' + at(x - 16, 124)), t: [232, 104] },
    { n: 'Runoff', also: ['surface runoff', 'rivers', 'river', 'streams', 'run off'], c: 'blue', a: 1, w: 3, l: 'M300 152C286 172 262 178 236 188C214 196 196 202 182 206M193 199L181 206L192 212', t: [262, 180] },
    { n: 'Groundwater', also: ['infiltration', 'ground water', 'soaks into the ground', 'percolation'], c: 'blue', a: 1, w: 1,
      l: 'M346 226L316 226M304 226L274 226M262 226L232 226M220 226L196 226M206 220L195 226L206 232', t: [290, 226] },
    { n: 'Transpiration', also: ['transpire'], c: 'green', a: 1, w: 3, l: 'M362 122C354 110 370 100 362 86M354 96L362 84L370 96', t: [364, 100] },
  ] };

  // A volcano, cut open: magma rises from the chamber up the vent and erupts.
  P.volcano = { name: 'A volcano', also: ['volcanoes', 'how volcanoes erupt', 'volcanic eruption', 'eruption', 'parts of a volcano'], parts: [
    { n: 'Crust', also: ['ground', 'rock layers', 'earths crust', 'bedrock'], c: 'brown', b: 1, d: R(0, 190, 300, 80),
      l: 'M0 216C60 210 120 220 180 214C230 210 270 218 300 214M0 244C70 238 140 250 210 242C250 238 280 244 300 242', t: [24, 228], s: 'l' },
    { n: 'Cone', also: ['volcano', 'slopes', 'sides', 'mountain'], c: 'gray', b: 1, d: 'M20 196L120 66C126 58 132 56 138 62L150 72L162 62C168 56 174 58 180 66L280 196Z', t: [62, 160], s: 'l' },
    { n: 'Layers of ash and lava', also: ['layers', 'layers of rock', 'ash layers', 'rock layers inside'], c: 'gray', w: 1, l: 'M50 190L124 92M250 190L176 92M80 190L130 122M220 190L170 122', t: [222, 160], s: 'r' },
    { n: 'Magma chamber', also: ['magma', 'magma reservoir'], c: 'red', d: E(150, 234, 64, 22), t: [178, 238] },
    { n: 'Main vent', also: ['vent', 'conduit', 'pipe', 'central vent'], c: 'red', d: 'M142 214L144 70L156 70L158 214Z', t: [150, 150] },
    { n: 'Side vent', also: ['secondary vent', 'side vents'], c: 'red', d: 'M154 160L222 120L228 129L158 170Z', t: [206, 134] },
    { n: 'Crater', c: 'orange', w: 3, l: 'M136 61C142 74 158 74 164 61', t: [150, 70], s: 'r' },
    { n: 'Lava', also: ['lava flow', 'lava flows'], c: 'orange', d: 'M136 62C126 66 118 68 113 72C104 82 98 92 90 100C80 112 74 122 67 130C58 142 50 152 44 162L56 162C62 152 70 142 79 130C86 122 94 110 102 100C110 90 118 80 125 74C130 70 136 68 140 66Z', t: [80, 126], s: 'l' },
    { n: 'Ash cloud', also: ['ash', 'smoke', 'gas', 'gases', 'volcanic ash', 'ash and gas'], c: 'gray', d: 'M140 60L146 48L156 48L160 60Z M112 50C96 48 96 30 112 28C110 12 130 4 142 14C150 0 172 0 178 14C192 6 210 16 204 30C218 34 214 50 198 50Z', t: [180, 22] },
  ] };

  // The Earth with a slice cut out to show its layers.
  P.earthlayers = { name: 'Layers of the Earth', also: ['earth layers', 'earths layers', 'inside the earth', 'structure of the earth', 'earths structure', 'earth', 'the earth'], parts: [
    { n: 'Surface', also: ['earths surface'], c: 'blue', b: 1, d: E(150, 150, 140) },
    { n: 'Land', also: ['continents'], c: 'green', b: 1, d: 'M40 120C50 96 80 92 92 110C100 124 88 140 96 156C104 172 90 190 72 186C56 182 60 160 48 150C38 142 34 132 40 120Z M110 210C126 200 150 206 156 222C162 240 146 262 128 258C112 254 98 236 110 210Z M60 64C74 52 96 50 104 62C110 72 96 80 84 78C72 76 58 76 60 64Z' },
    { n: 'Crust', c: 'brown', d: sector(150, 150, 140, -90, 0), t: [217, 34], s: 'r' },
    { n: 'Mantle', also: ['upper mantle', 'lower mantle'], c: 'orange', d: sector(150, 150, 128, -90, 0), t: [226, 86], s: 'r' },
    { n: 'Outer core', c: 'yellow', d: sector(150, 150, 70, -90, 0), t: [200, 127], s: 'r' },
    { n: 'Inner core', c: 'red', d: sector(150, 150, 36, -90, 0), t: [161, 138], s: 'r' },
  ] };

  // An atom (lithium): protons and neutrons in the middle, electrons on their shells.
  const NUC = [[150, 150, 'p'], [169, 150, 'n'], [159.5, 166.5, 'p'], [140.5, 166.5, 'n'], [131, 150, 'n'], [140.5, 133.5, 'p'], [159.5, 133.5, 'n']];
  P.atom = { name: 'An atom', also: ['atoms', 'atomic structure', 'structure of an atom', 'parts of an atom', 'bohr model'], parts: [
    { n: 'Electron shells', also: ['shells', 'shell', 'orbits', 'orbit', 'energy levels', 'energy level', 'electron shell', 'orbitals'], c: 'gray', w: 1, l: E(150, 150, 64) + E(150, 150, 112), t: [206, 53] },
    { n: 'Nucleus', c: 'yellow', d: E(150, 150, 34), t: [172, 176] },
    { n: 'Neutrons', also: ['neutron'], c: 'gray', d: each(NUC.filter(x => x[2] === 'n'), ([x, y]) => E(x, y, 10)), t: [169, 150] },
    { n: 'Protons', also: ['proton'], c: 'red', d: each(NUC.filter(x => x[2] === 'p'), ([x, y]) => E(x, y, 10)),
      l: each(NUC.filter(x => x[2] === 'p'), ([x, y]) => 'M' + at(x - 4, y) + 'L' + at(x + 4, y) + 'M' + at(x, y - 4) + 'L' + at(x, y + 4)), t: [140.5, 133.5] },
    { n: 'Electrons', also: ['electron'], c: 'blue', d: each([[214, 150], [86, 150], [229.2, 70.8]], ([x, y]) => E(x, y, 8)),
      l: each([[214, 150], [86, 150], [229.2, 70.8]], ([x, y]) => 'M' + at(x - 4, y) + 'L' + at(x + 4, y)), t: [214, 150] },
  ] };


  // A flower, cut in half to show the parts that make seeds.
  P.flower = { name: 'A flower', also: ['flowers', 'parts of a flower', 'flower parts', 'flowering plant', 'pollination', 'how flowers reproduce'], parts: [
    { n: 'Stem', c: 'green', b: 1, d: 'M144 180C142 230 146 280 144 330L156 330C158 280 154 230 156 180Z', t: [150, 300] },
    { n: 'Leaf', also: ['leaves'], c: 'green', d: 'M146 262C120 242 92 246 74 264C96 278 124 278 146 264Z M154 232C178 210 210 212 228 228C206 244 178 246 154 234Z', l: 'M146 263L84 264M154 233L218 228', t: [96, 264] },
    { n: 'Petals', also: ['petal'], c: 'pink', d: 'M150 170C130 120 130 60 150 30C170 60 170 120 150 170Z M142 176C110 162 70 122 66 64C92 70 128 102 146 150Z M158 176C190 162 230 122 234 64C208 70 172 102 154 150Z', t: [86, 92] },
    { n: 'Sepals', also: ['sepal'], c: 'green', d: 'M150 184C136 188 120 184 106 170C124 168 140 172 150 180Z M150 184C164 188 180 184 194 170C176 168 160 172 150 180Z', t: [114, 174] },
    { n: 'Receptacle', c: 'green', d: E(150, 182, 15, 8), t: [150, 186] },
    { n: 'Ovary', c: 'green', d: E(150, 160, 15, 14), t: [160, 166] },
    { n: 'Ovules', also: ['ovule', 'egg cells', 'eggs', 'egg cell'], c: 'yellow', d: E(145, 157, 3.5) + E(155, 157, 3.5) + E(150, 165, 3.5), t: [145, 157] },
    { n: 'Style', c: 'green', d: R(147, 96, 6, 52, 2), t: [150, 122] },
    { n: 'Stigma', c: 'purple', d: 'M136 97C138 84 146 80 150 86C154 80 162 84 164 97C156 92 144 92 136 97Z', t: [156, 88] },
    { n: 'Filament', also: ['filaments'], c: 'yellow', l: 'M142 168C126 140 114 116 112 98M158 168C174 140 186 116 188 98', t: [123, 136] },
    { n: 'Anther', also: ['anthers', 'pollen'], c: 'orange', d: E(112, 90, 7, 11, -15) + E(188, 90, 7, 11, 15) + E(102, 74, 2) + E(122, 72, 2) + E(196, 72, 2), t: [188, 90] },
    { n: 'Stamen', also: ['stamens', 'male part'], c: 'orange', t: [180, 120] },
    { n: 'Pistil', also: ['carpel', 'carpels', 'female part'], c: 'green', t: [150, 140] },
  ] };

  // The lungs: air goes down the trachea, through the bronchi, into tiny air sacs.
  P.lungs = { name: 'The lungs', also: ['lungs', 'respiratory system', 'breathing', 'how we breathe', 'the respiratory system', 'gas exchange'], parts: [
    { n: 'Lungs', also: ['lung'], c: 'pink', b: 1, d: 'M134 84C100 70 56 110 48 170C42 220 54 262 88 266C118 268 136 252 138 222L138 120C138 104 138 92 134 84Z M166 84C200 70 244 110 252 170C258 220 246 262 212 266C190 268 176 256 172 236C186 224 186 206 170 200L162 120C162 104 162 92 166 84Z', t: [64, 180] },
    { n: 'Bronchioles', also: ['bronchiole'], c: 'blue', w: 1,
      l: 'M108 136L88 170L72 196M88 170L96 204M100 150L76 150M108 136L118 180L106 214M118 180L128 220M192 136L212 170L228 196M212 170L204 204M200 150L224 150M192 136L182 180L194 214M182 180L172 220', t: [212, 170] },
    { n: 'Alveoli', also: ['alveolus', 'air sacs', 'air sac'], c: 'red', d: dots([[106, 222], [114, 226], [99, 228], [108, 232], [116, 234], [101, 237]], 5), t: [108, 230] },
    { n: 'Bronchi', also: ['bronchus', 'bronchial tubes'], c: 'blue', d: 'M142 88L104 132L114 140L150 100Z M158 88L196 132L186 140L150 100Z', t: [118, 122] },
    { n: 'Trachea', also: ['windpipe'], c: 'blue', d: R(140, 0, 20, 94, 4), l: each([10, 22, 34, 46, 58, 70, 82], y => 'M' + at(141, y) + 'L' + at(159, y)), t: [150, 46] },
    { n: 'Diaphragm', c: 'red', d: 'M30 280C80 246 120 254 150 268C180 254 220 246 270 280L270 290C220 258 180 266 150 280C120 266 80 258 30 290Z', t: [60, 276] },
    { n: 'Air in', also: ['breathing in', 'inhale', 'inhaling', 'oxygen in', 'breathe in'], c: 'blue', a: 1, w: 3, l: arrow(122, -26, 122, 22), t: [122, -4] },
    { n: 'Air out', also: ['breathing out', 'exhale', 'exhaling', 'carbon dioxide out', 'breathe out'], c: 'gray', a: 1, w: 3, l: arrow(178, 22, 178, -26), t: [178, -4] },
  ] };

  // The digestive system: food goes from the mouth, down to the stomach, then through the intestines.
  P.digestion = { name: 'The digestive system', also: ['digestive system', 'digestion', 'how digestion works', 'how we digest food', 'the gut', 'alimentary canal'], parts: [
    { n: 'Body', also: ['torso'], c: 'white', b: 1, w: 1, d: 'M136 26L136 44C100 46 40 56 30 80L22 330L278 330L270 80C260 56 200 46 164 44L164 26Z' + E(150, -6, 30, 36) },
    { n: 'Mouth', also: ['teeth', 'saliva', 'salivary glands'], c: 'red', d: E(150, 14, 16, 8), l: 'M134 14L166 14', t: [150, 14] },
    { n: 'Esophagus', also: ['oesophagus', 'gullet', 'food pipe'], c: 'pink', d: 'M144 22L156 22C158 60 164 90 172 112L162 116C152 92 146 60 144 22Z', t: [152, 60] },
    { n: 'Pancreas', c: 'yellow', d: 'M146 160C176 152 214 152 240 158C232 170 182 172 148 168Z', t: [226, 162] },
    { n: 'Liver', c: 'brown', d: 'M54 112C86 96 150 100 168 114C160 132 126 152 88 154C64 154 48 142 50 128C51 120 52 116 54 112Z', t: [82, 124] },
    { n: 'Gallbladder', also: ['gall bladder', 'bile'], c: 'green', d: E(126, 150, 9, 12, -20), t: [124, 154] },
    { n: 'Stomach', c: 'orange', d: 'M162 112C150 124 152 146 172 156C194 166 226 162 238 142C250 122 240 94 216 94C204 94 198 102 194 110C186 118 172 114 162 112Z', t: [216, 126] },
    { n: 'Large intestine', also: ['colon', 'large bowel', 'large intestines'], c: 'purple',
      d: 'M64 290L64 200C64 188 72 180 84 180L216 180C228 180 236 188 236 200L236 270C236 292 204 296 162 296L162 304L140 304L140 276L162 276C192 276 214 280 214 266L214 206C214 203 212 202 210 202L90 202C88 202 86 203 86 206L86 290Z', t: [74, 240] },
    { n: 'Small intestine', also: ['small intestines', 'small bowel', 'intestines', 'intestine'], c: 'pink', d: 'M172 152L184 156C178 176 168 196 160 212L148 210C156 194 166 172 172 152Z' + R(82, 242, 16, 10) + E(150, 238, 56, 30),
      l: 'M104 226C120 214 138 236 156 222C174 208 190 230 198 222M100 244C118 256 136 230 154 246C172 262 188 236 200 246', t: [150, 238] },
    { n: 'Appendix', c: 'purple', d: 'M66 288C62 302 66 310 72 308C78 304 76 296 80 290Z', t: [70, 302] },
    { n: 'Rectum', c: 'purple', d: R(140, 302, 22, 18), t: [151, 310] },
    { n: 'Anus', c: 'purple', t: [151, 320] },
  ] };

  // The eye, from the side: light comes in at the front and lands on the retina at the back.
  P.eye = { name: 'The eye', also: ['human eye', 'eyes', 'parts of the eye', 'how the eye works', 'how we see', 'eyeball'], parts: [
    { n: 'Optic nerve', c: 'yellow', d: 'M256 166L330 190L322 214L250 188Z', t: [312, 198] },
    { n: 'Sclera', also: ['white of the eye'], c: 'white', b: 1, d: E(170, 150, 110), t: [150, 41] },
    { n: 'Retina', c: 'red', d: band(170, 150, 100, 108, -140, 140), t: [222, 60] },
    { n: 'Vitreous humour', also: ['vitreous humor', 'vitreous', 'jelly'], c: 'gray', t: [190, 104] },
    { n: 'Light', also: ['light rays', 'light ray', 'rays of light'], c: 'yellow', a: 1,
      l: 'M-6 116L56 120L98 132L272 150M-6 184L56 180L98 168L272 150' + head(40, 119, 4) + head(40, 181, -4), t: [10, 117] },
    { n: 'Cornea', c: 'blue', d: 'M72 104C40 114 32 186 72 196C62 170 62 130 72 104Z', t: [44, 150] },
    { n: 'Iris', c: 'brown', d: R(74, 108, 8, 30, 2) + R(74, 162, 8, 30, 2), t: [78, 120] },
    { n: 'Pupil', c: 'black', t: [78, 150] },
    { n: 'Lens', c: 'yellow', d: E(98, 150, 13, 30), t: [100, 160] },
    { n: 'Ciliary muscle', also: ['ciliary muscles', 'ciliary body'], c: 'pink', d: E(86, 100, 7, 6) + E(86, 200, 7, 6), t: [86, 200] },
    { n: 'Suspensory ligaments', also: ['ligaments', 'suspensory ligament'], c: 'gray', w: 1, l: 'M90 106L97 121M86 107L93 122M90 194L97 179M86 193L93 178', t: [93, 122] },
    { n: 'Fovea', also: ['yellow spot', 'macula'], c: 'red', t: [272, 150] },
    { n: 'Blind spot', also: ['optic disc'], c: 'yellow', t: [268, 186] },
  ] };

  // The solar system: the Sun and the eight planets in order (not to scale).
  P.solarsystem = { name: 'The solar system', also: ['solar system', 'planets', 'the planets', 'order of the planets', 'our solar system'], wide: 1, parts: [
    { n: 'Sun', also: ['the sun'], c: 'yellow', b: 1, d: 'M0 -10C40 -10 70 24 70 60C70 96 40 130 0 130Z', t: [40, 60], s: 't' },
    { n: 'Mercury', c: 'gray', d: E(96, 60, 4), t: [96, 60], s: 'b' },
    { n: 'Venus', c: 'orange', d: E(118, 60, 7), t: [118, 60], s: 't' },
    { n: 'Earth', also: ['the earth'], c: 'blue', d: E(142, 60, 7.5), t: [142, 60], s: 'b' },
    { n: 'Mars', c: 'red', d: E(164, 60, 5.5), t: [164, 60], s: 't' },
    { n: 'Asteroid belt', also: ['asteroids', 'asteroid'], c: 'brown', w: 1, d: dots([[178, 48], [184, 58], [180, 70], [188, 42], [190, 66], [186, 78], [176, 60]], 1.8), t: [184, 70], s: 'b' },
    { n: 'Jupiter', c: 'orange', d: E(214, 60, 22), l: 'M195 52L233 52M193 62L235 62M196 71L232 71', t: [214, 60], s: 't' },
    { n: 'Saturn', c: 'yellow', d: E(270, 60, 16), l: E(270, 60, 30, 7, -14), t: [270, 60], s: 'b' },
    { n: 'Uranus', c: 'green', d: E(318, 60, 11), t: [318, 60], s: 't' },
    { n: 'Neptune', c: 'blue', d: E(352, 60, 11), t: [352, 60], s: 'b' },
  ] };

  // Photosynthesis: the leaf takes in light, water and carbon dioxide, and makes glucose and oxygen.
  P.photosynthesis = { name: 'Photosynthesis', also: ['how plants make food', 'how plants make their food', 'plants', 'a plant', 'parts of a plant', 'plant'], parts: [
    { n: 'Sun', also: ['the sun'], c: 'yellow', d: E(40, 40, 20), l: each([0, 45, 90, 135, 180, 225, 270, 315], a => 'M' + at(40 + 25 * Math.cos(rad(a)), 40 + 25 * Math.sin(rad(a))) + 'L' + at(40 + 33 * Math.cos(rad(a)), 40 + 33 * Math.sin(rad(a)))), t: [40, 40] },
    { n: 'Soil', also: ['ground'], c: 'brown', b: 1, d: R(60, 206, 200, 46, 8), t: [244, 240] },
    { n: 'Roots', also: ['root'], c: 'brown', w: 1, l: 'M160 206L160 226C160 236 150 244 140 254M160 226C166 238 176 244 190 254M160 232L158 260M150 238L132 236M170 240L188 238', t: [140, 252] },
    { n: 'Stem', c: 'green', b: 1, d: R(156, 88, 8, 120, 3), t: [160, 190] },
    { n: 'Leaf', also: ['leaves', 'chlorophyll', 'chloroplasts', 'chloroplast'], c: 'green', b: 1,
      d: 'M158 168C126 140 86 142 66 164C90 186 130 186 158 174Z M162 124C194 92 244 92 266 112C242 140 194 144 162 132Z M160 90C146 64 152 36 172 22C186 46 182 74 160 90Z',
      l: 'M158 171L76 164M162 128L254 110M160 88L171 32', t: [222, 116] },
    { n: 'Sunlight', also: ['light', 'light energy', 'sunlight energy'], c: 'yellow', a: 1, w: 3, l: arrow(64, 54, 196, 106) + arrow(70, 32, 146, 50), t: [110, 76] },
    { n: 'Water', also: ['h2o'], c: 'blue', a: 1, w: 3, l: arrow(146, 250, 146, 150), t: [146, 214] },
    { n: 'Carbon dioxide', also: ['co2', 'carbon dioxide in'], c: 'gray', a: 1, w: 3, l: arrow(304, 150, 250, 130), t: [286, 144] },
    { n: 'Oxygen', also: ['o2', 'oxygen out'], c: 'purple', a: 1, w: 3, l: arrow(240, 96, 296, 68), t: [282, 75] },
    { n: 'Glucose', also: ['sugar', 'sugars', 'food', 'glucose made'], c: 'orange', a: 1, w: 3, l: arrow(172, 138, 172, 196), t: [172, 176] },
  ] };


  // A nerve cell: dendrites pick up a signal, the axon carries it, the terminals pass it on.
  P.neuron = { name: 'A neuron', also: ['neurons', 'nerve cell', 'nerve cells', 'parts of a neuron', 'how nerves work', 'nervous system'], wide: 1, parts: [
    { n: 'Dendrites', also: ['dendrite'], c: 'purple', w: 3, l: 'M46 58L24 40L10 36M24 40L20 22M44 82L20 96L6 92M20 96L22 114M58 46L52 20L40 10M52 20L64 8M60 94L54 122L42 132M54 122L66 134', t: [24, 40], s: 't' },
    { n: 'Cell body', also: ['soma'], c: 'purple', d: 'M40 70C40 50 54 40 66 44C80 48 90 58 92 70C90 82 80 92 66 96C54 100 40 90 40 70Z', t: [54, 86], s: 'b' },
    { n: 'Nucleus', c: 'blue', d: E(62, 70, 10), t: [62, 70], s: 'b' },
    { n: 'Axon', c: 'purple', d: R(90, 66, 252, 8, 3), t: [306, 70], s: 'b' },
    { n: 'Myelin sheath', also: ['myelin', 'sheath', 'schwann cells', 'schwann cell'], c: 'yellow', d: each([108, 158, 208, 258], x => R(x, 60, 42, 20, 9)), t: [179, 62], s: 't' },
    { n: 'Node of Ranvier', also: ['nodes of ranvier', 'nodes', 'node'], c: 'purple', t: [154, 70], s: 'b' },
    { n: 'Axon terminals', also: ['axon terminal', 'terminals', 'synaptic terminals', 'synapse', 'synapses', 'nerve endings'], c: 'purple',
      d: E(380, 44, 4.5) + E(372, 70, 4.5) + E(380, 96, 4.5), l: 'M340 70L362 52L376 46M340 70L368 70M340 70L362 88L376 94', t: [372, 70], s: 't' },
    { n: 'Nerve impulse', also: ['impulse', 'signal', 'electrical signal', 'message', 'direction of the impulse', 'electrical impulse'], c: 'red', a: 1, w: 3, l: arrow(110, 112, 300, 112), t: [205, 112], s: 'b' },
  ] };

  // DNA: two twisted backbones joined by pairs of bases (A with T, G with C).
  const helix = (sign) => { const pts = []; for (let y = 0; y <= 240; y += 10) pts.push([100 + sign * 46 * Math.sin(Math.PI * 2 * y / 160), y]); return thru(pts); };
  const RUNGS = []; { const pairs = ['AT', 'GC', 'TA', 'CG', 'AT', 'CG', 'GC', 'TA']; let i = 0;
    for (let y = 12; y < 240; y += 16) { const x1 = 100 + 46 * Math.sin(Math.PI * 2 * y / 160), x2 = 100 - 46 * Math.sin(Math.PI * 2 * y / 160); if (Math.abs(x1 - x2) < 18) continue; RUNGS.push({ y, x1, x2, p: pairs[i++ % pairs.length] }); } }
  const half = (r, which) => { const xa = which ? r.x2 : r.x1, w = Math.abs(xa - 100) - 3, l = xa < 100 ? 100 - w : 100; return R(l, r.y - 3.5, w, 7); };
  const base = b => each(RUNGS, r => (r.p[0] === b ? half(r, 0) : '') + (r.p[1] === b ? half(r, 1) : ''));
  const baseAt = b => { const r = RUNGS.filter(r => r.p.includes(b)).sort((u, v) => Math.abs(v.x1 - v.x2) - Math.abs(u.x1 - u.x2))[0], xa = r.p[0] === b ? r.x1 : r.x2; return [(xa + 100) / 2, r.y]; };
  P.dna = { name: 'DNA', also: ['dna structure', 'double helix', 'structure of dna', 'dna double helix', 'genes', 'genetic code'], parts: [
    { n: 'Adenine', also: ['a'], c: 'red', d: base('A'), t: baseAt('A') },
    { n: 'Thymine', also: ['t'], c: 'yellow', d: base('T'), t: baseAt('T') },
    { n: 'Guanine', also: ['g'], c: 'green', d: base('G'), t: baseAt('G') },
    { n: 'Cytosine', also: ['c'], c: 'orange', d: base('C'), t: baseAt('C') },
    { n: 'Sugar-phosphate backbone', also: ['backbone', 'backbones', 'sugar phosphate backbone', 'strands', 'strand', 'sides'], c: 'blue', b: 1, w: 3, l: helix(1) + helix(-1), t: [146, 40] },
    { n: 'Base pairs', also: ['base pair', 'bases', 'rungs', 'nitrogen bases', 'nitrogenous bases', 'pairs'], c: 'gray', t: [100, RUNGS.find(r => Math.abs(r.x1 - r.x2) > 80).y] },
    { n: 'Hydrogen bonds', also: ['hydrogen bond', 'bonds'], c: 'gray', t: [100, RUNGS.filter(r => Math.abs(r.x1 - r.x2) > 80)[2].y] },
  ] };

  // The brain from the side: its lobes, the cerebellum and the brain stem.
  P.brain = { name: 'The brain', also: ['brain', 'human brain', 'parts of the brain', 'lobes of the brain', 'brain lobes'], parts: [
    { n: 'Spinal cord', c: 'gray', d: 'M182 248L202 246L204 280L186 282Z', t: [194, 268] },
    { n: 'Brain stem', also: ['brainstem', 'medulla', 'pons'], c: 'gray', d: 'M164 180L196 180L204 252L180 254Z', t: [190, 224] },
    { n: 'Cerebellum', c: 'purple', d: 'M194 178C220 156 262 148 282 160C302 172 298 202 268 212C240 220 208 208 194 178Z', l: 'M210 186C236 176 262 172 286 176M214 198C240 192 266 190 290 192', t: [262, 200] },
    { n: 'Frontal lobe', also: ['frontal'], c: 'blue', d: 'M40 150C14 120 18 60 70 32C96 18 124 12 150 12C146 50 138 86 128 122C108 132 84 138 64 146C56 150 48 152 40 150Z', t: [70, 90] },
    { n: 'Parietal lobe', also: ['parietal'], c: 'green', d: 'M150 12C190 10 220 16 244 30C240 60 240 90 240 118C210 124 160 126 128 122C138 86 146 50 150 12Z', t: [196, 62] },
    { n: 'Occipital lobe', also: ['occipital'], c: 'yellow', d: 'M244 30C270 44 292 72 292 110C292 128 282 142 268 150C258 140 250 130 240 118C240 90 240 60 244 30Z', t: [268, 92] },
    { n: 'Temporal lobe', also: ['temporal'], c: 'orange', d: 'M64 146C84 138 108 132 128 122C160 126 210 124 240 118C250 130 258 140 268 150C240 172 200 186 160 186C120 186 84 176 64 146Z', t: [150, 160] },
    { n: 'Cerebral cortex', also: ['cortex', 'folds', 'gyri', 'wrinkles', 'cerebrum', 'grey matter', 'gray matter'], c: 'gray', b: 1, w: 1,
      l: 'M48 100C58 90 68 100 78 92C88 84 96 96 106 90M40 124C54 116 66 128 80 120M72 60C82 56 90 66 102 58C112 52 120 60 128 54M168 40C180 34 190 44 202 38C212 32 222 42 232 36M160 82C172 76 184 88 198 80C210 74 222 84 230 78M256 70C264 80 274 76 280 86M100 166C120 156 140 168 160 160C180 152 200 164 222 156', t: [104, 90] },
  ] };

  // The phases of the Moon over a month, as we see them (lit on the right as it grows).
  const phase = (x, f, right) => { // the lit part of a Moon at x: f = how much is lit
    if (f >= 1) return E(x, 40, 18); if (f <= 0) return '';
    const r = 18, s = right ? 1 : -1, rx = r * (1 - 2 * f) * s, k = 0.5523;
    return arc(x, 40, r, -90, right ? 90 : -270) + 'C' + at(x + k * rx, 58) + ' ' + at(x + rx, 40 + k * r) + ' ' + at(x + rx, 40) + 'C' + at(x + rx, 40 - k * r) + ' ' + at(x + k * rx, 22) + ' ' + at(x, 22) + 'Z';
  };
  const MOONS = [['New moon', 0, 1, ['new']], ['Waxing crescent', 0.25, 1, []], ['First quarter', 0.5, 1, ['first quarter moon', 'half moon']], ['Waxing gibbous', 0.75, 1, []],
    ['Full moon', 1, 1, ['full']], ['Waning gibbous', 0.75, 0, []], ['Third quarter', 0.5, 0, ['last quarter', 'third quarter moon', 'last quarter moon']], ['Waning crescent', 0.25, 0, []]];
  P.moonphases = { name: 'Phases of the Moon', also: ['moon phases', 'lunar phases', 'the moon', 'moon', 'why the moon changes shape', 'lunar cycle'], wide: 1, parts: [
    { n: 'Moon', also: ['the moon'], c: 'gray', b: 1, d: each(MOONS, (m, i) => E(25 + i * 50, 40, 18)) },
    ...MOONS.map(([n, f, right, also], i) => ({ n, also, c: 'yellow', ...(f > 0 ? { d: phase(25 + i * 50, f, right) } : {}), t: [25 + i * 50, 40], s: i % 2 ? 'b' : 't' })),
  ] };

  // The seasons: Earth's tilted axis points the same way all year as it goes round the Sun.
  const EARTHS = [[40, 100, 'r'], [200, 162, 'u'], [360, 100, 'l'], [200, 38, 'd']]; // where each Earth is, and which way the Sun is
  const night = ([x, y, sun]) => ({ r: arc(x, y, 15, 90, 270), l: arc(x, y, 15, -90, 90), u: arc(x, y, 15, 0, 180), d: arc(x, y, 15, 180, 360) })[sun] + 'Z';
  const tilt = ([x, y]) => 'M' + at(x - 9.4, y + 21.5) + 'L' + at(x + 9.4, y - 21.5);
  P.seasons = { name: 'The seasons', also: ['seasons', 'why we have seasons', 'what causes the seasons', 'earths tilt', 'earths orbit', 'solstice', 'equinox'], wide: 1, parts: [
    { n: 'Orbit', also: ['earths orbit', 'path around the sun'], c: 'gray', w: 1, l: E(200, 100, 160, 62) + head(118, 154, 160) + head(282, 46, -20), t: [331, 136], s: 'b' },
    { n: 'Sun', also: ['the sun'], c: 'yellow', d: E(200, 100, 24), l: each([0, 45, 90, 135, 180, 225, 270, 315], a => 'M' + at(200 + 29 * Math.cos(rad(a)), 100 + 29 * Math.sin(rad(a))) + 'L' + at(200 + 37 * Math.cos(rad(a)), 100 + 37 * Math.sin(rad(a)))), t: [182, 90], s: 't' }, // pointing in from the side, so its line misses the March Earth
    { n: 'Earth', also: ['the earth'], c: 'blue', b: 1, d: each(EARTHS, ([x, y]) => E(x, y, 15)) },
    { n: 'Night side', also: ['night', 'dark side'], c: 'gray', b: 1, o: 0, d: each(EARTHS, night) },
    { n: 'Axis', also: ['tilt', 'axial tilt', 'earths axis', 'earths tilt', 'tilted axis', 'tilt of the earth'], c: 'red', w: 1, l: each(EARTHS, tilt), t: [44, 92], s: 't' },
    { n: 'June', also: ['june solstice', 'summer solstice', 'northern summer', 'summer'], c: 'orange', t: [40, 112], s: 'b' },
    { n: 'September', also: ['september equinox', 'autumn equinox', 'fall equinox', 'autumn', 'fall'], c: 'brown', t: [200, 176], s: 'b' },
    { n: 'December', also: ['december solstice', 'winter solstice', 'northern winter', 'winter'], c: 'blue', t: [360, 112], s: 'b' },
    { n: 'March', also: ['march equinox', 'spring equinox', 'vernal equinox', 'spring'], c: 'green', t: [212, 30], s: 't' },
  ] };

  // A wave: crests, troughs, the wavelength and the amplitude.
  P.wave = { name: 'A wave', also: ['waves', 'parts of a wave', 'transverse wave', 'wavelength', 'amplitude', 'sound waves', 'light waves'], wide: 1, parts: [
    { n: 'Rest position', also: ['rest line', 'equilibrium', 'middle line', 'undisturbed position', 'centre line', 'center line'], c: 'gray', w: 1, l: each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], i => 'M' + at(i * 20, 60) + 'L' + at(i * 20 + 12, 60)), t: [304, 60], s: 'b' },
    { n: 'Wave', c: 'blue', b: 1, w: 3, l: sine(0, 320, 60, 40, 160) },
    { n: 'Crest', also: ['crests', 'peak', 'peaks'], c: 'blue', d: E(40, 20, 3.5) + E(200, 20, 3.5), t: [40, 20], s: 't' },
    { n: 'Trough', also: ['troughs'], c: 'blue', d: E(120, 100, 3.5) + E(280, 100, 3.5), t: [120, 100], s: 'b' },
    { n: 'Wavelength', c: 'red', a: 1, l: 'M40 14L40 -10M200 14L200 -10M44 -4L196 -4' + head(44, -4, 180, 8) + head(196, -4, 0, 8), t: [120, -4], s: 't' },
    { n: 'Amplitude', c: 'orange', a: 1, l: 'M280 62L280 98' + head(280, 62, -90, 8) + head(280, 98, 90, 8), t: [280, 80], s: 'b' },
  ] };

  // A simple circuit: a battery, a bulb and a switch in one loop of wire.
  P.circuit = { name: 'A simple circuit', also: ['circuit', 'circuits', 'electric circuit', 'electrical circuit', 'series circuit', 'electricity', 'how circuits work'], parts: [
    { n: 'Wires', also: ['wire', 'conductor', 'conductors'], c: 'gray', b: 1, w: 3, l: 'M60 76L60 40L140 40M160 40L240 40L240 160L184 160M128 160L60 160L60 124', t: [240, 100], s: 'r' },
    { n: 'Battery', also: ['cell', 'power source', 'batteries', 'power supply'], c: 'orange', d: R(46, 80, 28, 44, 4) + R(54, 74, 12, 7, 1), l: 'M84 86L92 86M88 82L88 90M84 118L92 118', t: [46, 104], s: 'l' },
    { n: 'Bulb', also: ['light bulb', 'lamp', 'lightbulb'], c: 'yellow', d: E(150, 22, 15, 17) + R(141, 36, 18, 12, 2), l: 'M145 37L145 26C147 20 153 20 155 26L155 37', t: [150, 20] },
    { n: 'Light', also: ['light energy'], c: 'yellow', w: 3, l: 'M150 -2L150 -10M130 8L124 2M170 8L176 2M128 24L120 24M172 24L180 24', t: [176, 2] },
    { n: 'Switch', also: ['open switch', 'closed switch'], c: 'gray', d: E(130, 160, 4) + E(182, 160, 4), l: 'M130 160L178 152', t: [156, 156] },
    { n: 'Current', also: ['electric current', 'flow of current', 'electricity flows', 'direction of current', 'electrons'], c: 'red', a: 1, w: 3, l: head(104, 40, 0, 10) + head(240, 104, 90, 10) + head(214, 160, 180, 10) + head(60, 146, -90, 10), t: [104, 40] },
  ] };

  // The layers of the atmosphere, from the ground up.
  P.atmosphere = { name: 'Layers of the atmosphere', also: ['atmosphere', 'the atmosphere', 'atmosphere layers', 'earths atmosphere', 'layers of earths atmosphere'], parts: [
    { n: 'Exosphere', c: 'purple', b: 1, d: R(30, 0, 240, 50), l: R(214, 16, 14, 10) + 'M206 21L214 21M228 21L236 21', t: [270, 25], s: 'r' },
    { n: 'Thermosphere', c: 'red', b: 1, d: R(30, 50, 240, 60), l: 'M60 90C80 70 100 96 120 74C140 54 160 86 180 66', t: [270, 80], s: 'r' },
    { n: 'Mesosphere', c: 'orange', b: 1, d: R(30, 110, 240, 60), l: 'M200 124L226 146M90 130L110 148M232 128L250 142', t: [270, 140], s: 'r' },
    { n: 'Stratosphere', c: 'yellow', b: 1, d: R(30, 170, 240, 60), l: E(90, 208, 8, 10) + 'M90 218L90 226', t: [270, 200], s: 'r' },
    { n: 'Ozone layer', also: ['ozone'], c: 'green', d: R(30, 178, 240, 10), t: [180, 183], s: 'r' },
    { n: 'Troposphere', c: 'blue', b: 1, d: R(30, 230, 240, 60), l: 'M74 270C66 270 64 262 72 260C72 252 82 250 86 256C90 248 102 250 102 258C110 258 110 270 102 270ZM180 246L214 246M196 238L204 254M212 242L214 250', t: [270, 260], s: 'r' },
    { n: 'Ground', also: ['earths surface', 'surface', 'earth'], c: 'green', b: 1, d: R(30, 290, 240, 16), t: [270, 298], s: 'r' },
  ] };

  // ── Added Dec 15 (user: more pictures; the next most-asked school science topics) ──

  // A butterfly's life cycle: egg, caterpillar, chrysalis, butterfly, and round again.
  P.butterfly = { name: 'Butterfly life cycle', also: ['life cycle of a butterfly', 'butterfly', 'butterflies', 'metamorphosis', 'complete metamorphosis', 'insect life cycle', 'butterfly lifecycle', 'life cycle of an insect'], wide: 1, parts: [
    { n: 'Leaf', c: 'green', b: 1, d: 'M8 92C20 70 52 64 78 78C62 98 32 102 8 92Z', l: 'M12 90L72 79' },
    { n: 'Egg', also: ['eggs', 'egg stage'], c: 'white', d: E(30, 82, 4.5, 6) + E(42, 79, 4.5, 6) + E(54, 82, 4.5, 6), t: [42, 79], s: 'b' },
    { n: 'Caterpillar', also: ['larva', 'larvae', 'caterpillar stage', 'larval stage', 'caterpillars'], c: 'yellow',
      d: each([[104, 86], [116, 82], [128, 80], [140, 80], [152, 82], [164, 86]], ([x, y]) => E(x, y, 7.5)) + E(176, 88, 8.5),
      l: each([[104, 86], [116, 82], [128, 80], [140, 80], [152, 82], [164, 86]], ([x, y]) => 'M' + at(x, y - 6) + 'L' + at(x, y + 6) + 'M' + at(x, y + 8) + 'L' + at(x, y + 12)) + 'M178 80L182 71M174 80L171 71', t: [140, 80], s: 't' },
    { n: 'Chrysalis', also: ['pupa', 'pupae', 'cocoon', 'pupal stage', 'chrysalides'], c: 'green', d: 'M247 42C258 52 262 76 256 96C252 108 242 108 238 96C232 76 236 52 247 42Z',
      l: 'M218 38L278 34M247 36L247 42M238 70C244 73 250 73 256 70', t: [247, 84], s: 'b' },
    { n: 'Butterfly', also: ['adult', 'adult butterfly', 'imago', 'adult stage'], c: 'orange',
      d: 'M343 74C328 52 304 50 300 64C296 78 314 90 343 84Z M343 86C326 88 312 100 318 112C324 122 340 110 344 94Z M347 74C362 52 386 50 390 64C394 78 376 90 347 84Z M347 86C364 88 378 100 372 112C366 122 350 110 346 94Z' + E(345, 84, 3.5, 17),
      l: 'M344 68C342 60 338 54 333 52M346 68C348 60 352 54 357 52M341 78L312 62M349 78L378 62', t: [320, 70], s: 't' },
    { n: 'Growth', c: 'gray', b: 1, w: 1, l: arrow(76, 60, 96, 66, 6) + arrow(190, 72, 228, 62, 6) + arrow(266, 64, 298, 70, 6) },
    { n: 'Lays eggs', also: ['lays its eggs', 'laying eggs', 'starts again'], c: 'gray', a: 1, w: 3, l: 'M345 120C330 150 70 150 46 104' + head(46, 104, -117.6, 8), t: [199, 140], s: 'b' },
  ] };

  // A frog's life cycle, in the pond: frogspawn, tadpole, tadpole with legs, froglet, frog.
  P.frog = { name: 'Frog life cycle', also: ['life cycle of a frog', 'frog', 'frogs', 'amphibian life cycle', 'tadpole', 'tadpoles', 'frog lifecycle', 'life cycle of an amphibian'], wide: 1, parts: [
    { n: 'Pond', also: ['water'], c: 'blue', o: 0, b: 1, d: R(0, 40, 400, 82, 12) },
    { n: 'Frogspawn', also: ['frog spawn', 'spawn', 'frog eggs', 'eggs', 'egg'], c: 'white',
      d: each([[24, 70], [38, 66], [52, 72], [30, 84], [44, 84], [58, 86], [36, 98], [50, 98]], ([x, y]) => E(x, y, 7)),
      l: each([[24, 70], [38, 66], [52, 72], [30, 84], [44, 84], [58, 86], [36, 98], [50, 98]], ([x, y]) => E(x, y, 1.6)), t: [44, 84], s: 't' },
    { n: 'Tadpole', also: ['tadpoles', 'larva'], c: 'brown', d: E(124, 80, 11, 9) + 'M114 77C106 71 98 73 90 77C84 80 78 79 72 76C76 84 84 87 90 85C98 83 106 87 114 84Z', l: E(129, 77, 1.4), t: [124, 82], s: 'b' },
    { n: 'Tadpole with legs', also: ['back legs', 'legs grow'], c: 'brown', d: E(204, 80, 12, 10) + 'M193 77C185 71 177 73 169 77C163 80 157 79 151 76C155 84 163 87 169 85C177 83 185 87 193 84Z' + 'M198 88C195 96 189 99 182 99L180 102L191 102C197 101 202 96 204 90Z', l: E(210, 76, 1.4), t: [204, 78], s: 't' },
    { n: 'Froglet', also: ['young frog', 'froglets'], c: 'green', d: 'M263 88C257 85 252 87 247 90C252 93 257 92 263 91Z' + 'M262 88C262 78 271 70 281 70C289 70 294 76 294 83C294 90 287 94 277 94C270 94 264 94 262 88Z' + E(288, 72, 3.5) + 'M267 89C260 93 262 99 270 99L282 99C278 96 274 94 272 91Z', l: E(289, 72, 1.1) + 'M286 90L287 98L291 98', t: [278, 84], s: 'b' },
    { n: 'Frog', also: ['adult frog', 'adult', 'frogs'], c: 'green', d: 'M326 92C326 74 340 60 358 60C372 60 382 70 382 82C382 94 370 100 352 100C340 100 328 100 326 92Z' + E(372, 62, 5.5) + 'M332 90C320 95 320 107 335 107L360 107C353 102 346 99 342 94Z', l: E(373, 62, 1.6) + 'M369 95L371 107L378 107M382 83C375 86 367 86 362 83', t: [352, 82], s: 't' },
    { n: 'Growth', c: 'gray', b: 1, w: 1, l: arrow(64, 54, 90, 58, 6) + arrow(136, 58, 162, 58, 6) + arrow(216, 58, 244, 58, 6) + arrow(294, 58, 322, 58, 6) },
    { n: 'Lays eggs', also: ['lays its eggs', 'laying eggs', 'starts again'], c: 'gray', a: 1, w: 3, l: 'M352 104C336 150 72 150 46 106' + head(46, 106, -121.3, 8), t: [198, 140], s: 'b' },
  ] };

  // A food chain, bottom to top: the Sun's energy goes into grass, then a rabbit, a snake and a hawk.
  const SNAKE = (() => { const f = x => 104 + 7 * Math.sin((x - 50) * Math.PI / 20), w = x => 2 + 7 * (x - 50) / 74, up = [], dn = [];
    for (let x = 50; x <= 124; x += 2) { up.push([x, f(x) - w(x) / 2]); dn.unshift([x, f(x) + w(x) / 2]); }
    return 'M' + [...up, ...dn].map(p => at(...p)).join('L') + 'Z'; })();
  const blade = (x, h, lean) => 'M' + at(x - 3, 262) + 'C' + at(x - 3, 262 - h * 0.5) + ' ' + at(x + lean - 2, 262 - h * 0.8) + ' ' + at(x + lean, 262 - h) + 'C' + at(x + lean + 1, 262 - h * 0.7) + ' ' + at(x + 3, 262 - h * 0.4) + ' ' + at(x + 3, 262) + 'Z';
  P.foodchain = { name: 'A food chain', also: ['food chain', 'food chains', 'food web', 'food webs', 'energy flow', 'producers and consumers', 'trophic levels', 'predator and prey'], parts: [
    { n: 'Ground', c: 'brown', b: 1, l: 'M30 262L184 262' },
    { n: 'Tertiary consumer', also: ['hawk', 'top predator', 'apex predator', 'tertiary consumers', 'eagle', 'bird of prey'], c: 'brown',
      d: 'M86 26C74 12 56 8 40 12C52 22 68 32 86 38Z M94 26C106 12 124 8 140 12C128 22 112 32 94 38Z M86 42L90 56L94 42Z' + E(90, 30, 5, 14) + E(90, 14, 5.5) + 'M87.5 10L90 4L92.5 10Z', t: [64, 20], s: 'l' },
    { n: 'Secondary consumer', also: ['snake', 'carnivore', 'secondary consumers', 'carnivores', 'predator'], c: 'orange', d: SNAKE + E(131, 98, 8, 5.5), l: E(134, 96, 1.2) + 'M139 98L145 96M139 98L145 101', t: [80, 104], s: 'l' },
    { n: 'Primary consumer', also: ['rabbit', 'herbivore', 'primary consumers', 'herbivores', 'prey'], c: 'gray',
      d: E(64, 172, 5.5) + E(84, 176, 20, 14) + E(104, 142, 3.8, 11, -8) + E(111, 143, 3.8, 11, 12) + E(106, 162, 10, 9) + E(76, 190, 9, 3.5) + E(100, 189, 5, 3), l: E(110, 160, 1.4), t: [84, 176], s: 'l' },
    { n: 'Producer', also: ['grass', 'plants', 'producers', 'plant'], c: 'green', d: blade(70, 32, -6) + blade(78, 40, 3) + blade(86, 30, -3) + blade(94, 44, 5) + blade(102, 34, -2) + blade(110, 38, 6), t: [90, 246], s: 'l' },
    { n: 'Sun', also: ['the sun', 'sunlight'], c: 'yellow', d: E(158, 212, 13), l: each([0, 45, 90, 135, 180, 225, 270, 315], a => 'M' + at(158 + 17 * Math.cos(rad(a)), 212 + 17 * Math.sin(rad(a))) + 'L' + at(158 + 23 * Math.cos(rad(a)), 212 + 23 * Math.sin(rad(a)))), t: [158, 212], s: 'r' },
    { n: 'Decomposers', also: ['decomposer', 'fungi', 'mushrooms', 'bacteria', 'decomposition'], c: 'red', d: 'M140 252C140 240 162 240 162 252Z M162 256C162 248 176 248 176 256Z' + R(147, 252, 8, 10, 2) + R(166, 256, 6, 6, 2), t: [151, 248], s: 'r' },
    { n: 'Energy flow', also: ['arrows', 'energy', 'flow of energy', 'energy transfer', 'eaten by'], c: 'orange', a: 1, w: 3,
      l: arrow(90, 214, 90, 196, 7) + arrow(78, 158, 78, 118, 7) + arrow(90, 94, 90, 60, 7) + arrow(140, 222, 116, 236, 7), t: [78, 138], s: 'r' },
  ] };

  // A tooth (a molar), cut in half: enamel, dentin and pulp, in the gum and jawbone.
  P.tooth = { name: 'A tooth', also: ['teeth', 'tooth structure', 'parts of a tooth', 'molar', 'inside a tooth', 'human tooth'], parts: [
    { n: 'Jawbone', also: ['jaw', 'bone', 'jaw bone'], c: 'gray', d: R(20, 196, 260, 104, 6), l: dots([[44, 224], [60, 250], [40, 276], [236, 222], [256, 248], [244, 280], [150, 292]], 1.5), t: [44, 262], s: 'l' },
    { n: 'Gum', also: ['gums', 'gum tissue', 'gingiva'], c: 'pink', d: 'M20 150C40 140 64 134 84 138C90 160 92 180 96 196L20 196Z M280 150C260 140 236 134 216 138C210 160 208 180 204 196L280 196Z', t: [250, 168], s: 'r' },
    { n: 'Enamel', also: ['tooth enamel'], c: 'white', d: 'M80 140C70 110 64 72 76 52C86 36 104 36 114 48C124 38 140 34 150 42C160 34 176 38 186 48C196 36 214 36 224 52C236 72 230 110 220 140Z', t: [74, 96], s: 'l' },
    { n: 'Dentin', also: ['dentine'], c: 'yellow', d: 'M92 140C84 112 80 80 88 64C96 52 108 52 116 62C126 54 140 50 150 56C160 50 174 54 184 62C192 52 204 52 212 64C220 80 216 112 208 140C206 180 204 220 196 262C192 278 178 280 172 264C166 236 162 206 158 186L142 186C138 206 134 236 128 264C122 280 108 278 104 262C96 220 94 180 92 140Z', t: [104, 170], s: 'l' },
    { n: 'Pulp', also: ['pulp cavity', 'pulp chamber', 'dental pulp'], c: 'red', d: 'M118 104C126 94 140 92 150 98C160 92 174 94 182 104C186 124 182 146 176 162C178 196 184 230 186 262L182 263C174 232 166 200 164 172L136 172C134 200 126 232 118 263L114 262C116 230 122 196 124 162C118 146 114 124 118 104Z', t: [150, 130], s: 'r' },
    { n: 'Nerves', also: ['nerve', 'blood vessels', 'nerves and blood vessels', 'blood supply'], c: 'blue', w: 1, l: 'M140 118C134 160 124 220 116 262L112 298M160 118C166 160 176 220 184 262L188 298', t: [188, 290], s: 'r' },
    { n: 'Crown', also: ['the crown'], c: 'white', t: [226, 92], s: 'r' },
    { n: 'Root', also: ['roots', 'the root'], c: 'yellow', t: [108, 236], s: 'l' },
    { n: 'Root canal', also: ['root canals', 'canal'], c: 'red', t: [179, 230], s: 'r' },
  ] };

  // The ear, cut open: sound goes down the ear canal, shakes the eardrum and three tiny bones,
  // and the cochlea turns it into nerve signals.
  const SPIRAL = thru(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * 4 * Math.PI, r = 22 - 1.55 * a; return [230 + r * Math.cos(a), 120 + r * Math.sin(a)]; }));
  P.ear = { name: 'The ear', also: ['ear', 'ears', 'human ear', 'parts of the ear', 'how we hear', 'hearing', 'inside the ear', 'structure of the ear'], wide: 1, parts: [
    { n: 'Sound waves', also: ['sound', 'sound wave', 'vibrations'], c: 'gray', a: 1, w: 3, l: 'M-14 92C-6 104 -6 120 -14 132M-26 84C-16 100 -16 124 -26 140M0 112L16 112' + head(16, 112, 0, 7), t: [-14, 112], s: 't' },
    { n: 'Outer ear', also: ['pinna', 'auricle', 'ear flap'], c: 'pink', d: 'M70 40C50 30 26 40 22 66C18 92 24 122 30 146C36 168 48 186 62 188C72 190 76 180 72 168C68 154 72 140 82 128L82 100C68 94 58 82 60 68C62 56 72 52 82 56L84 44C80 42 76 41 70 40Z', l: 'M40 70C36 92 40 120 48 140', t: [32, 150], s: 'b' },
    { n: 'Ear canal', also: ['auditory canal', 'canal'], c: 'orange', d: 'M82 100L140 98L140 122L82 128Z', t: [110, 112], s: 'b' },
    { n: 'Middle ear space', c: 'gray', b: 1, w: 1, l: E(170, 110, 26, 24) },
    { n: 'Eardrum', also: ['ear drum', 'tympanic membrane', 'tympanum'], c: 'gray', d: E(142, 110, 3.5, 16), t: [142, 120], s: 'b' },
    { n: 'Ear bones', also: ['ossicles', 'hammer', 'anvil', 'stirrup', 'malleus', 'incus', 'stapes', 'middle ear bones', 'three tiny bones', 'bones'], c: 'yellow',
      d: 'M144 98C148 92 156 90 160 94C162 98 158 104 154 106L146 112Z M160 94C166 88 176 90 176 98C176 104 172 108 168 108L164 118L160 116L162 106C158 102 158 98 160 94Z M164 116C168 110 178 110 182 112L190 106L194 122L184 118C178 122 170 122 164 116Z', t: [168, 98], s: 't' },
    { n: 'Semicircular canals', also: ['semicircular canal', 'balance organ', 'balance'], c: 'green', w: 3, l: E(202, 72, 11, 15, -15) + E(222, 64, 15, 10) + E(218, 88, 10, 13, 35), t: [222, 54], s: 't' },
    { n: 'Cochlea', also: ['the cochlea', 'inner ear', 'snail'], c: 'blue', d: 'M192 106L206 100L214 104L208 126L192 124Z' + E(230, 120, 28, 26), l: SPIRAL, t: [240, 132], s: 'b' },
    { n: 'Auditory nerve', also: ['nerve', 'hearing nerve', 'cochlear nerve'], c: 'purple', d: 'M254 106C270 98 286 94 308 92L308 104C288 106 272 112 258 122Z', t: [290, 98], s: 't' },
    { n: 'Eustachian tube', also: ['eustachian tubes', 'auditory tube'], c: 'pink', d: 'M174 132L184 128C192 154 206 178 226 196L218 204C198 184 182 160 174 132Z', t: [200, 166], s: 'b' },
  ] };

  // Mitosis, one cell becoming two, left to right.
  const X = (x, y) => 'M' + at(x - 4, y - 5) + 'L' + at(x + 4, y + 5) + 'M' + at(x + 4, y - 5) + 'L' + at(x - 4, y + 5);
  P.mitosis = { name: 'Mitosis', also: ['cell division', 'stages of mitosis', 'phases of mitosis', 'how cells divide', 'cell cycle', 'the cell cycle'], wide: 1, parts: [
    { n: 'Cell membrane', also: ['cells', 'cell'], c: 'pink', b: 1, d: E(40, 70, 30) + E(120, 70, 30) + E(200, 70, 30) + E(280, 70, 30) + 'M360 48C350 40 330 46 328 70C330 94 350 100 360 92C370 100 390 94 392 70C390 46 370 40 360 48Z' },
    { n: 'Interphase', also: ['interphase stage'], c: 'purple', d: E(40, 70, 14), l: 'M32 66C36 62 40 72 44 66M34 76C38 72 42 80 46 74', t: [40, 58], s: 't' },
    { n: 'Prophase', c: 'purple', w: 3, l: X(110, 62) + X(128, 60) + X(114, 80) + X(131, 78), t: [128, 60], s: 't' },
    { n: 'Spindle fibers', also: ['spindle', 'spindle fibres', 'spindle fiber'], c: 'gray', w: 1, l: 'M172 70L200 54M172 70L200 70M172 70L200 86M228 70L200 54M228 70L200 70M228 70L200 86M252 70L263 54M252 70L263 70M252 70L263 86M308 70L297 54M308 70L297 70M308 70L297 86', t: [186, 63], s: 'b' },
    { n: 'Metaphase', c: 'purple', w: 3, l: X(200, 54) + X(200, 70) + X(200, 86), t: [200, 54], s: 't' },
    { n: 'Anaphase', c: 'purple', w: 3, l: each([54, 70, 86], y => 'M' + at(273, y - 4) + 'L' + at(263, y) + 'L' + at(273, y + 4) + 'M' + at(287, y - 4) + 'L' + at(297, y) + 'L' + at(287, y + 4)), t: [297, 86], s: 'b' },
    { n: 'Telophase', c: 'purple', d: E(346, 70, 9) + E(376, 70, 9), l: 'M342 68C345 65 347 72 350 68M372 68C375 65 377 72 380 68', t: [376, 70], s: 't' },
    { n: 'Chromosomes', also: ['chromosome', 'chromatids', 'sister chromatids', 'chromatid'], c: 'purple', t: [114, 80], s: 'b' },
    { n: 'Daughter cells', also: ['two new cells', 'new cells', 'cytokinesis', 'daughter cell'], c: 'pink', t: [346, 92], s: 'b' },
  ] };

  // Solid, liquid and gas: the same particles, packed differently, and how heat changes one into another.
  P.states = { name: 'States of matter', also: ['states of matter', 'solids liquids and gases', 'solid liquid gas', 'particle model', 'changes of state', 'phases of matter', 'states of water'], parts: [
    { n: 'Containers', c: 'gray', b: 1, w: 1, l: R(60, 10, 120, 80, 6) + R(60, 120, 120, 80, 6) + R(60, 230, 120, 80, 6) },
    { n: 'Gas', also: ['gases', 'a gas', 'water vapor', 'steam'], c: 'orange', d: each([[78, 30], [130, 24], [164, 48], [100, 62], [148, 74], [74, 76]], ([x, y]) => E(x, y, 8)),
      l: each([[78, 30, 1, 0.5], [130, 24, -1, 0.4], [164, 48, -0.6, -1], [100, 62, 1, -0.4], [148, 74, 1, 0.6], [74, 76, 0.5, -1]], ([x, y, u, v]) => { const k = Math.hypot(u, v); u /= k; v /= k; return 'M' + at(x - u * 12 - v * 3, y - v * 12 + u * 3) + 'L' + at(x - u * 18 - v * 3, y - v * 18 + u * 3) + 'M' + at(x - u * 12 + v * 3, y - v * 12 - u * 3) + 'L' + at(x - u * 18 + v * 3, y - v * 18 - u * 3); }), t: [60, 46], s: 'l' },
    { n: 'Particles', also: ['particle', 'molecules', 'atoms', 'molecule'], c: 'orange', t: [130, 24], s: 'r' },
    { n: 'Liquid', also: ['liquids', 'a liquid', 'water'], c: 'blue', d: each([[74, 186], [92, 188], [110, 186], [128, 189], [146, 186], [164, 188], [82, 170], [101, 169], [120, 171], [139, 168], [158, 171], [90, 153], [112, 152], [150, 154]], ([x, y]) => E(x, y, 8)), t: [60, 160], s: 'l' },
    { n: 'Solid', also: ['solids', 'a solid', 'ice'], c: 'purple', d: each([0, 1, 2], r => each([84, 102, 120, 138, 156], x => E(x, 254 + r * 18, 8))), t: [60, 270], s: 'l' },
    { n: 'Evaporation', also: ['evaporates', 'boiling', 'boils', 'evaporate'], c: 'red', a: 1, w: 3, l: arrow(90, 118, 90, 94, 7), t: [90, 106], s: 'l' },
    { n: 'Condensation', also: ['condenses', 'condense'], c: 'blue', a: 1, w: 3, l: arrow(150, 94, 150, 118, 7), t: [150, 106], s: 'r' },
    { n: 'Melting', also: ['melts', 'melt'], c: 'red', a: 1, w: 3, l: arrow(90, 228, 90, 204, 7), t: [90, 216], s: 'l' },
    { n: 'Freezing', also: ['freezes', 'freeze', 'solidifying'], c: 'blue', a: 1, w: 3, l: arrow(150, 204, 150, 228, 7), t: [150, 216], s: 'r' },
  ] };

  // Plate tectonics: plates pulling apart at a ridge, and one sliding under another at a trench.
  P.plates = { name: 'Plate tectonics', also: ['tectonic plates', 'plate boundaries', 'plate boundary', 'subduction', 'continental drift', 'how mountains form', 'plates', 'earths plates', 'convection currents'], wide: 1, parts: [
    { n: 'Mantle', also: ['the mantle', 'magma', 'upper mantle'], c: 'orange', d: R(0, 118, 400, 82), t: [40, 186], s: 'b' },
    { n: 'Ocean', also: ['sea', 'seawater'], c: 'blue', b: 1, d: 'M0 64L262 64C254 74 246 88 238 104C228 96 216 91 200 90L72 90L64 84L56 84L48 90L0 90Z' },
    { n: 'Convection currents', also: ['convection current', 'convection', 'currents in the mantle'], c: 'red', w: 1, l: E(130, 160, 60, 24) + head(130, 136, 0, 7) + head(130, 184, 180, 7) + E(352, 170, 38, 16) + head(352, 154, 180, 7) + head(352, 186, 0, 7), t: [190, 162], s: 'b' },
    { n: 'Oceanic plate', also: ['ocean plate', 'oceanic crust', 'ocean floor', 'sea floor', 'seafloor'], c: 'gray', d: 'M0 90L48 90L56 84L64 84L72 90L200 90C216 91 228 96 238 104C258 120 280 140 304 172L292 182C270 152 248 132 228 120C216 112 206 108 196 108L0 108Z', t: [110, 104], s: 'b' },
    { n: 'Continental plate', also: ['continental crust', 'continent', 'land', 'continents'], c: 'green', d: 'M238 104C246 88 254 74 262 64C280 58 296 48 310 46C326 44 340 56 360 56C376 54 388 58 400 58L400 132L320 132C300 128 270 116 246 108Z', t: [360, 60], s: 't' },
    { n: 'Plate movement', c: 'black', b: 1, a: 1, w: 3, l: arrow(110, 99, 150, 99, 6) + arrow(42, 99, 14, 99, 6) + arrow(380, 76, 344, 76, 6) },
    { n: 'Mid-ocean ridge', also: ['ridge', 'mid ocean ridge', 'divergent boundary', 'spreading ridge', 'seafloor spreading'], c: 'red', w: 3, l: 'M60 150C60 130 60 114 60 86', t: [60, 86], s: 't' },
    { n: 'Volcano', also: ['volcanoes', 'volcanic mountains', 'mountains'], c: 'red', d: 'M290 47L300 30L308 30L320 45Z', l: 'M292 160C296 120 300 80 304 32', t: [304, 30], s: 't' },
    { n: 'Trench', also: ['ocean trench', 'deep sea trench', 'oceanic trench'], c: 'blue', t: [238, 98], s: 't' },
    { n: 'Subduction zone', also: ['subduction', 'convergent boundary', 'subducting plate', 'plate sinks'], c: 'gray', t: [272, 146], s: 'b' },
  ] };

  // A bacterium: no nucleus, its DNA loose inside, a tail to swim with.
  P.bacterium = { name: 'A bacterium', also: ['bacteria', 'bacterial cell', 'bacteria cell', 'prokaryotic cell', 'prokaryote', 'prokaryotes', 'bacterium cell', 'microbe'], wide: 1, parts: [
    { n: 'Pili', also: ['pilus', 'hairs', 'fimbriae'], c: 'gray', w: 1, l: 'M80 40L76 28M120 40L120 27M160 40L164 28M200 40L206 29M80 160L76 172M120 160L120 173M160 160L164 172M200 160L206 171M34 76L22 70M34 124L22 130', t: [120, 33], s: 't' },
    { n: 'Flagellum', also: ['flagella', 'tail'], c: 'gray', w: 3, l: sine(260, 395, 100, 9, 45), t: [339, 100], s: 't' },
    { n: 'Capsule', also: ['slime layer', 'slime capsule'], c: 'green', d: R(20, 40, 240, 120, 60), t: [62, 52], s: 't' },
    { n: 'Cell wall', also: ['wall'], c: 'orange', d: R(28, 48, 224, 104, 52), t: [200, 52], s: 't' },
    { n: 'Cytoplasm', c: 'blue', o: 0, b: 1, d: R(36, 56, 208, 88, 44), t: [84, 128], s: 'b' },
    { n: 'Cell membrane', also: ['membrane', 'plasma membrane'], c: 'yellow', w: 1, l: R(36, 56, 208, 88, 44), t: [236, 76], s: 't' },
    { n: 'Nucleoid', also: ['dna', 'bacterial dna', 'chromosome', 'genetic material', 'loop of dna', 'circular dna'], c: 'purple', w: 1, l: thru([[110, 92], [126, 78], [146, 90], [160, 78], [178, 92], [168, 112], [150, 104], [134, 118], [116, 108], [110, 92]]), t: [168, 112], s: 'b' },
    { n: 'Plasmid', also: ['plasmids'], c: 'red', w: 1, l: E(212, 116, 9, 6) + E(70, 94, 7, 5), t: [212, 122], s: 'b' },
    { n: 'Ribosomes', also: ['ribosome'], c: 'brown', w: 1, d: dots([[92, 118], [102, 126], [182, 68], [194, 74], [222, 92], [58, 110], [150, 130], [164, 124]]), t: [150, 130], s: 'b' },
  ] };

  // A bar magnet and its magnetic field.
  const FIELD = k => { // nested loops out of the north pole and into the south pole; they never cross
    const y = 104 - 4 * k, top = 56 - 34 * k, o = 40 + 30 * k, half = (Y, T) => 'M' + at(140, Y) + 'C' + at(140 - o, Y) + ' ' + at(130 - o, T) + ' ' + at(200, T) + 'C' + at(270 + o, T) + ' ' + at(260 + o, Y) + ' ' + at(260, Y);
    return half(y, top) + head(200, top, 0, 7) + half(220 - y, 220 - top) + head(200, 220 - top, 0, 7); };
  P.magnet = { name: 'A bar magnet', also: ['magnet', 'magnets', 'bar magnet', 'magnetism', 'magnetic field', 'magnetic fields', 'magnetic field lines', 'field lines', 'how magnets work'], wide: 1, parts: [
    { n: 'Magnetic field', also: ['field lines', 'magnetic field lines', 'field', 'field line', 'magnetic force'], c: 'gray', w: 1,
      l: FIELD(0) + FIELD(1) + FIELD(2) + 'M140 110L70 110' + head(84, 110, 180, 7) + 'M330 110L260 110' + head(274, 110, 180, 7), t: [99, 61], s: 't' },
    { n: 'North pole', also: ['north', 'n pole', 'north end'], c: 'red', d: R(140, 90, 60, 40, 3), l: 'M162 119L162 101L178 119L178 101', t: [160, 124], s: 'b' },
    { n: 'South pole', also: ['south', 's pole', 'south end'], c: 'blue', d: R(200, 90, 60, 40, 3), l: 'M239 103C236 98 223 98 223 104C223 110 238 108 238 115C238 122 224 122 221 116', t: [240, 124], s: 'b' },
    { n: 'Compass', also: ['compasses', 'compass needle', 'needle'], c: 'gray', d: E(200, -12, 10) + E(50, 110, 10), l: 'M190 -12L210 -12' + head(210, -12, 0, 6) + 'M60 110L40 110' + head(40, 110, 180, 6), t: [200, -12], s: 't' },
  ] };

  // White light through a prism, split into a spectrum.
  const RAYS = [['Red', 'red'], ['Orange', 'orange'], ['Yellow', 'yellow'], ['Green', 'green'], ['Blue', 'blue'], ['Violet', 'purple']];
  P.prism = { name: 'Light through a prism', also: ['prism', 'prisms', 'dispersion', 'spectrum', 'rainbow', 'colors of light', 'white light', 'visible spectrum', 'refraction of light', 'how rainbows form'], fit: [260, 200], parts: [
    { n: 'Screen', c: 'white', b: 1, d: R(372, 72, 8, 108, 2) },
    { n: 'White light', also: ['sunlight', 'light', 'beam of light', 'light ray'], c: 'gray', a: 1, w: 3, l: arrow(20, 128, 179, 112, 8), t: [96, 120], s: 'l' },
    { n: 'Prism', also: ['glass prism', 'glass'], c: 'blue', d: 'M160 150L200 70L240 150Z', t: [184, 136], s: 'l' },
    { n: 'Refraction', also: ['bends', 'bending', 'light bends', 'refracts', 'refracted'], c: 'white', o: 0, d: 'M179 112L215 100L227.5 125Z', t: [190, 112], s: 'l' },
    ...RAYS.map(([n, c], i) => ({ n, also: n === 'Violet' ? ['purple', 'violet light'] : [n.toLowerCase() + ' light'], c, a: 1, w: 3, ...(i === 0 || i === 5 ? { t: [372, 80 + i * 17] , s: 'r' } : { b: 1 }),
      l: 'M' + at(215 + i * 2.5, 100 + i * 5) + 'L' + at(372, 80 + i * 17) })),
    { n: 'Spectrum', also: ['rainbow', 'colors', 'colours', 'visible spectrum', 'band of colors'], c: 'gray', t: [372, 122], s: 'r' },
  ] };

  // A leaf, cut across: the layers, and the tiny pores underneath.
  const SPONGY = [[18, 98, 14, 10], [50, 96, 12, 9], [82, 100, 14, 10], [200, 98, 13, 9], [232, 100, 14, 10], [262, 96, 12, 9], [24, 128, 13, 10], [60, 132, 14, 9], [96, 124, 12, 10], [188, 132, 13, 10], [222, 126, 14, 10], [256, 132, 13, 9]];
  P.leaf = { name: 'Inside a leaf', also: ['leaf', 'leaves', 'leaf structure', 'leaf cross section', 'cross section of a leaf', 'parts of a leaf', 'structure of a leaf', 'stomata'], fit: [196, 290], parts: [
    { n: 'Cuticle', also: ['waxy cuticle', 'wax', 'waxy layer'], c: 'yellow', d: R(0, 0, 280, 6) + R(0, 166, 280, 4), t: [252, 3], s: 'r' },
    { n: 'Upper epidermis', also: ['epidermis', 'top layer'], c: 'white', d: each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], i => R(i * 28, 6, 28, 20, 3)), t: [42, 16], s: 'l' },
    { n: 'Palisade layer', also: ['palisade mesophyll', 'palisade cells', 'palisade', 'palisade cell'], c: 'green', d: each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], i => R(2 + i * 23, 28, 21, 56, 8)),
      l: each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], i => E(12.5 + i * 23, 42, 3, 2.2) + E(12.5 + i * 23, 56, 3, 2.2) + E(12.5 + i * 23, 70, 3, 2.2)), t: [58, 56], s: 'l' },
    { n: 'Spongy layer', also: ['spongy mesophyll', 'spongy cells', 'spongy', 'spongy cell'], c: 'green', d: each(SPONGY, ([x, y, rx, ry]) => E(x, y, rx, ry)), l: each(SPONGY, ([x, y]) => E(x - 3, y - 2, 2.4, 1.8)), t: [60, 132], s: 'l' },
    { n: 'Air spaces', also: ['air space', 'air gaps'], c: 'blue', t: [36, 113], s: 'l' },
    { n: 'Vein', also: ['vascular bundle', 'veins'], c: 'yellow', d: E(140, 118, 28, 25), t: [168, 118], s: 'r' },
    { n: 'Xylem', also: ['xylem vessels', 'xylem tubes'], c: 'blue', d: E(128, 108, 6) + E(140, 104, 6) + E(152, 108, 6) + E(134, 118, 5) + E(146, 118, 5), t: [152, 108], s: 'r' },
    { n: 'Phloem', also: ['phloem tubes', 'phloem vessels'], c: 'orange', d: E(130, 129, 4) + E(140, 132, 4) + E(150, 129, 4) + E(135, 139, 3) + E(145, 139, 3), t: [150, 129], s: 'r' },
    { n: 'Lower epidermis', also: ['bottom layer'], c: 'white', d: each([0, 1, 2, 3, 4, 5, 6, 8, 9], i => R(i * 28, 146, 28, 20, 3)), t: [42, 156], s: 'l' },
    { n: 'Guard cells', also: ['guard cell'], c: 'purple', d: E(203, 156, 7, 9) + E(217, 156, 7, 9), t: [218, 153], s: 'r' },
    { n: 'Stoma', also: ['stomata', 'stomates', 'pore', 'pores', 'stomate'], c: 'purple', t: [210, 164], s: 'r' },
    { n: 'Carbon dioxide', also: ['co2', 'carbon dioxide in'], c: 'gray', a: 1, w: 3, l: arrow(236, 198, 214, 172, 7), t: [228, 190], s: 'r' },
    { n: 'Oxygen', also: ['o2', 'oxygen out', 'water vapor', 'water vapour'], c: 'blue', a: 1, w: 3, l: arrow(206, 172, 184, 198, 7), t: [192, 190], s: 'l' },
  ] };

  // One line about each labeled part, shown when you tap its label on a finished board.
  const FACTS = {
    heart: {
      'Vena cava': 'The biggest veins: they bring used, low-oxygen blood from the body back to the heart.',
      'Pulmonary veins': 'Bring fresh, oxygen-rich blood from the lungs into the left atrium.',
      'Right atrium': 'Collects blood coming back from the body, then passes it down to the right ventricle.',
      'Left atrium': 'Collects oxygen-rich blood from the lungs, then passes it down to the left ventricle.',
      'Right ventricle': 'Pumps blood out to the lungs to pick up oxygen.',
      'Left ventricle': 'Pumps blood to the whole body, so it has the thickest, strongest wall.',
      'Septum': 'The wall down the middle that keeps low-oxygen and oxygen-rich blood apart.',
      'Valves': 'Flaps that open one way only, so blood can’t flow backward. Their closing is the “lub-dub”.',
      'Aorta': 'The biggest artery in the body: it carries blood from the left ventricle out to the body.',
      'Pulmonary artery': 'Carries blood from the right ventricle to the lungs. The only artery with low-oxygen blood.',
      'From the body': 'Blood that has given its oxygen to the body comes back to the right side of the heart.',
      'To the lungs': 'The right side sends blood to the lungs to drop off carbon dioxide and pick up oxygen.',
      'From the lungs': 'Blood full of fresh oxygen comes back from the lungs to the left side of the heart.',
      'To the body': 'The left side pumps oxygen-rich blood out to every part of the body.',
    },
    plantcell: {
      'Cell wall': 'A stiff layer of cellulose outside the membrane that gives the cell its box shape and support.',
      'Cytoplasm': 'The jelly that fills the cell, where most of its chemical reactions happen.',
      'Cell membrane': 'A thin layer that controls what goes in and out of the cell.',
      'Vacuole': 'A big sac of watery cell sap that keeps the cell firm, so the plant doesn’t wilt.',
      'Nucleus': 'Holds the cell’s DNA and controls what the cell does.',
      'Nucleolus': 'A spot inside the nucleus that makes ribosomes.',
      'Chloroplasts': 'Contain green chlorophyll and use light to make food (glucose) by photosynthesis.',
      'Mitochondria': 'Release energy from glucose by respiration, to power the cell.',
      'Ribosomes': 'Tiny parts that build proteins.',
    },
    animalcell: {
      'Cytoplasm': 'The jelly that fills the cell, where most of its chemical reactions happen.',
      'Cell membrane': 'A thin, flexible layer that controls what goes in and out. Animal cells have no wall.',
      'Endoplasmic reticulum': 'Folded tubes that carry materials around the cell. Rough ER is covered in ribosomes.',
      'Nucleus': 'Holds the cell’s DNA and controls what the cell does.',
      'Nucleolus': 'A spot inside the nucleus that makes ribosomes.',
      'Mitochondria': 'The “powerhouse”: they release energy from glucose by respiration.',
      'Golgi apparatus': 'Packs proteins into little bubbles and sends them where they’re needed.',
      'Lysosome': 'A sac of enzymes that breaks down waste and worn-out parts.',
      'Ribosomes': 'Tiny parts that build proteins.',
    },
    watercycle: {
      'Sun': 'Its heat powers the whole water cycle.',
      'Land': 'Rain and snow that fall on land run off or soak into the ground.',
      'Collection': 'Water gathers in oceans, lakes and rivers. The oceans hold about 97% of Earth’s water.',
      'Evaporation': 'The Sun heats water so it turns into water vapor, an invisible gas, and rises.',
      'Condensation': 'Rising vapor cools and turns back into tiny droplets, which make clouds.',
      'Clouds': 'Billions of tiny water droplets or ice crystals floating in the air.',
      'Precipitation': 'When droplets join and get heavy, they fall as rain, snow, sleet or hail.',
      'Runoff': 'Water that flows over the ground into streams, rivers and the sea.',
      'Groundwater': 'Water that soaks into the ground and slowly flows through soil and rock.',
      'Transpiration': 'Plants give off water vapor from their leaves.',
    },
    volcano: {
      'Crust': 'Earth’s solid outer layer of rock.',
      'Cone': 'The mountain itself, built up from cooled lava and ash over many eruptions.',
      'Layers of ash and lava': 'Each eruption adds a new layer, so the volcano grows taller over time.',
      'Magma chamber': 'A huge pool of melted rock (magma) underground.',
      'Main vent': 'The main pipe that magma rises up through.',
      'Side vent': 'A smaller pipe where magma escapes out the side.',
      'Crater': 'The bowl-shaped opening at the top.',
      'Lava': 'Magma is called lava once it reaches the surface. It can be over 1,000 °C.',
      'Ash cloud': 'Tiny bits of rock and glass blasted high into the air.',
    },
    earthlayers: {
      'Crust': 'The thin rocky layer we live on, 5 to 70 km thick.',
      'Mantle': 'The thickest layer: hot rock that flows very slowly, about 2,900 km thick.',
      'Outer core': 'Liquid iron and nickel. Its swirling makes Earth’s magnetic field.',
      'Inner core': 'A solid ball of iron and nickel, about as hot as the surface of the Sun.',
    },
    atom: {
      'Electron shells': 'The energy levels electrons move in around the nucleus.',
      'Nucleus': 'The tiny, heavy center of the atom, made of protons and neutrons.',
      'Neutrons': 'Particles in the nucleus with no charge.',
      'Protons': 'Positive particles in the nucleus. Their number tells you which element it is.',
      'Electrons': 'Tiny negative particles moving around the nucleus.',
    },
    flower: {
      'Stem': 'Holds the flower up and carries water and food through the plant.',
      'Leaf': 'Makes food for the plant by photosynthesis.',
      'Petals': 'Brightly colored to attract insects that carry pollen.',
      'Sepals': 'Small green leaves that protected the flower when it was a bud.',
      'Receptacle': 'The top of the stem, where the flower’s parts attach.',
      'Ovary': 'Holds the ovules. After pollination it grows into the fruit.',
      'Ovules': 'Become seeds after they are fertilized.',
      'Style': 'The stalk that holds up the stigma.',
      'Stigma': 'The sticky top that catches pollen.',
      'Filament': 'The stalk that holds up the anther.',
      'Anther': 'Makes pollen.',
      'Stamen': 'The male part: an anther on a filament.',
      'Pistil': 'The female part: the stigma, style and ovary (also called the carpel).',
    },
    lungs: {
      'Lungs': 'Two spongy organs where oxygen goes into the blood and carbon dioxide comes out.',
      'Bronchioles': 'Tiny branching tubes that carry air deep into the lungs.',
      'Alveoli': 'Tiny air sacs where oxygen passes into the blood. There are about 480 million.',
      'Bronchi': 'The two tubes that branch off the trachea, one into each lung.',
      'Trachea': 'The windpipe: a tube with rings of cartilage that keep it open.',
      'Diaphragm': 'A dome of muscle under the lungs. It moves down to pull air in.',
      'Air in': 'Breathing in brings oxygen-rich air into the lungs.',
      'Air out': 'Breathing out gets rid of carbon dioxide.',
    },
    digestion: {
      'Mouth': 'Teeth chew food and saliva starts to break down starch.',
      'Esophagus': 'A muscle tube that squeezes food down to the stomach.',
      'Pancreas': 'Makes enzymes that digest food, plus insulin to control blood sugar.',
      'Liver': 'Makes bile, which helps break down fats, and cleans the blood.',
      'Gallbladder': 'Stores bile from the liver until it’s needed.',
      'Stomach': 'Churns food with acid and enzymes that start digesting protein.',
      'Large intestine': 'Takes water back out of what’s left, turning it into solid waste.',
      'Small intestine': 'About 6 m long: most digestion happens here, and nutrients pass into the blood.',
      'Appendix': 'A small pouch off the large intestine.',
      'Rectum': 'Stores waste until it’s time to go to the bathroom.',
      'Anus': 'Where waste leaves the body.',
    },
    eye: {
      'Optic nerve': 'Carries signals from the retina to the brain.',
      'Sclera': 'The tough white outer layer that protects the eye.',
      'Retina': 'The layer at the back with light-sensing cells (rods and cones).',
      'Vitreous humour': 'Clear jelly that fills the eye and keeps its round shape.',
      'Light': 'Light from what you’re looking at enters the front of the eye.',
      'Cornea': 'The clear front window. It does most of the bending of light.',
      'Iris': 'The colored ring. Its muscles make the pupil bigger or smaller.',
      'Pupil': 'The hole in the iris that lets light in.',
      'Lens': 'Changes shape to focus light on the retina.',
      'Ciliary muscle': 'Squeezes or relaxes to change the lens’s shape, for near or far things.',
      'Suspensory ligaments': 'Fibers that hold the lens in place.',
      'Fovea': 'A small spot packed with cones, where you see sharpest detail and color.',
      'Blind spot': 'Where the optic nerve leaves the eye. There are no light-sensing cells here.',
    },
    solarsystem: {
      'Sun': 'A star. It holds 99.8% of the solar system’s mass.',
      'Mercury': 'The smallest planet and the closest to the Sun.',
      'Venus': 'The hottest planet, because its thick atmosphere traps heat.',
      'Earth': 'The only planet we know has life and liquid water on its surface.',
      'Mars': 'The red planet: its dust is rich in iron oxide (rust).',
      'Asteroid belt': 'Millions of rocky chunks orbiting between Mars and Jupiter.',
      'Jupiter': 'The biggest planet, a gas giant. Its Great Red Spot is a giant storm.',
      'Saturn': 'A gas giant famous for its rings of ice and rock.',
      'Uranus': 'An ice giant that spins tipped on its side.',
      'Neptune': 'The farthest planet, with the fastest winds in the solar system.',
    },
    photosynthesis: {
      'Sun': 'Gives the light energy plants need.',
      'Soil': 'Holds water and minerals for the roots.',
      'Roots': 'Take in water and minerals from the soil.',
      'Stem': 'Carries water up to the leaves and food around the plant.',
      'Leaf': 'Where photosynthesis happens, in chloroplasts full of chlorophyll.',
      'Sunlight': 'Chlorophyll absorbs light energy to power photosynthesis.',
      'Water': 'Goes in through the roots: carbon dioxide + water → glucose + oxygen.',
      'Carbon dioxide': 'A gas from the air that enters the leaf through tiny holes called stomata.',
      'Oxygen': 'Given off into the air as a by-product.',
      'Glucose': 'The sugar the plant makes, to use for energy and growth.',
    },
    neuron: {
      'Dendrites': 'Short branches that pick up signals from other neurons.',
      'Cell body': 'The main part of the neuron, with the nucleus.',
      'Nucleus': 'Holds the neuron’s DNA and controls the cell.',
      'Axon': 'A long fiber that carries the signal away from the cell body.',
      'Myelin sheath': 'A fatty coat around the axon that makes signals travel faster.',
      'Node of Ranvier': 'Gaps in the myelin where the signal jumps along.',
      'Axon terminals': 'The ends, which pass the signal on to the next cell.',
      'Nerve impulse': 'An electrical signal that can travel at up to 120 m/s.',
    },
    dna: {
      'Adenine': 'One of the four bases (A). It always pairs with thymine.',
      'Thymine': 'One of the four bases (T). It always pairs with adenine.',
      'Guanine': 'One of the four bases (G). It always pairs with cytosine.',
      'Cytosine': 'One of the four bases (C). It always pairs with guanine.',
      'Sugar-phosphate backbone': 'The two sides of the ladder, made of sugar and phosphate.',
      'Base pairs': 'The rungs of the ladder. Their order is the genetic code.',
      'Hydrogen bonds': 'Weak bonds that hold each base pair together, so the strands can unzip.',
    },
    brain: {
      'Spinal cord': 'Carries messages between the brain and the rest of the body.',
      'Brain stem': 'Controls automatic things like breathing and heartbeat.',
      'Cerebellum': 'Controls balance and coordination.',
      'Frontal lobe': 'Thinking, planning, decisions, personality and movement.',
      'Parietal lobe': 'Touch, temperature and pain, and knowing where your body is.',
      'Occipital lobe': 'Vision: it makes sense of what your eyes see.',
      'Temporal lobe': 'Hearing, language and memory.',
      'Cerebral cortex': 'The wrinkly outer layer, where most thinking happens.',
    },
    moonphases: {
      'New moon': 'The Moon is between Earth and the Sun, so its lit side faces away from us.',
      'Waxing crescent': 'A thin sliver of light that grows each night.',
      'First quarter': 'Half the Moon is lit, about a week after the new moon.',
      'Waxing gibbous': 'More than half lit and still growing.',
      'Full moon': 'Earth is between the Sun and Moon, so we see the whole lit side.',
      'Waning gibbous': 'More than half lit, but shrinking.',
      'Third quarter': 'The other half is lit, about three weeks in.',
      'Waning crescent': 'A thin sliver before the next new moon. A full cycle takes about 29.5 days.',
    },
    seasons: {
      'Orbit': 'Earth’s path around the Sun takes one year (365¼ days).',
      'Sun': 'Seasons come from how directly its light hits each half of Earth, not from distance.',
      'Axis': 'Earth is tilted 23.5° and always points the same way as it goes around the Sun.',
      'June': 'The north tilts toward the Sun: summer in the north, winter in the south.',
      'September': 'Neither half tilts toward the Sun: day and night are about equal (an equinox).',
      'December': 'The north tilts away from the Sun: winter in the north, summer in the south.',
      'March': 'Another equinox: day and night are about equal everywhere.',
    },
    wave: {
      'Rest position': 'Where the wave would be with no energy passing through.',
      'Crest': 'The highest point of a wave.',
      'Trough': 'The lowest point of a wave.',
      'Wavelength': 'The distance from one crest to the next (or one trough to the next).',
      'Amplitude': 'The height from the rest position to a crest. Bigger means more energy.',
    },
    circuit: {
      'Wires': 'Metal (usually copper) that lets current flow around the circuit.',
      'Battery': 'Pushes the current around the circuit. Its voltage is how hard it pushes.',
      'Bulb': 'Turns electrical energy into light (and some heat).',
      'Light': 'The bulb only glows when the circuit is a complete loop.',
      'Switch': 'Opens or closes the gap in the circuit to turn it off or on.',
      'Current': 'The flow of charge around the circuit, measured in amps.',
    },
    atmosphere: {
      'Exosphere': 'The outermost layer, fading into space. Many satellites orbit here.',
      'Thermosphere': 'Very thin air that gets very hot. The space station orbits here, and auroras glow here.',
      'Mesosphere': 'The coldest layer. Most meteors burn up here.',
      'Stratosphere': 'Calm air above the weather, where big planes sometimes fly.',
      'Ozone layer': 'Ozone in the stratosphere that blocks much of the Sun’s harmful UV light.',
      'Troposphere': 'The lowest layer, where we live and where all the weather happens.',
      'Ground': 'Earth’s surface, where the atmosphere starts.',
    },
    butterfly: {
      'Egg': 'A butterfly lays tiny eggs on a leaf that the caterpillar will eat.',
      'Caterpillar': 'The larva: it eats and grows fast, shedding its skin several times.',
      'Chrysalis': 'The pupa: inside this case, the caterpillar’s body is rebuilt into a butterfly.',
      'Butterfly': 'The adult drinks nectar and lays eggs. This big change is called metamorphosis.',
      'Lays eggs': 'The adult lays eggs, and the cycle starts again.',
    },
    frog: {
      'Frogspawn': 'Frogs lay hundreds of eggs in water, each wrapped in protective jelly.',
      'Tadpole': 'Hatches from the egg and lives in water, breathing with gills.',
      'Tadpole with legs': 'Back legs grow first, then front legs, while lungs start to form.',
      'Froglet': 'A tiny frog with a shrinking tail. It can now leave the water.',
      'Frog': 'The adult breathes with lungs and through its skin, and lives on land and in water.',
      'Lays eggs': 'The adult frog lays eggs in water, and the cycle starts again.',
    },
    foodchain: {
      'Tertiary consumer': 'A top predator that eats secondary consumers, like a hawk eating a snake.',
      'Secondary consumer': 'A carnivore that eats primary consumers, like a snake eating a rabbit.',
      'Primary consumer': 'A herbivore that eats producers, like a rabbit eating grass.',
      'Producer': 'Plants make their own food from sunlight, so they’re called producers.',
      'Sun': 'Almost every food chain starts with energy from the Sun.',
      'Decomposers': 'Fungi and bacteria break down dead things and return nutrients to the soil.',
      'Energy flow': 'Arrows show energy moving from food to eater. Only about 10% passes on at each step.',
    },
    tooth: {
      'Jawbone': 'Holds the roots of the teeth firmly in place.',
      'Gum': 'Soft tissue that covers the jawbone and seals around the tooth.',
      'Enamel': 'The hardest substance in your body. It protects the tooth from wear and acid.',
      'Dentin': 'The yellowish layer under the enamel: softer, and full of tiny tubes.',
      'Pulp': 'The soft center, with the nerves and blood vessels that keep the tooth alive.',
      'Nerves': 'Blood vessels feed the tooth, and nerves feel heat, cold and pain.',
      'Crown': 'The part of the tooth you can see above the gum.',
      'Root': 'The part hidden in the jawbone that anchors the tooth.',
      'Root canal': 'The channel of pulp running down through each root.',
    },
    ear: {
      'Sound waves': 'Vibrations traveling through the air.',
      'Outer ear': 'The flap you can see. Its shape funnels sound into the ear canal.',
      'Ear canal': 'A tube about 2.5 cm long that carries sound to the eardrum.',
      'Eardrum': 'A thin skin that vibrates when sound waves hit it.',
      'Ear bones': 'The hammer, anvil and stirrup pass vibrations inward. The stirrup is your smallest bone.',
      'Semicircular canals': 'Three loops of liquid that sense head movement and help you balance.',
      'Cochlea': 'A snail-shaped tube of liquid. Tiny hairs inside turn vibrations into nerve signals.',
      'Auditory nerve': 'Carries signals from the cochlea to the brain.',
      'Eustachian tube': 'Joins the middle ear to the throat and evens out air pressure (ears popping).',
    },
    mitosis: {
      'Interphase': 'The cell grows and copies its DNA, getting ready to divide.',
      'Prophase': 'The DNA coils up into chromosomes you can see, and the nucleus breaks down.',
      'Spindle fibers': 'Thin fibers that line the chromosomes up and pull them apart.',
      'Metaphase': 'The chromosomes line up across the middle of the cell.',
      'Anaphase': 'Each chromosome is pulled apart, and the copies move to opposite ends.',
      'Telophase': 'A new nucleus forms at each end, and the cell starts to pinch in two.',
      'Chromosomes': 'Coiled-up DNA. Each X is two identical copies joined in the middle.',
      'Daughter cells': 'Two new cells with the same DNA as the first one. The split is called cytokinesis.',
    },
    states: {
      'Gas': 'Particles are far apart and move fast in every direction, so a gas fills any space.',
      'Particles': 'Everything is made of tiny particles (atoms and molecules) that are always moving.',
      'Liquid': 'Particles touch but slide past each other, so a liquid flows and takes its container’s shape.',
      'Solid': 'Particles are packed in rows and only vibrate, so a solid keeps its shape.',
      'Evaporation': 'Heated particles escape from the liquid as a gas. Boiling is fast evaporation.',
      'Condensation': 'Cooling a gas brings its particles close together into a liquid.',
      'Melting': 'Heat makes the particles vibrate free of their rows. Ice melts at 0 °C.',
      'Freezing': 'Cooling a liquid slows its particles until they lock into place.',
    },
    plates: {
      'Mantle': 'Hot rock below the plates that flows very slowly, carrying them along.',
      'Convection currents': 'Hot rock rises, cools and sinks again, slowly dragging the plates along.',
      'Oceanic plate': 'A thin, heavy plate under the ocean, made of dense rock (basalt).',
      'Continental plate': 'A thicker but lighter plate that carries the continents.',
      'Mid-ocean ridge': 'Where two plates pull apart and magma rises to make new ocean floor.',
      'Volcano': 'Rock melted from the sinking plate rises and erupts, making volcanoes.',
      'Trench': 'A deep valley where one plate dives under another. The deepest is about 11 km.',
      'Subduction zone': 'Where the heavier oceanic plate sinks under the other plate and melts.',
    },
    bacterium: {
      'Pili': 'Tiny hairs that help it stick to surfaces and to other bacteria.',
      'Flagellum': 'A whip-like tail that spins to move the bacterium.',
      'Capsule': 'A slimy outer layer that protects the bacterium and helps it stick to things.',
      'Cell wall': 'A tough layer that gives the bacterium its shape.',
      'Cytoplasm': 'The jelly inside, where the cell’s chemical reactions happen.',
      'Cell membrane': 'Controls what goes in and out of the cell.',
      'Nucleoid': 'Bacteria have no nucleus: their DNA is one loop, loose in the cytoplasm.',
      'Plasmid': 'Small extra rings of DNA, which can carry genes like antibiotic resistance.',
      'Ribosomes': 'Tiny parts that build proteins.',
    },
    magnet: {
      'Magnetic field': 'The space around a magnet where it pushes or pulls. Closer lines mean a stronger field.',
      'North pole': 'Field lines come out of the north pole. Opposite poles attract; like poles repel.',
      'South pole': 'Field lines go back into the south pole.',
      'Compass': 'Its needle is a tiny magnet that lines up with the field.',
    },
    prism: {
      'White light': 'Sunlight looks white, but it’s really a mix of all the colors.',
      'Prism': 'A block of glass. Each color bends a different amount going in and out.',
      'Refraction': 'Light bends when it goes from air into glass, because it slows down.',
      'Red': 'Red has the longest wavelength, so it bends the least.',
      'Violet': 'Violet has the shortest wavelength, so it bends the most.',
      'Spectrum': 'The band of colors: red, orange, yellow, green, blue, indigo and violet.',
    },
    leaf: {
      'Cuticle': 'A waxy, waterproof coating that stops the leaf drying out.',
      'Upper epidermis': 'A clear layer of cells that lets light through to the cells below.',
      'Palisade layer': 'Tall cells packed with chloroplasts near the top, where most photosynthesis happens.',
      'Spongy layer': 'Loosely packed cells with air spaces, so gases can move through the leaf.',
      'Air spaces': 'Let carbon dioxide reach the cells, and oxygen and water vapor get out.',
      'Vein': 'A bundle of tubes: xylem brings water in, phloem takes sugar away.',
      'Xylem': 'Tubes that carry water and minerals up from the roots.',
      'Phloem': 'Tubes that carry the sugar made in the leaf to the rest of the plant.',
      'Lower epidermis': 'The bottom layer of cells, with tiny pores called stomata.',
      'Guard cells': 'Two cells that open and close the stoma.',
      'Stoma': 'A tiny pore that lets gases in and out. More than one are called stomata.',
      'Carbon dioxide': 'Comes in through the stomata to be used in photosynthesis.',
      'Oxygen': 'Made in photosynthesis, it goes out through the stomata, along with water vapor.',
    },
  };
  for (const [key, m] of Object.entries(FACTS)) for (const pt of P[key]?.parts || []) if (m[pt.n]) pt.f = m[pt.n];

  globalThis.KnoxPics = P;
})();
