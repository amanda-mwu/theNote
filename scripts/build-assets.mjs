/**
 * Draws the app icon family, splash, notification icon, favicon and store graphic.
 *
 *   npx -y -p playwright-core node scripts/build-assets.mjs
 *
 * Needs Microsoft Edge or Chrome (set BROWSER_PATH if it is not in the usual place).
 * Vector sources are written to assets/source, pictures to assets/images and assets/store.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (...p) => path.join(root, 'assets', ...p);

/** npx puts its own node_modules/.bin on PATH; look for the package next to it. */
function loadPlaywright() {
  const places = [root, ...(process.env.PATH ?? '').split(path.delimiter)
    .filter((p) => /node_modules[\\/]\.bin$/.test(p)).map((p) => path.resolve(p, '..', '..'))];
  for (const place of places) {
    try { return createRequire(path.join(place, 'package.json'))('playwright-core'); } catch { /* try the next one */ }
  }
  throw new Error('playwright-core not found. Run: npx -y -p playwright-core node scripts/build-assets.mjs');
}

const browserPath = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));
if (!browserPath) throw new Error('No browser found. Set BROWSER_PATH.');

// --- the mark, 100 by 100; the same shapes as src/art/BrandMark.tsx -------------------------
const BODY = 'M17 25H83a7 7 0 0 1 7 7V72a7 7 0 0 1-7 7H17a7 7 0 0 1-7-7V32a7 7 0 0 1 7-7Z';
const UNDER = 'M10.3 70 48 45 90 74.5A7 7 0 0 1 83 79H17A7 7 0 0 1 10.3 70Z';
const FLAP = 'M17 25H83A7 7 0 0 1 89.2 28.8L65.5 57.5Q61.5 62 56 59L11.2 28A7 7 0 0 1 17 25Z';
const FOLD = 'M11.2 28 56 59Q61.5 62 65.5 57.5L89.2 28.8';

function flower(cx, cy, inner, outer, n = 6) {
  const at = (r, i) => { const a = ((i / n) * 2 - 0.5) * Math.PI; return `${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`; };
  let d = `M${at(inner, -0.5)}`;
  for (let i = 0; i < n; i++) d += `C${at(outer * 1.22, i - 0.42)} ${at(outer * 1.22, i + 0.42)} ${at(inner, i + 0.5)}`;
  return `${d}Z`;
}
const SEAL = flower(61, 58, 7.4, 14);

/** `width` is the envelope's width as a share of the canvas. */
const place = (width, inner) => {
  const s = width / 0.8;
  return `<g transform="translate(${50 - 50 * s} ${50 - 51.5 * s}) scale(${s}) rotate(-6 50 52)">${inner}</g>`;
};
const colours = {
  light: { side: '#F0B48F', under: '#FBDCC6', flap: '#FFF6EA', shade: '#A8502F', seal: '#913552', heart: '#F3C968', drop: 0.22 },
  dark: { side: '#D08F6C', under: '#EFC3A6', flap: '#FBE5D2', shade: '#7E351B', seal: '#8A2F4C', heart: '#F3C968', drop: 0.35 },
  grey: { side: '#9A9A9A', under: '#C9C9C9', flap: '#F5F5F5', shade: '#4A4A4A', seal: '#3C3C3C', heart: '#F5F5F5', drop: 0 },
};
const mark = (c) => `
  <path d="${BODY}" fill="#2A0E18" opacity="${c.drop}" transform="translate(0 3)"/>
  <path d="${BODY}" fill="${c.side}"/><path d="${UNDER}" fill="${c.under}"/>
  <path d="${FLAP}" fill="${c.shade}" opacity=".42" transform="translate(0 2.6)"/><path d="${FLAP}" fill="${c.flap}"/>
  <path d="${SEAL}" fill="${c.seal}"/><circle cx="61" cy="58" r="4.9" fill="${c.heart}"/>`;
