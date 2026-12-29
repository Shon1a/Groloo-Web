import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv, type HtmlTagDescriptor, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import postcss from 'postcss'
import { execSync } from 'node:child_process'
import { introMarkup } from './src/lib/bootIntroMarkup.ts'

/* ---- THE FIRST FRAME, AND THE INTRO -------------------------------------------------------------
 *
 * BOTH BUILDS: the page is black from its very first frame. Until the stylesheet arrives a document
 * is white, and a white frame between the launcher and the app is the brightest thing a dark room
 * sees all evening (captured on the live site: one full white frame, then black).
 *
 * THE INTRO, in the markup itself, so it is on screen before a single script has run: the stacked
 * GROLOO lands, its depth pops out, its tall O's fill as the app loads, and the last one floods the
 * screen into the app (src/lib/bootIntroMarkup.ts draws it, src/lib/bootIntro.ts plays it, and
 * src/lib/bootGate.ts says when). Everything that moves in it is opacity or a transform, so it keeps
 * moving smoothly however busy the main thread is with the build it is covering. Its pink-violet is
 * the logo's own: the one colour in the app that is not a state.
 *
 *   TV       every launch. The inline timer is the backstop for a bundle that never runs at all.
 *   website  once a visit, on the home page: a reload, a deep link (a shared title, the TV-linking
 *            page) and reduced motion take it out before its first frame, and a click skips it. */
const INTRO = introMarkup()
const ONCE_A_VISIT = "(function(){var s=document.getElementById('boot-splash');try{if(sessionStorage.getItem('groloo.intro')||!/^(#\\/?)?$/.test(location.hash)||matchMedia('(prefers-reduced-motion: reduce)').matches){s.remove();return}sessionStorage.setItem('groloo.intro','1')}catch(e){}})();"
const BACKSTOP = "setTimeout(function(){var s=document.getElementById('boot-splash');if(s){s.className='out';setTimeout(function(){s.remove()},600)}},14000)"

/* ---- THE HOME ROWS ARE ASKED FOR BY THE PAGE, NOT BY THE APP (TV) -------------------------------
 *
 * The whole home screen hangs off /api/rows (lib/pageRows.ts), and the app used to ask for it from Home's first
 * render — after the bundle had downloaded, been compiled and run, and React had committed once.
 * Measured on the TV build at 50x CPU and Slow 4G: every script was in by 3.2s and the request
 * went out at 25.6s. On a television that is the same queue at a smaller scale.
 *
 * So the document asks for it while it is still being parsed, with exactly the URL, header and
 * credentials lib/api.ts would use, and `adoptEarly` (lib/api.ts) hands the app that response
 * instead of making its own request. The app only adopts it when the URL and session token match
 * what it was about to ask for itself, so if this copy of the API-base rule ever drifts from
 * resolveApiBase, the cost is one wasted request — never the wrong payload. Through the service
 * worker like any page fetch, so its NetworkFirst fallback for a sleeping backend still applies. */
function earlyRows(apiBase: string, packaged: boolean): string {
  return "(function(){try{"
    + `var b=${JSON.stringify(apiBase)};`
    + "if(!b){var m=document.querySelector('meta[name=\"api-base\"]');b=m&&m.content.trim()?m.content.trim():(/^(localhost|127\\.0\\.0\\.1|\\[::1\\])$/.test(location.hostname)?'':'https://groloo-server.onrender.com')}"
    + "b=b.replace(/\\/$/,'');"
    + "var l=localStorage.getItem('sf-lang')||'en',k=localStorage.getItem('groloo_session')||'',a=k&&JSON.parse(localStorage.getItem('groloo_user')||'null'),e=a&&a.email||'';"
    // The viewer's history as pageRows' continueRefs sends it.
    + "var h=JSON.parse(localStorage.getItem('sf:history:'+(e||'guest'))||'[]').slice(0,40).map(function(x){var i=String(x.id),r=/^(\\d+|tt\\d+)$/.test(i)?i:x.imdb&&/^tt\\d+$/.test(x.imdb)?x.imdb:'';return r?(x.type==='tv'||x.type==='series'?'tv':'movie')+'/'+r:''}).filter(Boolean);"
    + "var q=new URLSearchParams({page:'home',lang:l,logos:'1'});if(e&&h.length)q.set('history',h.slice(0,12).join(','));if(h.length)q.set('exclude',h.join(','));var u=b+'/api/rows?'+q;"
    + `var r=fetch(u,{headers:k?{Authorization:'Bearer '+k}:{},credentials:'${packaged ? 'omit' : 'include'}'});`
    + "r.catch(function(){});window.__grolooHome={url:u,auth:k,res:r}"
    + "}catch(e){}})();"
}

