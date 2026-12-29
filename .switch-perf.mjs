/* FAST tab-switch-only 60fps probe (the #1 stutter). Walks the top bar across the Prime-like tabs and
 * measures only the switch animation. ~40s. Usage: node .switch-perf.mjs --base=http://localhost:5175 --rate=6 */
import { chromium } from 'playwright-core';
const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const RATE = Number(arg('rate', '6'));
const BASE = arg('base', 'http://localhost:5175');
const LAPS = Number(arg('laps', '2'));
const HEADLESS = !process.argv.includes('--headful');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ channel: 'chrome', headless: HEADLESS,
  args: ['--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-features=CalculateNativeWinOcclusion'] });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.addInitScript(() => { window.__GROLOO_PERF__ = true; });
const cdp = await ctx.newCDPSession(p);
await p.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });
if (!await p.waitForFunction(() => !!window.__gperf && document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).then(() => 1).catch(() => 0)) { console.log('ABORT home'); await b.close(); process.exit(1); }
await sleep(1600);
if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
// Seed on /tv and let it reveal.
await p.evaluate(() => { location.hash = '#/tv'; });
await p.waitForFunction(() => document.querySelector('.pv.is-shown'), { timeout: 9000 }).catch(() => {});
await sleep(2600);
const click = (route) => p.evaluate((r) => {
  const items = [...document.querySelectorAll('.tv-topnav .tv-nav-item')].filter((e) => !e.closest('.tv-nav-ink'));
  const map = { '/tv': /series|shows/i, '/movies': /movie/i, '/anime': /anime/i, '/prime': /prime/i };
  const it = items.find((e) => map[r].test(e.textContent || ''));
  if (it) it.click(); else location.hash = '#' + r;
}, route);
await p.evaluate(() => { window.__gperf.reset(); window.__gperf.tag('switch'); });
const order = [];
for (let i = 0; i < LAPS; i++) order.push('/movies', '/anime', '/prime', '/tv');
for (const r of order) { await click(r); await sleep(1700); }
// Switches are CLICK-driven (no keypresses), so compute from RAW frames over the whole window,
// exactly as .nav-perf.mjs's block() does — NOT summary() (which is press-filtered and would read 0).
const out = await p.evaluate(() => {
  const dts = window.__gperf.raw().frames.map((f) => f.dt);
  const over = (t) => dts.filter((x) => x > t).length;
  const sorted = dts.slice().sort((a, b) => a - b);
  const pc = (q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;
  return {
    frames: dts.length, o16: over(17.17), o33: over(33), o50: over(50),
    worst: dts.length ? Math.round(Math.max(...dts)) : 0, p95: Math.round(pc(0.95)), p99: Math.round(pc(0.99)),
    s: window.__gperf.sample(),
    hot: window.__gperf.hotspots(14).map((w) => `${Math.round(w.dt)}ms/lt${w.longtaskMs}@${w.sincePress == null ? '-' : Math.round(w.sincePress)}${(w.key || '').replace('Arrow', '')}`),
  };
});
console.log(`\n  TAB-SWITCH probe — ${BASE}  cpu ${RATE}x  (${order.length} switches)\n`);
console.log(`  frames=${out.frames}  >16.7=${out.o16}  >33=${out.o33}  >50=${out.o50}  p95=${out.p95}  p99=${out.p99}  worst=${out.worst}ms  longtasks=${out.s.longTasks}(worst ${out.s.longTaskWorst}ms)`);
console.log(`  worst frames: ${out.hot.join('  ')}`);
await b.close();
