// Browser smoke test: serve the repo, open every tab, drag every slider to both ends, click
// every button, round-trip the URL, check accessible names and a narrow layout, and fail on
// any page error, console error or NaN in a readout.
// Run locally:  npm install --no-save playwright && npx playwright install chromium && node bench/smoke.mjs
// (or point CHROME_PATH at an installed Chrome)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/plain' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  try {
    const file = path === '/' ? 'index.html' : path;
    const data = await readFile(join(ROOT, file));
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const { chromium } = await import('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
const fail = (msg) => { errors.push(msg); console.log(`FAIL ${msg}`); };

await page.goto(base, { waitUntil: 'networkidle' });
const tabs = await page.$$eval('#tabs .tab', (els) => els.map((e) => e.dataset.id));
const settle = () => page.waitForTimeout(120);
const readoutsOk = async (where) => {
  const txt = await page.textContent('#readouts');
  if (/NaN|undefined|Infinity(?! dB)/.test(txt)) fail(`${where}: bad readout: ${txt.replace(/\s+/g, ' ').slice(0, 200)}`);
};

for (const id of tabs) {
  await page.goto(`${base}?tab=${id}`, { waitUntil: 'networkidle' });
  if (id === 'about') { console.log('ok  about'); continue; }
  // a tab with modes (spread: DSSS / LoRa) hides the other mode's controls: sweep once per mode
  const hasHidden = await page.$$eval('#controls *', (els) => els.some((e) => e.hidden));
  const modes = hasHidden ? await page.$$eval('#controls .seg', (g) => g.length ? [...g[0].querySelectorAll('.seg-btn')].map((_, i) => i) : [null]) : [null];
  let nSliders = 0, nToggles = 0;
  for (const mode of modes) {
  if (mode !== null) { await (await page.$$('#controls .seg'))[0].$$('.seg-btn').then((bs) => bs[mode].click()); await settle(); }
  const ranges = await page.$$('#controls input[type=range]');
  for (const r of ranges) {
    if (await r.isDisabled() || !(await r.isVisible())) continue;
    for (const end of ['min', 'max']) {
      await r.evaluate((el, end) => { el.value = el[end]; el.dispatchEvent(new Event('input', { bubbles: true })); }, end);
      await settle();
      await readoutsOk(`${id} slider ${end}`);
    }
  }
  const groups = await page.$$('#controls .seg');
  const segs = [];
  for (const g of mode === null ? groups : groups.slice(1)) segs.push(...await g.$$('.seg-btn'));
  nSliders += ranges.length; nToggles += segs.length;
  for (const b of segs) { if (!(await b.isVisible())) continue; await b.click(); await settle(); await readoutsOk(`${id} segment`); }
  // re-query by index after every change: a select can rebuild the whole panel (the Budget
  // tab's System preset does), which leaves any handle taken before it detached
  const nSelects = (await page.$$('#controls select')).length;
  for (let si = 0; si < nSelects; si++) {
    const first = (await page.$$('#controls select'))[si];
    if (!first || !(await first.isVisible())) continue;
    for (const v of await first.$$eval('option', (os) => os.map((o) => o.value))) {
      const s = (await page.$$('#controls select'))[si];
      await s.selectOption(v); await settle(); await readoutsOk(`${id} select ${v}`);
    }
  }
  for (const c of await page.$$('#controls input[type=checkbox]')) { if (await c.isVisible()) { await c.click(); await settle(); } }
  for (const b of await page.$$('#controls button.btn')) { if (!(await b.isVisible())) continue; await b.click(); await page.waitForTimeout(400); await readoutsOk(`${id} button`); }
  }
  for (const b of await page.$$('#listen .btn-listen')) { await b.click(); await page.waitForTimeout(150); }
  // every control has an accessible name
  const unnamed = await page.$$eval('#controls input, #controls select, #controls button, #stage input', (els) => els.filter((e) => {
    if (e.getAttribute('aria-label') || e.textContent.trim()) return false;
    if (e.id && document.querySelector(`label[for="${e.id}"]`)) return false;
    return !e.closest('label');
  }).map((e) => e.outerHTML.slice(0, 80)));
  if (unnamed.length) fail(`${id}: controls without a name: ${unnamed.join(' | ')}`);
  // URL round trip: the share link must reproduce the state
  const u1 = await page.evaluate(() => window.lab.syncUrl());
  await page.goto(u1, { waitUntil: 'networkidle' });
  const u2 = await page.evaluate(() => window.lab.syncUrl());
  if (u1 !== u2) fail(`${id}: URL round trip changed\n  ${u1}\n  ${u2}`);
  console.log(`ok  ${id} (${nSliders} sliders, ${nToggles} toggles${modes.length > 1 ? `, ${modes.length} modes` : ''})`);
}

// ---- Budget presets: choosing a system must move every control to that system's values.
// Before this check existed the preset changed the numbers but left the sliders and the Mode
// menu showing the previous system, and the sweep above (which only reads the readouts) passed.
{
  const { SYSTEMS, MODES } = await import('../core/systems.js');
  await page.goto(`${base}?tab=budget`, { waitUntil: 'networkidle' });
  for (const sys of SYSTEMS) {
    await page.selectOption('#controls select >> nth=0', sys.id); await settle();
    const shown = await page.evaluate(() => {
      const out = {};
      for (const c of document.querySelectorAll('#controls .ctl')) {
        const name = c.querySelector('label, .ctl-label')?.textContent;
        const sel = c.querySelector('select');
        out[name] = sel ? sel.value : c.querySelector('input[type=range]')?.value;
      }
      return out;
    });
    const want = { System: sys.id, Mode: sys.mode, 'Transmitter power': sys.power, 'Antenna gain, transmitter': sys.gTx, 'Antenna gain, receiver': sys.gRx, 'Receiver noise figure': sys.nf };
    for (const [k, v] of Object.entries(want)) {
      const got = shown[k];
      if (typeof v === 'number' ? Math.abs(+got - v) > 1e-9 : got !== v) fail(`budget preset ${sys.id}: ${k} shows ${got}, preset says ${v}`);
    }
    if (Math.abs(+shown.Frequency - Math.log10(sys.f)) > 0.006) fail(`budget preset ${sys.id}: frequency slider at ${shown.Frequency}`);
    if (Math.abs(+shown.Distance - Math.log10(sys.d)) > 0.006) fail(`budget preset ${sys.id}: distance slider at ${shown.Distance}`);
    const mode = await page.textContent('.signal-props');
    if (!mode.includes(MODES[sys.mode].note)) fail(`budget preset ${sys.id}: Signal card still shows another mode`);
  }
  console.log('ok  Budget presets drive every control');
}

// ---- exports: both buttons download a file whose name carries the semester tag
{
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 900 } });
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => fail(`exports pageerror: ${e.message}`));
  for (const id of tabs.filter((t) => t !== 'about')) {
    await p2.goto(`${base}?tab=${id}`, { waitUntil: 'networkidle' });
    for (const [btn, ext] of [['#export-csv', 'csv'], ['#export-png', 'png']]) {
      const [dl] = await Promise.all([p2.waitForEvent('download', { timeout: 10000 }), p2.click(btn)]);
      const name = dl.suggestedFilename();
      if (!new RegExp(`^${id}-(traces|plots)\\.[a-z]+-\\d{4}\\.${ext}$`).test(name)) fail(`${id}: download named ${name}`);
      const path = await dl.path();
      const { readFile: rf } = await import('node:fs/promises');
      const buf = await rf(path);
      if (ext === 'csv') {
        const text = buf.toString('utf8');
        if (/NaN|undefined|Infinity/.test(text)) fail(`${id}: CSV contains NaN/undefined`);
        if (text.trim().split('\n').length < 3) fail(`${id}: CSV has almost no rows`);
      } else if (buf.length < 2000 || buf[1] !== 0x50) fail(`${id}: PNG looks empty (${buf.length} bytes)`);
    }
  }
  await ctx.close();
  console.log('ok  CSV and PNG exports');
}

