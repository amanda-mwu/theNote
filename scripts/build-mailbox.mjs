/**
 * Draws the mailbox of the home screen widget: 24 mailboxes and 20 layers of envelopes.
 *
 *   npx -y -p playwright-core node scripts/build-mailbox.mjs
 *
 * Needs Microsoft Edge or Chrome (set BROWSER_PATH if it is not in the usual place).
 * Names, size and layering: docs/WIDGET.md. The same input gives the same bytes: every wobble comes from a fixed seed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'modules', 'mailbox-widget', 'art', 'drawable-nodpi');
const SIZE = 640;
const QUALITY = 0.8;

/** npx puts its own node_modules/.bin on PATH; look for the package next to it. */
function loadPlaywright() {
  const places = [root, ...(process.env.PATH ?? '').split(path.delimiter)
    .filter((p) => /node_modules[\\/]\.bin$/.test(p)).map((p) => path.resolve(p, '..', '..'))];
  for (const place of places) {
    try { return createRequire(path.join(place, 'package.json'))('playwright-core'); } catch { /* try the next one */ }
  }
  throw new Error('playwright-core not found. Run: npx -y -p playwright-core node scripts/build-mailbox.mjs');
}

const browserPath = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));
if (!browserPath) throw new Error('No browser found. Set BROWSER_PATH.');

// --- colour ---------------------------------------------------------------------------------
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, share) => { const [x, y] = [parts(a), parts(b)]; return hex(x.map((v, i) => v + (y[i] - v) * share)); };

/** Evening: the same paint under a warm lamp. Paper takes more of the light than metal and wood. */
const under = (lamp) => (c) => hex(parts(c).map((v, i) => v * lamp[i]));
const lightOf = { light: (c) => c, dark: under([0.91, 0.82, 0.75]) };
const paperLight = { light: (c) => c, dark: under([0.96, 0.88, 0.79]) };

const RED = '#B9432F';
const HONEY = '#EDBB55';
const BODIES = {
  forest: { paint: '#5C7F5E', flag: RED },
  dusty_blue: { paint: '#7E9FB0', evening: '#7395B8', flag: RED },
  burgundy: { paint: '#8E3B4A', flag: HONEY },
  cream: { paint: '#EBDAB8', flag: RED },
  burnt_orange: { paint: '#C56F3F', flag: HONEY },
  espresso: { paint: '#76543F', flag: HONEY },
};

// --- a steady hand --------------------------------------------------------------------------
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (v) => Math.round(v * 10) / 10;
const between = (rnd, a, b) => a + (b - a) * rnd();

/**
 * `paint` bends every edge a little and lays an uneven wash over the colour. Both layers use the same bend at the
 * same place, so envelopes stay cut exactly along the opening.
 */
const defs = (wash) => `
  <filter id="paint" filterUnits="userSpaceOnUse" x="0" y="0" width="${SIZE}" height="${SIZE}" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="1" seed="7" result="bend"/>
    <feDisplacementMap in="SourceGraphic" in2="bend" scale="13" xChannelSelector="R" yChannelSelector="G" result="drawn"/>
    <feTurbulence type="fractalNoise" baseFrequency=".011 .034" numOctaves="3" seed="21" result="cloud"/>
    <feColorMatrix in="cloud" values="0 0 0 0 .22  0 0 0 0 .12  0 0 0 0 .1  ${wash} 0 0 0 ${-0.43 * wash}" result="dark"/>
    <feColorMatrix in="cloud" values="0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .84  0 ${wash * 0.8} 0 0 ${-0.36 * wash}" result="pale"/>
    <feMerge result="wash"><feMergeNode in="dark"/><feMergeNode in="pale"/></feMerge>
    <feComposite in="wash" in2="drawn" operator="in" result="kept"/>
    <feMerge><feMergeNode in="drawn"/><feMergeNode in="kept"/></feMerge>
  </filter>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="softer" x="-30%" y="-200%" width="160%" height="500%"><feGaussianBlur stdDeviation="8"/></filter>`;

const svg = (inner, wash = 0.52) => `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${defs(wash)}</defs><g filter="url(#paint)">${inner}</g></svg>`;

