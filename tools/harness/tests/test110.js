const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");
const fs = require("fs");

/** Phase 110: 13th Age (archmage) — the monster sheet (PLAN §36.6). The monsters here are made up.
 * SHOTS=<folder>: pictures; ART=<the owner's module folder> and PACK=<its monsters as JSON>, FEATS=<its monster
 * features>: also opens every monster of the owner's book and checks that each one reads well. */
const { SHOTS, ART, PACK, FEATS } = process.env;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1780, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const errors = [];
  page.on("pageerror", e => process.env.SHOW && console.log(e.stack));
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && process.env.SHOW && console.log(m.text()));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  if (ART) await page.route("**/modules/13th-age-core-2e/**", r => r.fulfill({ path: path.join(ART, decodeURIComponent(new URL(r.request().url()).pathname.split("13th-age-core-2e/")[1])) }).catch(() => r.abort()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  await page.addStyleTag({ url: "/foundry-core-standin.css" });
  await page.addStyleTag({ url: "/archmage-system-standin.css" });
  for (const f of ["archmage", "archmage-gold", "archmage-cards", "archmage-sheet", "archmage-npc-sheet"]) await page.addStyleTag({ url: `/modules/lucd20-automations/styles/${f}.css` });
  await page.addStyleTag({ content: "#core-config, .application:not(.lucd20-13a-sheet) { display: none !important; } div.application.lucd20-13a-sheet .window-header { color: #ddd; }" });

  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = { calls: [] }, call = (...a) => out.calls.push(a.join(":"));
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const list = (...k) => Object.fromEntries(k.map(x => [x, cap(x)]));
    CONFIG.ARCHMAGE = { is2e: true, actionTypesShort: { standard: "STD", move: "MOV", quick: "QCK", free: "FREE", interrupt: "INT" }, creatureRoles: list("archer", "blocker", "caster", "leader", "mook", "spoiler", "troop", "wrecker"), creatureSizes: list("normal", "large", "huge", "tiny"),
      creatureTypes: list("beast", "demon", "dragon", "giant", "humanoid", "undead"), creatureStrengths: { normal: "Normal", double: "Double-strength", triple: "Triple-strength", weakling: "Weakling", elite: "Elite" },
      npcLevelupMultipliers: { 1: 1.25, 2: 1.6, 3: 2, 4: 2.5, 5: 3.2, 6: 4, "-1": 1 / 1.25, "-2": 1 / 1.6, "-3": 1 / 2, "-4": 1 / 2.5, "-5": 1 / 3.2, "-6": 1 / 4 },
      effectDurationTypes: { EndOfNextTurn: "End of next turn" } };
    if (!Handlebars.helpers.or) Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));

    const registered = [], unregistered = [], created = [];
    let nextRoll = 5;
    window.Actor = class Actor {};
    window.ChatMessage = Object.assign(window.ChatMessage ?? {}, { getSpeaker: ({ actor }) => ({ alias: actor.name }) });
    window.Roll = class Roll {
      constructor(f) { this.formula = f; }
      async evaluate() { this.total = nextRoll; return this; }
      async toMessage(d, o) { call("chat", this.formula, d.flavor, d.whisper && o?.messageMode === "gm" ? "gm" : "all"); }
    };
    const { ApplicationV2 } = foundry.applications.api;
    foundry.applications.sheets = { ActorSheetV2: class ActorSheetV2 extends ApplicationV2 {
      constructor(o = {}) {
        super({ ...o, id: o.id ?? `actor-${o.document.id}` });
        this.document = o.document;
        this.options.form = { ...(this.options.form ?? {}), handler: async (ev, form, fd) => { out.submit = Object.keys(fd.object); await this.document.update(fd.object); } };
      }
      get actor() { return this.document; }
      get isEditable() { return this.document.isOwner && !this.document.pack; }
    } };
    foundry.applications.apps = { DocumentSheetConfig: {
      registerSheet: (doc, scope, cls, o) => registered.push({ scope, name: cls.name, cls, ...o }), unregisterSheet: (doc, scope, cls, o) => unregistered.push({ scope, name: cls.name, ...o }) } };
    foundry.applications.ux = { TextEditor: { implementation: { enrichHTML: async t => t.replace(/@UUID\[[^\]]*?([^.\]]+)\](?:\{([^}]*)\})?/g, (_, id, l) => `<a class="content-link">${l ?? id}</a>`) } } };
    game.archmage = { ActorArchmageSheetV2: { prototype: { _onInitRoll() { call("init"); }, _createItem(ev) { call("create", ev.currentTarget.dataset.itemType); }, _deleteItem(ev) { call("delete", ev.currentTarget.dataset.itemId); }, _onManageEffect() {} } } };

    let iid = 0;
    game.users = Object.assign([game.user], { activeGM: game.user });
    const merge = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(a[k] && typeof a[k] === "object" ? a[k] : {}, v) : v; return a; };
    const mkActor = (id, d) => {
      const actor = {
        id, name: d.name, type: "npc", img: d.img ?? "icons/svg/mystery-man.svg", isOwner: true, limited: false, flags: {}, statuses: new Set(d.statuses ?? []), ...d.extra,
        system: { ...d.system }, items: [], effects: (d.effects ?? []).map(e => ({ id: `e${++iid}`, active: true, isTemporary: true, changes: [], flags: {}, ...e, statuses: new Set(e.statuses ?? []) })),
        get appliedEffects() { return this.effects; }, testUserPermission: () => !actor.limited,
        getRollData: () => ({ ed: d.ed ?? 0, atk: { mod: d.atk ?? 0 }, rsc: { stoke: 0 } }),
        getFlag(ns, k) { return this.flags[ns]?.[k]; },
        async setFlag(ns, k, v) { this.flags[ns] ??= {}; this.flags[ns][k] = merge(this.flags[ns][k] ?? {}, foundry.utils.deepClone(v)); call("flag", JSON.stringify(v)); this.redraw(); },
        async update(u) { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); this.redraw(); },
        rollSave(k) { call("save", k); }, rollDisengage() { call("disengage"); }, getActiveTokens: () => [],
        toObject() { return foundry.utils.deepClone({ _id: id, name: this.name, img: this.img, system: this.system, flags: this.flags, items: [...this.items].map(i => ({ _id: i.id, name: i.name, type: i.type, system: i.system })), effects: this.effects.map(e => ({ ...e, statuses: [...e.statuses] })) }); },
        redraw() { for (const app of foundry.applications.instances.values()) if (app.document === this && app.rendered) app.render(); }
      };
      actor.items.get = i => actor.items.find(x => x.id === i);
      actor.effects.get = i => actor.effects.find(x => x.id === i);
      Object.defineProperty(actor, "constructor", { value: { create: async data => { created.push(data); return { name: data.name, sheet: { render() {} } }; } } });
      for (const i of d.items ?? []) {
        const item = { id: `i${++iid}`, sort: iid, img: "", ...i, system: Object.fromEntries(Object.entries(i.system).map(([k, v]) => [k, typeof v === "object" ? v : { value: v }])),
          async roll() { call("roll", this.name, !!window.event); return actor.cancelled ? undefined : {}; }, sheet: { render() {} }, toDragData: () => ({}) };
        actor.items.push(item);
      }
      return actor;
    };
    const A = (name, system) => ({ name, type: "action", system });
    const T = (name, description) => ({ name, type: "trait", system: { description } });
    const N = (name, description) => ({ name, type: "nastierSpecial", system: { description } });
    const sys = o => ({ attributes: { level: { value: o.lvl }, hp: { value: o.hp, max: o.max, temp: 0 }, ac: { value: o.d[1] }, pd: { value: o.d[0] }, md: { value: o.d[2] }, init: { value: o.init, mod: o.init }, escalation: { value: o.ed ?? 0 }, saves: { disengageBonus: 0 }, disengageBonus: o.dis ?? 0 },
      details: { role: { value: o.role }, roleB: { value: o.roleB ?? "" }, size: { value: o.size ?? "normal" }, strength: { value: o.str ?? "normal" }, type: { value: o.type }, typeB: { value: o.typeB ?? "" }, resistance: { value: o.res ?? "" }, vulnerability: { value: o.vul ?? "" }, flavor: { value: "<p>It guards the last lamp.</p>" }, biography: { value: "<p>Nobody lit it.</p>" } },
      resources: { spendable: { stoke: { enabled: !!o.stoke, current: 2 }, custom1: { enabled: true, label: "Heads", current: 3, max: 5 } } } });

    const texts = { dig: { name: "Digger", system: { description: { value: "<p>It moves through soil.</p>" } } },
      gifts: { name: "Random Lamp Gifts", system: { description: { value: `<p>Roll a [[/r d4]] on this.</p><ol>${["glow", "gloom", "spark", "ember"].map(k => `<li><p>@UUID[Pack.${k}]</p></li>`).join("")}</ol>` } } },
      ember: { name: "Ember", system: { description: { value: "<p>Its foes take [[5]] fire damage.</p>" } } } };
    window.fromUuid = async u => texts[u.split(".").pop()] ?? null;

    const warden = mkActor("warden", { name: "Lamp Warden", atk: 0, ed: 3,
      system: sys({ lvl: 7, hp: 80, max: 170, d: [19, 23, 21], init: 15, ed: 3, role: "spoiler", str: "double", size: "large", type: "giant", typeB: "undead", res: "cold 16+", vul: "holy", dis: 2, stoke: true }),
      effects: [{ name: "Dazed", statuses: ["dazed"], flags: { archmage: { duration: "NormalSaveEnds" } }, changes: [{ key: "system.attributes.ac.value", mode: 2, value: "-2" }] }],
      items: [
        A("Hooked Lantern", { attack: "[[d20 + 13]] vs. AC ([[2]] attacks)", hit: "[[40]] damage.", hit1: { name: "Natural 18+", value: "[[20]] damage to [[1]] other nearby enemy." }, miss: "[[8]] damage." }),
        A("CQ: Cold Flare", { description: "Limited use: 1/battle.", attack: "[[d20 + 13]] vs. PD ([[1d3]] nearby enemies)", hit: "[[5d10]] cold damage, and it is *dazed*." }),
        A("[Special trigger] R: Thrown Wick", { description: "Limited use: 1/round, as a free action, only while staggered.", attack: "[[d20 + 13]] vs. PD", hit: "[[2d6+3]] fire damage." }),
        A("C: Oil Breath", { description: "Limited use: 1/battle, but when expended, roll a [[/r d6]] at the start of its turn; on a 5+oil breath recharges.", attack: "[[d20 + 13 + @ed]] vs. PD", hit: "[[30]] fire damage, and 10 ongoing fire damage.", critMod: 2 }),
        A("------ OR ------", { attack: "" }),
        A("Slow Fall", { description: "Limited use: Requires a standard action plus a move action.", attack: "[[d20 + 11]] vs. MD", hit: "[[3]] damage and the target can make [[1d3]] fewer attacks." }),
        A("[Nastier special] CQ: Gutter", { description: "Limited use: 2/battle as a quick action.", attack: "[[d20 + 13]] vs. MD", hit: "[[10]] damage." }),
        T("Burning Halo", "<p>Each enemy engaged with it takes [[1d4*10]] fire damage.</p>"),
        T("Mending", "<p>At the start of its turn it rolls an easy save (6+) to heal [[20]] hit points. The target makes a hard save (16+).</p>"),
        T("Counter", "<p>Make an attack of [[/r d20+11+@ed]] vs. MD: [[9]] damage instead of [[4]]. Foes with 30 hit points or fewer flee.</p>"),
        T("Burrower", "<p>See @UUID[Pack.dig].</p>"), T("Random Lamp Gifts", "<p>See @UUID[Pack.gifts].</p>"),
        T("Shared Light (group ability)", "<p>Once per battle, it shares its light.</p>"),
        N("Out Go the Lights", "<p>Once per battle, when it drops a foe, everyone rerolls. It is dark, and it stays dark, and there is no lamp that helps against a dark like this one, because the warden has the last one. It says so, too, over and over.</p>")
      ] });
    warden.flags[M] = { other: 1 };

    await game.settings.set(M, "archmageNpcSheet_enabled", false);
    await game.settings.set(M, "archmageNpcSheet_enabled", true);
    await settle();
    const reg = registered.find(x => x.types.join() === "npc");
    out.registered = [reg.scope, reg.name, reg.types.join(), reg.makeDefault, reg.label];
    const Sheet = reg.cls;
    const open = (doc, id, o = {}) => new Sheet({ document: doc, id, position: { width: 900, height: 780, left: 10, top: 10 }, ...o }).render(true);
    const txt = e => e?.textContent.replace(/\s+/g, " ").trim();
    const w = await open(warden, "w");
    await settle();
    const q = s => w.element.querySelector(s), qa = s => [...w.element.querySelectorAll(s)];
    const item = n => qa("[data-item-id]").find(e => (txt(e.querySelector(".l13a-t, .l13n-n")) ?? "") === n);
    const btn = (n, a) => item(n)?.querySelector(`[data-action="${a}"]`);
    out.lines = qa(".l13a-sub").map(txt);
    out.hp = [q(".l13a-hpv").value, txt(q(".l13a-of")), txt(q(".l13a-hp-sub"))];
    out.defs = qa(".l13a-shield").map(txt);
    out.rows = qa(".l13n-row").map(txt);
    out.side = txt(q(".l13n-saves"));
    out.ed = txt(q(".l13a-edtx"));
    out.conds = qa(".l13a-cnd").map(txt);
    out.strip = qa(".l13a-res").map(txt);
    out.heads = qa(".l13n-atk .l13a-pc-h").map(txt);
    out.kinds = qa(".l13n-atk .l13a-pcw").map(e => e.className.replace("l13a-pcw u-", ""));
    out.first = [...item("Hooked Lantern").querySelectorAll(".l13n-ln")].map(txt);
    out.lineCounts = qa(".l13n-atk").map(e => e.querySelectorAll(".l13n-ln").length);
    out.italic = item("Cold Flare").querySelector(".l13n-ln em")?.textContent;
    out.or = txt(q(".l13n-or"));
    out.groups = qa(".l13a-gn").map(txt);
    out.abilities = qa(".l13n-ab").map(txt);
    // rolls
    out.calls.length = 0;
    btn("Cold Flare", "rollMonster").click(); await settle();
    btn("Hooked Lantern", "rollMonster").click(); await settle();
    btn("Burning Halo", "rollFormula").click(); await settle();
    btn("Mending", "save").click();
    btn("Mending", "toChat").click();
    q('[data-action="initiative"]').click(); q('[data-action="disengage"]').click();
    item("Cold Flare").querySelector(".l13n-dice").click();
    await settle();
    out.rollCalls = [...out.calls];
    out.flareSpent = [item("Cold Flare").querySelector(".l13a-pcw").classList.contains("spent"), item("Cold Flare").querySelectorAll(".l13a-spentg").length];
    warden.cancelled = true; btn("Thrown Wick", "rollMonster").click(); await settle(); warden.cancelled = false;
    out.cancelledSpent = item("Thrown Wick").querySelectorAll(".l13a-spentg").length;
    // the recharge: a 3 keeps it spent, a 5 brings it back
    btn("Oil Breath", "useToggle").click(); await settle();
    out.recharge = [txt(btn("Oil Breath", "rechargeUse"))];
    out.calls.length = 0;
    nextRoll = 3; btn("Oil Breath", "rechargeUse").click(); await settle(); out.recharge.push(!!btn("Oil Breath", "rechargeUse"));
    nextRoll = 5; btn("Oil Breath", "rechargeUse").click(); await settle(); out.recharge.push(!!btn("Oil Breath", "rechargeUse"));
    out.rechargeCalls = out.calls.filter(c => c.startsWith("chat"));
    // a round's use is free in the next round, a battle's in the next battle
    const combat = { id: "c1", started: true, round: 1, turn: 0, combatants: [{ actor: warden }], getFlag: () => null };
    const was = game.combat; game.combat = combat;
    await w.render(); await settle();
    out.newBattle = item("Cold Flare").querySelectorAll(".l13a-spentg").length;
    btn("Thrown Wick", "useToggle").click(); await settle(); btn("Cold Flare", "useToggle").click(); await settle();
    out.inRound = [item("Thrown Wick").querySelectorAll(".l13a-spentg").length, item("Cold Flare").querySelectorAll(".l13a-spentg").length];
    combat.round = 2; await w.render(); await settle();
    out.nextRound = [item("Thrown Wick").querySelectorAll(".l13a-spentg").length, item("Cold Flare").querySelectorAll(".l13a-spentg").length];
    game.combat = was;
    // nastier specials: off to begin with, then on (an attack becomes a card with its own uses)
    out.off = qa('[data-kind="nastier"] .l13n-ab').map(e => [e.classList.contains("off"), !!e.querySelector("[data-action='useToggle']"), !!e.querySelector(".l13a-fx.clip")]);
    btn("Gutter", "nastier").click(); await settle(); btn("Out Go the Lights", "nastier").click(); await settle();
    out.on = qa('[data-kind="nastier"] [data-item-id]').map(e => [e.classList.contains("l13n-atk"), e.querySelectorAll("[data-action='useToggle']").length]);
    // the random table
    out.calls.length = 0; nextRoll = 4;
    btn("Random Lamp Gifts", "rollTable").click(); await settle(120);
    out.table = [txt(item("Random Lamp Gifts").querySelector(".l13n-tx")), out.calls.find(c => c.startsWith("chat"))];
    btn("Random Lamp Gifts", "clearTable").click(); await settle(120);
    out.cleared = !!item("Random Lamp Gifts").querySelector(".l13n-r") && !btn("Random Lamp Gifts", "clearTable");

    // level page: preview, and the copy with the same numbers
    q('[data-tab="level"]').click(); await settle();
    const rowsOf = () => qa(".l13n-lv tbody tr").map(tr => [...tr.children].map(txt).filter(t => t !== "→").join(" | "));
    out.level = [txt(q(".l13n-step b")), rowsOf(), qa(".l13n-p").map(txt).slice(1)];
    q('[data-dir="-1"]').click(); await settle(); out.levelDown = txt(q(".l13n-step b"));
    q('[data-dir="1"]').click(); await settle();
    q('[data-action="levelCopy"]').click(); await settle(100);
    const c = created[0], ci = n => c.items.find(i => i.name.includes(n)).system;
    out.copy = { name: c.name, id: c._id ?? null, at: ["level", "ac", "pd", "md", "init"].map(k => c.system.attributes[k].value), hp: c.system.attributes.hp, effects: c.effects.length, flags: Object.keys(c.flags[M]),
      lantern: [ci("Hooked").attack.value, ci("Hooked").hit.value, ci("Hooked").hit1.value, ci("Hooked").miss.value], flare: [ci("Cold").attack.value, ci("Cold").hit.value], slow: ci("Slow").hit.value, wick: ci("Wick").hit.value, oil: ci("Oil").attack.value, mend: ci("Mending").description.value };
    out.untouched = [warden.system.attributes.level.value, warden.items[0].system.hit.value];

    // edit mode, notes
    q('[data-tab="fight"]').click(); await settle(); q('[data-action="toggleEdit"]').click(); await settle();
    out.editFields = qa("[name]").map(e => e.name);
    q('.l13a-gh [data-item-type="nastierSpecial"]').click();
    out.created = out.calls.filter(x => x.startsWith("create"));
    const sel = q('[name="system.details.role.value"]'); sel.value = "leader"; sel.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    out.roleNow = [warden.system.details.role.value, txt(q(".l13a-sub"))];
    warden.system.details.role.value = "spoiler";
    q('[data-action="toggleEdit"]').click(); await settle(); q('[data-tab="notes"]').click(); await settle();
    out.notes = [qa(".l13a-prose").map(txt), qa(".l13a-eff").length];
    await w.close();

    // limited: picture, name, description and nothing else
    warden.limited = true; warden.isOwner = false; const gm = game.user.isGM;
    const lim = await open(warden, "lim"); await settle();
    out.limited = [txt(lim.element.querySelector(".l13a-sheet")), lim.element.querySelectorAll("input, [data-item-id], .l13a-lvl").length];
    await lim.close(); warden.limited = false;
    // an observer sees all and changes nothing
    const obs = await open(warden, "obs"); await settle();
    out.obsText = [txt(obs.element.querySelector(".l13a-scroll")).includes("Out Go the Lights"), obs.element.querySelectorAll(".l13n-atk").length];
    out.observer = [...new Set([...obs.element.querySelectorAll("button[data-action]:not(:disabled)")].map(b => b.dataset.action))].sort();
    await obs.close(); warden.isOwner = true;

    // a mook: its mob is counted from the tokens
    const mook = mkActor("rat", { name: "Wick Rat", system: sys({ lvl: 1, hp: 3, max: 6, d: [14, 15, 12], init: 6, role: "mook", roleB: "troop", type: "beast" }), items: [A("Bite", { attack: "[[d20 + 6]] vs AC", hit: "[[3]] damage." })] });
    const scene = { id: "s", tokens: [] };
    const tok = (n, hp) => ({ id: `t${n}`, uuid: `t${n}`, parent: scene, actorId: "rat", actorLink: false, hidden: false, name: "Wick Rat", actor: { ...mook, id: "rat", system: { ...mook.system, attributes: { ...mook.system.attributes, hp: { value: hp, max: 6 } } } } });
    scene.tokens.push(...[6, 6, 0, 3, 0, 6, 6].map((h, i) => tok(i, h)));
    window.canvas = Object.assign(window.canvas ?? {}, { scene });
    const m = await open(mook, "m"); await settle();
    out.mook = [[...m.element.querySelectorAll(".l13a-sub")].map(txt), txt(m.element.querySelector(".l13a-hp-sub")), txt(m.element.querySelector(".l13n-mob")), m.element.querySelectorAll(".l13n-figs .up").length, !!m.element.querySelector(".l13a-tick")];
    scene.tokens.pop(); Hooks.callAll("deleteToken", { actorId: "rat", actor: mook }); await settle(200);
    out.mobAfter = txt(m.element.querySelector(".l13n-count"));
    window.__t = { warden, mook, Sheet, open, mkActor, settle, txt, texts, sys };
    if (gm !== game.user.isGM) out.bad = true;
    await m.close();
    return out;
  });
  if (process.env.SHOW) console.log(JSON.stringify(r, null, 1));

  const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);
  eq(errors, []);
  eq(r.registered, ["lucd20-automations", "LucD20ArchmageMonsterSheet", "npc", false, "LucD20 13th Age"]);
  eq(r.lines, ["Double-strength spoiler", "Large giant undead"]);
  eq(r.hp, ["80", "of 170 HP", "Staggered"]);
  eq(r.defs, ["19PD", "23▼2AC", "21MD"]);
  eq(r.rows, ["Resistscold 16+", "Vulnerableholy"]);
  eq(r.side, "Saves 6+11+16+ Disengage 9+");
  assert.ok(/Odd$/.test(r.ed), r.ed);
  eq(r.conds, ["Dazedsave 11+"]);
  eq(r.strip.length, 2);
  eq(r.heads, ["STDHooked LanternMelee", "STDCold FlareClose quarters1 per battle", "Thrown WickSpecial trigger · Ranged1 per round", "STDOil BreathClose quarters · Crit 18+1 per battle", "STD+MOVSlow FallMelee"]);
  eq(r.kinds, ["atwill", "battle", "atwill", "recharge", "atwill"]);
  eq(r.first, ["Attack: +13 vs. AC (2 attacks)", "Hit: 40 damage.", "Natural 18+: 20 damage to 1 other nearby enemy.", "Miss: 8 damage."]);
  eq(r.lineCounts, [4, 2, 3, 3, 3]); // "Limited use: 1/battle." alone is in the header already
  eq(r.or, "Or");
  eq(r.italic, "dazed");
  eq(r.groups, ["Abilities", "Nastier specials"]);
  eq(r.abilities[0], "Burning Halo Each enemy engaged with it takes 1d4×10 fire damage.Roll 1d4×10");
  eq(r.abilities[1].match(/Save \d+\+/g), ["Save 6+"]);
  assert.ok(r.level[1].includes("Counter, attack | +11 | +12") && r.level[1].includes("Counter | 9, 4 | 11, 5"), r.level[1].join("\n"));
  eq(r.abilities[3], "Burrower It moves through soil.");
  assert.ok(/^Random Lamp Gifts See gifts\.Roll$/.test(r.abilities[4]), r.abilities[4]);
  eq(r.rollCalls.filter(c => !c.startsWith("flag")), ["roll:CQ: Cold Flare:true", "roll:Hooked Lantern:true", "chat:1d4*10:Burning Halo:all", "save:easy", "roll:Mending:true", "init", "disengage", "chat:1d3:Cold Flare:all"]);
  eq(r.flareSpent, [true, 1]);
  eq(r.cancelledSpent, 0);
  eq(r.recharge, ["Recharge 5+", true, false]);
  eq(r.rechargeCalls, ["chat:1d6:Oil Breath stays spent (needs 5+):gm", "chat:1d6:Oil Breath is back (5+):gm"]);
  eq(r.newBattle, 0);
  eq(r.inRound, [1, 1]);
  eq(r.nextRound, [0, 1]);
  eq(r.off, [[true, false, false], [true, false, true]]);
  eq(r.on, [[true, 2], [false, 1]]);
  eq(r.table, ["Random Lamp Gifts 4. ember Its foes take 5 fire damage.", "chat:1d4:Random Lamp Gifts:gm"]);
  eq(r.cleared, true);
  eq(r.level[0], "Level 8 (+1)");
  eq(r.level[1].slice(0, 6), ["Level | 7 | 8", "Hit points | 170 | 213", "AC | 23 | 24", "PD | 19 | 20", "MD | 21 | 22", "Initiative | +15 | +16"]);
  assert.ok(r.level[1].includes("Hooked Lantern, natural 18+ | 20 | 25") && r.level[1].includes("Slow Fall, attack | +11 | +12") && r.level[1].includes("Cold Flare, hit | 5d10 | 6d10+1"), r.level[1].join("\n"));
  eq(r.level[2], ["Not changed, look at these yourself: Thrown Wick (2d6+3); Oil Breath (10 ongoing fire damage); Burning Halo (1d4×10); Counter (30 hit points or fewer)"]);
  eq(r.levelDown, "Level 6 (−1)");
  eq(r.copy, { name: "Lamp Warden (+1)", id: null, at: [8, 24, 20, 22, 16], hp: { value: 213, max: 213, temp: 0 }, effects: 0, flags: ["other"],
    lantern: ["[[d20 + 14]] vs. AC ([[2]] attacks)", "[[50]] damage.", "[[25]] damage to [[1]] other nearby enemy.", "[[10]] damage."], flare: ["[[d20 + 14]] vs. PD ([[1d3]] nearby enemies)", "[[6d10+1]] cold damage, and it is *dazed*."],
    slow: "[[4]] damage and the target can make [[1d3]] fewer attacks.", wick: "[[2d6+3]] fire damage.", oil: "[[d20 + 14 + @ed]] vs. PD",
    mend: "<p>At the start of its turn it rolls an easy save (6+) to heal [[25]] hit points. The target makes a hard save (16+).</p>" });
  eq(r.untouched, [7, "[[40]] damage."]);
  for (const k of ["name", "system.attributes.level.value", "system.attributes.hp.max", "system.attributes.ac.value", "system.attributes.init.value", "system.attributes.disengageBonus", "system.details.roleB.value", "system.details.size.value", "system.details.strength.value", "system.details.typeB.value", "system.details.resistance.value", "system.details.vulnerability.value", "system.resources.spendable.stoke.enabled", "system.resources.spendable.custom1.max"]) assert.ok(r.editFields.includes(k), k);
  eq(new Set(r.editFields).size, r.editFields.length, "no field twice in one form");
  eq(r.created, ["create:nastierSpecial"]);
  eq(r.roleNow, ["leader", "Double-strength leader"]);
  eq(r.notes, [["It guards the last lamp.", "Nobody lit it."], 1]);
  eq(r.limited, ["Lamp Warden It guards the last lamp. Nobody lit it.", 0]);
  eq(r.observer.filter(a => !["levelCopy", "levelStep", "showPicture", "showTab"].includes(a)), []);
  eq(r.obsText, [false, 5]); // not what the GM prepared
  eq(r.mook, [["Mook, troop", "Beast"], "one mook", "Mob5 of 7 up", 5, false]);
  eq(r.mobAfter, "4 of 6 up");

  if (PACK) {
    // The owner's book: every monster opens, and what the header says can be compared with its text.
    const pack = JSON.parse(fs.readFileSync(PACK, "utf8")), feats = FEATS ? Object.values(JSON.parse(fs.readFileSync(FEATS, "utf8"))) : [];
    const docs = Object.values(pack), npcs = docs.filter(x => x.type === "npc");
    const list = npcs.map(n => ({ ...n, items: (n.items ?? []).map(i => (typeof i === "string" ? docs.find(x => x._id === i) : i)).filter(Boolean) }));
    const res = await page.evaluate(async ({ list, feats }) => {
      const t = window.__t, out = [];
      for (const f of feats) t.texts[f._id] = f;
      window.__pack = {};
      for (const n of list) {
        const a = t.mkActor(n._id, { name: n.name, img: n.img, system: n.system, items: n.items.map(i => ({ name: i.name, type: i.type, sort: i.sort, system: i.system })) });
        window.__pack[n.name] = a;
        const app = await t.open(a, "p"); await t.settle(0);
        const el = app.element;
        const over = [...el.querySelectorAll(".l13a-scroll, .l13a-rail, .l13a-pc-h, .l13n-ab, .l13a-vit")].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className);
        const small = [...el.querySelectorAll(".l13n *")].filter(e => e.childNodes.length && [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14).length;
        out.push({ name: n.name, items: n.items.length, heads: [...el.querySelectorAll(".l13n-atk .l13a-pc-h")].map(e => t.txt(e)), btns: [...el.querySelectorAll(".l13n-ab .l13n-r")].map(e => `${t.txt(e.parentElement.querySelector(".l13n-n"))} → ${t.txt(e)}`).filter(s => !/→ $/.test(s)), raw: (/.{0,40}(\[\[|undefined|NaN|\]\]).{0,20}/.exec(t.txt(el.querySelector(".l13n"))) ?? [""])[0], over, small });
        await app.close();
      }
      return out;
    }, { list, feats });
    if (process.env.SHOW) for (const m of res) console.log(m.name, "|", m.heads.join(" ; "), "|", m.btns.join(" ; "));
    eq(errors, []);
    eq(res.filter(m => m.raw || m.over.length || m.small).map(m => [m.name, m.raw, m.over, m.small]), []);
    console.log(`${res.length} monsters of the owner's book opened`);
  }
  if (SHOTS) {
    const shoot = async (file, name, set = {}, w = 900, h = 780) => {
      const box = await page.evaluate(async ([name, set, w, h]) => {
        const t = window.__t, a = window.__pack?.[name] ?? t[name];
        Object.assign(a.system.attributes.hp, set.hp ? { value: set.hp } : {});
        a.system.attributes.escalation = { value: 3 };
        if (set.on) a.flags["lucd20-automations"] = { npc: { on: Object.fromEntries(a.items.filter(i => set.on.some(x => i.name.includes(x))).map(i => [i.id, true])) } };
        if (set.limited) a.limited = true, a.isOwner = false;
        const app = new t.Sheet({ document: a, id: "shot", position: { width: w, height: h, left: 10, top: 10 } });
        Object.assign(app, { _tab: set.tab ?? "fight", _edit: !!set.edit });
        await app.render(true);
        app.element.style.zIndex = 9999; app.element.classList.add("shot");
        window.__shot = app;
      }, [name, set, w, h]);
      await page.waitForTimeout(350);
      await page.locator(".lucd20-13a-sheet.shot").screenshot({ path: path.join(SHOTS, `${file}.png`) });
      await page.evaluate(() => window.__shot.close());
    };
    if (PACK) {
      await shoot("m1-balor", "Balor (Flame Demon)", { hp: 480, on: ["isruptive"] });
      await shoot("m2-ogre", "Ogre Mage", { on: ["regeneration"] });
      await shoot("m3-dragon", "Adult Red Dragon", {});
      await shoot("m4-level", "Ogre Mage", { tab: "level" });
      await shoot("m5-notes", "Ogre Mage", { tab: "notes" });
      await shoot("m6-edit", "Ogre Mage", { edit: true });
    }
    await shoot("m7-mook", "mook");
    await shoot("m8-warden", "warden");
    await shoot("m9-narrow", "warden", {}, 660, 620);
    await shoot("m9-wide", "warden", {}, 1400, 900);
    await shoot("m10-limited", "warden", { limited: true });
  }
  console.log("PHASE 110 CHECKS PASSED");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