/* ---- THE INTRO IS PAINTED BEFORE THE APP RUNS (TV) ---------------------------------------------
 *
 * The intro is in the markup so that it is on screen before a single script has run — and it often
 * was not. A module script runs as soon as the document is parsed and the stylesheet is in, and by
 * then the bundle had usually arrived too (it is fetched alongside the sheet), so the browser went
 * straight from parsing into running the whole app and painted nothing until that finished. At 50x
 * CPU the first frame landed anywhere from 5s to 24s in; the intro was simply black until then.
 *
 * So the entry is started from the first frame instead: still fetched at once (modulepreload), but
 * run one frame later, after the intro has been painted. On a set that is one frame of delay for an
 * intro that is up from the moment the stylesheet is. A hidden document paints nothing, so it starts
 * at once; and a frame that never comes cannot strand the app — the timer starts it regardless. */
function paintFirst(html: string): string {
  return html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, (_m, src: string) =>
    `<link rel="modulepreload" crossorigin href="${src}">`
    + '<script>(function(){var d=0,go=function(){if(d)return;d=1;var s=document.createElement(\'script\');'
    + `s.type='module';s.crossOrigin='anonymous';s.src=${JSON.stringify(src)};document.head.appendChild(s)};`
    + "if(document.visibilityState==='hidden')go();else requestAnimationFrame(function(){setTimeout(go,0)});setTimeout(go,5000)})();</script>")
}

function paintFirstPlugin(): Plugin {
  return {
    name: 'groloo-paint-first',
    apply: 'build',
    // After Vite has written the entry <script> into the page.
    transformIndexHtml: { order: 'post', handler: paintFirst },
  }
}

function bootSplash(mode: string, apiBase: string, packaged: boolean): Plugin {
  return {
    name: 'groloo-boot-splash',
    transformIndexHtml() {
      const tags: HtmlTagDescriptor[] = [
        { tag: 'style', children: 'html,body{background:#000}', injectTo: 'head-prepend' },
        { tag: 'style', children: INTRO.css, injectTo: 'head' },
        { tag: 'div', attrs: { id: 'boot-splash', 'aria-hidden': 'true' }, injectTo: 'body-prepend', children: INTRO.html },
        { tag: 'script', injectTo: 'body-prepend', children: (mode === 'tv' ? '' : ONCE_A_VISIT) + BACKSTOP },
      ]
      /* At the TOP of the head: an inline script after a stylesheet <link> waits for that sheet to
       * download before it runs. (A <meta name="api-base"> placed after it is not seen; the app then
       * simply makes its own request.) */
      if (mode === 'tv') tags.push({ tag: 'script', injectTo: 'head-prepend', children: earlyRows(apiBase, packaged) })
      return tags
    },
  }
}

/* ---- THE TV STYLESHEET DIET ------------------------------------------------------------------
 *
 * WHAT THIS IS FOR. The TV build loads the whole desktop stylesheet (app.css, 136 KB compiled) and
 * then a TV sheet on top of it (74 KB) that spends much of its length overriding what the first one
 * just said. A large part of app.css cannot match on a television at all, and the engine still has
 * to parse it, build the rules and keep them in the cascade.
 *
 * DONE AS A BUILD TRANSFORM RATHER THAN BY EDITING THE STYLESHEETS, and that is the whole design:
 *   · THE DESKTOP BUILD IS BYTE-IDENTICAL. The plugin is only in the plugin list for `--mode tv`,
 *     so nothing about the website can change — which matters because there is no visual regression
 *     suite to prove otherwise, the same reason Lightning CSS is TV-only below.
 *   · NOTHING IS DELETED FROM SOURCE, so a rule that turns out to be needed comes back by changing
 *     one predicate here rather than by recovering it from git.
 *
 * WHAT IT REMOVES, and why each is safe:
 *   · `:hover` SELECTORS, from app.css only. A D-pad has no pointer, and TvSpotlight's header states
 *     the position outright — "NOTHING RESPONDS TO HOVER, deliberately... The remote — focus — is
 *     the only thing that drives this component." Only the hover selector is dropped from a list, so
 *     `a:hover, a:focus { }` keeps its focus half; the rule goes only when nothing is left.
 *   · MOBILE-ONLY MEDIA BLOCKS. A television reports 1920 CSS px wide, so a block gated on
 *     `max-width: 1024px` or narrower can never apply. Anything carrying a `min-width` is left
 *     alone, because a range query can still match.
 *
 * WHAT IT DELIBERATELY DOES NOT TOUCH: tv.css (every rule there was written FOR this screen),
 * `@media (hover: hover)` (an LG Magic Remote really does present a pointer), and keyframes (walked
 * by `walkRules` but their selectors are percentages, so the hover filter never matches them).
 *
 * HONEST ABOUT THE SIZE OF THE WIN: this is a startup-parse and memory saving, not a smoothness fix.
 * Stylesheet bulk was A/B'd on this hardware before and came back null for per-press cost — see the
 * dist-tv-BASE / -ALL / -NOFAST builds. It is included because it is free and measurable, not
 * because it is expected to move a frame time. */
const MOBILE_MAX_PX = 1024;