// --- the shape of the box -------------------------------------------------------------------
/** The front is an arch; the box runs back to the right to a slightly smaller one. */
const FRONT = { cx: 200, cy: 250, rx: 140, ry: 146, floor: 458 };
const BACK = { cx: 446, cy: 226, rx: 126, ry: 132, floor: 420 };
const at = (t) => Object.fromEntries(Object.keys(FRONT).map((k) => [k, FRONT[k] + (BACK[k] - FRONT[k]) * t]));

function arch({ cx, cy, rx, ry, floor }, inset = 0) {
  const [x, y, b] = [rx - inset, ry - inset, floor - inset];
  return `M${n(cx - x)} ${n(b - 12)}V${cy}A${n(x)} ${n(y)} 0 0 1 ${n(cx + x)} ${cy}V${n(b - 12)}Q${n(cx + x)} ${n(b)} ${n(cx + x - 12)} ${n(b)}H${n(cx - x + 12)}Q${n(cx - x)} ${n(b)} ${n(cx - x)} ${n(b - 12)}Z`;
}
/** The visible half of a hoop around the box, `t` of the way back. */
const hoop = (t) => { const a = at(t); return `M${n(a.cx)} ${n(a.cy - a.ry)}A${n(a.rx)} ${n(a.ry)} 0 0 1 ${n(a.cx + a.rx)} ${n(a.cy)}V${n(a.floor)}`; };
const SIDE = `M${FRONT.cx} ${FRONT.cy - FRONT.ry}L${BACK.cx} ${BACK.cy - BACK.ry}A${BACK.rx} ${BACK.ry} 0 0 1 ${BACK.cx + BACK.rx} ${BACK.cy}V${BACK.floor}L${FRONT.cx + FRONT.rx} ${FRONT.floor}H${FRONT.cx}Z`;
/** A line along the box, `turn` from 0 (top) to 1 (where the side becomes straight). */
function along(turn, from = 0.06, to = 0.97) {
  const point = (t) => { const a = at(t); const w = (turn * Math.PI) / 2; return `${n(a.cx + Math.sin(w) * a.rx)} ${n(a.cy - Math.cos(w) * a.ry)}`; };
  return `M${point(from)}L${point(to)}`;
}
const OPENING = arch(FRONT, 17);

