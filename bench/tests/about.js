// The About page: every equation parses in KaTeX (strict) and comes with an explanation and a list of
// its symbols (which parse too), every tab has a complete entry and no
// entry is orphaned, the numbers it quotes are the code's numbers, and nothing it promises is
// already done or decided against.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The vendored KaTeX, loaded as the browser would (it is a UMD bundle). */
function loadKatex() {
  const src = readFileSync(join(ROOT, 'vendor', 'katex', 'katex.min.js'), 'utf8');
  const m = { exports: {} };
  new Function('self', 'module', 'exports', 'define', src)({}, m, m.exports, undefined);
  return m.exports.renderToString ? m.exports : m.exports.default;
}

export async function aboutChecks(check, mark) {
  // about.js touches the DOM only when rendering; importing it needs nothing, but tabs it imports
  // reach for window in places: give them a quiet stand-in
  globalThis.window ??= {};
  globalThis.document ??= { createElement: () => ({ setAttribute() {}, append() {}, addEventListener() {}, classList: { add() {} }, style: {} }) };
  const { INFO } = await import('../../app/about.js');
  const { TABS } = await import('../../app/tabs/index.js');
  const katex = loadKatex();

  mark('about: every tab, every equation');
  for (const t of TABS) {
    const i = INFO[t.id];
    check(`${t.id}: has an About entry with what, how, equations and look-for`, !!(i && i.what && i.how && i.eqs?.length && i.look?.length), true);
  }
  for (const id of Object.keys(INFO)) check(`About entry "${id}" belongs to a tab`, TABS.some((t) => t.id === id), true);
  let n = 0, bad = 0, warned = 0, badSyms = 0;
  for (const [id, info] of Object.entries(INFO)) {
    const titles = new Set();
    for (const [title, tex, why, vars] of info.eqs) {
      n++;
      check(`${id}: equation title "${title.slice(0, 40)}" is unique in its tab`, !titles.has(title), true); titles.add(title);
      const warnings = [];
      try { katex.renderToString(tex, { displayMode: true, throwOnError: true, strict: (code, msg) => { warnings.push(`${code}: ${msg}`); return 'ignore'; } }); }
      catch (e) { bad++; check(`${id}: "${title.slice(0, 40)}" parses: ${e.message.slice(0, 80)}`, false, true); continue; }
      if (warnings.length) { warned++; check(`${id}: "${title.slice(0, 40)}" is LaTeX-clean: ${warnings[0].slice(0, 70)}`, false, true); }
      // unicode that reads fine in prose renders as odd glyphs or errors inside math
      check(`${id}: "${title.slice(0, 40)}" keeps subscripts, superscripts and minus signs in TeX, not unicode`, /[₀-ₜ²³−…×≈·]/.test(tex), false);
      // the card explains itself: a sentence or two, then every symbol with its meaning
      check(`${id}: "${title.slice(0, 40)}" says what the equation means`, typeof why === 'string' && why.length > 40 && /[.!?]$/.test(why), true);
      check(`${id}: "${title.slice(0, 40)}" lists its symbols`, Array.isArray(vars) && vars.length >= 2 && vars.every((v) => v.length === 2 && v[0] && v[1]?.length > 3), true);
      const syms = new Set();
      for (const [sym] of vars ?? []) {
        check(`${id}: "${title.slice(0, 30)}" lists ${sym.slice(0, 24)} once`, !syms.has(sym), true); syms.add(sym);
        let ok = !/[₀-ₜ²³−…×≈·]/.test(sym);
        try { katex.renderToString(sym, { throwOnError: true, strict: 'error' }); } catch { ok = false; }
        if (!ok) { badSyms++; check(`${id}: "${title.slice(0, 30)}" symbol ${sym.slice(0, 24)} parses in KaTeX strict mode`, false, true); }
      }
    }
  }
  check(`all ${n} equations parse in KaTeX strict mode`, bad + warned, 0, 0);
  check('every symbol in the variable lists parses in KaTeX strict mode', badSyms, 0, 0);
  check('the About page has a full set of equations', n >= 4, true);

  mark('about: says what the code does');
  const text = JSON.stringify(INFO);
  const NO = await import('../../core/noise.js'), SY = await import('../../core/systems.js');
  check('Budget: the kT\u2080 figure it quotes is the core\u2019s', text.includes(`kT\u2080 = ${NO.K_DBM_HZ} dBm/Hz`), true);
  check('Budget: the mode count it quotes is the table\u2019s', text.includes(`${Object.keys(SY.MODES).length} modes are tabulated`), true);

  mark('about: nothing stale');
  const src = readFileSync(join(ROOT, 'app', 'about.js'), 'utf8');
  check('no leftover text from the lab this one was forked from', /rectifier|op-amp|oscillator|Colpitts/i.test(src), false);
  check('the intro names the link budget', /link budget/i.test(src.slice(src.indexOf('renderAbout'))), true);
  check('the page links to the repository and credits KaTeX', /REPO/.test(src) && /KaTeX/.test(src), true);
  check('every general section has an id for the contents list', /id: 'conventions'/.test(src) && /id: 'models'/.test(src) && /id: 'checks'/.test(src) && /id: 'simplifications'/.test(src), true);
}