// ---- report link: opens the bug form with this view's share link and the build filled in
await page.goto(`${base}?tab=budget&bu_sys=wifi&bu_p=17`, { waitUntil: 'networkidle' });
await page.dispatchEvent('#report-btn', 'pointerdown');
{
  const href = new URL(await page.getAttribute('#report-btn', 'href'));
  const share = href.searchParams.get('share_link') ?? '';
  if (href.searchParams.get('template') !== 'bug_report.yml') fail('report link: wrong template');
  if (!share.includes('bu_sys=wifi') || !share.includes('bu_p=17')) fail(`report link: share link missing state: ${share}`);
  if (!href.searchParams.get('build')) fail('report link: no build tag');
  console.log('ok  report link');
}

// ---- About page links open their tab; switching tabs starts the new tab from defaults
await page.goto(`${base}?tab=about`, { waitUntil: 'networkidle' });
for (const id of tabs.filter((t) => t !== 'about')) {
  await page.goto(`${base}?tab=about`, { waitUntil: 'networkidle' });
  await page.click(`.about-page a[href="?tab=${id}"]`);
  await settle();
  const sel = await page.$eval('#tabs .tab[aria-selected=true]', (e) => e.dataset.id);
  if (sel !== id) fail(`About link for ${id} opened ${sel}`);
}
await page.goto(`${base}?tab=budget&bu_sys=wifi`, { waitUntil: 'networkidle' });
await page.click('#reset-btn'); await settle();
if (!(await page.url()).includes('bu_sys=lora')) fail('Reset tab did not restore defaults');
console.log('ok  About links, tab switch, reset');