function box(kind, theme, open) {
  const lit = lightOf[theme];
  // Warm light takes the blue out of the blue one and dims the red flag; in the dark both start from a clearer color.
  const dark = theme === 'dark';
  const paint = (dark && BODIES[kind].evening) || BODIES[kind].paint;
  const flag = dark && BODIES[kind].flag === RED ? '#D9583F' : BODIES[kind].flag;
  const c = {
    base: lit(paint), pale: lit(mix(paint, '#FFF3DC', 0.3)), light: lit(mix(paint, '#FFF3DC', 0.5)),
    deep: lit(mix(paint, '#2E1B1E', 0.3)), line: lit(mix(paint, '#2E1B1E', 0.55)), hollow: lit(mix(paint, '#23151A', 0.8)),
    brass: lit('#D9A648'), brassPale: lit('#F6DC96'), brassLine: lit('#8A5F20'),
    wood: lit('#A97B53'), woodPale: lit('#C89B70'), woodDeep: lit('#80573A'), woodLine: lit('#5B3B28'),
    grass: lit('#8A9A66'), grassDeep: lit('#66784C'), stone: lit('#B9A995'), stoneLine: lit('#83735F'),
  };
  const rnd = seeded(11);

  // Ground, grass and post.
  const blades = (x, count, tall) => Array.from({ length: count }, (_, i) => {
    const bx = x + i * 8 + between(rnd, -2, 2); const h = tall * between(rnd, 0.6, 1.05); const lean = (i - (count - 1) / 2) * 6 + between(rnd, -4, 4);
    return `M${n(bx - 4)} 616Q${n(bx - 1)} ${n(616 - h * 0.5)} ${n(bx + lean)} ${n(616 - h)}Q${n(bx + 5)} ${n(616 - h * 0.45)} ${n(bx + 5)} 616Z`;
  }).join('');
  const ground = `
    <ellipse cx="330" cy="611" rx="222" ry="9" fill="#2A161A" opacity=".24" filter="url(#softer)"/>
    <path d="M112 620Q150 602 232 600 330 592 430 600 512 603 548 620 440 632 330 631 200 632 112 620Z" fill="${c.grass}"/>
    <path d="M180 622Q300 608 470 620 380 630 300 629 230 629 180 622Z" fill="${c.grassDeep}" opacity=".55"/>`;
  const front = `
    <path d="M402 622q-4-19 15-21 19-1 23 11 3 9-4 12-20 3-34-2Z" fill="${c.stone}" stroke="${c.stoneLine}" stroke-width="2.5"/>
    <path d="M438 624q-1-12 11-12 14 1 14 12-14 3-25 0Z" fill="${c.stone}" stroke="${c.stoneLine}" stroke-width="2.5"/>
    <path d="M411 608q5-3 11-2" stroke="${c.light}" stroke-width="3" stroke-linecap="round" fill="none" opacity=".5"/>
    <path d="${blades(262, 5, 46)}${blades(378, 3, 30)}" fill="${c.grassDeep}"/><path d="${blades(274, 4, 32)}${blades(214, 3, 24)}${blades(480, 4, 25)}" fill="${c.grass}"/>`;
  const grain = [306, 322, 341, 359].map((x) => {
    const w = between(rnd, -5, 5);
    return `M${x} ${n(between(rnd, 482, 500))}C${n(x + w)} 520 ${n(x - w)} 560 ${n(x + w / 2)} ${n(between(rnd, 585, 612))}`;
  }).join('');
  const post = `
    <path d="M384 575 488 448 512 448 384 606Z" fill="${c.woodDeep}" stroke="${c.woodLine}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M392 577 492 455" stroke="${c.wood}" stroke-width="7" stroke-linecap="round"/>
    <path d="M290 460H386V616Q340 622 290 616Z" fill="${c.wood}"/>
    <path d="M290 460H310V618L290 616Z" fill="${c.woodPale}"/><path d="M366 460H386V616L366 618Z" fill="${c.woodDeep}" opacity=".75"/>
    <path d="${grain}M331 548c-7-7-6-20 1-21 8 0 9 14 2 21" stroke="${c.woodLine}" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".6"/>
    <path d="M290 460V616M386 460V616" stroke="${c.woodLine}" stroke-width="3" fill="none"/>
    <path d="M290 470H386V492Q338 502 290 494Z" fill="#2A161A" opacity=".26"/>
    <path d="M${FRONT.cx + FRONT.rx - 2} 456 556 418V440L${FRONT.cx + FRONT.rx - 2} 482Z" fill="${c.woodDeep}" stroke="${c.woodLine}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M76 455H${FRONT.cx + FRONT.rx}V482H78Z" fill="${c.woodPale}" stroke="${c.woodLine}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M92 465q60 5 118 0t116 1M120 474q70-3 150 1" stroke="${c.woodLine}" stroke-width="2" fill="none" opacity=".45" stroke-linecap="round"/>`;

  // The long side: bands of paint, brush marks, two hoops with rivets, a few honest chips.
  const strokes = Array.from({ length: 22 }, () => {
    const from = between(rnd, 0.08, 0.6);
    return `<path d="${along(between(rnd, 0.05, 1), from, from + between(rnd, 0.15, 0.36))}" stroke="${rnd() > 0.5 ? c.light : c.deep}" stroke-width="${n(between(rnd, 2, 7))}" opacity="${n(between(rnd, 1, 2.6)) / 10}" stroke-linecap="round"/>`;
  }).join('');
  const rivets = [0.1, 0.93].flatMap((t) => [0.36, 0.72].map((turn) => { const a = at(t); const w = (turn * Math.PI) / 2; return [a.cx + Math.sin(w) * a.rx, a.cy - Math.cos(w) * a.ry]; })
    .concat([[at(t).cx + at(t).rx, at(t).floor - 88], [at(t).cx + at(t).rx, at(t).floor - 26]]))
    .map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="4.6" fill="${c.brass}" stroke="${c.brassLine}" stroke-width="1.8"/>`).join('');
  const side = `
    <clipPath id="side"><path d="${SIDE}"/></clipPath>
    <path d="${SIDE}" fill="${c.base}"/>
    <g clip-path="url(#side)">
      <path d="M330 300 580 262V450H330Z" fill="${c.deep}" opacity=".62" filter="url(#soft)"/>
      <path d="${along(0.2, -0.1, 1.05)}" stroke="${c.light}" stroke-width="34" opacity=".55" filter="url(#soft)"/>
      <path d="${along(0.16, 0.14, 0.82)}" stroke="${c.light}" stroke-width="7" stroke-linecap="round" opacity=".7"/>
      <g fill="none">${strokes}</g>
      <path d="${hoop(0.05)}" stroke="#2A161A" stroke-width="24" fill="none" opacity=".2"/>
      <path d="${hoop(0.1)}M${hoop(0.93).slice(1)}" stroke="${c.line}" stroke-width="17" fill="none"/>
      <path d="${hoop(0.1)}M${hoop(0.93).slice(1)}" stroke="${c.pale}" stroke-width="11.5" fill="none"/>
    </g>
    ${rivets}
    <path d="M520 190l7-3 4 6-6 4ZM470 398l10-4 3 5-9 4ZM417 128l8-1-1 5Z" fill="${c.hollow}" opacity=".5"/>
    <path d="${SIDE}" fill="none" stroke="${c.line}" stroke-width="4" stroke-linejoin="round"/>`;

  // The flag: up it stands above the roof, down it lies along the side.
  const f = { fill: lit(flag), deep: lit(mix(flag, '#2E1B1E', 0.35)), line: lit(mix(flag, '#2E1B1E', 0.62)), pale: lit(mix(flag, '#FFF3DC', 0.45)) };
  const arm = open ? 'M402 352 397 34' : 'M402 352 588 324';
  const plate = open ? 'M397 24Q440 17 507 25L490 60 508 97Q450 91 398 99Z' : 'M497 338 592 323Q596 352 594 381L546 374 502 397Q496 368 497 338Z';
  const flagArt = `
    <path d="${arm}" stroke="#2A161A" stroke-width="12" stroke-linecap="round" opacity=".22" transform="translate(7 8)"/>
    ${open ? '' : `<path d="${plate}" fill="#2A161A" opacity=".24" transform="translate(-6 10)"/>`}
    <path d="${arm}" stroke="${f.line}" stroke-width="16" stroke-linecap="round"/><path d="${arm}" stroke="${f.fill}" stroke-width="10" stroke-linecap="round"/>
    <path d="${plate}" fill="${f.fill}" stroke="${f.line}" stroke-width="4" stroke-linejoin="round"/>
    <path d="${open ? 'M407 37Q444 31 486 36' : 'M507 349 582 337'}" stroke="${f.pale}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <circle cx="402" cy="352" r="15" fill="${c.brass}" stroke="${c.brassLine}" stroke-width="3"/><path d="M394 348q3-6 9-6" stroke="${c.brassPale}" stroke-width="4" stroke-linecap="round" fill="none"/>`;

  const hinges = [128, 272].map((x) => `<rect x="${x - 17}" y="446" width="34" height="17" rx="6" fill="${c.brass}" stroke="${c.brassLine}" stroke-width="2.6"/><path d="M${x - 9} 451h14" stroke="${c.brassPale}" stroke-width="3" stroke-linecap="round"/>`).join('');
  const rim = `<path d="${arch(FRONT)}" fill="${c.pale}" stroke="${c.line}" stroke-width="4"/>`;
  const closed = `
    ${rim}
    <path d="${arch(FRONT, 13)}" fill="${c.base}" stroke="${c.line}" stroke-width="3.4"/>
    <clipPath id="door"><path d="${arch(FRONT, 14)}"/></clipPath>
    <g clip-path="url(#door)">
      <path d="M340 130V470H60V400Q290 420 300 130Z" fill="${c.deep}" opacity=".5" filter="url(#soft)"/>
      <path d="M92 330V250Q96 160 176 136" stroke="${c.light}" stroke-width="16" fill="none" opacity=".6" stroke-linecap="round" filter="url(#soft)"/>
    </g>
    <path d="${arch(FRONT, 36)}" fill="none" stroke="${c.line}" stroke-width="3" opacity=".7"/>
    <path d="${arch(FRONT, 39.5)}" fill="none" stroke="${c.pale}" stroke-width="3.4" opacity=".8"/>
    ${[[c.light, 3, 4, 0.7], [c.line, 0, 0, 1]].map(([ink, dx, dy, o]) => `<g transform="translate(${dx} ${dy})" stroke="${ink}" opacity="${o}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round" fill="${ink === c.line ? c.deep : 'none'}" fill-opacity=".4">
      <path d="M200 382C197 354 198 332 201 306" fill="none"/><path d="M200 338C168 340 148 322 147 292 178 291 199 308 200 338Z"/><path d="M201 322C200 293 218 275 250 274 250 304 232 322 201 322Z"/>
      <path d="M160 303Q182 314 194 331M239 285Q218 296 207 313M164 388Q200 378 238 387" fill="none" stroke-width="3"/></g>`).join('')}
    <path d="M186 178h28v28q-14 9-28 0Z" fill="#2A161A" opacity=".25" transform="translate(4 7)"/>
    <path d="M187 122h26v52h-26Z" fill="${c.brass}" stroke="${c.brassLine}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="200" cy="182" r="19" fill="${c.brass}" stroke="${c.brassLine}" stroke-width="3"/><path d="M189 178q4-9 13-8" stroke="${c.brassPale}" stroke-width="5" stroke-linecap="round" fill="none"/>
    ${hinges}`;

  const DOOR = 'M66 460H334Q344 500 322 538 290 580 200 582 110 580 78 538 56 500 66 460Z';
  const opened = `
    ${rim}
    <path d="${OPENING}" fill="${c.hollow}" stroke="${c.line}" stroke-width="3.4"/>
    <clipPath id="hollow"><path d="${OPENING}"/></clipPath>
    <g clip-path="url(#hollow)"><path d="M322 120V460H70V432H270Q296 300 262 150Z" fill="${c.deep}" opacity=".5" filter="url(#soft)"/></g>
    <path d="${DOOR}" fill="#2A161A" opacity=".24" transform="translate(12 12)" filter="url(#soft)"/>
    <path d="${DOOR}" fill="${c.pale}" stroke="${c.line}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M84 466H316Q324 500 306 528 276 562 200 564 124 562 94 528 76 500 84 466Z" fill="${c.base}" stroke="${c.line}" stroke-width="3"/>
    <path d="M84 466H316Q318 478 317 490 200 506 83 490 82 478 84 466Z" fill="#2A161A" opacity=".22"/>
    <path d="M112 528Q150 548 200 549" stroke="${c.light}" stroke-width="6" stroke-linecap="round" fill="none" opacity=".6"/>
    <path d="M186 566h28v20q-14 10-28 0Z" fill="${c.brass}" stroke="${c.brassLine}" stroke-width="3" stroke-linejoin="round"/><path d="M193 573h9" stroke="${c.brassPale}" stroke-width="4" stroke-linecap="round"/>
    ${hinges}`;

  // A thread of lamplight keeps dark paint off a dark card.
  const glow = theme === 'dark'
    ? `<path d="M61 440V250A140 146 0 0 1 200 104L446 94A126 132 0 0 1 572 226V414" fill="none" stroke="#FFCF8A" stroke-width="3.4" opacity=".6" stroke-linecap="round"/>` : '';
  return svg(ground + post + side + (open ? opened : closed) + flagArt + front + glow);
}

