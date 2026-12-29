/* Measure where the REAL content lands at reveal (focus row 0, col 0, no key press) so the loading
 * SKELETON grey boxes can be placed to match. Viewport 1920x1080, dSF 1 => getBoundingClientRect is
 * directly in the 1920-space the SKELETON array uses (p = innerWidth/1920 = 1).
 * Usage: node .skel-measure.mjs --base=http://localhost:4173 --route=/movies */
import { chromium } from 'playwright-core';
const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const BASE = arg('base', 'http://localhost:4173');
const ROUTE = arg('route', '/movies');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-features=CalculateNativeWinOcclusion'] });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.addInitScript(() => { window.__GROLOO_PERF__ = true; });
await p.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).catch(() => {});
await sleep(1200);
await p.evaluate((r) => { location.hash = '#' + r; }, ROUTE);
await p.waitForFunction(() => document.querySelector('.pv.is-shown'), { timeout: 15000 }).catch(() => {});
await sleep(2200); // let the reveal settle; do NOT press any key — this is the landed first screen

const data = await p.evaluate(() => {
  const round = (v) => Math.round(v);
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height) }; };
  const op = (el) => +getComputedStyle(el).opacity;
  const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.01; };
  const cls = (el) => (el.className || '').toString().split(/\s+/).filter(Boolean).slice(0, 4).join('.');

  // Info panel pieces (title / logo / facts / synopsis / buttons) — the focused item's detail at top-left.
  const panel = [];
  for (const sel of ['.pv-face-info', '.pv-panel', '.pv-info']) {
    for (const el of document.querySelectorAll(sel)) {
      if (!vis(el)) continue;
      panel.push({ sel, cls: cls(el), ...rect(el), op: +op(el).toFixed(2), txt: (el.textContent || '').trim().slice(0, 30) });
      for (const c of el.children) if (vis(c)) panel.push({ sel: sel + ' >', cls: cls(c), ...rect(c), op: +op(c).toFixed(2), txt: (c.textContent || '').trim().slice(0, 30) });
    }
  }
  // Featured card
  const card = [];
  for (const el of document.querySelectorAll('.pv-card')) if (vis(el)) card.push({ cls: cls(el), ...rect(el), op: +op(el).toFixed(2) });

  // Rows: container, title, first tile of the strip
  const rows = [];
  document.querySelectorAll('.pv-row').forEach((row, i) => {
    const title = row.querySelector('.pv-row-title');
    const strip = row.querySelector('.pv-strip');
    const tiles = strip ? [...strip.querySelectorAll('.pv-tile')].slice(0, 2) : [];
    rows.push({
      i, feat: row.classList.contains('pv-feat'),
      cls: cls(row), row: rect(row), rowOp: +op(row).toFixed(2),
      title: title ? { ...rect(title), op: +op(title).toFixed(2), txt: (title.textContent || '').trim().slice(0, 24) } : null,
      strip: strip ? { ...rect(strip), op: +op(strip).toFixed(2) } : null,
      tiles: tiles.map((t) => ({ cls: cls(t), ...rect(t), poster: t.classList.contains('is-poster') })),
    });
  });
  const pv = document.querySelector('.pv');
  return { p: +(window.innerWidth / 1920).toFixed(3), pvClass: pv ? pv.className : '', panel, card, rows };
});
await b.close();

console.log(`\n  REAL LANDED GEOMETRY — ${BASE}${ROUTE}   p=${data.p}   (.pv = "${data.pvClass}")\n`);
console.log('  --- INFO PANEL (focused item detail, top-left) ---');
for (const e of data.panel) console.log(`   ${String(e.x).padStart(4)},${String(e.y).padStart(4)}  ${String(e.w).padStart(4)}x${String(e.h).padStart(4)}  op=${String(e.op).padEnd(4)} ${e.cls.padEnd(22)} ${e.txt ? '“' + e.txt + '”' : ''}`);
console.log('\n  --- FEATURED CARD ---');
for (const e of data.card) console.log(`   ${String(e.x).padStart(4)},${String(e.y).padStart(4)}  ${String(e.w).padStart(4)}x${String(e.h).padStart(4)}  op=${e.op}  ${e.cls}`);
console.log('\n  --- ROWS (container / title / first tiles) ---');
for (const r of data.rows) {
  console.log(`  row ${r.i}${r.feat ? ' [FEAT]' : ''}  container ${String(r.row.x).padStart(4)},${String(r.row.y).padStart(4)} ${r.row.w}x${r.row.h}  rowOp=${r.rowOp}  ${r.cls}`);
  if (r.title) console.log(`         title  ${String(r.title.x).padStart(4)},${String(r.title.y).padStart(4)} ${r.title.w}x${r.title.h}  op=${r.title.op}  “${r.title.txt}”`);
  for (const t of r.tiles) console.log(`         tile   ${String(t.x).padStart(4)},${String(t.y).padStart(4)} ${t.w}x${t.h}  ${t.poster ? 'POSTER' : ''} ${t.cls}`);
}
console.log('');