/** One flat colour: the folds and the ring around the seal are cut out. */
const silhouette = (line) => `
  <mask id="cut"><rect width="100" height="100" fill="#fff"/><path d="${FOLD}" fill="none" stroke="#000" stroke-width="${line}" stroke-linejoin="round"/>
  <path d="${flower(61, 58, 7.4 + line * 0.8, 14 + line * 0.8)}" fill="#000"/><path d="${SEAL}" fill="#fff"/><circle cx="61" cy="58" r="4.6" fill="#000"/></mask>
  <path d="${BODY}" fill="#fff" mask="url(#cut)"/>`;

const svg = (inner, box = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inner}</svg>`;
const ground = (fill, glow) => `<rect width="100" height="100" fill="${fill}"/><path d="M0 100V72C22 58 44 86 66 74 82 65 92 66 100 70V100Z" fill="${glow}"/>`;

const BERRY = ground('#913552', '#83294A');
const images = {
  icon: { size: 1024, art: svg(BERRY + place(0.72, mark(colours.light))) },
  'icon-dark': { size: 1024, art: svg(ground('#2A1C24', '#33222C') + place(0.72, mark(colours.dark))) },
  'icon-tinted': { size: 1024, art: svg(`<rect width="100" height="100" fill="#000"/>${place(0.72, mark(colours.grey))}`) },
  // Android masks to a circle of 66/108; everything important stays inside it.
  'adaptive-foreground': { size: 1024, clear: true, art: svg(place(0.49, mark(colours.light))) },
  'adaptive-background': { size: 1024, art: svg(BERRY) },
  'adaptive-monochrome': { size: 1024, clear: true, art: svg(place(0.49, silhouette(3.4))) },
  // Android 12 masks the splash picture to a circle of two thirds.
  splash: { size: 1024, clear: true, art: svg(place(0.54, mark({ ...colours.light, under: '#F8D5BF', flap: '#FBE3D1', drop: 0.12 }))) },
  'splash-dark': { size: 1024, clear: true, art: svg(place(0.54, mark(colours.dark))) },
  notification: { size: 96, clear: true, art: svg(place(0.94, silhouette(6))) },
  favicon: { size: 64, clear: true, art: svg(`<clipPath id="r"><rect width="100" height="100" rx="22"/></clipPath><g clip-path="url(#r)">${BERRY}${place(0.8, mark(colours.light))}</g>`) },
};

const font = (dir, file) => fs.readFileSync(path.join(root, 'node_modules/@expo-google-fonts', dir, `${file}.ttf`)).toString('base64');
const source = (name) => fs.readFileSync(out('source', `${name}.svg`), 'utf8');

/** 1024 by 500, words and picture inside the middle 80%. */
const feature = () => `<!doctype html><style>
  @font-face{font-family:F;src:url(data:font/ttf;base64,${font('fraunces/600SemiBold', 'Fraunces_600SemiBold')})}
  @font-face{font-family:N;src:url(data:font/ttf;base64,${font('nunito-sans/600SemiBold', 'NunitoSans_600SemiBold')})}
  body{margin:0;width:1024px;height:500px;background:#FFF9F1;overflow:hidden;position:relative;color:#30242D}
  h1{font:600 88px/1 F;letter-spacing:-2px;margin:0 0 20px}p{white-space:nowrap;font:600 26px/1.38 N;margin:0;color:#64525F}
  .w{position:absolute;left:84px;top:150px;width:440px}.a{position:absolute}.a svg{display:block;width:100%;height:auto}
</style><div class=w><h1>The Note</h1><p>Leave someone a few kind words.<br>They open them in their own time.</p></div>
<div class=a style="left:500px;top:62px;width:500px">${source('feature-post')}</div>`;

const { chromium } = loadPlaywright();
for (const dir of ['images', 'source', 'store']) fs.mkdirSync(out(dir), { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
try {
  for (const [name, { size, art, clear }] of Object.entries(images)) {
    fs.writeFileSync(out('source', `${name}.svg`), `${art}\n`);
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
    await page.screenshot({ path: out('images', `${name}.png`), omitBackground: !!clear });
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await page.setContent(feature());
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out('store', 'feature-graphic.png') });
} finally {
  await browser.close();
}
console.log(`Wrote ${Object.keys(images).length + 1} pictures.`);
