/* Capture the COMPOSITOR LAYER TREE during in-page nav on a Prime-like page — the real cost on a weak
 * TV GPU (layer count x area x overdraw), which CPU-throttle measurement hides. Reports every layer that
 * draws content: size, why it was promoted (compositingReasons), and its DOM element.
 * Usage: node .layers.mjs --base=http://localhost:4173 --route=/tv [--down=2] [--right=0] */
import { chromium } from 'playwright-core';
const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const BASE = arg('base', 'http://localhost:4173');
const ROUTE = arg('route', '/tv');
const DOWN = Number(arg('down', '2'));
const RIGHT = Number(arg('right', '0'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--disable-features=CalculateNativeWinOcclusion'] });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.addInitScript(() => { window.__GROLOO_PERF__ = true; });
const cdp = await ctx.newCDPSession(p);
await cdp.send('DOM.enable');
await p.goto(`${BASE}/?perf=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('.tv-nav-item').length > 0, { timeout: 45000 }).catch(() => {});
await sleep(1200);
await p.evaluate((r) => { location.hash = '#' + r; }, ROUTE);
await p.waitForFunction(() => document.querySelector('.pv.is-shown'), { timeout: 12000 }).catch(() => {});
await sleep(2500);
// Land on the page, move down/right into a mid-list state (dims + backdrop active).
const key = (k) => p.evaluate((kk) => {
  const el = document.querySelector('.pv');
  el?.focus();
  el?.dispatchEvent(new KeyboardEvent('keydown', { key: kk, bubbles: true }));
}, k);
await key('ArrowDown'); await sleep(260); // step onto the page from the bar
for (let i = 0; i < DOWN; i++) { await key('ArrowDown'); await sleep(420); }
for (let i = 0; i < RIGHT; i++) { await key('ArrowRight'); await sleep(200); }
await sleep(500);

const layers = await new Promise(async (resolve) => {
  let done = false;
  cdp.on('LayerTree.layerTreeDidChange', (e) => { if (!done && e.layers) { done = true; resolve(e.layers); } });
  await cdp.send('LayerTree.enable');
  setTimeout(() => { if (!done) resolve([]); }, 4000);
});
// Enrich: compositing reasons + DOM element for each content layer.
const describe = async (l) => {
  let reasons = [];
  try { reasons = (await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })).compositingReasons || []; } catch {}
  let el = '?';
  if (l.backendNodeId) {
    try {
      const { node } = await cdp.send('DOM.describeNode', { backendNodeId: l.backendNodeId });
      const cls = (node.attributes || []).reduce((a, v, i, arr) => (arr[i - 1] === 'class' ? v : a), '');
      el = `${node.localName}${cls ? '.' + cls.split(/\s+/).slice(0, 3).join('.') : ''}`;
    } catch {}
  }
  return { w: l.width | 0, h: l.height | 0, area: (l.width * l.height) / 1e6, draws: !!l.drawsContent, paints: l.paintCount | 0, reasons, el };
};
const content = [];
for (const l of layers) { const d = await describe(l); if (d.draws && d.area > 0.001) content.push(d); }

// HONEST per-frame fill-rate: visible on-screen area (getBoundingClientRect clipped to viewport) summed per
// composited selector. Accounts for transforms + actual position; this is what the GPU fills each frame.
const overdraw = await p.evaluate(() => {
  const VW = 1920, VH = 1080;
  const SELS = ['.pv-strip', '.pv-row-title', '.pv-dim', '.pv-card', '.pv-card-fade', '.pv-face-art',
    '.pv-face-info', '.pv-row-art', '.pv-art-fade', '.pv-tag', '.pv-ring:not(.is-off)', '.pv-tile-art',
    'main.tv-glide', '.pv-trailer-slot'];
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, VW) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, VH) - Math.max(r.top, 0));
    return (w * h) / 1e6;
  };
  const out = {};
  let total = 0;
  for (const s of SELS) {
    let sum = 0, n = 0;
    for (const el of document.querySelectorAll(s)) {
      const cs = getComputedStyle(el);
      if (cs.opacity === '0' || cs.visibility === 'hidden' || cs.display === 'none') continue;
      const a = vis(el); if (a > 0) { sum += a; n++; }
    }
    if (sum > 0.01) { out[s] = { mpx: +sum.toFixed(2), n }; total += sum; }
  }
  return { out, total: +total.toFixed(1) };
});
await b.close();

content.sort((a, bb) => bb.area - a.area);
const totalArea = content.reduce((s, l) => s + l.area, 0);
console.log(`\n  LAYER TREE — ${BASE}${ROUTE}  down=${DOWN} right=${RIGHT}  (full GPU, no CPU throttle)\n`);
console.log(`  content layers = ${content.length}    total composited area = ${totalArea.toFixed(1)} Mpx   (viewport = 2.07 Mpx; ${(totalArea / 2.07).toFixed(1)}x overdraw-ish)\n`);
console.log('  area(Mpx)  w x h        paints  element                         why-promoted');
for (const l of content.slice(0, 22)) {
  console.log(`   ${l.area.toFixed(2).padStart(7)}  ${String(l.w).padStart(4)}x${String(l.h).padStart(4).padEnd(5)}  ${String(l.paints).padStart(4)}   ${l.el.slice(0, 30).padEnd(30)}  ${l.reasons.join(',').slice(0, 44)}`);
}
console.log(`\n  VISIBLE OVERDRAW (on-screen area the GPU fills per frame) = ${overdraw.total} Mpx  (${(overdraw.total / 2.07).toFixed(1)}x the 2.07 Mpx screen)`);
const ov = Object.entries(overdraw.out).sort((a, bb) => bb[1].mpx - a[1].mpx);
for (const [s, v] of ov) console.log(`   ${String(v.mpx).padStart(6)} Mpx  x${String(v.n).padStart(3)}   ${s}`);
