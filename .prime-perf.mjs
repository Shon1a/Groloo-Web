/* Drive the Prime page under CPU throttling and read the perf probe's hotspots.
 * Usage: node .prime-perf.mjs --rate=6   (also --rate=20, --base=, --w=, --h=) */
import { chromium } from 'playwright-core';

const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const RATE = Number(arg('rate', '6'));
const BASE = arg('base', 'http://localhost:5173');
const W = Number(arg('w', '1920'));
const H = Number(arg('h', '1080'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CODE = { ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, ArrowDown: 40, Enter: 13 };

const HEADLESS = !process.argv.includes('--headful');
const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await context.newPage();
await page.addInitScript(() => { window.__GROLOO_PERF__ = true; });
page.on('console', (m) => { const t = m.text(); if (t.includes('[groloo]')) console.log('  page>', t); });

const cdp = await context.newCDPSession(page);

console.log(`\n  PRIME perf — ${BASE}  ${W}x${H} dpr1  cpu ${RATE}x\n`);
await page.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });

// Home ready: probe armed and the top nav present.
const homeOk = await page.waitForFunction(() => !!window.__gperf && document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).then(() => true).catch(() => false);
console.log('  home ready:', homeOk, JSON.stringify(await page.evaluate(() => ({ nav: document.querySelectorAll('.tv-nav-item').length, body: document.body.className.slice(0, 60) }))));
if (!homeOk) { console.log('  ABORT: home never came up.'); await browser.close(); process.exit(1); }
await sleep(1500); // let the intro clear and home settle

// Throttle BEFORE entering Prime, so its build and navigation are both measured under load (as the user did).
if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

// Click the Prime bar item (the real one, not the .tv-nav-ink ghost). go('/prime') routes.
const clicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.tv-topnav .tv-nav-item')].filter((e) => !e.closest('.tv-nav-ink'));
  const prime = items.find((e) => /prime/i.test(e.textContent || '')) || items[5];
  if (!prime) return '(no prime item)';
  prime.click();
  return prime.textContent || '(clicked)';
});
console.log('  clicked nav item:', JSON.stringify(clicked));

const builtOk = await page.waitForFunction(() => document.querySelectorAll('.pv-tile').length > 0, { timeout: 45000 }).then(() => true).catch(() => false);
console.log('  prime built:', builtOk, JSON.stringify(await page.evaluate(() => ({ tiles: document.querySelectorAll('.pv-tile').length, rows: document.querySelectorAll('.pv-row').length, body: document.body.className.slice(0, 40) }))));
if (!builtOk) { console.log('  ABORT: prime never built.'); await browser.close(); process.exit(1); }

// Focus the Prime root (it owns its own arrows) and let it reveal + settle.
await page.evaluate(() => { document.querySelector('.pv')?.focus(); });
await sleep(1800);
console.log('  after focus:', JSON.stringify(await page.evaluate(() => ({ shown: !!document.querySelector('.pv.is-shown'), active: document.activeElement?.className || '(none)' }))));

async function hold(key, ms) {
  const windowsVirtualKeyCode = CODE[key];
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode });
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode, autoRepeat: true });
    await sleep(40);
  }
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode });
}
async function tap(key, n, gap) { for (let i = 0; i < n; i++) { await page.keyboard.press(key); await sleep(gap); } }

// PHASE A — build / first-entry cost (pre-reset, includes the throttled row build).
const pre = await page.evaluate(() => ({ drop: window.__gperf.dropBreakdown(), worst: window.__gperf.hotspots(8) }));

// PHASE B — pure navigation.
await page.evaluate(() => { window.__gperf.reset(); window.__gperf.tag('prime-nav'); window.__pm = []; });
await tap('ArrowDown', 5, 750);
await tap('ArrowRight', 8, 700);
await hold('ArrowRight', 2600);
await sleep(900);
await hold('ArrowLeft', 1600);
await sleep(900);
await tap('ArrowDown', 4, 700);
await tap('ArrowUp', 4, 700);
await hold('ArrowDown', 2000);
await sleep(900);
await hold('ArrowUp', 2000);
await sleep(700);

const nav = await page.evaluate(() => ({
  drop: window.__gperf.dropBreakdown(),
  block: window.__gperf.summary(['prime-nav'])[0],
  worst: window.__gperf.hotspots(15),
  sample: window.__gperf.sample(),
  idle: window.__gperf.idleStats(),
  pm: (() => {
    const g = {};
    for (const [name, ms] of (window.__pm || [])) { (g[name] ??= { n: 0, max: 0, sum: 0 }); g[name].n++; g[name].max = Math.max(g[name].max, ms); g[name].sum += ms; }
    return g;
  })(),
}));

console.log('\n==== PHASE A (prime build + first entry, pre-reset) ====');
console.log(JSON.stringify(pre, null, 2));
console.log('\n==== PHASE B (navigation only) ====');
console.log(JSON.stringify(nav, null, 2));
await browser.close();
