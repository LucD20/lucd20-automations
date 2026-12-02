#!/usr/bin/env node
/**
 * Builds the public Session Chronicle website (PLAN §30.4) from the files Foundry saves in
 * Data/lucd20-chronicle/<world>.json: one page per campaign (the same viewer and styles as the
 * Foundry window) and an index listing the campaigns.
 *
 *   node tools/chronicle-site/build.mjs <data-dir> <out-dir>
 *       <data-dir>: the downloaded *.json files, and their images under <data-dir>/files/<Data path>
 *   node tools/chronicle-site/build.mjs --list-images <data-dir>
 *       prints the Data paths of the images the chronicles use (for the download step)
 *
 * No book or campaign text lives in this repository: the workflow downloads the data, builds, and
 * deploys the result (Cloudflare Pages) without committing it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

const esc = s => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const slugify = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "campaign";
const isLocal = p => p && !/^(https?:|data:|\/\/)/i.test(p);

function readChronicles(dir) {
  return fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort().map(f => {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      return data?.sessions?.length ? { file: f, data } : null;
    } catch (err) {
      console.warn(`Skipping ${f}: ${err.message}`);
      return null;
    }
  }).filter(Boolean);
}

function images(data) {
  return Object.values(data.people ?? {}).map(p => p.img).filter(isLocal);
}

if (process.argv[2] === "--list-images") {
  const dir = process.argv[3];
  const all = new Set(readChronicles(dir).flatMap(c => images(c.data)));
  for (const p of all) console.log(decodeURI(p));
  process.exit(0);
}

const [dataDir, outDir] = process.argv.slice(2);
if (!dataDir || !outDir) {
  console.error("Usage: node tools/chronicle-site/build.mjs <data-dir> <out-dir>");
  process.exit(1);
}

const lang = JSON.parse(fs.readFileSync(path.join(root, "lang/en.json"), "utf8")).LUCD20.SessionChronicle;
const labels = lang.Viewer;
const site = lang.Site;
const L = (key, data = {}) => String(site[key] ?? key).replace(/{(\w+)}/g, (_, k) => data[k] ?? "");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "assets"), { recursive: true });
fs.copyFileSync(path.join(root, "scripts/features/session-chronicle/viewer.js"), path.join(outDir, "assets/viewer.js"));
fs.copyFileSync(path.join(root, "styles/chronicle.css"), path.join(outDir, "assets/chronicle.css"));
fs.copyFileSync(path.join(here, "site.css"), path.join(outDir, "assets/site.css"));
fs.copyFileSync(path.join(here, "site.js"), path.join(outDir, "assets/site.js"));

const head = (title, base) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<link rel="stylesheet" href="${base}assets/chronicle.css">
<link rel="stylesheet" href="${base}assets/site.css">
</head>`;

const chronicles = readChronicles(dataDir);
const used = new Set();
const index = [];
for (const { file, data } of chronicles) {
  let slug = slugify(data.campaign);
  while (used.has(slug)) slug += "-2";
  used.add(slug);
  const dir = path.join(outDir, slug);
  fs.mkdirSync(path.join(dir, "img"), { recursive: true });

  // Images: copy the downloaded ones next to the page; a missing one becomes the monogram.
  for (const person of Object.values(data.people ?? {})) {
    if (!isLocal(person.img)) continue;
    const src = path.join(dataDir, "files", decodeURI(person.img));
    if (!fs.existsSync(src)) { person.img = null; continue; }
    const name = decodeURI(person.img).replace(/[^\w.-]+/g, "_").slice(-120);
    fs.copyFileSync(src, path.join(dir, "img", name));
    person.img = `img/${name}`;
  }

  fs.writeFileSync(path.join(dir, "data.json"), JSON.stringify(data));
  fs.writeFileSync(path.join(dir, "index.html"), `${head(data.campaign, "../")}
<body class="lcv-site"><main id="chronicle" data-slug="${esc(slug)}"></main>
<noscript>${esc(L("NoScript"))}</noscript>
<script type="module">
import { start } from "../assets/site.js";
start(${JSON.stringify({ labels, back: L("AllCampaigns"), showBack: chronicles.length > 1 })});
</script></body></html>`);

  const last = data.sessions.at(-1);
  index.push({ slug, campaign: data.campaign, sessions: data.sessions.length, last, generated: data.generated, file });
  console.log(`${slug}/  ${data.campaign}: ${data.sessions.length} session(s) from ${file}`);
}

const cards = index.map(c => `<a class="site-card" href="${esc(c.slug)}/">
  <span class="lcv-eyebrow">${esc(L("SessionsN", { n: c.sessions }))}</span>
  <span class="site-name">${esc(c.campaign)}</span>
  <span class="site-last">${esc(L("Latest", { n: c.last.number, title: c.last.title }))}</span>
  ${c.last.brief ? `<span class="site-brief">${esc(c.last.brief)}</span>` : ""}
</a>`).join("");
fs.writeFileSync(path.join(outDir, "index.html"), `${head(L("Index"), "")}
<body class="lcv-site index"><main class="site-index">
<div class="lcv-eyebrow">${esc(labels.Title)}</div><h1>${esc(L("Index"))}</h1>
<div class="site-cards">${cards || `<p class="site-empty">${esc(L("Empty"))}</p>`}</div>
</main></body></html>`);
// One campaign only: its page is the front page too.
if (index.length === 1) {
  fs.writeFileSync(path.join(outDir, "index.html"), `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">
<meta http-equiv="refresh" content="0; url=${esc(index[0].slug)}/"><a href="${esc(index[0].slug)}/">${esc(index[0].campaign)}</a>`);
}
console.log(`Built ${index.length} campaign page(s) in ${outDir}`);