function tvCssDiet(): Plugin {
  let removedRules = 0;
  let removedMedia = 0;
  return {
    name: 'groloo-tv-css-diet',
    /* `pre`, so this sees the raw stylesheet before Vite's own CSS pipeline (and, in TV mode,
       Lightning CSS) gets it. */
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      /* app.css ONLY. tv.css is the sheet written for this screen; running a diet over it would be
         removing the thing being kept. */
      if (!id.includes('app.css')) return null;
      const root = postcss.parse(code, { from: id });
      root.walkAtRules('media', (at) => {
        const p = at.params;
        if (/min-width/i.test(p)) return;
        const m = p.match(/max-width:\s*(\d+)px/i);
        if (m && Number(m[1]) <= MOBILE_MAX_PX) { removedMedia++; at.remove(); }
      });
      root.walkRules((rule) => {
        if (!rule.selector.includes(':hover')) return;
        const kept = rule.selectors.filter((s) => !s.includes(':hover'));
        if (!kept.length) { removedRules++; rule.remove(); return; }
        rule.selectors = kept;
      });
      this.info?.(`tv css diet: dropped ${removedRules} hover-only rules, ${removedMedia} mobile media blocks`);
      return { code: root.toString(), map: null };
    },
  };
}

/* The urlPattern regexes below are written inline ON PURPOSE. workbox's generateSW mode
 * stringifies each urlPattern function straight into dist/sw.js, so the function body must be
 * self-contained: anything it closes over from this module — a `const PATTERN = /…/` up here —
 * is NOT emitted, and the pattern throws ReferenceError inside the worker. Workbox catches
 * that, the route silently never matches, and the response is never cached. It builds, it
 * typechecks, and it does nothing. Verify with: grep -c 'const.*API' dist/sw.js
 *
 * The two route groups mirror ADMIN_CURATED_GET and PUBLIC_CATALOG_GET in
 * Groloo-server/server/server.js — keep them in step. ONLY routes matched below may be
 * cached. Everything else — /api/auth/*, /api/addons, /api/addon-state, /api/library-state,
 * /api/config — is per-user and must always hit the network: a cached /api/auth/me would hand
 * one person's session to the next user of a shared device. It is an allowlist, so a route
 * added to the API later stays uncached until it is listed here. */

/* THE TV BUILD — `vite build --mode tv`.
 *
 * webOS runs a web engine and nothing else, so the LG app is this same React tree loaded
 * from a URL rather than a separate program. The only thing that makes it a *TV* build is
 * the browser floor it is compiled down to, and today's default is the reason the app does
 * not start on most LG sets at all.
 *
 * THE FLOOR IS webOS 22 = CHROMIUM 87, and it is a decision rather than a guess:
 *   webOS 22 → Chromium 87      ← the floor
 *   webOS 23 → 94, 24 → 108, 25 → 120, 26 → 132
 *   webOS 6.x → 79, and 4.x → 53, which predates WebAssembly entirely
 * 6.x and below are out of scope: they buy negligible installed base and cost
 * @vitejs/plugin-legacy plus core-js, and 4.x cannot run the core under any configuration.
 *
 * Vite 8 defaults `build.target` to `baseline-widely-available`, which is chrome111. That
 * is not a performance nicety — it is a hard SyntaxError before a single line executes on
 * webOS 22, 23 AND 24, because the parser meets syntax it does not know. Black screen, no
 * error surface, nothing in a log the user can reach. `Object.hasOwn` is Chromium 93 and
 * `toSorted` is 110, both of which the default happily emits.
 *
 * THE SAME FLOOR BINDS ANDROID TV, and that is deliberate. The Android app is a WebView
 * shell around this identical bundle, and Play-certified devices run a current Android
 * System WebView — roughly 60+ milestones ahead of Chromium 87. So the harder platform
 * solves the easier one for free: a bundle that satisfies webOS satisfies every Android TV
 * WebView by construction, and the reverse is not true. The cost is that the newer
 * WebView's capability goes deliberately unused on both. That is what "the two TV apps look
 * the same" actually costs, and it is the same fact as the guarantee.
 *
 * DESKTOP IS UNTOUCHED. The default build keeps Vite's modern target — there is no reason
 * to serve a browser from 2020 to a browser from this year, and lowering the web build
 * would pay the TV's cost on every visitor. Two modes, one source tree.
 */
const TV_TARGET = ['chrome87'];

// https://vite.dev/config/
/* ---- WHAT BUILD IS THIS, EXACTLY ------------------------------------------------------------
 *
 * THE PROBLEM THIS SOLVES, and it is not hypothetical. The packaged webOS app loads
 * https://tv.groloo.com, which serves whatever was last DEPLOYED. A local build is served from this
 * PC's LAN address. Both render the same app, the same rows, the same artwork — and a measurement
 * taken against the wrong one is not merely useless, it is actively misleading, because it looks
 * exactly like a change that did nothing. There is no way to tell the two apart from the screen.
 *
 * So the build stamps itself: the commit it came from, whether the tree was dirty when it was
 * built, and when. `git describe`-style identity is deliberately NOT used — a dirty tree is the
 * normal state during this work, and the flag matters more than the tag.
 *
 * Resolved at CONFIG time, not import time, so it is a literal in the bundle and costs nothing at
 * runtime. Wrapped in try/catch because a build from a tarball with no .git must still succeed. */