// --- letters --------------------------------------------------------------------------------
const PAPERS = {
  cream: { base: '#FBEFD8', flap: '#FFF7E8', fold: '#F1DFC0', line: '#BF9F74' },
  oat: { base: '#EFD9B4', flap: '#F6E5C6', fold: '#E4C99E', line: '#AC8656' },
  shell: { base: '#F6DFCB', flap: '#FBEBDC', fold: '#EBCDB3', line: '#B98C6C' },
};
/** The shapes of src/art/EnvelopeParts.tsx on the same 300 by 200 grid. */
const BODY = 'M9 0H291a9 9 0 0 1 9 9V191a9 9 0 0 1-9 9H9a9 9 0 0 1-9-9V9a9 9 0 0 1 9-9Z';
const FLAP = 'M9 0H291Q300 0 300 8.5L166 114.5Q150 127 134 114.5L0 8.5Q0 0 9 0Z';
const BLOB = 'M32 3.5c6 0 8.5 2.5 13 4.5s9 4 11.5 9 .8 8.5 2.5 13.5-.5 10-3.5 14-3.5 8-8.5 11-9 2-14.5 4-10-.5-14.5-2.5S10 53.5 7.5 48 6.5 39 4.5 33.5 5 23.5 8.5 19s4-7 9-10.5S26 3.5 32 3.5Z';