// ---- keyboard: a slider works without a mouse
await page.goto(`${base}?tab=budget`, { waitUntil: 'networkidle' });
const sl = await page.$('#controls input[type=range]:not([disabled])');
const before = await sl.evaluate((e) => e.value);
await sl.focus(); await page.keyboard.press('ArrowRight'); await settle();
if ((await sl.evaluate((e) => e.value)) === before) fail('keyboard: ArrowRight did not move the slider');
console.log('ok  keyboard');

// ---- assignment links: the instructor's link starts students at that view, shows the note,
// survives hostile input, and "Back to the starting point" restores it
{
  await page.goto(`${base}?tab=budget&bu_sys=wifi&bu_gt=9`, { waitUntil: 'networkidle' });
  await page.click('#assign-box summary');
  await page.fill('#assign-note-input', 'Close this link with 10 dB of margin.');
  await page.check('#assign-lock');
  await page.click('#assign-copy'); await settle();
  const link = await page.inputValue('#assign-url');
  const q = new URL(link).searchParams;
  if (q.get('start') !== '1' || q.get('lock') !== '1' || q.get('bu_sys') !== 'wifi' || !q.get('note')?.startsWith('Close this link')) fail(`assignment link incomplete: ${link}`);
  await page.goto(link, { waitUntil: 'networkidle' });
  if (await page.isHidden('#assign-banner')) fail('assignment banner not shown');
  if ((await page.textContent('#assign-note')) !== 'Close this link with 10 dB of margin.') fail('assignment note text wrong');
  if (await page.isVisible('#controls')) fail('locked assignment still shows the controls');
  if (await page.isVisible('#tabs')) fail('locked assignment still shows the tab bar');
  await page.click('#assign-open'); await settle();
  if (!(await page.isVisible('#controls'))) fail('"Open full controls" did not show the controls');
  await page.selectOption('#controls select', 'lora'); await settle();
  await page.click('#assign-restart'); await settle();
  if (!(await page.url()).includes('bu_sys=wifi')) fail('"Back to the starting point" did not restore the Wi-Fi preset');

  // hostile links: HTML in the note, bidi tricks, junk keys, out-of-range values, a bad tab
  const evil = new URLSearchParams({ tab: 'javascript:alert(1)', start: '1', note: '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>\u202Etxt.exe', bu_p: '1e9', bu_sys: 'QAM-4096', __proto__: 'x', zz: '<b>x</b>' });
  await page.goto(`${base}?${evil}`, { waitUntil: 'networkidle' });
  const pwned = await page.evaluate(() => window.__pwned);
  const injected = await page.$$eval('#assign-banner img, #assign-banner script', (e) => e.length);
  const noteText = await page.textContent('#assign-note');
  if (pwned !== undefined || injected) fail('assignment note injected markup');
  if (!noteText.includes('<img') || /[\u202A-\u202E]/.test(noteText)) fail(`note not shown as clean plain text: ${noteText}`);
  const sel = await page.$eval('#tabs .tab[aria-selected=true]', (e) => e.dataset.id);
  if (sel !== tabs[0]) fail(`bad tab parameter not ignored (${sel}, expected the first tab ${tabs[0]})`);
  // out-of-range and unknown values on a real tab: clamped to the slider, replaced by the default, or dropped
  const evil2 = new URLSearchParams({ tab: 'budget', bu_p: '1e9', bu_sys: 'QAM-4096', bu_f: '-50', zz: '<b>x</b>' });
  await page.goto(`${base}?${evil2}`, { waitUntil: 'networkidle' });
  const u = new URL(page.url()).searchParams;
  if (u.get('bu_p') !== '90' || u.get('bu_sys') !== 'lora' || u.get('bu_f') !== '5' || u.has('zz')) fail(`hostile values not clamped/dropped: ${page.url()}`);
  console.log('ok  assignment links (incl. hostile input)');
}

