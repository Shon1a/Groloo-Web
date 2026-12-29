/* WHAT A TRAILER WAITED FOR, ON THE SCREEN THAT IS SLOW. Open the app with ?trailerlog=1 and the last
 * trailer's steps are written in the corner, in seconds from landing on the title. A television has no
 * console to read, and its video player does not behave like a desktop's (2026-12-29). Off otherwise. */
const ON = typeof location !== 'undefined' && /[?&]trailerlog=1/.test(location.search);
let from = 0;
let lines: string[] = [];
let box: HTMLPreElement | null = null;

export function trailerLog(step: string, restart = false): void {
  if (!ON) return;
  if (restart) { from = performance.now(); lines = []; }
  lines.push(`${((performance.now() - from) / 1000).toFixed(1)}  ${step}`);
  if (!box) {
    box = document.createElement('pre');
    box.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:99999;margin:0;padding:14px 18px;background:rgba(0,0,0,.85);color:#fff;font:22px/1.35 monospace;pointer-events:none';
    document.body.appendChild(box);
  }
  box.textContent = lines.slice(-14).join('\n');
}