function perforated() {
  const r = 2.3; let d = 'M0 0';
  for (let x = 4; x < 72; x += 8) d += `H${n(x - r)}A${r} ${r} 0 0 0 ${n(x + r)} 0`;
  d += 'H72'; for (let y = 4; y < 88; y += 8) d += `V${n(y - r)}A${r} ${r} 0 0 0 72 ${n(y + r)}`;
  d += 'V88'; for (let x = 68; x > 0; x -= 8) d += `H${n(x + r)}A${r} ${r} 0 0 0 ${n(x - r)} 88`;
  d += 'H0'; for (let y = 84; y > 0; y -= 8) d += `V${n(y + r)}A${r} ${r} 0 0 0 0 ${n(y - r)}`;
  return `${d}Z`;
}

/** The sprout stamp of src/art/StampArt.tsx. */
const stamp = (lit) => `
  <path d="${perforated()}" fill="#2A161A" opacity=".25" transform="translate(2 3)"/><path d="${perforated()}" fill="${lit('#FFFDFA')}" stroke="${lit('#C9B08C')}" stroke-width="1"/>
  <path d="M7 7H65V81H7Z" fill="${lit('#F8E9B5')}"/><circle cx="50" cy="23" r="7.5" fill="${lit('#EFA983')}"/>
  <path d="M7 66c9-3 19-4 29-4s20 1 29 4v15H7Z" fill="${lit('#B57F57')}"/><path d="M26 64c2-5 6-7 10-7s8 2 10 7Z" fill="${lit('#7A4A33')}"/>
  <path d="M36 60c-.8-9-.6-16 0-23" stroke="${lit('#456B4B')}" stroke-width="3.4" stroke-linecap="round" fill="none"/>
  <path d="M36 45C23 46 15 39 14.5 27 27 26.5 35.5 33 36 45Z" fill="${lit('#6E9A6C')}"/><path d="M36 39c-.5-11 6.5-18 19-18.5C55 32 48 39 36 39Z" fill="${lit('#456B4B')}"/>
  <path d="M7 7H65V81H7Z" fill="none" stroke="${lit('#456B4B')}" stroke-width="2"/>`;