// ---- dark mode: toggles, repaints the plots, and is remembered
{
  await page.goto(`${base}?tab=budget`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.removeItem('rf-propagation-lab.theme'));
  await page.goto(`${base}?tab=budget`, { waitUntil: 'networkidle' });
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.click('#theme-btn'); await page.waitForTimeout(200);
  const after = await page.evaluate(() => document.documentElement.dataset.theme);
  if (before === after) fail('theme button did not switch the theme');
  const px = await page.$eval('#stage canvas', (c) => Array.from(c.getContext('2d').getImageData(4, 4, 1, 1).data.slice(0, 3)));
  const dark = px.reduce((a, b) => a + b, 0) < 200;
  if (dark !== (after === 'dark')) fail(`plot background did not follow the theme (${px})`);
  await page.reload({ waitUntil: 'networkidle' });
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== after) fail('theme not remembered after reload');
  if ((await page.evaluate(() => new URL(location.href).searchParams.has('theme')))) fail('theme leaked into the share link');
  await page.evaluate(() => localStorage.removeItem('rf-propagation-lab.theme'));
  console.log('ok  dark mode');
}

// ---- About page equations are typeset
await page.goto(`${base}?tab=about`, { waitUntil: 'networkidle' });
{
  const typeset = await page.$$eval('.about-page .katex-display', (e) => e.length);
  const fallback = await page.$$eval('.about-page .eq-fallback', (e) => e.length);
  const expected = await page.evaluate(async () => { const { INFO } = await import('./app/about.js'); return Object.values(INFO).reduce((a, i) => a + i.eqs.length, 0); });
  if (typeset !== expected || fallback) fail(`About equations: ${typeset} typeset of ${expected}, ${fallback} fell back to text`);
  const errs = await page.$$eval('.about-page .katex-error', (e) => e.length);
  if (errs) fail(`About equations: ${errs} rendered as a KaTeX error`);
  console.log(`ok  About equations (${typeset} typeset)`);
  // the contents list: every link lands on a heading, and the page has no horizontal scroll
  const dead = await page.$$eval('.about-nav a[href^="#"]', (as) => as.filter((a) => !document.getElementById(a.getAttribute('href').slice(1))).map((a) => a.textContent));
  if (dead.length) fail(`About contents: links with no target: ${dead.join(', ')}`);
  // The page scrolls inside .stage above the three-column breakpoint and inside the window
  // below it, so assert what actually matters: after following a contents link, the heading it
  // names is on screen. Checking window.scrollY instead used to pass for the wrong reason.
  for (const target of ['about-simplifications', 'about-budget']) {
    await page.goto(`${base}?tab=about`, { waitUntil: 'networkidle' });
    await page.click(`.about-nav a[href="#${target}"]`);
    await page.waitForTimeout(250);
    const seen = await page.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.top >= -4 && r.top < window.innerHeight - 40;
    }, target);
    if (seen === null) fail(`About contents: #${target} does not exist`);
    if (seen === false) fail(`About contents: following #${target} did not bring its heading on screen`);
  }
  console.log('ok  About contents links');
}

// ---- the Signal card and listening
await page.goto(`${base}?tab=budget&bu_m=ssb`, { waitUntil: 'networkidle' });
if ((await page.$$('#stage .signal-canvas')).length !== 3) fail('Signal card does not draw its three traces');
if (!(await page.textContent('#listen')).includes('tuned 70 Hz off')) fail('SSB does not offer the mistuned clip');
await page.goto(`${base}?tab=budget&bu_m=ofdm`, { waitUntil: 'networkidle' });
if ((await page.$$('#stage .signal-canvas')).length !== 3) fail('Signal card lost its traces on OFDM');
console.log('ok  Signal card, listening');

