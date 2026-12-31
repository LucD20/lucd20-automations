/**
 * 13th Age 2e: the shapes and paintings that the hero builder and the character sheet share (PLAN §36).
 * The paintings are the owner's: they are shown from their installed module `13th-age-core-2e` and never copied here.
 * Where that module is missing the frames stay and the picture is simply not drawn.
 */
const ART = "modules/13th-age-core-2e/assets/";
const esc = t => Handlebars.escapeExpression(String(t ?? ""));
const url = f => { const p = ART + f; return foundry.utils.getRoute?.(p) ?? `/${p}`; };

/** Class paintings: file, the head's place in it (0–1), height / width, and how much wider than its frame it is drawn. */
const CLASS_ART = {
  barbarian: ["book/ch4/barbarian-dwarf.webp", .565, .27, 1.283, 1.5], bard: ["book/ch4/bard-duelist.webp", .49, .16, 1.294, 2],
  cleric: ["book/ch6/cleric-and-redcap.webp", .555, .19, 1.37, 1.9], fighter: ["book/ch4/cleric-and-bard.webp", .746, .25, .847, 2.6],
  paladin: ["book/ch4/paladin-larkyn-dryden.webp", .56, .24, 1.157, 2], ranger: ["book/ch4/ranger-two-weapons.webp", .506, .2, 1.339, 2],
  rogue: ["book/ch4/rogue-pirate.webp", .463, .17, 1.414, 2.2], sorcerer: ["book/ch4/sorcerer-tiefling.webp", .416, .41, 1.283, 2.1],
  wizard: ["book/ch4/wizard-rux-and-linus.webp", .58, .13, 1.314, 2]
};
/** Kin paintings: file, the point to centre on, height / width, times wider than the banner. */
const KIN_ART = {
  human: ["human-sorcerer-and-fighter", .79, .48, .681, 3.6], dwarf: ["dwarf-sorcerer", .54, .47, 1.667, 1.7], "high-elf": ["high-elf-bard", .58, .42, 1.25, 2.2],
  "silver-elf": ["drow-fighter", .5, .45, 1.154, 2], "wood-elf": ["wood-elf-ranger", .3, .36, 1.129, 2.4], gnome: ["gnome-barbarian", .53, .2, 1.294, 2.2],
  "half-elf": ["half-elf-fighter", .6, .45, 1.637, 1.45], halfling: ["halfling", .36, .45, 1.317, 2], "troll-kin": ["troll-kin-barbarian", .56, .45, .897, 2.4],
  dragonic: ["dragonic-paladin", .31, .5, .774, 3.2], forgeborn: ["forgeborn-head", .5, .47, 1.326, 1.4], tiefling: ["tiefling", .5, .5, .756, 2.5], "holy-one": ["holy-one", .31, .5, 1, 2.4]
};

/**
 * Background styles that put a point of a painting at (cx, cy) of a frame. All in percent, so the frame may have any
 * width; `ratio` is the frame's height / width, `k` how many times wider than the frame the painting is drawn.
 */
function place(file, [hx, hy, asp], { cx, cy, ratio, k }) {
  if (Math.abs(k - 1) < .02) k = 1.02;
  const h = Math.abs(ratio - k * asp) < .02 ? ratio + .02 : k * asp;
  const x = (cx - hx * k) / (1 - k), y = (cy * ratio - hy * h) / (ratio - h);
  const pc = v => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(1)}%`;
  return `background-image:url('${url(file)}');background-size:${(k * 100).toFixed(0)}% auto;background-position:${pc(x)} ${pc(y)};`;
}
export function classArt(id, { cx = .5, cy = .36, ratio = 1.66, zoom = .9 } = {}) {
  const a = CLASS_ART[id];
  return a ? place(a[0], a.slice(1, 4), { cx, cy, ratio, k: Math.max(a[4] * zoom, ratio / a[3] + .02) }) : "";
}
export function kinArt(id, { ratio = 1.8 } = {}) {
  const a = KIN_ART[id];
  return a ? place(`book/ch3/${a[0]}.webp`, a.slice(1, 4), { cx: .5, cy: .45, ratio, k: a[4] }) : "";
}
/** Whether the owner's module with the paintings is there. */
export const hasArt = () => !!game.modules?.get("13th-age-core-2e")?.active;
export const iconBanner = id => url(`book/ch6/banners/${id === "the-three" ? "three" : id}.webp`);
const SYMBOLS = new Set(["archmage", "crusader", "diabolist", "dwarfking", "elfqueen", "emperor", "greatgoldwyrm", "highdruid", "lichking", "priestess", "princeofshadows", "thethree"]);
/** The icon's own symbol; "" for an icon that the books don't have. */
export function iconSymbol(id) {
  const key = String(id).replace(/-/g, "");
  return SYMBOLS.has(key) ? `<span class="l13g-sym" style="--sym:url('${url(`icons/${key}.svg`)}')" aria-hidden="true"></span>` : "";
}

/* ---- shapes of the printed character sheet ---- */
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const COG = ring(8, i => {
  const a = i * Math.PI / 4, q = (r, d) => `${(35 + r * Math.cos(a + d)).toFixed(1)} ${(35 + r * Math.sin(a + d)).toFixed(1)}`;
  return `${i ? "L" : "M"}${q(32, -.29)}A32 32 0 0 1 ${q(32, .29)}L${q(28, .33)}A28 28 0 0 1 ${q(28, Math.PI / 4 - .33)}`;
}) + "Z";
const STAR = ring(16, i => { const r = i % 2 ? 21 : 33, a = i * Math.PI / 8 - Math.PI / 2; return `${i ? "L" : "M"}${(35 + r * Math.cos(a)).toFixed(1)} ${(35 + r * Math.sin(a)).toFixed(1)}`; }) + "Z";
const shape = (cls, box, d, text) => `<span class="l13g-shape ${cls}"><svg viewBox="${box}" aria-hidden="true">${d}</svg><b class="v">${esc(text)}</b></span>`;
export const cog = (t, cls = "") => shape(`cog ${cls}`, "0 0 70 70", `<path d="${COG}"/>`, t);
export const star = (t, cls = "") => shape(`star ${cls}`, "0 0 70 70", `<path d="${STAR}"/>`, t);
export const heart = (t, cls = "") => shape(`heart ${cls}`, "0 0 70 62", `<path d="M35 59C14 44 3 33 3 19 3 9 10 3 18.500 3 26 3 32 7 35 13 38 7 44 3 51.500 3 60 3 67 9 67 19c0 14-11 25-32 40Z"/>`, t);
export const shield = (t, cls = "") => shape(`shd ${cls}`, "0 0 60 70", `<path d="M30 2C22 6 12 8 3 8v26c0 17 12 27 27 34 15-7 27-17 27-34V8C48 8 38 6 30 2Z"/><path class="in" d="M30 7C23 10 15 12 8 12v22c0 14 9 22 22 28 13-6 22-14 22-28V12c-7 0-15-2-22-5Z"/>`, t);