/** A paper seal with a scalloped edge: round and blue, so it is not taken for wax even without colour. */
const scallop = (count, r, bump) => {
  const p = (i) => { const a = (i / count) * Math.PI * 2; return `${n(32 + Math.cos(a) * r)} ${n(32 + Math.sin(a) * r)}`; };
  return `M${p(0)}${Array.from({ length: count }, (_, i) => `A${bump} ${bump} 0 0 1 ${p(i + 1)}`).join('')}Z`;
};
const questionSeal = (lit) => `
  <path d="${scallop(12, 28, 7.6)}" fill="#2A161A" opacity=".3" transform="translate(1.5 3)"/>
  <path d="${scallop(12, 28, 7.6)}" fill="${lit('#3F6076')}" stroke="${lit('#27404F')}" stroke-width="1.6"/>
  <circle cx="32" cy="32" r="24" fill="none" stroke="${lit('#A9C5D0')}" stroke-width="1.6"/>
  <path d="M23.5 25.5C23.5 19.5 27 16.5 32.2 16.5c5.3 0 8.8 3.2 8.8 7.9 0 6.6-8.6 7.2-8.6 14.2" fill="none" stroke="${lit('#FFF6E4')}" stroke-width="6" stroke-linecap="round"/>
  <circle cx="32.3" cy="47.2" r="3.7" fill="${lit('#FFF6E4')}"/>`;