// ---- the simple/full convention, where a tab declares two models
{
  let withModels = 0;
  for (const id of tabs) {
    await page.goto(`${base}?tab=${id}`, { waitUntil: 'networkidle' });
    const hasModels = await page.evaluate(() => Boolean(window.lab.tab?.models));
    const ctl = await page.$$('#controls .ctl-model');
    if (hasModels !== (ctl.length === 1)) fail(`${id}: model control shown for a tab that ${hasModels ? 'does' : 'does not'} declare models`);
    if (!hasModels) continue;
    withModels++;
    // the error readout, in the same place on every tab that has one, and actually non-zero
    const row = await page.$$('#readouts tr.model-row');
    if (row.length !== 1) fail(`${id}: a tab with two models has no model-error readout`);
    const err = await page.textContent('#readouts tr.model-row td:last-child');
    if (!/[1-9]/.test(err)) fail(`${id}: the model error reads ${err} at the defaults, so the control demonstrates nothing`);
    // full is the default, and the choice survives the URL
    if ((await page.url()).includes('_mdl=s')) fail(`${id}: the simple model is the default; it should never be`);
    const before = await page.textContent('#readouts');
    await page.click('#controls .ctl-model .seg-btn[data-value=s]'); await settle();
    if (!(await page.url()).includes('_mdl=s')) fail(`${id}: the model choice did not reach the URL`);
    if ((await page.textContent('#readouts')) === before) fail(`${id}: switching model changed none of the readings`);
    // and comes back from it
    await page.goto(`${base}?tab=${id}&${await page.evaluate(() => window.lab.tab.prefix)}_mdl=s`, { waitUntil: 'networkidle' });
    if (!(await page.$('#controls .ctl-model .seg-btn[data-value=s][aria-pressed=true]'))) fail(`${id}: a shared simple-model link did not come back selected`);
  }
  console.log(`ok  model convention (${withModels} of ${tabs.length} tabs), top bar`);
}

// nothing wider than the viewport, at a desk or on a phone. A readout value long enough to
// push the panel out is the usual cause, and it is invisible until someone looks.
for (const [w, h, what] of [[1400, 900, 'a 1400px window'], [390, 844, 'a 390px screen']]) {
  await page.setViewportSize({ width: w, height: h });
  for (const id of tabs) {
    await page.goto(`${base}?tab=${id}`, { waitUntil: 'networkidle' });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 2) fail(`${id}: ${over}px wider than ${what}`);
    const spill = await page.evaluate(() => {
      const p = document.querySelector('#readouts');
      return p ? Math.round(p.scrollWidth - p.clientWidth) : 0;
    });
    if (spill > 2) fail(`${id}: the readouts panel overflows by ${spill}px at ${w}px`);
  }
}
console.log('ok  layout at 1400px and 390px');

// Above the three-column breakpoint the workspace is an application shell: the document itself
// must not scroll, and scrolling the plots must not move the controls. Before this was true,
// reaching a lower slider dragged the plots off the screen with it.
await page.setViewportSize({ width: 1440, height: 900 });
for (const id of tabs) {
  await page.goto(`${base}?tab=${id}`, { waitUntil: 'networkidle' });
  const q = await page.evaluate(() => {
    const panel = document.querySelector('.panel-left');
    const stage = document.querySelector('.stage');
    const page$ = document.documentElement.scrollHeight - window.innerHeight;
    if (!panel || !stage) return { page$, moved: 0, stageScrolled: 0, skip: true };
    const before = panel.getBoundingClientRect().top;
    stage.scrollTop = stage.scrollHeight;
    const scrolled = stage.scrollTop;
    const moved = Math.abs(panel.getBoundingClientRect().top - before);
    stage.scrollTop = 0;
    return { page$, moved, stageScrolled: scrolled, skip: false };
  });
  if (q.page$ > 2) fail(`${id}: the document scrolls ${q.page$}px at 1440x900; the workspace should be a fixed-height shell there`);
  if (!q.skip && q.moved > 1) fail(`${id}: scrolling the plots moved the controls by ${q.moved}px`);
}
// and below the breakpoint the document must scroll normally, or the content is unreachable
await page.setViewportSize({ width: 1100, height: 800 });
await page.goto(`${base}?tab=budget`, { waitUntil: 'networkidle' });
{
  const over = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  if (over <= 0) fail('at 1100px the reflowed layout should scroll the document, not clip it');
  const clipped = await page.evaluate(() => getComputedStyle(document.body).overflowY);
  if (clipped === 'hidden') fail('at 1100px the body is still clipped, so the readouts below the plots cannot be reached');
}
console.log('ok  application shell above 1200px, document flow below');

await browser.close();
server.close();
if (errors.length) { console.log(`\n${errors.length} problem(s):\n${errors.join('\n')}`); process.exit(1); }
console.log('\nsmoke test passed');
