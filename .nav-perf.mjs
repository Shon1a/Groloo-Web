/* Comprehensive 60fps audit of the Prime-style pages (series/movies/anime/prime).
 * Measures navigation, title open/close, and tab-switch under 6x CPU throttle with the
 * frame-rate cap REMOVED, so each frame's dt reflects real main-thread+paint work rather
 * than display vsync (which is contended on a busy dev machine). Long-task ms is the
 * contention-immune main-thread signal and is reported alongside.
 * Usage: node .nav-perf.mjs --rate=6 --base=http://localhost:5174 [--only=series] [--headful] */
import { chromium } from 'playwright-core';
const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const RATE = Number(arg('rate', '6'));
const BASE = arg('base', 'http://localhost:5174');
const ONLY = arg('only', '');
const HEADLESS = !process.argv.includes('--headful');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CODE = { ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, ArrowDown: 40, Enter: 13, Escape: 27 };
const KINDS = [['/tv', 'series'], ['/movies', 'movies'], ['/anime', 'anime'], ['/prime', 'prime']].filter(([, k]) => !ONLY || k === ONLY);

const browser = await chromium.launch({
  channel: 'chrome', headless: HEADLESS,
  args: ['--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-features=CalculateNativeWinOcclusion'],
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await context.newPage();
await page.addInitScript(() => { window.__GROLOO_PERF__ = true; });
page.on('console', (m) => { const t = m.text(); if (t.includes('[groloo] TV perf')) console.log('  page>', t.slice(0, 90)); });
const cdp = await context.newCDPSession(page);

const WB = 16.67 + 0.5; // one-frame budget + tolerance
async function keyHold(key, ms) {
  const k = CODE[key];
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: k });
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: k, autoRepeat: true }); await sleep(40); }
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: k });
}
const tap = async (key, n, gap) => { for (let i = 0; i < n; i++) { await page.keyboard.press(key); await sleep(gap); } };

// Read frames + longtasks accumulated since the last reset; compute 60fps stats.
async function block(label) {
  const d = await page.evaluate(() => ({
    dts: window.__gperf.raw().frames.map((f) => f.dt),
    hot: window.__gperf.hotspots(8),
    s: window.__gperf.sample(),
  }));
  const over = (t) => d.dts.filter((x) => x > t).length;
  const worst = d.dts.length ? Math.max(...d.dts) : 0;
  const hot = d.hot.filter((h) => h.dt > 20).slice(0, 5)
    .map((h) => `${h.dt.toFixed(0)}ms${h.longtaskMs ? `/lt${h.longtaskMs}` : ''}${h.sincePress != null ? `@${h.sincePress.toFixed(0)}ms ${h.key.replace('Arrow', '')}` : ''}`).join('  ');
  console.log(`    ${label.padEnd(12)} frames=${String(d.dts.length).padStart(4)}  >16.7=${String(over(WB)).padStart(3)}  >33=${String(over(33)).padStart(3)}  >50=${String(over(50)).padStart(2)}  worst=${worst.toFixed(0)}ms  longtask(n=${d.s.longTasks},worst=${d.s.longTaskWorst}ms)`);
  if (hot) console.log(`                 hot: ${hot}`);
  return { label, frames: d.dts.length, over167: over(WB), over33: over(33), over50: over(50), worst: Math.round(worst), lt: d.s.longTasks, ltWorst: d.s.longTaskWorst };
}
const reset = (tag) => page.evaluate((t) => { window.__gperf.reset(); window.__gperf.tag(t); }, tag);

console.log(`\n  NAV/ANIM 60fps audit — ${BASE}  cpu ${RATE}x  framerate UNCAPPED\n`);
await page.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });
if (!await page.waitForFunction(() => !!window.__gperf && document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).then(() => true).catch(() => false)) { console.log('ABORT home'); await browser.close(); process.exit(1); }
await sleep(1800);
if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

// Validate the measurement regime: idle on home should NOT be locked at 16.7/33.3 if uncapping worked.
await reset('idle-home'); await sleep(1500); await block('idle-home');

const results = {};
for (const [route, kind] of KINDS) {
  console.log(`\n  ===== ${kind.toUpperCase()} (${route}) =====`);
  await page.evaluate(() => { location.hash = '#/'; }); await sleep(1000);
  await page.evaluate((r) => { location.hash = '#' + r; }, route);
  await page.waitForFunction(() => document.querySelector('.pv.is-shown') && document.querySelectorAll('.pv-tile').length > 0, { timeout: 9000 }).catch(() => {});
  await sleep(2600); // past the reveal fade + build resume
  await page.evaluate(() => { document.querySelector('.pv')?.focus(); });
  await sleep(400);
  results[kind] = {};

  await reset('idle'); await sleep(1500); results[kind].idle = await block('idle');

  await reset('tap-vert'); await tap('ArrowDown', 4, 700); await tap('ArrowUp', 4, 700); results[kind].tapVert = await block('tap-vert');
  await reset('tap-horiz'); await tap('ArrowRight', 6, 650); await tap('ArrowLeft', 6, 650); results[kind].tapHoriz = await block('tap-horiz');
  await reset('hold-down'); await keyHold('ArrowDown', 2200); await sleep(700); results[kind].holdDown = await block('hold-down');
  await reset('hold-up'); await keyHold('ArrowUp', 2200); await sleep(700); results[kind].holdUp = await block('hold-up');
  await reset('hold-right'); await keyHold('ArrowRight', 2600); await sleep(700); results[kind].holdRight = await block('hold-right');
  await reset('hold-left'); await keyHold('ArrowLeft', 2600); await sleep(700); results[kind].holdLeft = await block('hold-left');

  // Title open/close: move to a non-featured row first, then Enter/Escape x3.
  await page.keyboard.press('ArrowDown'); await sleep(1400);
  await reset('open-close');
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Enter'); await sleep(1500); await page.keyboard.press('Escape'); await sleep(1300); }
  results[kind].openClose = await block('open-close');
}

// Tab-switch animation: cycle series->movies->anime->prime->series clicking the nav items.
if (KINDS.length > 1) {
  console.log(`\n  ===== TAB-SWITCH animation =====`);
  await page.evaluate(() => { location.hash = '#/tv'; });
  await page.waitForFunction(() => document.querySelector('.pv.is-shown'), { timeout: 9000 }).catch(() => {});
  await sleep(2600);
  await reset('switch');
  const order = ['/movies', '/anime', '/prime', '/tv', '/movies'];
  for (const r of order) {
    await page.evaluate((route) => {
      const items = [...document.querySelectorAll('.tv-topnav .tv-nav-item')].filter((e) => !e.closest('.tv-nav-ink'));
      const map = { '/tv': /series|shows/i, '/movies': /movie/i, '/anime': /anime/i, '/prime': /prime/i };
      const it = items.find((e) => map[route].test(e.textContent || ''));
      if (it) it.click(); else location.hash = '#' + route;
    }, r);
    await sleep(1700);
  }
  await block('switch');
}

await browser.close();
console.log('\n  SUMMARY (over16.7 / over33 / over50 / worst / longtasks) — target: 0 / 0 / 0 across nav+anim\n');
for (const kind of Object.keys(results)) {
  const r = results[kind];
  const bad = Object.values(r).reduce((a, b) => a + b.over50, 0);
  const stut = Object.values(r).reduce((a, b) => a + b.over33, 0);
  console.log(`  ${kind.padEnd(7)} over33(total)=${stut}  over50(total)=${bad}  worst=${Math.max(...Object.values(r).map((b) => b.worst))}ms  longtasks=${Object.values(r).reduce((a, b) => a + b.lt, 0)}`);
}