/** Berry wax with a pen nib, the app's sign for an answer. */
const waxSeal = (lit) => `
  <path d="${BLOB}" fill="#2A161A" opacity=".3" transform="translate(1.5 3)"/>
  <path d="${BLOB}" fill="${lit('#7B2438')}" transform="translate(0 1.5)"/><path d="${BLOB}" fill="${lit('#B03A50')}"/>
  <circle cx="32" cy="32" r="21" fill="${lit('#8A2A40')}"/><circle cx="32" cy="33" r="20" fill="${lit('#A33349')}"/>
  <path d="M10.5 25c2-7 6.5-11.5 12.5-14" stroke="${lit('#E58E98')}" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <path d="M32 52 20 30 25.5 15H38.5L44 30Z" fill="${lit('#FAD9C4')}" stroke="${lit('#6B1C30')}" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M32 50V33" stroke="${lit('#6B1C30')}" stroke-width="2.6" stroke-linecap="round"/><circle cx="32" cy="30" r="3.6" fill="${lit('#6B1C30')}"/>`;

/** One envelope: `x`, `y` its middle, `w` its width; `sign` is what makes it a note, a question or an answer. */
function envelope(lit, { kind, x, y, w, turn, paper = 'cream', sign = 1 }) {
  const p = Object.fromEntries(Object.entries(PAPERS[paper]).map(([k, v]) => [k, lit(v)]));
  const s = w / 300;
  const seal = (art) => `<g transform="translate(${150 - 48 * sign} ${108 - 48 * sign}) scale(${1.5 * sign}) rotate(${-turn} 32 32)">${art}</g>`;
  const face = `
    <path d="${BODY}" fill="${p.base}"/><path d="M4 170Q150 186 296 160V196H4Z" fill="${p.fold}" opacity=".8"/>
    <path d="M30 118H150M30 142H120" stroke="${p.line}" stroke-width="5" stroke-linecap="round"/>
    <g stroke="${lit('#8B6B57')}" stroke-width="3.4" fill="none" opacity=".6" stroke-linecap="round"><path d="M126 38q9-7 18 0t18 0 18 0M126 54q9-7 18 0t18 0 18 0M126 70q9-7 18 0t18 0 18 0"/></g>
    <g transform="translate(${284 - 86 * sign} 14) scale(${1.14 * sign}) rotate(4 36 44)">${stamp(lit)}</g>
    <path d="${BODY}" fill="none" stroke="${p.line}" stroke-width="4"/>`;
  const back = `
    <path d="${BODY}" fill="${p.fold}"/>
    <path d="M0 193 134 96Q150 84.5 166 96L300 193V191a9 9 0 0 1-9 9H9a9 9 0 0 1-9-9Z" fill="${p.base}" stroke="${p.line}" stroke-width="3" stroke-linejoin="round"/>
    <path d="${FLAP}" fill="#5B3B28" opacity=".2" transform="translate(0 7)"/><path d="${FLAP}" fill="${p.flap}" stroke="${p.line}" stroke-width="3"/>
    <path d="${BODY}" fill="none" stroke="${p.line}" stroke-width="4"/>
    ${kind === 'plain' ? '' : seal(kind === 'question' ? questionSeal(lit) : waxSeal(lit))}`;
  const lay = `translate(${n(x - w / 2)} ${n(y - w / 3)}) rotate(${turn} ${n(w / 2)} ${n(w / 3)}) scale(${Math.round(s * 1000) / 1000})`;
  return `<path d="${BODY}" fill="#2A0F14" opacity=".34" transform="translate(5 9) ${lay}" filter="url(#soft)"/><g transform="${lay}">${kind === 'note' ? face : back}</g>`;
}

