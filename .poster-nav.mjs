/* Frame drops while navigating LEFT/RIGHT on big posters (featured row) vs small posters (standard row).
 * Usage: node .poster-nav.mjs --rate=6 */
import { chromium } from 'playwright-core';
const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const RATE = Number(arg('rate', '6'));
const BASE = 'http://localhost:5173';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CODE = { ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, ArrowDown: 40 };
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.addInitScript(() => { window.__GROLOO_PERF__ = true; });
const cdp = await ctx.newCDPSession(p);
await p.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });
if (!await p.waitForFunction(() => !!window.__gperf && document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).then(()=>1).catch(()=>0)) { console.log('ABORT home'); await b.close(); process.exit(1); }
await sleep(1200);
if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
await p.evaluate(() => { const it=[...document.querySelectorAll('.tv-topnav .tv-nav-item')].filter(e=>!e.closest('.tv-nav-ink')); (it.find(e=>/prime/i.test(e.textContent||''))||it[5])?.click(); });
await p.waitForFunction(() => document.querySelectorAll('.pv-tile').length > 0, { timeout: 45000 }).catch(()=>{});
await p.evaluate(() => { document.querySelector('.pv')?.focus(); });
await p.waitForFunction(() => !!document.querySelector('.pv.is-shown'), { timeout: 45000 }).catch(()=>{});
await sleep(2000); // reveal + settle

const focusedRow = () => p.evaluate(() => {
  const r = [...document.querySelectorAll('.pv-row')].find(e => !e.classList.contains('is-dim') && !e.classList.contains('is-gone'));
  if (!r) return { idx: -1, feat: false };
  const idx = [...document.querySelectorAll('.pv-row')].indexOf(r);
  return { idx, feat: !!r.querySelector('.pv-card, .pv-feat') };
});
async function hold(key, ms) {
  const vk = CODE[key];
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: vk });
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: vk, autoRepeat: true }); await sleep(40); }
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk });
}
async function tap(key, n, gap) { for (let i=0;i<n;i++){ await p.keyboard.press(key); await sleep(gap); } }

async function navPhase(tag) {
  await p.evaluate((t) => { window.__gperf.reset(); window.__gperf.tag(t); }, tag);
  await tap('ArrowRight', 8, 650);   // deliberate single presses
  await sleep(500);
  await hold('ArrowRight', 2600);    // held repeat (the stress case)
  await sleep(700);
  await hold('ArrowLeft', 2200);
  await sleep(700);
  await tap('ArrowLeft', 6, 650);
  await sleep(600);
  return p.evaluate((t) => ({ drop: window.__gperf.dropBreakdown(), block: window.__gperf.summary([t])[0], worst: window.__gperf.hotspots(8).map(w=>`${Math.round(w.dt)}/${w.longtaskMs}@${w.sincePress==null?'-':w.sincePress}ms`) }), tag);
}
const prime = async () => { await tap('ArrowRight', 2, 500); await tap('ArrowLeft', 2, 500); await sleep(400); };

// SMALL: ensure top row (row 0, standard tiles)
await tap('ArrowUp', 3, 400);
const small0 = await focusedRow();
const small = await navPhase('small-posters');

// BIG: step down to featured row (row 1)
await tap('ArrowDown', 1, 500);
const big0 = await focusedRow();
const bigCold = await navPhase('big-cold');     // first moves on the featured row
const bigWarm = (await prime(), await navPhase('big-warm')); // after it has moved a few times

const fmt = (name, where, r) => {
  console.log(`\n==== ${name}  (focused row idx=${where.idx}, featured=${where.feat}) ====`);
  console.log(`  drops caused by presses (nearPress): ${r.drop.nearPress}    other: ${r.drop.awayFromPress}`);
  console.log(`  frames=${r.block.frames}  onTime=${r.block.onTimePct}%  p50=${r.block.p50}  p95=${r.block.p95}  p99=${r.block.p99}  worst=${r.block.worstFrame}ms`);
  console.log(`  worst frames (dt/longtask): ${r.worst.join('  ')}`);
};
console.log(`\n  PRIME poster-navigation drops — cpu ${RATE}x`);
fmt('SMALL POSTERS (standard row)', small0, small);
fmt('BIG POSTERS — COLD (featured row, first moves)', big0, bigCold);
fmt('BIG POSTERS — WARM (featured row, after priming)', big0, bigWarm);
await b.close();