function buildStamp(mode: string) {
  const run = (cmd: string) => {
    try { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
    catch { return ''; }
  };
  const commit = run('git rev-parse --short HEAD') || 'nogit';
  /* `--quiet` exits non-zero when the tree differs, which `run` turns into ''. Both tracked-file
   * changes and staged ones count; untracked files deliberately do not, since new measurement
   * scripts appearing should not mark the APP as modified. */
  const dirty = run('git diff --quiet && git diff --cached --quiet && echo clean') !== 'clean';
  return {
    commit,
    dirty,
    at: new Date().toISOString().replace('T', ' ').slice(0, 19),
    mode,
  };
}

/* ---- THE PACKAGED TV APP — `node scripts/build-tv-pack.mjs` -------------------------------------
 *
 * The same `--mode tv` build, with three differences, all of them about where the bytes live:
 *
 *   · `base: './'`. A webOS package is loaded from the set's own storage, so every URL in the
 *     built index, stylesheet and chunks has to be relative to index.html rather than to an
 *     origin root. Hash routing never changes the document path, so `./build/…` and `./assets/…`
 *     resolve from any route. The web build keeps `/`; nothing about it changes.
 *   · NO SERVICE WORKER. Chromium refuses to register one from a packaged document (the origin is
 *     opaque), and the app shell it existed to cache is now the package itself. The runtime API
 *     caches it also provided (a sleeping backend served from cache) are the one thing the
 *     packaged app gives up, and that is recorded in webos/README.md rather than papered over.
 *   · `dist-tv-pack/`, so the streamed TV build and the packaged one can exist side by side.
 *
 * SWITCHED BY AN ENVIRONMENT VARIABLE, NOT A MODE. `import.meta.env.MODE === 'tv'` is the
 * compile-time constant the whole TV build hangs off — a `tv-pack` mode would flip every one of
 * those branches to the website. `VITE_TV_PACKAGED` is a `VITE_`-prefixed variable, so it is
 * also statically inlined into the bundle where the one runtime difference lives (lib/api.ts,
 * which must not ask for cookies from an origin that cannot hold them). The script sets it;
 * setting it by hand on a plain `vite build --mode tv` has the same effect. */
const packagedTv = (mode: string) => mode === 'tv' && process.env.VITE_TV_PACKAGED === '1';

export default defineConfig(({ mode }) => ({
  ...(packagedTv(mode) ? { base: './' } : {}),
  /* Injected as literals; see buildStamp above for why this exists at all. */
  define: {
    __GROLOO_BUILD__: JSON.stringify(buildStamp(mode)),
  },
  plugins: [
    react(),
    bootSplash(mode, loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE || '', packagedTv(mode)),
    /* TV ONLY, so the website's stylesheet is provably untouched. See tvCssDiet above. */
    ...(mode === 'tv' ? [tvCssDiet(), paintFirstPlugin()] : []),
    ...(packagedTv(mode) ? [] : [VitePWA({
      // A new build's service worker takes over on the next load rather than waiting for
      // every tab to close. That also means a bad deploy can be undone by shipping a good
      // one — with 'prompt', users who dismiss the toast stay stuck on the broken version.
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      workbox: {
        // The app shell. Hashed /build/* is safe to precache outright; the unhashed
        // /assets/* names are revisioned by workbox's own content hash.
        // The rail's PNGs used to be listed here too; the rail is all inline SVG components now.
        //
        // `wasm` is here for the vendored Rust core under /assets/groloo-core/<build>/. It is
        // served from our own origin, so it matches no runtime route at all and the precache is
        // the only thing keeping it available offline. `**/*.js` already swept up the glue
        // script, and that half is the dangerous one: the glue loads happily from cache, then
        // mod.default() reaches for groloo_core_bg.wasm, misses, and the whole core drops to the
        // JS fallback with coreStatus.stage === 'instantiate' — a degradation that never
        // reproduces online. Both files must appear in: grep -o 'groloo-core[^"]*' dist/sw.js.
        // Size matters here as well: workbox drops anything above its 2 MiB
        // maximumFileSizeToCacheInBytes default from the manifest with only a build-log warning,
        // and a core that grows past it would fail exactly the same silent way. Today's is 435 KB.
        globPatterns: ['**/*.{js,css,html,woff2,svg,ico,webmanifest,wasm}'],
        // Big, rarely-touched, or not needed offline — fetched normally instead.
        //
        // /assets/heart/ IS THE OLD CORE AND NO APPLICATION CODE IMPORTS IT — but it is NOT dead,
        // and deleting it breaks a gate in another repository. It is the pre-groloo-core Heart
        // build, and `Groloo-Heart/tests/differential` loads it as the OLD side of the comparison
        // (see cores.mjs `OLD_DIR`); with the folder gone that suite refuses to run at all, which
        // is how this was found — `grep -rn "assets/heart" src/` is clean and says nothing about
        // it, because the consumer is a test harness in a sibling checkout. DO NOT DELETE.
        //
        // The precache is a different question and the ignore below is still the answer to it:
        // the js/wasm globPattern above matches this folder on name alone, so without the entry
        // every first visit downloads and stores 277 KB (a 244 KB .wasm plus its glue) for a
        // module the app can never instantiate. Kept out of the precache, kept on disk.
        /* THE LAST ENTRY IS THE DOLBY DECODER, AND THE BUILD FAILS WITHOUT IT.
         * It is 32 MB — sixteen times workbox's 2 MiB per-asset limit — and unlike the
         * silent drop described above, an asset that large makes `generateSW` throw and the
         * whole `vite build` fails. Precaching it would be wrong even if it were allowed:
         * it exists for AC-3/DTS files only, most visitors never open one, and forcing 32 MB
         * onto every first visit to serve a minority is the opposite of what lazy-loading
         * it in `lib/wasmAudio.ts` is for. Excluded here, fetched on demand. */
        /* ---- WHAT A TELEVISION DOWNLOADS BEFORE IT CAN SHOW ANYTHING ----------------------------
         *
         * The precache is the app shell, and on the TV build it had quietly become the whole app:
         * 50 entries, 1,903 KiB, fetched and stored before the first screen is usable. The largest
         * single entry is the VideoPlayer chunk at 573 KB — a bundle nobody needs until they press
         * OK on a stream, downloaded on every first launch and after every update, over whatever
         * connection the set has.
         *
         * The route chunks below are all `React.lazy`, so nothing imports them at launch. Kept OUT
         * of the precache and picked up by the hashed-asset runtime rule instead: the first time one
         * is actually opened it is fetched once and cached forever, because the filename carries a
         * content hash and therefore never changes meaning.
         *
         * DELIBERATELY STILL PRECACHED: `index`, `i18n` and `queries`. All three are on the launch
         * path — the home screen cannot render without them — so excluding them would trade a
         * smaller precache for a slower first paint, which is the opposite of the point.
         *
         * WEB IS UNCHANGED. A browser fetches these over a fast connection against a warm HTTP
         * cache, and the offline story there is a nicety rather than the difference between an app
         * that starts and one that does not. */
        globIgnores: [
          '**/demo.mp4', '**/og-image.jpg', '**/hls.min.js', '**/assets/heart/**', '**/ffmpeg/**', '**/sync/**',
          ...(mode === 'tv' ? [
            '**/build/VideoPlayer-*.js',
            '**/build/Settings-*.js',
            '**/build/Addons-*.js',
            '**/build/Terms-*.js',
            '**/build/Legal-*.js',
            '**/build/Attributions-*.js',
            '**/build/DeleteAccount-*.js',
            '**/build/Link-*.js',
            '**/build/Explore-*.js',
            /* THE PERFORMANCE PROBE. It is a development tool that a normal launch never even
             * fetches (main.tsx reads the flag before importing it), and precaching it would have
             * every television download the one chunk it is guaranteed not to run. Caught by
             * reading the generated manifest rather than by reasoning about it. */
            '**/build/tvPerf-*.js',
          ] : []),
        ],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            /* THE LAZY ROUTE CHUNKS THE PRECACHE NO LONGER CARRIES (see globIgnores above).
             *
             * CacheFirst is the correct handler and the filename is why: everything under /build/
             * carries a content hash, so a given URL's bytes can never change. There is nothing to
             * revalidate — a new build produces a new name, which is a cache miss and a fresh
             * download by construction. Checking the network first would spend a round trip on a
             * television to re-confirm bytes that are immutable by definition.
             *
             * The expiry is a floor on storage, not a freshness policy: old hashes stop being
             * requested the moment a new build ships, and this sweeps them up eventually. */
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/build\/.*\.(js|css)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'groloo-lazy-chunks',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Admin-curated. Try the network first so an admin edit still appears on the next
            // load exactly as the server's `no-cache` intends — but give up after 3s and serve
            // the last good copy. That 3s is the whole trick: a sleeping free-tier backend takes
            // 30-60s to wake, so without this the home page is blank for a minute. Live server →
            // fresh data, same as today. Sleeping server → instant page from cache.
            urlPattern: ({ url }) => url.hostname.endsWith('.onrender.com') && /^\/api\/(home|hero|rows)\b/.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'groloo-api-curated',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            /* Card feeds. These carry admin-editable art — the crop a poster is cut
             * from, a cover override, a wordmark — so they get the same treatment as
             * the curated endpoints above and for the same reason: an admin edit has
             * to appear on the NEXT load, not the one after it.
             *
             * Under StaleWhileRevalidate it was the one after it, and only if the
             * browser's own copy had also expired — the server was sending these
             * max-age=600, so a corrected poster could sit unchanged for ten minutes
             * and then take a further load to appear. It reads as "the position I set
             * did not save", and it is why the server now sends these no-cache.
             *
             * This costs no first paint: the home screen is drawn from /api/home, and
             * these are the drill-down grids and the pages a row appends when someone
             * asks for more. Same 3s escape hatch — a sleeping backend serves the
             * cached copy rather than making anyone wait for it. */
            urlPattern: ({ url }) => url.hostname.endsWith('.onrender.com') && /^\/api\/(browse|catalog|search)/.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'groloo-api-cards',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Everything else public: genres, per-title meta, episode lists, skip markers. No admin
            // art rides in these, the server declares them stale-while-revalidate for 24h, so
            // mirror that: serve instantly from cache, refresh in the background. If the backend
            // is cold or down the refresh just fails and the cached copy stands.
            urlPattern: ({ url }) => url.hostname.endsWith('.onrender.com') && /^\/api\/(genres|meta\/|tv\/|introdb\/|segments)/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'groloo-api-catalog',
              expiration: { maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            /* Our own artwork. Matched on the PATH, not an origin: the art host is
             * configured on the server (ART_CDN_BASE) and arrives inside the API
             * payload, so this build has no way to name it. These three prefixes are
             * ours wherever they are served from:
             *
             *   /crop/{size}/f{focal}/…  the poster slice
             *   /img/{size}/…            the billboard, and the curated hero
             *   /logo/{size}/…           the title lettering
             *
             * CacheFirst is safe because every one of those urls is self-describing:
             * the size, and for a poster the crop, are IN the address, so a picture
             * that changes is a different url and this cache misses it by itself.
             * That is the same property the rule below relies on for TMDB.
             *
             * This rule named `/art/v\d+/` until now, which is the address the old
             * baked posters lived at and nothing serves any more — so on a revisit
             * every one of these went to the network while TMDB's own images came
             * back instantly from the cache next door. */
            // The full shape of OUR urls, not just the prefix: this rule now fetches in cors mode
            // (below), and an add-on host that happens to serve a /logo/ path without CORS
            // headers would lose its picture to a failed cors fetch.
            urlPattern: ({ url }) => /^\/(crop|img|logo)\/(w\d+|original)\/(f\d+\/)?[A-Za-z0-9]{8,64}\.webp$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'groloo-art',
              /* FETCHED IN CORS MODE, SO WHAT IS STORED IS THE PICTURE AND NOT A 13MB BILL.
               * An <img> or a CSS background asks in no-cors mode, and a no-cors response
               * is opaque: Chromium charges each one to the quota at a padded size, whatever
               * its bytes. Measured: one 116KB billboard stored opaque cost 13,156,214 bytes
               * of quota; a TMDB image stored from a cors fetch cost 69,241 for 67,817 bytes.
               * At that rate a television's quota was spent after a few dozen pictures and
               * every put after it failed — this cache had quietly stopped caching, so each
               * launch fetched the home screen's art from the network again.
               *
               * The art worker sends `Access-Control-Allow-Origin: *` for exactly this
               * (art-worker withCors), and a SW may answer a no-cors request with a cors
               * response, so the page's elements are untouched. Opaque is no longer
               * accepted: status 0 now means the cors fetch failed, and that is not a
               * picture worth keeping.
               *
               * `purgeOnQuotaError` clears THIS cache if a put still hits the quota, which is
               * also how a set that filled it with opaque entries under the old rule recovers:
               * the first failed put empties it, and the ~100KB entries that follow fit. */
              /* `cache: 'reload'` IS NOT OPTIONAL, AND ITS ABSENCE BROKE MOST TILES ON THE SET.
               * Every picture a television had already shown sits in its HTTP cache from a
               * no-cors request made BEFORE the worker sent CORS headers, stamped immutable for a
               * year. A cors fetch is answered from that entry, finds no
               * Access-Control-Allow-Origin, and fails without touching the network — measured on
               * the 65UT8100: the tile <img>, new Image() and fetch() all errored on a known URL
               * while the same URL with a fresh query string loaded. 'reload' goes to the network
               * (this rule only fetches on a miss in its own cache anyway) and overwrites the stale
               * HTTP entry with one that carries the header. */
              fetchOptions: { mode: 'cors', credentials: 'omit', cache: 'reload' },
              // ~150 tiles are live on a home screen, and each row now also holds a
              // billboard and a wordmark under this same rule — so where 600 covered
              // the posters plus the rows either side, that needs roughly doubling.
              expiration: { maxEntries: 1200, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // TMDB image paths are content hashes — the bytes behind a URL never change.
            urlPattern: ({ url }) => url.origin === 'https://image.tmdb.org',
            handler: 'CacheFirst',
            options: {
              cacheName: 'tmdb-images',
              // TMDB answers with `Access-Control-Allow-Origin: *` when the request carries an
              // Origin — cors for the same reason as groloo-art above (real bytes in the quota, not
              // padded ones), and `reload` for the same reason too: an entry cached from an old
              // no-cors request has no ACAO and would fail the cors check without a network trip.
              fetchOptions: { mode: 'cors', credentials: 'omit', cache: 'reload' },
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Translations + official add-ons only — the Heart core left this route when it was
            // vendored same-origin and is precached above instead. Both remaining consumers now
            // pin a full commit sha in the path (see src/i18n/i18n.tsx and src/stores/official.ts),
            // so every URL here is immutable: new content arrives as a new URL, never as new bytes
            // behind an old one. That makes the cached copy always correct — serve it instantly,
            // cold backend or no network — and reduces the background revalidation to a formality.
            // The expiry is not freshness control, it is housekeeping: it evicts the entries left
            // stranded by a sha bump, which nothing would otherwise ever ask for again.
            urlPattern: ({ url }) => url.origin === 'https://cdn.jsdelivr.net',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'groloo-cdn',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        name: 'GROLOO — Your Personal Media Library',
        short_name: 'GROLOO',
        description: 'Discover, organise and play your media library.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/assets/groloo-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/assets/groloo-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/assets/groloo-icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
    })]),
  ],
  resolve: {
    // Mirrors the "paths" entry in tsconfig.app.json — keep the two in step.
    alias: {
      /* ORDER IS LOAD-BEARING: Vite tries alias entries IN ORDER and takes the first match,
       * and '@' is a prefix of every path below it. With '@' first this entry never fired —
       * '@/layout/RailBar' resolved through the general rule to the real component and the
       * TV bundle was byte-identical (358.16 kB either way). Specific before general. */
      /* THE DESKTOP RAIL IS ALIASED AWAY IN THE TV BUILD, and this is the only thing that
       * actually keeps its animated glyphs out of dist-tv.
       *
       * AppShell already renders it behind `{!IS_TV && <RailBar …/>}`, and that gate does
       * remove the markup — `railbar`, `rail-item` and `rail-pill` are all absent from the TV
       * bundle without this line. What it does NOT remove is the seven glyph MODULES behind
       * it: each is a top-level `forwardRef(...)` call plus a `displayName` assignment, which
       * rollup will not treat as side-effect-free, so the module survives its last importer
       * being eliminated. Verified by grep: `ico-home-door` — a keyframe belonging to a glyph
       * that exists only on this rail — was still in dist-tv. `/*#__PURE__*​/` annotations on
       * the forwardRef calls were tried and changed nothing, hash-for-hash.
       *
       * Measured: 5.12 kB raw / ~1 kB gzip of animated icon code the TV never renders. The
       * bigger point is the runtime one — those glyphs animate on mouseenter, and a Magic
       * Remote IS a pointer, so on a TV they are a transform animation nobody asked for. See
       * TvTopNav (which now draws its two glyphs as inert SVG) and section 4 of tv.css.
       *
       * Web builds resolve the real component; only `--mode tv` gets the null stub. */
      ...(mode === 'tv'
        ? { '@/layout/RailBar': fileURLToPath(new URL('./src/layout/RailBar.tv.tsx', import.meta.url)) }
        : {}),
      /* THE TELEVISION'S STYLESHEET IS PART OF THE FIRST ONE, not a second one fetched after the app has
       * started drawing. It used to be a dynamic import, so the first frames were laid out in the
       * website's styles and then restyled when tv.css landed — captured on the live site as the nav bar
       * drawn twice (pills, then the TV's plain items) inside the first 80ms, and a whole-document style
       * recalculation in the middle of start-up. Aliased like the rail above: the TV build resolves this
       * name to tv.css, so it ships inside the render-blocking stylesheet in the same place in the cascade
       * it took before (after app.css and every component sheet); the website resolves it to an empty
       * file, so its CSS is byte-for-byte what it was. */
      '@/styles/build-sheet.css': fileURLToPath(new URL(mode === 'tv' ? './src/styles/tv.css' : './src/styles/web-sheet.css', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  /* LIGHTNING CSS, TV MODE ONLY — because `build.cssTarget` alone does nothing here.
   *
   * Measured, not assumed: with `cssTarget: ['chrome87']` and esbuild's default CSS
   * pipeline, the TV stylesheet came out byte-identical to the web one. esbuild's CSS
   * downlevelling covers syntax like nesting; it does not rewrite `color-mix()`. Lightning
   * CSS does, against a real browser-support database.
   *
   * This closes the mechanical half of the gap. It cannot close the other half: `:has()`,
   * `@container` and `dvh` have no downlevelled equivalent in any tool, because there is
   * nothing to compile them TO — they are capabilities, not syntax. Those need hand edits
   * with fallbacks, tracked as their own task.
   *
   * Web mode is left on the default pipeline deliberately. Turning Lightning CSS on for
   * both would change the bytes served to every website visitor for the benefit of a
   * platform none of them are using, and this project has no visual regression suite yet
   * to prove that change was invisible. */
  ...(mode === 'tv' ? {
    css: {
      transformer: 'lightningcss' as const,
      lightningcss: { targets: { chrome: 87 << 16 } },
    },
  } : {}),
  build: {
    // Hashed build output lands in /build/*; public/ is copied verbatim to /assets/*.
    // They must stay in separate folders: /build/* filenames carry a content hash and
    // can be cached forever, /assets/* names never change and must not be. vercel.json
    // sets one rule per folder — merging them back into /assets would freeze the rail
    // icons at whatever version shipped first.
    assetsDir: 'build',
    // See the TV BUILD note at the top of this file. Both halves are required and they
    // fail differently: `target` misses are a SyntaxError at parse (nothing runs at all),
    // `cssTarget` misses are silent — the rule is simply dropped and the layout quietly
    // renders wrong, which is the harder of the two to notice on a TV nobody is holding.
    ...(mode === 'tv' ? { target: TV_TARGET, cssTarget: TV_TARGET } : {}),
    // A separate folder so a TV build can never overwrite the web build that is about to
    // be deployed to Vercel, and so both can exist at once during a comparison.
    ...(mode === 'tv' ? { outDir: packagedTv(mode) ? 'dist-tv-pack' : 'dist-tv' } : {}),
  },
  server: {
    // Dev proxy: /api/* → the live backend, server-side, so the browser makes a
    // same-origin request and CORS never applies. Lets `npm run dev` show real
    // catalog data without running the Express server locally. In production the
    // app talks to the backend directly (see src/lib/api.ts API_BASE).
    /* THE TARGET IS SETTABLE, because the two things this proxy is for want different ones, and
     * THE DEPLOYED API IS THE DEFAULT because only one of them is the common case. Working on
     * the FRONTEND — a TV layout, say — means you want the real catalog and do not want to run a
     * backend or hold a TMDB key at all, and pointing this at the deployed API is the whole
     * reason it goes through a server-side proxy rather than being fetched directly: the
     * browser's request stays same-origin, so Render's CORS allowlist (which does not contain
     * localhost, and should not) never gets a say.
     *
     * The local Express used to be the default, and the failure was silent in the worst way:
     * with nothing listening on 8787 every catalog call 502s, and the home screen still RENDERS
     * — the Studios row is a hardcoded list, so the page comes up looking merely empty rather
     * than broken. Diagnosing that costs more than the flag it saves.
     *
     * Working ON the backend is the other case, and it is one variable away:
     *
     *   $env:API_PROXY = "http://127.0.0.1:8787"; npm run dev:tv     (PowerShell)
     *   API_PROXY=http://127.0.0.1:8787 npm run dev:tv               (bash)
     *
     * TWO THINGS TO EXPECT FROM THE DEFAULT. Render spins the instance down when it is idle, so
     * the first request after a quiet spell wakes it and can 502 once or twice before it
     * answers. And sign-in will not survive the trip — the session cookie is issued for the
     * backend's own domain — though everything the catalog serves does. */
    proxy: {
      '/api': {
        target: process.env.API_PROXY || 'https://groloo-server.onrender.com',
        changeOrigin: true,
        secure: true,
      },
      /* The LOCAL streaming server, proxied for one reason: its CORS allowlist.
       *
       * It re-serves a downloaded file as HLS with one audio rendition per track — which is
       * the only way a browser gets audio-track switching, and how the reference web client does it in the
       * same Chrome that has no `HTMLMediaElement.audioTracks`. But it answers
       * `Access-Control-Allow-Origin` only for its vendor's own origins:
       *
       *   Origin: https://web.stremio.com  ->  Access-Control-Allow-Origin: *
       *   Origin: http://localhost:5174    ->  (nothing)
       *
       * Measured against the server on this machine, v4.20.17. So the browser cannot talk to
       * it from this app directly, however local it is. Going through the dev server makes the
       * request same-origin and CORS never applies — the same trick, and the same reasoning,
       * as the /api proxy above.
       *
       * DEV ONLY, AND THAT IS A REAL LIMIT, not an oversight: in production the page is served
       * from groloo's host, which cannot reach the viewer's own 127.0.0.1. Shipping this
       * beyond dev needs a helper on the viewer's machine that sets permissive CORS itself —
       * see lib/streamingServer.ts. */
      '/streaming-server': {
        target: process.env.STREMIO_SERVER || 'http://127.0.0.1:11470',
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/streaming-server/, ''),
      },
    },
  },
  /* `vite preview` GETS THE SAME PROXY, and that is what makes a PRODUCTION build testable on the
   * television at all.
   *
   * `server.proxy` applies to the dev server only, so `vite preview` served the built app with no
   * `/api` route — every catalog call 404'd and the home screen came up with no rows. The failure
   * looks like a broken build rather than a missing proxy, which is what made it worth writing
   * down: the page renders, it is just empty.
   *
   * It matters because the dev server is NOT a place to judge performance — React's dev build is
   * roughly 5x off on this hardware, and nearly all of the error is `jsxDEV` plus StrictMode
   * double-rendering. Measuring a change means serving the real build, and serving the real build
   * on the LAN means this. Point `APP_URL` in webos/index.html at this machine's `:4173`, run
   * `npx vite preview --mode tv --host`, and the set loads the same bytes a user would. */
  preview: {
    proxy: {
      '/api': {
        target: process.env.API_PROXY || 'https://groloo-server.onrender.com',
        changeOrigin: true,
        secure: true,
      },
      '/streaming-server': {
        target: process.env.STREMIO_SERVER || 'http://127.0.0.1:11470',
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/streaming-server/, ''),
      },
    },
  },
}))