/** Back to front; `inside` stays within the opening. "More than one" is always the same small pile of three, whatever the number is. */
const one = (kind) => [{ kind, x: 184, y: 336, w: 322, turn: -9 }];
const pile = (kind) => [
  { kind: 'plain', x: 222, y: 238, w: 262, turn: 12, paper: 'oat', inside: true },
  { kind: 'plain', x: 168, y: 270, w: 288, turn: -17, paper: 'shell' },
  { kind, x: 170, y: 362, w: 302, turn: -5 },
];
const pair = (back, front) => [
  { kind: back, x: 194, y: 240, w: 268, turn: 7, paper: 'oat', sign: 1.08, inside: true },
  { kind: front, x: 170, y: 398, w: 290, turn: -6, sign: 1.05 },
];
const MAIL = {
  note: one('note'), question: one('question'), answer: one('answer'),
  notes: pile('note'), questions: pile('question'), answers: pile('answer'),
  note_question: pair('note', 'question'), note_answer: pair('note', 'answer'), question_answer: pair('question', 'answer'),
  everything: [
    { kind: 'note', x: 200, y: 208, w: 232, turn: 8, paper: 'oat', sign: 1.25, inside: true },
    { kind: 'question', x: 134, y: 294, w: 232, turn: -11, paper: 'shell', sign: 1.15 },
    { kind: 'answer', x: 210, y: 422, w: 222, turn: 4, sign: 1.15 },
  ],
};

/** Letters lean out over the left rim and the lowered door; towards the back they vanish behind the right rim and the roof. */
function mail(name, theme) {
  const lit = paperLight[theme];
  return svg(`
    <clipPath id="out"><path d="${OPENING}"/><path d="M0 180H190V640H0ZM180 436H324V640H180Z"/></clipPath>
    <clipPath id="deep"><path d="${OPENING}"/></clipPath>
    <g clip-path="url(#out)">${MAIL[name].map((e) => (e.inside ? `<g clip-path="url(#deep)">${envelope(lit, e)}</g>` : envelope(lit, e))).join('')}
      <g clip-path="url(#deep)"><path d="M150 100H340V452H318Q322 200 190 124 120 128 84 210V100Z" fill="#2A0F14" opacity=".3" filter="url(#soft)"/></g>
    </g>`, 0.3);
}

// --- pictures -------------------------------------------------------------------------------
const pictures = {};
for (const theme of ['light', 'dark']) {
  for (const color of Object.keys(BODIES)) {
    pictures[`mailbox_${color}_closed_${theme}`] = box(color, theme, false);
    pictures[`mailbox_${color}_open_${theme}`] = box(color, theme, true);
  }
  for (const name of Object.keys(MAIL)) pictures[`mailbox_mail_${name}_${theme}`] = mail(name, theme);
}

const { chromium } = loadPlaywright();
fs.mkdirSync(target, { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
let total = 0; let largest = 0;
try {
  const page = await browser.newPage();
  for (const [name, art] of Object.entries(pictures)) {
    const data = await page.evaluate(async ({ source, size, quality }) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
      await image.decode();
      const draw = (from, side) => {
        const to = Object.assign(document.createElement('canvas'), { width: side, height: side });
        const pen = to.getContext('2d', { willReadFrequently: true });
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(from, 0, 0, side, side);
        return to;
      };
      // Twice the size first: the bent edges come out of the filter unsmoothed.
      const canvas = draw(draw(image, size * 2), size);
      return canvas.toDataURL('image/webp', quality);
    }, { source: art, size: SIZE, quality: QUALITY });
    if (!data.startsWith('data:image/webp;base64,')) throw new Error('This browser cannot write WebP.');
    const bytes = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    fs.writeFileSync(path.join(target, `${name}.webp`), bytes);
    total += bytes.length; largest = Math.max(largest, bytes.length);
  }
} finally {
  await browser.close();
}
console.log(`Wrote ${Object.keys(pictures).length} pictures, ${Math.round(total / 1024)} KB, the largest ${Math.round(largest / 1024)} KB.`);
