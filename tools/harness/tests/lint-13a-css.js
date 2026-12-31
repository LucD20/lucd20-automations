/* Static checks (plain Node, no browser), after the first Foundry test of the 13th Age look (PLAN §33.21):
   1. Every selector in the sheet's stylesheet is scoped to the sheet, every selector in the chat cards' stylesheet
      to a 13th Age chat card, so neither can reach the other (they share class names such as .l13a-dd).
   2. No window of ours uses an action name Foundry's ApplicationV2 handles itself (close, tab, toggleControls):
      Foundry runs its own code for those and never calls ours. */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../../..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const problems = [];

function selectors(css) {
  const out = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  // Top-level rules only (no nesting in these files); @font-face / @media blocks are skipped or entered.
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const head = m[1].trim();
    if (head.startsWith("@")) continue;
    // Commas between selectors only, not those inside :is(...) or :where(...).
    for (const s of head.split(/,(?![^(]*\))/)) out.push(s.trim().replace(/^@media[^{]*/, ""));
  }
  return out;
}

const SCOPES = {
  "styles/archmage-sheet.css": s => /\.l13a-sheet\b(?!-)/.test(s) || /\.lucd20-13a-sheet\b/.test(s),
  "styles/archmage-npc-sheet.css": s => /\.l13a-sheet\.l13n\b/.test(s),
  "styles/archmage-cards.css": s => /\.lucd20-13a(?![-\w])/.test(s)
};
for (const [file, ok] of Object.entries(SCOPES)) {
  for (const s of selectors(read(file))) if (s && !ok(s)) problems.push(`${file}: unscoped selector "${s}"`);
}

const RESERVED = ["close", "tab", "toggleControls"];
function walk(dir, files = []) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, files);
    else if (/\.(m?js|hbs|html)$/.test(e.name)) files.push(p);
  }
  return files;
}
for (const file of [...walk("scripts"), ...walk("templates")]) {
  const lines = read(file).split("\n");
  lines.forEach((line, i) => {
    // Our markup (not a query for Foundry's own header buttons).
    for (const m of line.matchAll(/data-action=\\?"(\w+)\\?"/g)) {
      if (RESERVED.includes(m[1]) && !/\[data-action=/.test(line)) problems.push(`${file}:${i + 1}: data-action="${m[1]}" is handled by Foundry, not by our actions`);
    }
    const a = line.match(/^\s*(close|tab|toggleControls)\s*:\s*[\w.#]+\.#?on\w*/);
    if (a) problems.push(`${file}:${i + 1}: action "${a[1]}" in DEFAULT_OPTIONS.actions never runs (Foundry handles it)`);
  });
}

if (problems.length) {
  console.error(problems.join("\n"));
  throw new Error(`lint-13a-css: ${problems.length} problem(s)`);
}
console.log("LINT 13A CSS AND ACTIONS PASSED");
