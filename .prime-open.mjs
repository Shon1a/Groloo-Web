/* Measure the Prime title-open/close animation under CPU throttle, classify JS vs compositor.
 * Usage: node .prime-open.mjs --rate=6 [--headful] */
import { chromium } from 'playwright-core';
const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const RATE = Number(arg('rate', '6'));
const BASE = arg('base', 'http://localhost:5173');
const HEADLESS = !process.argv.includes('--headful');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await context.newPage();
await page.addInitScript(() => { window.__GROLOO_PERF__ = true; });
page.on('console', (m) => { const t = m.text(); if (t.includes('[groloo]')) console.log('  page>', t); });
const cdp = await context.newCDPSession(page);

console.log(`\n  PRIME title-open perf — ${BASE}  cpu ${RATE}x  ${HEADLESS ? 'headless' : 'headful'}\n`);
await page.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });
if (!await page.waitForFunction(() => !!window.__gperf && document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).then(() => true).catch(() => false)) { console.log('ABORT home'); await browser.close(); process.exit(1); }
await sleep(1500);
if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
await page.evaluate(() => { const items = [...document.querySelectorAll('.tv-topnav .tv-nav-item')].filter((e) => !e.closest('.tv-nav-ink')); (items.find((e) => /prime/i.test(e.textContent || '')) || items[5])?.click(); });
if (!await page.waitForFunction(() => document.querySelectorAll('.pv-tile').length > 0, { timeout: 45000 }).then(() => true).catch(() => false)) { console.log('ABORT prime build'); await browser.close(); process.exit(1); }
await page.evaluate(() => { document.querySelector('.pv')?.focus(); });
await sleep(2000);
// Move down one row to a real title row (row 0 is trending movies; any works). Rest so detail warms.
await page.keyboard.press('ArrowDown'); await sleep(1500);

const state = () => page.evaluate(() => ({ titled: document.body.classList.contains('pv-titled'), landed: document.body.classList.contains('pv-landed'), dm: !!document.querySelector('.tv-dm.is-pv') }));

async function openClose(i) {
  await page.evaluate(() => { window.__pm = []; window.__gperf.tag('open'); });
  await page.keyboard.press('Enter');
  await sleep(1300);                    // the open animation (OPEN_MS + expand + handover)
  console.log(`  open ${i}:`, JSON.stringify(await state()));
  await page.evaluate(() => { window.__gperf.tag('close'); });
  await page.keyboard.press('Escape');
  await sleep(1200);
  console.log(`  close ${i}:`, JSON.stringify(await state()));
  await sleep(500);
}

await page.evaluate(() => { window.__gperf.reset(); });
for (let i = 0; i < 5; i++) await openClose(i);
await sleep(600);

const out = await page.evaluate(() => ({
  open: window.__gperf.summary(['open'])[0],
  close: window.__gperf.summary(['close'])[0],
  worst: window.__gperf.hotspots(16),
  pm: (() => { const g = {}; for (const [n, ms] of (window.__pm || [])) { (g[n] ??= { n: 0, max: 0, sum: 0 }); g[n].n++; g[n].max = Math.max(g[n].max, ms); g[n].sum += ms; } return g; })(),
}));
console.log('\n==== OPEN block ====');
console.log(JSON.stringify(out.open, null, 2));
console.log('\n==== CLOSE block ====');
console.log(JSON.stringify(out.close, null, 2));
console.log('\n==== worst frames (open+close), longtask tells JS vs compositor ====');
for (const w of out.worst) console.log(`  dt=${String(w.dt).padStart(6)}  sincePress=${w.sincePress}  key=${(w.key||'').padEnd(10)} longtask=${w.longtaskMs}`);
console.log('\n==== __pm (if instrumented) ====', JSON.stringify(out.pm));
await browser.close();
