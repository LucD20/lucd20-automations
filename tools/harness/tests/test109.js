const { chromium } = require("playwright");
const assert = require("assert");
const fs = require("fs");
const path = require("path");

/**
 * Phase 109: 13th Age 2e — the hero builder (PLAN §35).
 *
 * The rules texts are not in this repository. Without anything set, the packs hold made-up entries under the real ids.
 * With PACKS=<folder of the owner's packs as JSON, one file per pack: [{_id, name, type, system, …}] or {id: …}>, the
 * real entries are used, all classes are built, and SHOTS=<folder> saves screenshots of every step.
 */
const DIR = process.env.PACKS, SHOTS = process.env.SHOTS;
const CORE = "13th-age-core-2e";

(async () => {
  const packs = {};
  if (DIR) for (const f of fs.readdirSync(DIR).filter(f => f.endsWith("-2e.json"))) {
    const d = JSON.parse(fs.readFileSync(path.join(DIR, f)));
    packs[f.replace(".json", "")] = (Array.isArray(d) ? d : Object.values(d)).filter(x => x.system);
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1180, height: 830 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.route("**/__packs.json", r => r.fulfill({ contentType: "application/json", body: JSON.stringify(packs) }));
  // ART=<folder of the owner's module "13th-age-core-2e">: its paintings, for screenshots
  if (process.env.ART) await page.route("**/modules/13th-age-core-2e/**", r => r.fulfill({ path: path.join(process.env.ART, decodeURIComponent(new URL(r.request().url()).pathname.split("13th-age-core-2e/")[1])) }));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  for (const url of ["/foundry-core-standin.css", "/archmage-system-standin.css", ...["archmage", "archmage-gold", "archmage-sheet", "archmage-builder"].map(x => `/modules/lucd20-automations/styles/${x}.css`)]) await page.addStyleTag({ url });
  await page.addStyleTag({ content: `#core-config, .application:not(.lucd20-13a-builder) { display: none !important; } body { background: #333; margin: 0; }
    div.application.lucd20-13a-builder { position: absolute; left: 10px !important; top: 10px !important; display: flex; flex-direction: column; } .lucd20-13a-builder .window-header { flex: none; height: 30px; color: #ddd; background: #222; } .lucd20-13a-builder .window-content { flex: 1; min-height: 0; display: flex; }` });

  await page.evaluate(async CORE => {
    const D = await import("/modules/lucd20-automations/scripts/systems/archmage/builder/data.js");
    const R = await import("/modules/lucd20-automations/scripts/systems/archmage/builder/rules.js");
    let packs = await (await fetch("/__packs.json")).json();
    const real = Object.keys(packs).length > 0;
    if (!real) {
      const ids = new Map(), text = "Made-up text with a roll of [[1d6+@cha.mod]] and *a word*.";
      const see = (id, name) => { if (id && !ids.has(id)) ids.set(id, name); };
      for (const [k, c] of Object.entries(D.CLASSES)) { c.always.forEach((id, i) => see(id, `${k} Class: Feature ${i}`)); for (const x of [...c.talents, ...c.powers]) see(x.item, x.id); }
      for (const k of D.KINS) for (const p of k.powers) see(p.item, `${p.id} (Kin Power)`);
      for (const f of D.FAMILIAR) see(f.item, `Familiar: ${f.id}`);
      for (const id of [...Object.keys(D.FEATS), ...Object.keys(D.CHILDREN), ...Object.values(D.CHILDREN).flat(), ...D.UNIVERSAL, ...R.OVERTURE_ITEMS, ...Object.values(R.I)]) see(id, `Entry ${id.slice(0, 4)}`);
      const v = value => ({ value });
      packs = { "test-2e": [...ids].map(([_id, name]) => ({ _id, name, type: "power", img: "icons/svg/book.svg", system: {
        powerUsage: v("once-per-battle"), quantity: v(null), maxQuantity: v("1"), actionType: v("standard"), attack: v("[[d20 + @wis.mod + @std + @atk.a.bonus]] vs. PD"), hit: v("[[1d8 + @wis.dmg]] damage"), effect: v(`<p>${text}</p>`),
        children: v([]), feats: Object.fromEntries((D.FEATS[_id] ?? ["0"]).map(k => [k, { tier: v("adventurer"), isActive: v(false), description: v(`<p>${text}</p>`) }])) } })) };
      packs["test-2e"].push({ _id: "Chq1ubaQsp0MTXue", name: "Potion", type: "loot", system: { quantity: v(1) } });
      packs["companions-2e"] = [{ _id: "06g70t4X3ybk3TqJ", name: "Animal Companion (Lvl 1)", type: "npc", items: [{ _id: "a", name: "Bite", type: "action" }, { _id: "b", name: "[Wolf] Advantage", type: "trait" }, { _id: "c", name: "[Bear] Advantage", type: "trait" }, { _id: "d", name: "Pick one:", type: "trait" }], system: { attributes: { pd: v(15), md: v(11), hp: { value: 8, max: 8 } } } }];
    }
    const clone = x => structuredClone(x);
    const make = Object.entries(packs).map(([name, docs]) => {
      const kind = /companions|pregen|monsters-2e/.test(name) ? "Actor" : "Item", by = new Map(docs.map(d => [d._id, d]));
      const doc = d => ({ id: d._id, name: d.name, toObject: () => ({ ...clone(d), ...(d.items ? { items: d.items.map(i => clone(typeof i === "string" ? by.get(i) : i)).filter(Boolean) } : {}) }) });
      return { collection: `${CORE}.${name}`, documentName: kind, index: by, getIndex: async () => docs.map(d => ({ _id: d._id, name: d.name, type: d.type })), getDocument: async id => (by.has(id) ? doc(by.get(id)) : null), getDocuments: async q => q._id__in.map(id => by.get(id)).filter(Boolean).map(doc) };
    });
    game.packs = Object.assign(make, { get(id) { return make.find(p => p.collection === id); } });
    CONFIG.ARCHMAGE = { is2e: true };
    window.Handlebars ??= { escapeExpression: s => String(s) };
    window.__actors = [];
    let n = 0;
    const id16 = () => `id${String(++n).padStart(14, "0")}`;
    foundry.utils.randomID = id16;
    const setPath = (o, p, v) => { const k = p.split("."); let x = o; for (const q of k.slice(0, -1)) x = x[q] ??= {}; x[k.at(-1)] = clone(v); };
    window.Actor = class Actor {
      static async create(data) { const a = new Actor(); Object.assign(a, clone(data), { id: id16(), updates: [], items: [] }); a.uuid = `Actor.${a.id}`; await a.createEmbeddedDocuments("Item", data.items ?? []); window.__actors.push(a); return a; }
      get isOwner() { return true; }
      testUserPermission(u) { return u.isGM || (this.ownership?.[u.id] ?? 0) >= 3; }
      async delete() { window.__actors = window.__actors.filter(a => a !== this); }
      async update(d) { this.updates.push(d); for (const [k, v] of Object.entries(d)) setPath(this, k, v); }
      async createEmbeddedDocuments(_t, list) { for (const i of list) { const x = { ...clone(i), id: id16() }; x.uuid = `${this.uuid}.Item.${x.id}`; this.items.push(x); } }
      async deleteEmbeddedDocuments(_t, ids) { this.items = this.items.filter(i => !ids.includes(i.id)); }
      async updateEmbeddedDocuments(_t, list) { for (const { _id, ...d } of list) for (const [k, v] of Object.entries(d)) setPath(this.items.find(i => i.id === _id), k, v); }
    };
    window.fromUuid = async u => window.__actors.find(a => a.uuid === u) ?? null;
    window.Roll = class { constructor(f) { this.f = f; } async evaluate() { return { total: 12 }; } };
    window.ChatMessage = { create: async m => { (window.__chat ??= []).push(m); } };
    const flags = {};
    const users = [game.user, { id: "p1", name: "Player One", isGM: false }];
    Object.assign(game.user, { name: "GM", isActiveGM: true, isGM: true, getFlag: (_m, k) => flags[k], setFlag: async (_m, k, v) => { flags[k] = v; Hooks.callAll("updateUser", game.user, {}); } });
    game.users = Object.assign(users, { activeGM: game.user, get: id => users.find(u => u.id === id) });
    game.actors = { get: id => window.__actors.find(a => a.id === id), [Symbol.iterator]: () => window.__actors[Symbol.iterator]() };
    window.__notes = [];
    window.ui = { ...(window.ui ?? {}), notifications: { info: m => __notes.push(m), warn: m => __notes.push(m), error: m => __notes.push(`ERR ${m}`) } };
    const side = document.createElement("div");
    side.id = "actors"; side.innerHTML = `<header class="directory-header"><div class="header-actions"></div></header>`;
    side.style.cssText = "display:none;width:300px"; document.body.append(side);
    const { getFeature } = await import("/modules/lucd20-automations/scripts/core/registry.js").catch(() => ({}));
    window.__D = D; window.__R = R; window.__real = real; window.__getFeature = getFeature;
    window.__B = await import("/modules/lucd20-automations/scripts/systems/archmage/builder/app.js");
    window.__C = await import("/modules/lucd20-automations/scripts/systems/archmage/builder/create.js");
    window.__F = await import("/modules/lucd20-automations/scripts/systems/archmage/builder.js");
    /** A whole hero of a class: suggestions, first options elsewhere. */
    window.__full = (cls, kin = "human", tune = () => {}) => {
      const s = R.newState(id16());
      s.cls = cls; s.kin = kin; s.name = `Test ${cls}`;
      tune(s, "start");
      for (let round = 0; round < 4; round++) {
        for (const g of R.groupsOf(s)) if (!["tal", "pow"].includes(g.step) && !g.optional) for (const o of g.options) if ((R.groupFor(s, g.id)?.used ?? 99) < g.n) R.toggle(s, g.key, o.id);
        R.applySuggestion(s, "ab");
        if (!round) { R.applySuggestion(s, "tal"); tune(s, "talents"); }
        if (round === 1) R.applySuggestion(s, "pow");
        for (const g of R.groupsOf(s)) if (!g.optional) for (const o of g.options) if ((R.groupFor(s, g.id)?.used ?? 99) < g.n) R.toggle(s, g.key, o.id);
      }
      R.applySuggestion(s, "gear");
      while (R.featState(s).left > 0) { const f = R.featList(s).open.find(f => !R.hasFeat(s, f.item, f.keys[0]) && R.toggleFeat(s, f.item, f.keys[0]) === "on"); if (!f) break; }
      s.out = "I am the only one <b>who</b> tested this."; s.bgs = [{ name: "Tester", pts: 5 }, { name: "Smith", pts: 3 }];
      while (R.bgBudget(s).left > 0) { const i = s.bgs.findIndex((b, j) => b.pts < R.bgMax(s, j)); if (i < 0) s.bgs.push({ name: "More", pts: 1 }); else s.bgs[i].pts++; }
      R.setIcon(s, "archmage", 2); R.setIcon(s, "lich-king", 1, "n");
      tune(s, "end");
      return s;
    };
  }, CORE);

  /* ---- the window, by clicks ---- */
  const real = await page.evaluate(() => window.__real);
  const win = page.locator(".lucd20-13a-builder").first();
  const shot = async name => { if (SHOTS) await win.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  await page.evaluate(() => { window.__app = window.__B.openBuilder(); });
  await page.waitForFunction(() => window.__app.library !== "load");
  await page.waitForTimeout(50);
  assert.equal(await win.locator(".tile").count(), 9, "nine classes");
  const click = async (sel, i = 0) => { await win.locator(sel).nth(i).click(); await page.waitForTimeout(25); };
  const get = fn => page.evaluate(fn);
  await win.locator('.sum [data-in="name"]').click();
  await page.keyboard.type("Alyssa Stoneveil");
  assert.equal(await win.locator('.sum [data-in="name"]').inputValue(), "Alyssa Stoneveil", "typing keeps the field");
  await click('[data-b="class"][data-id="fighter"]');
  await shot("1-class");
  await click('[data-b="next"]');
  await click('[data-b="kin"][data-id="dwarf"]');
  await click('.detail [data-b="pick"]');
  await shot("2-kin");
  await click('[data-b="next"]');
  // Abilities: put one by hand, swap it, then the suggestion
  await click('[data-b="score"][data-id="str"][data-v="17"]');
  await click('[data-b="score"][data-id="con"][data-v="17"]');
  assert.deepEqual(await get(() => { const b = window.__app.s.ab.base; return [b.str ?? null, b.con]; }), [null, 17], "one score goes to one ability");
  await click('[data-b="suggest"]');
  assert.equal(await win.locator(".shield.ac .v").innerText(), "19", "AC counts on the usual armor");
  await shot("3-abilities");
  await click('[data-b="why"][data-k="ac"]');
  assert.match(await win.locator(".whyb").innerText(), /19/);
  await win.locator('[data-fk="whyx"]').press("Enter"); await page.waitForTimeout(25);
  assert.equal(await get(() => document.activeElement?.dataset.fk), "why-ac", "closing the box leaves the focus on its number");
  await click('[data-b="why"][data-k="ac"]');
  await click('[data-b="next"]');
  const tal = win.locator('.opt .oh[data-key="fighter.talents"]');
  assert.equal(await tal.count(), 7);
  for (let i = 0; i < 3; i++) { await tal.nth(i).click(); await page.waitForTimeout(25); }
  assert.equal(await win.locator(".fullnote").count(), 1, "the list says once that it is full");
  await tal.nth(4).click({ force: true }); await page.waitForTimeout(25);
  assert.equal(await get(() => window.__app.s.picks["fighter.talents"].length), 3, "a fourth is refused");
  assert.equal(await win.locator(".hint.now").count(), 1, "and says why");
  await shot("4-talents");
  await click('[data-b="next"]');
  await click('[data-b="suggest"]');
  await shot("5-powers");
  await click('[data-b="next"]');
  await shot("6-feat");
  await click('.main [data-b="feat"]');
  assert.equal(await get(() => window.__app.s.feats.length), 1);
  await click('[data-b="next"]');
  await win.locator('[data-in="out"]').click();
  await page.keyboard.type("I am the only dwarf the mountain talks to.");
  assert.equal(await win.locator('[data-in="out"]').inputValue(), "I am the only dwarf the mountain talks to.");
  await shot("7-unique");
  await click('[data-b="next"]');
  await click('.main [data-b="bgadd"]', 1);
  await click('.main [data-b="bgadd"]', 2);
  for (let i = 0; i < 6; i++) await click('[data-b="bg"][data-v="1"]', i % 2);
  await shot("8-backgrounds");
  assert.equal(await get(() => window.__R.bgBudget(window.__app.s).left), 0, "all points spent by clicks");
  await click('[data-b="next"]');
  await click('[data-b="icon"][data-id="dwarf-king"][data-v="2"]');
  await win.locator('[data-set="rel"][data-id="dwarf-king"]').selectOption("c"); await page.waitForTimeout(25);
  await click('[data-b="icon"][data-id="lich-king"][data-v="1"]');
  assert.deepEqual(await get(() => window.__app.s.icons), { "dwarf-king": { t: "c", n: 2 }, "lich-king": { t: "p", n: 1 } });
  await shot("9-icons");
  await click('[data-b="next"]');
  await click('[data-b="gear"][data-k="armor"][data-v="heavy"]');
  await click('[data-b="gear"][data-k="melee"][data-v="melee-h2"]');
  await click('[data-b="gear"][data-k="shield"]');
  assert.deepEqual(await get(() => window.__R.gearOf(window.__app.s)), { armor: "heavy", shield: true, melee: "", dual: false, ranged: "" }, "a shield takes off a two-handed weapon");
  await click('[data-b="gear"][data-k="melee"][data-v="melee-h1"]');
  await click('[data-b="gear"][data-k="ranged"][data-v="thrown-l"]');
  await shot("10-gear");
  await win.locator('.sum [data-in="name"]').fill("");
  await click('[data-b="next"]');
  assert.equal(await win.locator(".todo").count(), 1);
  assert.equal(await win.locator('[data-b="create"]').getAttribute("aria-disabled"), "true");
  await shot("11-review-open");
  await win.locator('.main [data-in="name"]').click();
  await page.keyboard.type("Alyssa <i>S</i>");
  await page.waitForTimeout(25);
  assert.equal(await win.locator(".todo").count(), 0, "the name settles it while typing");
  assert.equal(await win.locator('.sum [data-in="name"]').inputValue(), "Alyssa <i>S</i>", "both name fields agree");
  await page.evaluate(() => window.__app.redraw());
  await shot("11-review-ready");
  assert.equal(await win.locator("i:text-is('S')").count(), 0, "text is never HTML");

  /* ---- unfinished heroes ---- */
  await page.evaluate(() => window.__app.close());
  await page.waitForTimeout(50);
  const cont = await get(() => { window.__F._test.drawSidebar(); const el = document.querySelector("#actors .lucd20-13a-build"); return { new: !!el?.querySelector('[data-do="new"]'), cards: el?.querySelectorAll(".cont").length, html: el?.querySelector(".cont")?.innerText }; });
  assert.equal(cont.new, true); assert.equal(cont.cards, 1, "one unfinished hero");
  await page.evaluate(() => { document.querySelector('#actors [data-do="go"]').click(); });
  await page.waitForTimeout(80);
  assert.equal(await win.locator('.sum [data-in="name"]').inputValue(), "Alyssa <i>S</i>", "continues where it stopped");

  /* ---- create ---- */
  await click('[data-b="create"]');
  await page.waitForTimeout(100);
  const made = await get(() => { const a = window.__actors[0]; return { n: window.__actors.length, notes: window.__notes, name: a?.name, sys: a?.system, flags: a?.flags, own: a?.ownership, items: a?.items.map(i => ({ name: i.name, src: i._stats?.compendiumSource, children: i.system.children, uuid: i.uuid, b: i.flags["lucd20-automations"].builder })), cards: document.querySelectorAll("#actors .cont").length, open: document.querySelectorAll(".lucd20-13a-builder").length }; });
  assert.equal(made.n, 1, JSON.stringify(made.notes));
  assert.equal(made.cards, 0, "the unfinished hero is gone"); assert.equal(made.open, 0, "the window closed");
  const A = made.sys.attributes;
  // The feat clicked above is the first one offered: Extra Tough, one more recovery
  assert.deepEqual([A.ac.base, A.pd.base, A.md.base, A.hp.base, A.recoveries.base, A.recoveries.dice], [16, 10, 10, 8, 10, "d10"]);
  assert.equal(A.hp.value, 33); assert.equal(A.weapon.melee.dice, "d8"); assert.equal(A.weapon.melee.shield, true);
  assert.equal(made.sys.abilities.str.value, 19); assert.equal(made.sys.icons.i1.relationship.value, "Conflicted"); assert.equal(made.sys.backgrounds.bg1.bonus.value + made.sys.backgrounds.bg2.bonus.value, 8);
  const uuids = new Set(made.items.map(i => i.uuid));
  for (const i of made.items) if (i.b?.n >= 0) { assert.match(i.src ?? "", /^Compendium\.13th-age-core-2e\./); for (const c of i.children ?? []) assert.ok(uuids.has(c), "links point at the hero's own items"); }

  /* ---- changing a finished hero ---- */
  const again = await get(async () => {
    const a = window.__actors[0];
    a.items.push({ id: "own", name: "My rope", type: "loot", flags: {}, system: {} });
    const s = window.__F._test.stateOf(a);
    const before = a.items.length;
    s.icons = { emperor: { t: "p", n: 3 } };
    await window.__C.createHero(s, { actor: a });
    return { before, after: a.items.length, rope: a.items.some(i => i.id === "own"), icons: [1, 2].map(i => a.system.icons[`i${i}`].name.value), other: window.__F._test.stateOf({ type: "character", system: {}, flags: {} }), actors: window.__actors.length };
  });
  assert.deepEqual(again, { before: again.before, after: again.before, rope: true, icons: ["Emperor", ""], other: null, actors: 1 });

  /* ---- every class, every kin, every talent ---- */
  const all = await get(async () => {
    const { __R: R, __D: D, __C: C, __full: full } = window, bad = [], shown = [];
    const T = await import("/modules/lucd20-automations/scripts/systems/archmage/builder/text.js");
    const check = async (s, label) => {
      const blocked = R.blockers(s);
      if (blocked.length) { bad.push([label, "blocked", blocked.map(b => `${b.step}:${b.key}:${b.args.group ?? ""}`).join(" ")]); return; }
      const { items, missing } = await C.itemData(s);
      if (missing.length) bad.push([label, "missing", missing.join(" ")]);
      const text = JSON.stringify(items);
      if (/NaN|undefined/.test(text)) bad.push([label, "NaN or undefined in items"]);
      const { system } = C.sheetData(s);
      if (/NaN|null/.test(JSON.stringify(system))) bad.push([label, "NaN or null on the sheet"]);
      for (const x of R.itemsOf(s)) { const d = T.describe(x.item, s, x); if (/NaN|undefined|\[\[|@[a-z]+[.[]|&lt;|LUCD20/.test(d.html + d.use + d.feats.map(f => f.html))) shown.push([label, d.name, (d.html + d.use + d.feats.map(f => f.html)).match(/.{0,60}(NaN|undefined|\[\[|@[a-z]+[.[]|&lt;|LUCD20).{0,40}/)?.[0]]); }
      return items;
    };
    for (const cls of Object.keys(D.CLASSES)) {
      for (const k of D.KINS) await check(full(cls, k.id), `${cls} ${k.id}`);
      for (const t of D.CLASSES[cls].talents) {
        const s = full(cls, "human", (s, when) => {
          if (when === "start" && ["bard", "ranger"].includes(cls)) s.picks[`${cls}.melee`] = ["str"];
          if (when === "talents") { s.picks[`${cls}.talents`] = [t.id]; }
        });
        await check(s, `${cls} ${t.id}`);
      }
    }
    // Every choice as the window shows it
    for (const cls of Object.keys(D.CLASSES)) {
      const s = full(cls);
      for (const o of [...D.CLASSES[cls].talents, ...D.CLASSES[cls].powers, ...D.CLASSES[cls].always.map(item => ({ item }))]) {
        const d = T.describe(o.item, s), t = d.html + d.use + d.feats.map(f => f.html);
        if (d.missing || (!d.html && !d.feats.length && !D.CLASSES[cls].always.includes(o.item)) || /NaN|undefined|\[\[|\]\]|@[a-z]+[.[]|&lt;|LUCD20/.test(t)) shown.push([cls, d.name, t.match(/.{0,60}(NaN|undefined|\[\[|\]\]|@[a-z]+[.[]|&lt;|LUCD20).{0,40}/)?.[0] ?? "no text"]);
      }
    }
    return { bad, shown };
  });
  if (all.bad.length || all.shown.length) console.log(all.bad.map(x => x.join(" | ")).join("\n"), "\n---\n", [...new Set(all.shown.map(x => x.slice(1).join(" | ")))].join("\n"));
  assert.equal(all.bad.length, 0);
  assert.equal(all.shown.length, 0);

  /* ---- a companion, for a player ---- */
  const pet = await get(async () => {
    const s = window.__full("ranger", "human", (s, w) => { if (w === "talents") { s.picks["ranger.talents"] = ["animal-companion"]; s.picks["ranger.compKind"] = ["wolf"]; s.picks["ranger.compType"] = ["warrior"]; s.picks["ranger.compDef"] = ["md"]; } });
    window.__actors.length = 0;
    await window.__C.createHero(s, { ownerId: "p1" });
    return window.__actors.map(a => ({ name: a.name, type: a.type, own: a.ownership, items: a.items.map(i => i.name), pd: a.system.attributes.pd, md: a.system.attributes.md, hp: a.system.attributes.hp }));
  });
  assert.equal(pet.length, 2); assert.equal(pet[1].own.p1, 3); assert.equal(pet[0].own.p1, 3); assert.equal(pet[1].md.value, 15); assert.equal(pet[1].hp.max, 8);
  assert.ok(!pet[1].items.some(n => /bear|boar|eagle|fox|panther|snake/i.test(n)), pet[1].items.join("; "));
  if (real) console.log("companion:", pet[1].items.join("; "));

  /* ---- rules that are easy to get wrong ---- */
  const rules = await get(async () => {
    const { __R: R, __C: C, __full: full } = window, by = async (s, id) => (await C.itemData(s)).items.find(i => i._stats?.compendiumSource?.endsWith(id))?.system;
    const at = (s, item) => R.featList(s).open.some(f => f.item === item);
    const scores = (s, o) => { s.ab = { mode: "rolled", pool: Object.values(o), base: { ...o }, plus: [] }; return s; };
    const out = {};
    const thrown = {};
    for (const cls of ["fighter", "paladin", "barbarian", "bard", "cleric", "wizard", "sorcerer", "ranger", "rogue"]) thrown[cls] = R.thrownStr({ cls });
    out.thrown = Object.keys(thrown).filter(k => thrown[k]).join();
    // One ability for a sorcerer's familiar; Tough comes with the feat
    let s = full("sorcerer"); s.picks["sorcerer.talents"] = ["sorcerers-familiar"]; s.picks["sorcerer.familiar"] = ["alert"]; s.feats = [{ item: R.I.sorcFamiliar, key: "0" }];
    const g = R.groupFor(s, "familiar"), tough = g.options.find(o => o.id === "tough");
    out.familiar = [g.n, !!tough.closed, R.itemsOf(s).some(i => i.item === tough.item)];
    // Wild Breath and Surging need a spell that lists them
    s = full("sorcerer"); s.picks["sorcerer.powers"] = ["breath-of-white-ice"];
    out.spellFeats = [at(s, "AYfA3UggCXbN1erM"), at(s, "KKDEKh6d6b5tWFqn")];
    // A melee ranger's benefits start at Strength 17
    s = scores(full("ranger"), { str: 14, con: 14, dex: 10, int: 10, wis: 12, cha: 10 }); s.picks["ranger.melee"] = ["str"]; R.setGear(s, { armor: "light", melee: "melee-h1", shield: true });
    const melee = () => [R.numbers(s).rec, R.numbers(s).die, R.penalties(s).shield, R.status(s).ab.issues.some(i => i.key === "RangerNeedsStr" && !i.block)];
    out.ranger = melee(); s.ab.pool[0] = s.ab.base.str = 15; s.ab.plus = ["str"]; out.ranger17 = melee(); s.ab.plus = [];
    s.picks["ranger.talents"] = ["two-weapon-technique"]; s.feats = [{ item: R.I.twoWeapons, key: "0" }]; R.setGear(s, { dual: true }); const two = R.numbers(s).ac; s.feats = []; out.twoWeapons = two - R.numbers(s).ac;
    // The paladin uses the better of Charisma and Dexterity for AC
    const dexy = scores(full("paladin"), { str: 18, con: 14, dex: 16, int: 10, wis: 14, cha: 8 }), chary = full("paladin");
    out.paladin = [R.numbers(dexy).acDex, C.sheetData(dexy).flags.dexToCha, R.numbers(chary).acDex, C.sheetData(chary).flags.dexToCha];
    s = full("cleric"); s.feats = [{ item: R.I.backgrounding, key: "0" }]; s.bgs = [{ name: "a", pts: 6 }, { name: "b", pts: 6 }]; out.bg = R.status(s).bg.issues.some(i => i.key === "BgMax");
    s = full("rogue"); s.feats = [{ item: R.I.smoothTalk, key: "0" }]; out.smooth = [R.itemsOf(s).some(i => i.item === R.I.social), at(s, R.I.social)];
    s = full("fighter", "forgeborn"); s.picks["forgeborn.kinPower"] = ["never-say-die"]; s.feats = [{ item: R.I.neverSayDie, key: "0" }]; out.skulls = R.numbers(s).deathFails;
    s = full("barbarian", "forgeborn"); s.picks["forgeborn.kinPower"] = ["rugged"]; out.rugged = [R.numbers(s).die, C.sheetData(s).system.attributes.recoveries.dice];
    s = full("bard"); s.picks["bard.powers"] = ["song-of-heroes"]; s.feats = [{ item: "Ugmr0RmnHqX2UOLY", key: "0" }]; out.heroes = (await by(s, "Ugmr0RmnHqX2UOLY")).recharge.value;
    return out;
  });
  assert.deepEqual(rules, { thrown: "fighter,paladin,barbarian", familiar: [1, true, true], spellFeats: [true, false], ranger: [8, "d6", -2, true], ranger17: [9, "d10", 0, false], twoWeapons: 1, paladin: ["dex", false, "cha", true], bg: false, smooth: [true, false], skulls: 6, rugged: ["2d6", "d12"], heroes: 11 });

  /* ---- what another client may send ---- */
  const net = await get(async () => {
    const { executeAsGM } = await import("/modules/lucd20-automations/scripts/core/socket.js");
    const C = window.__C, R = window.__R, F = window.__F, gm = game.user, no = [];
    // A request as it arrives at the GM: whoever the sender says they are
    const ask = async (id, type, payload) => { const u = { ...game.users.get(id), id, isActiveGM: true }; game.user = u; try { return await executeAsGM(type, payload); } catch (e) { no.push(e.message); return null; } finally { game.user = gm; } };
    window.__actors.length = 0;
    const s = window.__full("wizard"), json = JSON.stringify(s);
    s.owner = "somebody"; s.img = "https://elsewhere/x.png";
    const [a, b] = await Promise.all([ask("p1", "archmageBuilderCreate", { state: JSON.stringify(s) }), ask("p1", "archmageBuilderCreate", { state: JSON.stringify(s) })]);
    const c = await ask("p1", "archmageBuilderCreate", { state: json });
    const one = { n: window.__actors.length, same: a.uuid === b.uuid && a.uuid === c.uuid, own: window.__actors[0].ownership, img: window.__actors[0].img ?? "" };
    const asGM = await ask(gm.id, "archmageBuilderCreate", { state: JSON.stringify({ ...s, id: "other" }) });
    // Numbers and markup the window could not have made
    const bad = JSON.parse(json);
    Object.assign(bad, { id: "bad1", bgs: [{ name: "x", pts: "<img src=x>" }, { name: "y", pts: 40 }, { name: "z", pts: -27 }], feats: [{ item: "<img src=x>", key: "0" }] });
    bad.ab = { mode: "array", base: Object.fromEntries(R.AB.map(k => [k, 30])), plus: [...R.AB], pool: ["<img src=x>"] };
    const refused = await ask("p1", "archmageBuilderCreate", { state: JSON.stringify(bad) });
    const fixed = R.repair(bad);
    // An error half way leaves no half-made hero
    window.__actors.length = 0;
    const real = Actor.prototype.updateEmbeddedDocuments;
    Actor.prototype.updateEmbeddedDocuments = async () => { throw new Error("boom"); };
    let threw = ""; try { await C.createHero(window.__full("bard"), {}); } catch (e) { threw = e.message; }
    Actor.prototype.updateEmbeddedDocuments = real;
    const left = window.__actors.length;
    // A failed change keeps the old entries; what the player changed on the sheet stays
    const r = await C.createHero(window.__full("ranger"), { ownerId: "p1" }), hero = window.__actors[0];
    hero.system.resources.spendable.custom1 = { label: "Luck", current: 2, max: 3, enabled: true };
    const had = hero.items.length, mk = Actor.prototype.createEmbeddedDocuments;
    Actor.prototype.createEmbeddedDocuments = async () => { throw new Error("boom"); };
    try { await C.createHero(F._test.stateOf(hero), { actor: hero }); } catch { /* wanted */ }
    Actor.prototype.createEmbeddedDocuments = mk;
    const kept = hero.items.length === had;
    const s2 = F._test.stateOf(hero);
    s2.picks["ranger.talents"] = ["animal-companion", "first-strike"]; Object.assign(s2.picks, { "ranger.compKind": ["wolf"], "ranger.compType": ["warrior"], "ranger.compDef": ["md"] }); s2.feats = []; s2.later = ["feat"];
    await C.createHero(s2, { actor: hero });
    const need = C.needsCompanion(hero);
    await ask("p1", "archmageBuilderCompanion", { actor: hero.uuid }); await ask("p1", "archmageBuilderCompanion", { actor: hero.uuid });
    const pets = window.__actors.length - 1;
    // Sheet edits are read back; a copy of a hero gets a window of its own
    hero.system.details.out.value = "<p>New &amp; better</p>"; hero.name = "Renamed";
    const back = F._test.readSheet(F._test.stateOf(hero), hero);
    const w1 = window.__B.openBuilder(F._test.stateOf(hero), { actor: hero }), w2 = window.__B.openBuilder(F._test.stateOf(hero), { actor: { ...hero, id: "copy" } });
    const two = w1 !== w2; await new Promise(r => setTimeout(r, 200)); w1.sure = w2.sure = true; await w1.close(); await w2.close();
    return { one, asGM, refused, bases: Object.values(fixed.ab.base), plus: fixed.ab.plus.length, pts: fixed.bgs.map(b => b.pts), feats: fixed.feats.length, threw, left, kept, luck: hero.system.resources.spendable.custom1.label, need, pets, out: back.out, name: back.name, two, no: no.length };
  });
  assert.deepEqual(net, { one: { n: 1, same: true, own: { default: 0, p1: 3 }, img: "" }, asGM: null, refused: null, bases: Array(6).fill(null), plus: 2, pts: [1, 1, 1], feats: 0, threw: "boom", left: 0, kept: true, luck: "Luck", need: true, pets: 1, out: "New & better", name: "Renamed", two: true, no: 2 });

  /* ---- more pictures ---- */
  if (SHOTS) {
    const open = async (cls, kin, step, theme = "", width = 1160) => {
      await page.evaluate(async ([cls, kin, step, theme, width]) => {
        document.body.className = theme; for (const a of [...foundry.applications.instances.values()]) if (String(a.id).startsWith("lucd20-hero-builder")) await a.close();
        const s = window.__full(cls, kin); s.step = step; window.__app = window.__B.openBuilder(s); await new Promise(r => setTimeout(r, 120)); window.__app.element.style.width = `${width}px`;
      }, [cls, kin, step, theme, width]);
      await page.waitForTimeout(80);
    };
    for (const [cls, kin, step, theme, width] of [["wizard", "gnome", "pow", "theme-dark"], ["cleric", "holy-one", "cls", ""], ["paladin", "human", "tal", "theme-dark"], ["sorcerer", "high-elf", "feat", ""], ["ranger", "wood-elf", "gear", "theme-dark"], ["rogue", "halfling", "pow", "", 820], ["bard", "half-elf", "kin", "theme-dark"], ["wizard", "dragonic", "rev", "theme-dark"], ["barbarian", "human", "pow", ""], ["wizard", "human", "tal", ""], ["fighter", "dwarf", "ab", "", 700], ["fighter", "dwarf", "ab", "", 820], ["rogue", "human", "cls", ""]]) {
      await open(cls, kin, step, theme, width);
      await shot(`x-${cls}-${step}${width ? `-${width}` : ""}${theme ? "-dark" : ""}`);
    }
  }
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(`PHASE 109 TEST PASSED (${real ? "the owner's packs" : "made-up packs"})`);
})().catch(e => { console.error(e); process.exit(1); });
