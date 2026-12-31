const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");

/** Phase 103: 13th Age (archmage) — the character sheet, (PLAN §33.16, look §36).
 * SHOTS=<folder>: pictures of every page at the default size; ART=<the owner's module folder>: with its paintings. */
const { SHOTS, ART } = process.env;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1780, height: 1000 } });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  if (ART) await page.route("**/modules/13th-age-core-2e/**", r => r.fulfill({ path: path.join(ART, decodeURIComponent(new URL(r.request().url()).pathname.split("13th-age-core-2e/")[1])) }));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  // As Foundry: core CSS, then the system's, then the module's (stand-ins: tools/harness/*-standin.css).
  await page.addStyleTag({ url: "/foundry-core-standin.css" });
  await page.addStyleTag({ url: "/archmage-system-standin.css" });
  // With the paintings, the owner's module counts as switched on.
  if (ART) await page.evaluate(() => game.modules.set("13th-age-core-2e", { active: true }));
  await page.addStyleTag({ url: "/modules/lucd20-automations/styles/archmage.css" });
  await page.addStyleTag({ url: "/modules/lucd20-automations/styles/archmage-gold.css" });
  await page.addStyleTag({ url: "/modules/lucd20-automations/styles/archmage-cards.css" });
  await page.addStyleTag({ url: "/modules/lucd20-automations/styles/archmage-sheet.css" });
  await page.addStyleTag({ content: "#core-config, .application:not(.lucd20-13a-sheet) { display: none !important; } div.application.lucd20-13a-sheet .window-header { color: #ddd; }" });

  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const out = { calls: [] };
    const call = (...a) => out.calls.push(a.join(":"));

    /* ---- the system's config, as 2e sets it up (labels already localized) ---- */
    CONFIG.ARCHMAGE = {
      is2e: true,
      powerUsages: { "at-will": "At-Will", "once-per-battle": "Per Battle", recharge: "Recharge", daily: "Arc", cyclic: "Cyclic", "recharge-desperate": "Recharge/Desperate", "daily-desperate": "Arc/Desperate", other: "Other" },
      powerTypes: { power: "Power", feature: "Feature", talent: "Talent", flexible: "Flexible", spell: "Spell", other: "Other" },
      actionTypes: { standard: "Standard", move: "Move", quick: "Quick", free: "Free", interrupt: "Interrupt" },
      actionTypesShort: { standard: "STD", move: "MOV", quick: "QCK", free: "FREE", interrupt: "INT" },
      featTiers: { adventurer: "Adventurer", champion: "Champion", epic: "Epic", iconic: "Iconic" },
      effectDurationTypes: { EndOfNextTurn: "End of next turn", NormalSaveEnds: "Save ends (11+)", HardSaveEnds: "Save ends (16+)" }
    };

    /* ---- Foundry's sheet API (mock) ---- */
    const registered = [];
    const unregistered = [];
    window.Actor = class Actor {};
    const { ApplicationV2 } = foundry.applications.api;
    class ActorSheetV2 extends ApplicationV2 {
      constructor(options = {}) {
        super({ ...options, id: options.id ?? `actor-${options.document.id}` });
        this.document = options.document;
        this.options.form = { ...(this.options.form ?? {}), handler: async (ev, form, fd) => { out.submits = (out.submits ?? 0) + 1; await this.document.update(fd.object); } };
      }
      get actor() { return this.document; }
      get isEditable() { return this.document.isOwner; }
    }
    foundry.applications.sheets = { ActorSheetV2 };
    foundry.applications.apps = { DocumentSheetConfig: {
      registerSheet: (doc, scope, cls, opts) => registered.push({ scope, name: cls.name, cls, ...opts }),
      unregisterSheet: (doc, scope, cls, opts) => unregistered.push({ scope, name: cls.name, ...opts })
    } };
    foundry.applications.ux = { TextEditor: { implementation: { enrichHTML: async t => t } } };
    // The system sheet's helpers, borrowed with .call (they only need this.actor).
    game.archmage = { ActorArchmageSheetV2: { prototype: {
      _onInitRoll() { call("init", this.actor.name); },
      _onRest(ev) { call("rest", ev.currentTarget.dataset.restType); },
      _onIconRoll(key) { call("icon", key); },
      _onCommandRoll(d) { call("command", d); },
      _onRerollRoll(k) { call("reroll", k); },
      _createItem(ev) { call("create", JSON.stringify(ev.currentTarget.dataset)); },
      _deleteItem(ev) { call("delete", ev.currentTarget.dataset.itemId); },
      _importPowers() { call("import"); },
      _onManageEffect(ev) { call("effect", ev.currentTarget.dataset.action); },
      rollAndDisplayIconDice() {}
    } } };

    /* ---- documents ---- */
    let iid = 0;
    const coll = arr => Object.assign(arr, { get(id) { return this.find(x => x.id === id); } });
    const mkItem = (actor, d) => {
      const item = {
        id: `i${++iid}`, type: "power", img: "icons/svg/item-bag.svg", sort: iid * 10, flags: {}, ...d, parent: actor,
        system: foundry.utils.deepClone(d.system ?? {}),
        getFlag(ns, k) { return this.flags[ns]?.[k]; },
        async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; call("itemFlag", this.name, k, v); actor.sheetRender(); },
        async update(u) { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); call("itemUpdate", this.name, JSON.stringify(u)); actor.sheetRender(); },
        roll() { call("roll", this.name, !!window.event); },
        async recharge() { call("recharge", this.name); },
        rollFeat(k) { call("rollFeat", this.name, k); },
        toDragData() { return { type: "Item", uuid: `Actor.${actor.id}.Item.${this.id}` }; },
        sheet: { render() { call("itemSheet", item.name); } }
      };
      for (const k of ["powerType", "powerUsage", "actionType", "powerSource", "group", "powerLevel", "range", "quantity", "maxQuantity", "recharge",
        "trigger", "target", "attack", "hit", "hitEven", "hitOdd", "miss", "missEven", "missOdd", "special", "effect", "spellLevel3", "spellLevel5", "description"]) item.system[k] ??= { value: k === "quantity" ? null : "" };
      return item;
    };
    const mkEffect = (d) => ({ id: `e${++iid}`, img: "icons/svg/aura.svg", active: true, disabled: false, isTemporary: true, changes: [], flags: {}, ...d, statuses: new Set(d.statuses ?? []) });
    const mkActor = (id, name, sys, items, effects, rollData) => {
      const actor = {
        id, name, type: "character", img: "icons/svg/mystery-man.svg", isOwner: true, limited: false, flags: {},
        system: sys, items: coll([]), effects: coll(effects.map(mkEffect)),
        get appliedEffects() { return this.effects.filter(e => e.active && !e.disabled); },
        testUserPermission: () => true,
        getRollData: () => rollData,
        getFlag(ns, k) { return this.flags[ns]?.[k]; },
        async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; call("actorFlag", k, JSON.stringify(v)); this.sheetRender(); },
        async update(u) { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); call("actorUpdate", JSON.stringify(u)); this.sheetRender(); },
        rollSave(kind) { call("save", kind); },
        rollRecoveryDialog(ev) { call("recovery", !!ev); },
        rollDisengage() { call("disengage"); },
        rollAbility(a, bg) { call("ability", a, bg ?? ""); },
        sheetRender() { for (const app of foundry.applications.instances.values()) if (app.document === this && app.rendered) app.render(); }
      };
      actor._source = { system: sys };
      for (const d of items) actor.items.push(mkItem(actor, d));
      return actor;
    };
    const P = (name, s, extra = {}) => ({ name, ...extra, system: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === "feats" ? v : { value: v }])) });
    const abil = (v, mod) => ({ value: v, mod, nonKey: { mod, lvlmod: mod + 3 } });
    const icons = list => Object.fromEntries([1, 2, 3, 4, 5].map((n, i) => [`i${n}`, list[i] ? { name: { value: list[i][0] }, relationship: { value: list[i][1] }, bonus: { value: list[i][2] }, isActive: { value: true }, results: list[i][3] } : { name: { value: "" }, relationship: { value: "Positive" }, bonus: { value: 0 }, isActive: { value: false }, results: [] }]));
    const bgs = list => Object.fromEntries(list.map(([n, b], i) => [`bg${i + 1}`, { name: { value: n }, bonus: { value: b }, isActive: { value: true } }]));
    const baseSys = o => ({
      details: { race: { value: o.kin }, class: { value: o.cls }, out: { value: `<p>${o.out}</p>` }, biography: { value: "<p>Born under the third moon.</p>" } },
      attributes: {
        level: { value: o.lvl }, hp: { value: o.hp, max: o.max, temp: o.temp ?? 0, automatic: true, base: 6, extra: 0 },
        recoveries: { value: o.rec[0], max: o.rec[1], formula: o.recF, avg: o.recAvg, automatic: true, base: 8, dice: "d6" },
        ac: { value: o.ac, base: 10 }, pd: { value: o.pd, base: 10 }, md: { value: o.md, base: 12 }, init: { value: 0, mod: o.init },
        escalation: { value: 2 }, attackMod: { value: o.atkMod ?? 0 }, critMod: { atk: { value: o.crit ?? 0 }, def: { value: 0 } },
        disengage: 11, saves: { bonus: 0, deathFails: { value: o.skulls ?? 0, max: 5 } }, weapon: { melee: { dice: "d8" }, ranged: { dice: "d6" } }
      },
      abilities: o.ab, icons: icons(o.icons), backgrounds: bgs(o.bgs), incrementals: o.inc,
      resources: { perCombat: o.perCombat ?? {}, spendable: { custom1: { label: "Cantrips", current: 3, max: 4, enabled: o.cantrips ?? false } } },
      coins: { platinum: 0, gold: { value: 42 }, silver: 7, copper: 0 }
    });

    const LONG_HIT = "The spell or power is cancelled, and the target loses the action it was spending on it. A limited use isn't spent, but the target can't try that spell or power again this turn. Stronger targets can save to undo the cancellation: an elite target with a hard save (16+), a double-strength target with a normal save (11+), a triple-strength target with an easy save (6+).";
    const wizard = mkActor("wiz", "Corin Vale", baseSys({
      kin: "Human", cls: "wizard", lvl: 3, out: "Speaks every language that died in the last age, and none of the living ones.",
      hp: 27, max: 45, rec: [6, 8], recF: "3d6+3", recAvg: 14, ac: 19, pd: 19, md: 20, init: 5, atkMod: -4, cantrips: true,
      ab: { str: abil(10, 0), con: abil(16, 3), dex: abil(15, 2), int: abil(19, 4), wis: abil(13, 1), cha: abil(12, 1) },
      icons: [["The Archmage", "Positive", 2, [6, 0]], ["The Prince of Shadows", "Conflicted", 1, [0]]],
      bgs: [["Apprentice of the Cathedral library", 4], ["Smuggler's lookout", 2]],
      inc: { abilityScoreBonus: false, feat: true, talent: false }
    }), [
      P("Dagger", { powerType: "power", powerUsage: "at-will", actionType: "standard", group: "Basic attacks", target: "One enemy.", attack: "[[d20+@dex.mod+@lvl]] vs. AC", hit: "[[@wpn.m.dice+@dex.mod]] damage.", miss: "[[@lvl]] damage." }),
      P("Mana Storm", { powerType: "spell", powerUsage: "at-will", actionType: "standard", powerLevel: 3, range: "Ranged spell", target: "Escalation die even or not in play: one nearby enemy. Die odd: 1d3 nearby enemies in a group.", attack: "[[d20+@int.mod+@lvl]] vs. PD", hit: "Die even: [[2d8]] force damage. Die odd: [[3d4]] lightning damage.", spellLevel3: "[[4d6]] force damage, or [[2d12]] lightning damage." }),
      P("Ray of Frost", { powerType: "spell", powerUsage: "at-will", actionType: "standard", powerLevel: 3, range: "Ranged spell", target: "One nearby or far-away enemy.", attack: "[[d20+@int.mod+@lvl]] vs. PD", hit: "[[2d8]] cold damage.", miss: "[[@lvl]] damage.", spellLevel3: "[[4d6]] damage.",
        feats: { 0: { description: { value: "When the attack roll is a natural even hit and the target is staggered after taking the damage, the target is also dazed until the end of your next turn." }, isActive: { value: true }, tier: { value: "adventurer" }, quantity: { value: null } } } }),
      P("Color Spray", { powerType: "spell", powerUsage: "cyclic", actionType: "standard", powerLevel: 3, quantity: 1, maxQuantity: "1", range: "Close-quarters spell", target: "1d4 nearby enemies in a group.", attack: "[[d20+@int.mod+@lvl]] vs. MD", hit: "[[2d8]] psychic damage. A target that has 10 hit points or fewer after the damage is also weakened until the end of your next turn.", spellLevel3: "[[2d12]] damage; 16 hp." }),
      P("Counter-magic", { powerType: "spell", powerUsage: "once-per-battle", actionType: "interrupt", quantity: 1, maxQuantity: "1", range: "Close-quarters spell", trigger: "A nearby creature you can see starts to use magic: it casts a spell, breathes, or sets off an optional magical power or defense.", target: "The nearby creature using the magic.", attack: "[[d20+@int.mod+@lvl]] vs. MD", hit: LONG_HIT, special: "Action cost: if the magic stays cancelled, holding the counter costs you your next move action.",
        feats: { 0: { description: { value: "You can cast the spell one more time each arc." }, isActive: { value: true }, tier: { value: "adventurer" }, quantity: { value: null } },
          1: { description: { value: "Double- and triple-strength targets make their saves one step harder." }, isActive: { value: true }, tier: { value: "champion" }, quantity: { value: null } },
          2: { description: { value: "Epic text not taken." }, isActive: { value: false }, tier: { value: "epic" }, quantity: { value: null } } } }),
      P("Shield", { powerType: "spell", powerUsage: "recharge", actionType: "free", recharge: 11, quantity: 0, maxQuantity: "1", range: "Close-quarters spell", trigger: "An attack hits your AC.", effect: "The attacker rolls the attack again, and you choose which of the two rolls counts." }),
      P("Acid Arrow", { powerType: "spell", powerUsage: "daily", actionType: "standard", quantity: 0, maxQuantity: "1", powerLevel: 3, target: "One nearby or far-away creature.", attack: "[[d20+@int.mod+@lvl]] vs. PD", hit: "[[2d12]] acid damage, and 5 ongoing acid damage.", spellLevel3: "[[5d8]] damage, and 5 ongoing damage." }),
      P("Lightning Bolt", { powerType: "spell", powerUsage: "daily", actionType: "standard", quantity: 1, maxQuantity: "1", target: "1d3 + 1 nearby enemies, in a group or in a rough line.", attack: "[[d20+@int.mod+@lvl]] vs. PD", hit: "[[4d10]] lightning damage.", miss: "Half damage." }),
      P("Evocation", { powerType: "talent", powerUsage: "once-per-battle", actionType: "quick", quantity: 1, maxQuantity: "1", effect: "Once per battle, when the escalation die is 2 or higher, you can spend a quick action to add one more target to a spell that targets PD." }),
      P("Cantrip Mastery", { powerType: "feature", powerUsage: "at-will", effect: "You can cast cantrips as quick actions." })
    ], [
      { name: "Dazed", statuses: ["dazed"], flags: { archmage: { duration: "NormalSaveEnds" } }, changes: [{ key: "system.attributes.attackMod.value", mode: 2, value: "-4" }] },
      { name: "Fire", flags: { archmage: { ongoingDamage: 5, ongoingDamageType: "fire", duration: "NormalSaveEnds" } } },
      { name: "Abjuration", flags: { archmage: { duration: "EndOfNextTurn" } }, changes: ["ac", "pd", "md"].map(k => ({ key: `system.attributes.${k}.value`, mode: 2, value: "4" })) }
    ], { lvl: 3, ed: 2, int: { mod: 4 }, dex: { mod: 2 }, str: { mod: 0 }, atk: { mod: -4 }, wpn: { m: { dice: "3d4" }, r: { dice: "3d6" } } });

    const fighter = mkActor("ftr", "Torvi Ashgrip", baseSys({
      kin: "Dwarf", cls: "fighter", lvl: 5, out: "Carries the only key to a vault that no longer exists, and is sure it will again.",
      hp: 41, max: 96, temp: 8, rec: [6, 9], recF: "5d10+8", recAvg: 36, ac: 22, pd: 19, md: 16, init: 7, crit: 1,
      ab: { str: abil(20, 5), con: abil(18, 4), dex: abil(15, 2), int: abil(10, 0), wis: abil(13, 1), cha: abil(12, 1) },
      icons: [["The Dwarf King", "Positive", 2, [6, 0]], ["The Emperor", "Conflicted", 1, [0]]],
      bgs: [["Tunnel fighter", 4]], inc: { feat: true, hp: true },
      perCombat: { momentum: { enabled: true, current: true } }
    }), [
      P("Greataxe", { powerType: "power", powerUsage: "at-will", actionType: "standard", group: "Basic attacks", target: "One enemy.", attack: "[[d20+@str.mod+@lvl]] vs. AC", hit: "[[@wpn.m.dice+@str.dmg]] damage.", miss: "[[@lvl]] damage." }),
      P("Longbow", { powerType: "power", powerUsage: "at-will", actionType: "standard", group: "Basic attacks", target: "One enemy.", attack: "[[d20+@dex.mod+@lvl]] vs. AC", hit: "[[@wpn.r.dice+@dex.mod]] damage." }),
      P("Defensive Fighting", { powerType: "flexible", powerUsage: "at-will", trigger: "A natural odd hit or miss, or a natural even hit.", effect: "Odd hit or miss: +1 AC until the end of your next turn." }),
      P("Steady Iron", { powerType: "flexible", powerUsage: "once-per-battle", quantity: 1, maxQuantity: "2", trigger: "A natural even hit, or a natural even miss.", effect: "Even hit: you gain [[@con.dmg]] temporary hit points." }),
      P("Grit & Scrap", { powerType: "power", powerUsage: "once-per-battle", actionType: "standard", quantity: 1, maxQuantity: "1", range: "Melee attack", target: "One enemy.", attack: "[[d20+@str.mod+@lvl]] vs. AC", hit: "[[@wpn.m.dice+@str.dmg]] damage. You gain +2 to all defenses until the end of your next turn.", miss: "[[@lvl]] damage.",
        feats: { 0: { description: { value: "If the attack misses, you can use the maneuver again later in the battle." }, isActive: { value: true }, tier: { value: "adventurer" }, quantity: { value: null } },
          1: { description: { value: "While you have one or more Skulls, you have one more use of the maneuver each battle." }, isActive: { value: true }, tier: { value: "champion" }, quantity: { value: null } } } }),
      P("Poised Defense", { powerType: "power", powerUsage: "once-per-battle", actionType: "standard", quantity: 1, maxQuantity: "1", target: "One enemy.", attack: "[[d20+@str.mod+@lvl]] vs. AC", hit: "[[@wpn.m.dice+@str.dmg]] damage.", hitEven: "You can heal using a recovery.", miss: "[[@lvl]] damage." }),
      P("Battle Drill", { powerType: "power", powerUsage: "daily", actionType: "standard", quantity: 1, maxQuantity: "1", range: "Melee attack", target: "One enemy.", attack: "[[d20+@str.mod+@lvl]] vs. AC", hit: "[[@wpn.m.dice+@str.dmg]] damage, and you make a bonus attack.", special: "You can't use your Cleave talent in the same turn as this maneuver." }),
      P("Heavy Warrior", { powerType: "talent", powerUsage: "once-per-battle", actionType: "free", quantity: 1, maxQuantity: "1", effect: "Once per battle, while you wear heavy armor: when an attack hits your AC, you take half damage from it." }),
      { name: "Plate armor", type: "equipment", system: { isActive: true, attributes: { ac: { bonus: 1 } }, powerUsage: { value: "" }, quantity: { value: null } } },
      { name: "Rope", type: "loot", system: { quantity: { value: 2 }, price: { value: "1 gp" } } }
    ], [
      { name: "Vulnerable", statuses: ["vulnerable"], flags: { archmage: { duration: "HardSaveEnds" } } }
    ], { lvl: 5, ed: 2, str: { mod: 5, dmg: 10 }, con: { mod: 4, dmg: 8 }, dex: { mod: 2 }, atk: { mod: 0 }, wpn: { m: { dice: "5d10" }, r: { dice: "5d8" } } });

    /* ---- 1. registration follows the feature ---- */
    await game.settings.set(M, "archmageSheet_enabled", false);
    await game.settings.set(M, "archmageSheet_enabled", true);
    await settle();
    out.registered = registered.map(x => [x.scope, x.name, x.types.join(), x.makeDefault, x.label]);
    const Sheet = registered[0]?.cls;

    /* ---- 2. the wizard, light ---- */
    const wl = await new Sheet({ document: wizard, id: "wiz-light", position: { width: 860, height: 980, left: 10, top: 10 } }).render(true);
    wl.element.classList.add("themed", "theme-light");
    await settle(150);
    const q = (app, s) => app.element.querySelector(s);
    const qa = (app, s) => [...app.element.querySelectorAll(s)];
    const txt = e => e?.textContent.replace(/\s+/g, " ").trim();
    out.wizHeader = [txt(q(wl, ".l13a-nm")), txt(q(wl, ".l13a-sub")), txt(q(wl, ".l13a-lvl b")), qa(wl, ".l13a-tri i").length + "/" + qa(wl, ".l13a-tri i.on").length];
    out.wizHp = [q(wl, ".l13a-hpv").value, txt(q(wl, ".l13a-hp-sub"))];
    out.wizDefs = qa(wl, ".l13a-shield").map(e => txt(e));
    out.wizInit = txt(q(wl, ".l13a-init"));
    out.wizEd = [txt(q(wl, ".l13a-ed")), txt(q(wl, ".l13a-par"))];
    out.wizConds = qa(wl, ".l13a-cnd").map(txt);
    out.wizRec = txt(q(wl, ".l13a-rdie"));
    out.wizAbil = qa(wl, ".l13a-ab").map(txt);
    out.wizIcons = qa(wl, ".l13a-ic").map(e => [txt(e), e.querySelectorAll(".l13a-die.six").length]);
    out.wizStrip = txt(q(wl, ".l13a-strip"));
    out.wizGroups = qa(wl, ".l13a-gn").map(txt);
    out.wizRows = qa(wl, ".l13a-pr:not(.u-action)").map(e => txt(e));
    out.spent = qa(wl, ".l13a-item.spent .l13a-n").map(txt);
    const rowOf = (app, name) => qa(app, ".l13a-item").find(e => txt(e.querySelector(".l13a-n, .l13a-t")) === name);

    /* ---- 3. expand and collapse a power; long text ---- */
    rowOf(wl, "Counter-magic").querySelector('[data-action="toggleCard"]').click();
    await settle(150);
    const cm = rowOf(wl, "Counter-magic");
    out.cardFields = [...cm.querySelectorAll(".l13a-fx")].map(e => txt(e).slice(0, 22));
    out.cardHead = txt(cm.querySelector(".l13a-pc-h"));
    out.cardFeats = [...cm.querySelectorAll(".l13a-feat .l13a-tier")].map(txt);
    const hitFx = cm.querySelector('[data-fx$=".hit"]');
    out.longClip = [hitFx.classList.contains("long"), hitFx.classList.contains("clip")];
    hitFx.click();
    await settle();
    out.longOpen = hitFx.classList.contains("clip");
    hitFx.click();
    await settle();
    out.longClosedAgain = hitFx.classList.contains("clip");
    hitFx.click();   // leave it open for the screenshot
    rowOf(wl, "Color Spray").querySelector('[data-action="toggleCard"]').click();
    await settle(150);
    out.colorSpray = txt(rowOf(wl, "Color Spray").querySelector(".l13a-pc-h"));
    // collapse and re-open Color Spray, clicking the header's usage text and then the row's summary (not the name):
    // the whole row and the whole header open and close the card
    rowOf(wl, "Color Spray").querySelector(".l13a-pc-h .l13a-us").click();
    await settle(150);
    out.collapsedAgain = !!rowOf(wl, "Color Spray").querySelector(".l13a-pr");
    rowOf(wl, "Color Spray").querySelector(".l13a-pr .l13a-s").click();
    await settle(150);
    out.reopenedByRow = !!rowOf(wl, "Color Spray").querySelector(".l13a-pc-h");

    /* ---- 4. a use pip, a roll, the recharge, rail buttons ---- */
    rowOf(wl, "Lightning Bolt").querySelector('[data-action="spendUse"]').click();
    await settle(150);
    out.lightning = [wizard.items.find(i => i.name === "Lightning Bolt").system.quantity.value, rowOf(wl, "Lightning Bolt").classList.contains("spent")];
    // right-click restores
    rowOf(wl, "Lightning Bolt").querySelector('[data-action="restoreUse"]').click();
    await settle(150);
    out.lightningBack = wizard.items.find(i => i.name === "Lightning Bolt").system.quantity.value;
    out.calls.length = 0;
    rowOf(wl, "Ray of Frost").querySelector('[data-action="rollItem"]').click();
    rowOf(wl, "Shield").querySelector('[data-action="recharge"]').click();
    q(wl, '[data-action="recovery"]').click();
    q(wl, '[data-action="initiative"]').click();
    q(wl, '[data-action="ability"][data-ability="int"]').click();
    q(wl, '.l13a-cnd [data-action="save"]').click();
    q(wl, '[data-action="disengage"]').click();
    q(wl, '[data-action="iconRoll"]').click();
    q(wl, '[data-action="rest"][data-rest="quick"]').click();
    await settle();
    out.rollCalls = [...out.calls];
    q(wl, '[data-action="turnAction"][data-key="std"]').click();
    await settle(150);
    out.stdUsed = q(wl, '[data-action="turnAction"][data-key="std"]').classList.contains("used");
    // filter: arc only
    q(wl, '[data-action="filter"][data-filter="arc"]').click();
    await settle(150);
    out.arcOnly = qa(wl, ".l13a-grp[data-group] .l13a-item").map(e => txt(e.querySelector(".l13a-n, .l13a-t")));
    q(wl, '[data-action="filter"][data-filter="all"]').click();
    await settle(150);

    /* ---- 5. the same sheet in dark ---- */
    const wd = await new Sheet({ document: wizard, id: "wiz-dark", position: { width: 860, height: 980, left: 890, top: 10 } }).render(true);
    wd.element.classList.add("themed", "theme-dark");
    wd._open = new Set(wl._open); wd._openFx = new Set(wl._openFx);
    await wd.render();
    await settle(200);
    out.darkPaper = getComputedStyle(q(wd, ".l13a-sheet")).backgroundColor;
    out.lightPaper = getComputedStyle(q(wl, ".l13a-sheet")).backgroundColor;
    out.fontHead = getComputedStyle(q(wl, ".l13a-nm")).fontFamily;
    window.__t = { wl, wd, wizard, fighter, Sheet, registered, unregistered, out };
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, "test103-wizard.png"), clip: { x: 0, y: 0, width: 1770, height: 1000 } });

  if (SHOTS) {
    const shoot = async (file, who, set, w = 1060, h = 820) => {
      await page.evaluate(async ([who, set, w, h]) => {
        const { Sheet } = window.__t, app = new Sheet({ document: window.__t[who], id: "shot", position: { width: w, height: h, left: 10, top: 10 } });
        Object.assign(app, { _tab: set.tab ?? "combat", _edit: !!set.edit, _open: new Set(window.__t[who].items.filter(i => set.open?.includes(i.name)).map(i => i.id)) });
        await app.render(true);
        app.element.style.zIndex = 9999;
        window.__shot = app;
        app.element.classList.add("shot");
      }, [who, set, w, h]);
      await page.waitForTimeout(250);
      await page.locator(".lucd20-13a-sheet.shot").screenshot({ path: path.join(SHOTS, `${file}.png`) });
      await page.evaluate(() => window.__shot.close());
    };
    await shoot("s1-combat", "wizard", { open: ["Counter-magic"] });
    for (const tab of ["features", "iconsBackgrounds", "gear", "notes"]) await shoot(`s2-${tab}`, "wizard", { tab });
    await shoot("s3-fighter", "fighter", { open: ["Grit & Scrap", "Poised Defense"] });
    await shoot("s3-gear", "fighter", { tab: "gear", edit: true });
    for (const tab of ["combat", "features", "iconsBackgrounds", "notes"]) await shoot(`s4-edit-${tab}`, "wizard", { tab, edit: true });
    await shoot("s5-860", "wizard", {}, 860, 700);
    await shoot("s5-640", "wizard", {}, 640, 620);
    await shoot("s5-1500", "wizard", {}, 1500, 960);
  }

  // Assertions (phase 1)
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(r.reopenedByRow, true, "a click on the row's text opens the card");
  assert.deepStrictEqual(r.registered[0], ["lucd20-automations", "LucD20ArchmageCharacterSheet", "character", false, "LucD20 13th Age"]);
  assert.deepStrictEqual(r.wizHeader.slice(0, 2), ["Corin Vale", "Human wizard"]);
  assert.strictEqual(r.wizHeader[2], "3");
  assert.strictEqual(r.wizHeader[3], "4/1");
  assert.strictEqual(r.wizHp[0], "27");
  assert.ok(/staggered at 22dead at −22/.test(r.wizHp[1]), r.wizHp[1]);
  assert.deepStrictEqual(r.wizDefs, ["19▲4PD", "19▲4AC", "20▲4MD"]);
  assert.strictEqual(r.wizInit, "+5Init");
  assert.deepStrictEqual(r.wizEd, ["2", "+2 to attacks, even"]);
  assert.deepStrictEqual(r.wizConds, ["Dazedsave 11+", "5 ongoing firesave 11+", "AbjurationEnd of next turn"]);
  assert.strictEqual(r.wizRec, "Roll 3d6+3");
  assert.deepStrictEqual(r.wizAbil.slice(0, 3), ["+0STR10", "+3CON16", "+2DEX15"]);
  assert.deepStrictEqual(r.wizIcons[0], [ART ? "+ 6–" : "A+ 6–", 1], "without the book's symbols an icon shows its letter");
  assert.ok(/^StandardMoveQuickInterrupt Crit 20 Cantrips/.test(r.wizStrip), r.wizStrip);
  assert.deepStrictEqual(r.wizGroups, ["Basic attacks", "Combat actions", "Spells", "Talents"]);
  assert.ok(r.wizRows.some(t => t === "STD Dagger+1▼ vs AC · 3d4+2"), r.wizRows.join(" | "));
  assert.ok(r.wizRows.some(t => t === "STD Ray of Frost+3▼ vs PD · 4d6 cold"), "dice from the 3rd-level line, type from Hit");
  assert.ok(r.wizRows.some(t => t === "STD Mana Storm+3▼ vs PD · 4d6 force, 2d12 lightning"));
  assert.ok(r.wizRows.some(t => /^FREE ShieldTrigger An attack hits your AC\. Recharge 11\+$/.test(t)), "a power without an attack: its first field");
  assert.ok(r.wizRows.some(t => /^STD Color Spray\+3▼ vs MD · 2d12 psychic free now/.test(t)), "cyclic at an even die");
  assert.deepStrictEqual(r.spent, ["Shield", "Acid Arrow"]);
  assert.deepStrictEqual(r.cardFields, ["Trigger: A nearby crea", "Target: The nearby cre", "Attack: +3▼ vs. MD", "Hit: The spell or powe", "Special: Action cost: ", "You can cast the spell", "Double- and triple-str"]);
  assert.ok(/^INTCounter-magic Per Battle/.test(r.cardHead), r.cardHead);
  assert.deepStrictEqual(r.cardFeats, ["A", "C"], "untaken feats are hidden in play mode");
  assert.deepStrictEqual(r.longClip, [true, true]);
  assert.strictEqual(r.longOpen, false);
  assert.strictEqual(r.longClosedAgain, true);
  assert.ok(/Color Spray Cyclic free now/.test(r.colorSpray), r.colorSpray);
  assert.strictEqual(r.collapsedAgain, true);
  assert.deepStrictEqual(r.lightning, [0, true]);
  assert.strictEqual(r.lightningBack, 1);
  assert.deepStrictEqual(r.rollCalls, ["roll:Ray of Frost:true", "recharge:Shield", "recovery:true", "init:Corin Vale", "ability:int:", "save:normal", "disengage", "icon:i1", "rest:quick"]);
  assert.strictEqual(r.stdUsed, true);
  assert.deepStrictEqual(r.arcOnly, ["Acid Arrow", "Lightning Bolt"]);
  assert.strictEqual(r.darkPaper, r.lightPaper, "one look for both themes");
  console.log("PHASE 103a CHECKS PASSED");

  /* ---- Phase b: the fighter (light and dark), edit mode, the other tabs, limited, switching off ---- */
  const r2 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 120) => new Promise(res => setTimeout(res, ms));
    const { wl, wd, wizard, fighter, Sheet, unregistered, out: o1 } = window.__t;
    const out = {};
    const q = (app, s) => app.element.querySelector(s);
    const qa = (app, s) => [...app.element.querySelectorAll(s)];
    const txt = e => e?.textContent.replace(/\s+/g, " ").trim();
    await wl.close(); await wd.close();
    const fl = await new Sheet({ document: fighter, id: "ftr-light", position: { width: 860, height: 980, left: 10, top: 10 } }).render(true);
    fl.element.classList.add("themed", "theme-light");
    const fd = await new Sheet({ document: fighter, id: "ftr-dark", position: { width: 860, height: 980, left: 890, top: 10 } }).render(true);
    fd.element.classList.add("themed", "theme-dark");
    for (const app of [fl, fd]) {
      app._open.add(fighter.items.find(i => i.name === "Grit & Scrap").id);
      app._open.add(fighter.items.find(i => i.name === "Poised Defense").id);
      await app.render();
    }
    await settle(200);
    const rowOf = (app, name) => qa(app, ".l13a-item").find(e => txt(e.querySelector(".l13a-n, .l13a-t")) === name);
    out.temp = txt(q(fl, ".l13a-tmpin"));
    out.hpFill = q(fl, ".l13a-fill").className;
    out.hpSub = txt(q(fl, ".l13a-hp-sub"));
    out.strip = txt(q(fl, ".l13a-strip"));
    out.groups = qa(fl, ".l13a-gn").map(txt);
    out.basics = qa(fl, ".l13a-grp:nth-of-type(2) .l13a-item, .l13a-grp .l13a-list")[0] && qa(fl, ".l13a-list")[0].children.length;
    out.greataxe = txt(rowOf(fl, "Greataxe"));
    out.flex = txt(rowOf(fl, "Steady Iron"));
    out.poised = [...rowOf(fl, "Poised Defense").querySelectorAll(".l13a-fx")].map(e => [e.classList.contains("trg"), txt(e).slice(0, 12)]);
    out.gritFeats = [...rowOf(fl, "Grit & Scrap").querySelectorAll(".l13a-feat")].map(e => e.className);
    // momentum toggle writes the stored field
    o1.calls.length = 0;
    q(fl, '[data-action="resToggle"]').click();
    await settle();
    out.momentum = [fighter.system.resources.perCombat.momentum.current, o1.calls[0]];

    // a pip's right-click restores (Steady Iron 1 of 2)
    const pip = rowOf(fl, "Steady Iron").querySelector('[data-action="spendUse"]');
    pip.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    await settle();
    out.steady = fighter.items.find(i => i.name === "Steady Iron").system.quantity.value;

    // form: HP typed in is saved to the stored field
    const hp = q(fl, 'input[name="system.attributes.hp.value"]');
    hp.value = "30"; hp.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    out.hpSaved = fighter.system.attributes.hp.value;

    // edit mode: inputs, feats with untaken ones, create / delete / import
    o1.calls.length = 0;
    q(fl, '[data-action="toggleEdit"]').click();
    await settle(200);
    out.editInputs = ["name", "system.details.race.value", "system.attributes.level.value", "system.abilities.str.value"].map(n => !!q(fl, `input[name="${n}"]`));
    // a click in an ability's score edits it, beside it rolls; one field for the HP maximum
    q(fl, 'input[name="system.abilities.str.value"]').click();
    const quiet = o1.calls.length;
    q(fl, '[data-ability="str"] .l13a-k').click();
    await settle();
    out.editAbility = [quiet, [...o1.calls]];
    o1.calls.length = 0;
    for (const s of [fighter.system, fighter._source?.system]) if (s) s.attributes.hp.automatic = false;
    q(fl, '[data-action="toggleEdit"]').click();
    await settle(200);
    q(fl, '[data-action="toggleEdit"]').click();
    await settle(200);
    out.maxFields = qa(fl, 'input[name="system.attributes.hp.max"]').length;
    for (const s of [fighter.system, fighter._source?.system]) if (s) s.attributes.hp.automatic = true;
    q(fl, '[data-action="itemCreate"][data-power-type="spell"], .l13a-grp[data-group] [data-action="itemCreate"]').click();
    rowOf(fl, "Battle Drill").querySelector('[data-action="itemDelete"]').click();
    q(fl, '[data-action="importPowers"]').click();
    await settle();
    out.editCalls = [...o1.calls];
    // play mode has no inputs for build data
    q(fl, '[data-action="toggleEdit"]').click();
    await settle(200);
    out.playInputs = qa(fl, 'input[name]').map(i => i.name);

    // other tabs
    const tabTexts = {};
    for (const t of ["features", "iconsBackgrounds", "gear", "notes"]) {
      q(fl, `[data-action="showTab"][data-tab="${t}"]`).click();
      await settle(200);
      tabTexts[t] = txt(q(fl, ".l13a-scroll")).slice(0, 320);
    }
    out.tabs = tabTexts;
    q(fl, '[data-action="showTab"][data-tab="gear"]').click();
    await settle(200);
    q(fl, '[data-action="toggleActive"]').click();
    await settle();
    out.armorActive = fighter.items.find(i => i.name === "Plate armor").system.isActive;
    q(fl, '[data-action="showTab"][data-tab="combat"]').click();
    await settle(200);
    window.__t2 = { fl, fd };

    // 0 HP: skulls and the death save
    return out;
  });
  console.log(JSON.stringify(r2, null, 1));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(__dirname, "test103-fighter.png"), clip: { x: 0, y: 0, width: 1770, height: 1000 } });

  // Typing in a field while the encounter changes: nothing half-typed is saved, and the redraw comes afterwards.
  const HP = '#actor-typing input[name="system.attributes.hp.value"], .lucd20-13a-sheet.typing input[name="system.attributes.hp.value"]';
  await page.evaluate(async () => {
    const { fighter, Sheet } = window.__t;
    const app = window.__typing = await new Sheet({ document: fighter, id: "typing", position: { width: 860, height: 700, left: 10, top: 10 } }).render(true);
    app.element.classList.add("typing");
    app.element.style.zIndex = 9999;
    window.__hp0 = fighter.system.attributes.hp.value;
  });
  await page.waitForTimeout(200);
  const combatUpdate = async () => {
    await page.evaluate(() => { __typing.element.querySelector(".l13a-rail").dataset.old = "1"; Hooks.callAll("updateCombat", { combatants: [], getFlag() {} }, { turn: 1 }); });
    await page.waitForTimeout(400);
    return page.evaluate(() => [Number(__t.fighter.system.attributes.hp.value) === Number(__hp0), !__typing.element.querySelector(".l13a-rail").dataset.old]);
  };
  const typing = {};
  await page.click(HP);
  typing.focusedOnly = await combatUpdate();
  await page.click(HP);
  await page.keyboard.press("Control+A");
  await page.keyboard.type("3");
  typing.half = await combatUpdate();
  await page.keyboard.type("5");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(500);
  typing.saved = await page.evaluate(() => [Number(__t.fighter.system.attributes.hp.value), !__typing.element.querySelector(".l13a-rail").dataset.old]);
  // A text editor open: the redraw waits until it has saved.
  typing.editor = await page.evaluate(async () => {
    window.__hp0 = __t.fighter.system.attributes.hp.value;
    const pm = document.createElement("prose-mirror");
    pm.innerHTML = '<div class="ProseMirror" contenteditable="true">text</div>';
    __typing.element.querySelector(".window-content").append(pm);
    return true;
  });
  typing.editorOpen = await combatUpdate();
  await page.evaluate(() => __typing.element.querySelector("prose-mirror").dispatchEvent(new Event("save", { bubbles: true })));
  await page.waitForTimeout(400);
  typing.editorSaved = await page.evaluate(() => !__typing.element.querySelector("prose-mirror"));
  await page.evaluate(async () => { const a = __typing.document.system.attributes; await __typing.close(); a.hp.value = 30; });
  console.log("typing", JSON.stringify(typing));
  assert.deepStrictEqual(typing, { focusedOnly: [true, true], half: [true, false], saved: [35, true], editor: true, editorOpen: [true, false], editorSaved: true });

  const r3 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 120) => new Promise(res => setTimeout(res, ms));
    const { fighter, Sheet, unregistered, out: o1 } = window.__t;
    const { fl, fd } = window.__t2;
    const out = {};
    const q = (app, s) => app.element.querySelector(s);
    const qa = (app, s) => [...app.element.querySelectorAll(s)];
    const txt = e => e?.textContent.replace(/\s+/g, " ").trim();
    // At 0 HP or below: skulls and the death save.
    fighter.system.attributes.hp.value = -6;
    fighter.system.attributes.hp.temp = 0;
    fighter.system.attributes.saves.deathFails.value = 2;
    await fl.render(); await fd.render();
    await settle(200);
    out.skulls = qa(fl, ".l13a-skull.on").length + "/" + qa(fl, ".l13a-skull").length;
    out.dying = txt(q(fl, ".l13a-hp-sub"));
    o1.calls.length = 0;
    q(fl, '[data-action="deathSave"]').click();
    await settle();
    out.deathCall = o1.calls[0];
    out.fill = q(fl, ".l13a-fill").getAttribute("style");
    // Escalation die 0
    fighter.system.attributes.escalation.value = 0;
    await fl.render();
    await settle(150);
    out.ed0 = [q(fl, ".l13a-ed").className, txt(q(fl, ".l13a-par"))];
    // Limited: only the header and the biography.
    const limited = { ...fighter, id: "lim", isOwner: false, limited: true, testUserPermission: () => false, items: fighter.items, effects: fighter.effects };
    const lim = await new Sheet({ document: limited, id: "lim-sheet", position: { width: 600, height: 400, left: 1100, top: 500 } }).render(true);
    await settle(200);
    out.limited = { numbers: !!q(lim, ".l13a-vit, .l13a-icons, .l13a-adv"), tabs: !!q(lim, ".l13a-tabs"), bio: txt(q(lim, ".l13a-limited")), edit: !!q(lim, '[data-action="toggleEdit"]') };
    await lim.close();
    // Observer (not owner): everything shown, nothing to click.
    const observer = { ...fighter, id: "obs", isOwner: false, limited: false, testUserPermission: () => true };
    Object.defineProperty(observer, "appliedEffects", { get() { return fighter.effects; } });
    const ob = await new Sheet({ document: observer, id: "obs-sheet", position: { width: 860, height: 600, left: 900, top: 300 } }).render(true);
    await settle(200);
    out.observer = { rolls: qa(ob, '[data-action="rollItem"]').length, inputs: qa(ob, "input[name]").length, edit: !!q(ob, '[data-action="toggleEdit"]'), rows: qa(ob, ".l13a-item").length };
    await ob.close();
    // Switching the feature off: unregistered, open sheets closed.
    const before = foundry.applications.instances.size;
    await game.settings.set(M, "archmageSheet_enabled", false);
    await settle(200);
    out.off = { unregistered: unregistered.map(x => [x.scope, x.name, x.types.join()]), open: [...foundry.applications.instances.values()].filter(a => a instanceof Sheet).length, before };
    await game.settings.set(M, "archmageSheet_enabled", true);
    await settle(100);
    return out;
  });
  console.log(JSON.stringify(r3, null, 1));

  assert.deepStrictEqual(errors, []);
  assert.ok(/^Temp/.test(r2.temp));
  assert.ok(/stag/.test(r2.hpFill));
  assert.ok(/^Staggered/.test(r2.hpSub), r2.hpSub);
  assert.ok(/Crit 19\+ ✓Momentum$/.test(r2.strip), r2.strip);
  assert.deepStrictEqual(r2.groups, ["Basic attacks", "Combat actions", "Powers", "Flexible attacks", "Talents"]);
  assert.strictEqual(r2.greataxe, "STD Greataxe+10 vs AC · 5d10+10");
  assert.ok(/^Steady IronTrigger A natural even hit/.test(r2.flex), r2.flex);
  assert.deepStrictEqual(r2.poised.map(x => x[0]), [false, false, false, true, false]);
  assert.deepStrictEqual(r2.gritFeats, ["l13a-feat t-adventurer", "l13a-feat t-champion"]);
  assert.deepStrictEqual(r2.momentum, [false, 'actorUpdate:{"system.resources.perCombat.momentum.current":false}']);
  assert.strictEqual(r2.steady, 2);
  assert.strictEqual(Number(r2.hpSaved), 30);
  assert.deepStrictEqual(r2.editInputs, [true, true, true, true]);
  assert.ok(r2.editCalls.some(c => c.startsWith("create:")), r2.editCalls);
  assert.ok(r2.editCalls.includes(`delete:${"i" + (r2.editCalls.find(c => c.startsWith("delete:")) ?? "").slice(8)}`));
  assert.ok(r2.editCalls.includes("import"));
  assert.strictEqual(r2.editAbility[0], 0);
  assert.strictEqual(r2.editAbility[1].length, 1, r2.editAbility[1]);
  assert.strictEqual(r2.maxFields, 1);
  assert.deepStrictEqual(r2.playInputs, ["system.attributes.hp.value", "system.attributes.hp.temp"]);
  assert.ok(/Class features.*Talents.*Heavy Warrior.*Incremental advances/.test(r2.tabs.features), r2.tabs.features);
  assert.ok(/One unique thing.*Icon relationships.*The Dwarf King.*Positive, 2 points.*Backgrounds.*\+4 ?Tunnel fighter/.test(r2.tabs.iconsBackgrounds), r2.tabs.iconsBackgrounds);
  assert.ok(/Platinum.*Gold.*Equipment.*Plate armor\+1 AC.*Loot and tools.*Rope.*Effects.*Vulnerable/.test(r2.tabs.gear), r2.tabs.gear);
  assert.ok(/Biography Born under the third moon/.test(r2.tabs.notes), r2.tabs.notes);
  assert.strictEqual(r2.armorActive, false);
  assert.strictEqual(r3.skulls, "2/5");
  assert.ok(/^Dying/.test(r3.dying));
  assert.strictEqual(r3.deathCall, "save:death");
  assert.ok(/right:0/.test(r3.fill));
  assert.deepStrictEqual(r3.ed0, ["l13a-ed zero", "not in play"]);
  assert.deepStrictEqual(r3.limited, { numbers: false, tabs: false, bio: "One unique thingCarries the only key to a vault that no longer exists, and is sure it will again. Born under the third moon.", edit: false });
  assert.deepStrictEqual(r3.observer, { rolls: 0, inputs: 0, edit: false, rows: r3.observer.rows });
  assert.ok(r3.observer.rows > 5);
  assert.deepStrictEqual(r3.off.unregistered[0], ["lucd20-automations", "LucD20ArchmageCharacterSheet", "character"]);
  assert.strictEqual(r3.off.open, 0);
  console.log("PHASE 103b CHECKS PASSED");

  // ---- the audit's last batch (PLAN §33.24) ----
  const r9 = await page.evaluate(async () => {
    const { wizard, fighter, Sheet, registered, unregistered } = window.__t;
    const M = "lucd20-automations", out = {};
    const settle = (ms = 150) => new Promise(res => setTimeout(res, ms));
    const txt = e => e?.textContent.replace(/\s+/g, " ").trim();
    for (const app of [...foundry.applications.instances.values()]) await app.close?.();
    const mod = await import(`/modules/${M}/scripts/systems/archmage/sheet.js`);
    const data = { str: { mod: 5 }, dex: { mod: 3 }, lvl: 4 };
    out.bonus = ["d20+max(@str.mod,@dex.mod)+@lvl", "d20+{@str.mod,@dex.mod}kh+@lvl", "d20+@str.mod+@lvl+1d4", "d20+@str.mod-1d4", "d20cs>=18+5[level]+0d6"].map(f => mod._test.condense(f, data, { dropD20: true })).map(x => [x.bonus, x.extra]);
    out.damage = [mod._test.condense("5d10+max(2,3)", data), mod._test.condense("2d6-1d4+1", data)];
    // Effects as V14 writes them (type, no mode).
    const def = wizard.effects.contents ?? wizard.effects;
    def.find(e => e.name === "Abjuration").changes = ["ac", "pd", "md"].map(k => ({ key: `system.attributes.${k}.value`, type: "add", value: "4" }));
    // A row's text: no GM secrets for an observer, entities and links read.
    const evo = wizard.items.find(i => i.name === "Cantrip Mastery");
    evo.system.powerType.value = "talent"; evo.system.powerUsage.value = "other"; evo.system.trigger = { value: "" };
    evo.system.effect = { value: 'Fire &amp; ice, see @UUID[Compendium.a.b.c]{Dazed}&nbsp;now<section class="secret">Cursed by the Lich King.</section>' };
    // What effects make of the level and name is shown, not saved.
    wizard._source = { name: "Corin (stored)", system: { ...wizard.system, attributes: { ...wizard.system.attributes, level: { value: 3 } } } };
    wizard.system = { ...wizard.system, attributes: { ...wizard.system.attributes, level: { value: 4 } } };
    wizard.system.details.out.value = "<p>Level [[@lvl]]</p>";
    const w = await new Sheet({ document: wizard, id: "w9", position: { width: 860, height: 900, left: 10, top: 10 } }).render(true);
    await settle();
    out.defs = [...w.element.querySelectorAll(".l13a-shield")].map(txt);
    // A shield says what it counts; where Int may stand in for Dex, the better of the two.
    const tips = async (int) => {
      const get = wizard.getFlag, ab = wizard.system.abilities;
      wizard.getFlag = (s, k) => (k === "dexToInt" ? true : get?.call(wizard, s, k));
      wizard.system = { ...wizard.system, abilities: { ...ab, dex: { ...ab.dex, mod: 4, nonKey: { mod: 4 } }, int: { ...ab.int, mod: int, nonKey: { mod: int } }, con: { ...ab.con, mod: 1, nonKey: { mod: 1 } }, wis: { ...ab.wis, mod: 5, nonKey: { mod: 5 } } } };
      const x = await new Sheet({ document: wizard, id: `wt${int}` }).render(true); await settle();
      const tip = [...x.element.querySelectorAll("[data-tooltip]")].map(e => e.dataset.tooltip).find(v => v.startsWith("AC counts"));
      await x.close(); wizard.getFlag = get; wizard.system = { ...wizard.system, abilities: ab };
      return tip;
    };
    out.acTips = [await tips(2), await tips(6)];
    out.tempTip = [...w.element.querySelectorAll("[data-tooltip]")].some(e => e.dataset.tooltip === "Temporary hit points");
    w.element.querySelector('[data-action="showTab"][data-tab="iconsBackgrounds"]').click();
    await settle();
    out.oneThing = txt(w.element.querySelector(".l13a-out"));
    // Features stand open; one that is shut is a row again.
    w.element.querySelector('[data-action="showTab"][data-tab="features"]').click();
    await settle();
    out.featuresOpen = w.element.querySelectorAll(".l13a-pr").length;
    w._shut.add(evo.id);
    await w.render();
    await settle();
    const row = () => txt([...w.element.querySelectorAll(".l13a-pr")].find(e => /Cantrip Mastery/.test(e.textContent)));
    out.rowOwner = row();
    wizard.isOwner = false;
    await w.render();
    await settle();
    out.rowObserver = row();
    wizard.isOwner = true;
    w._tab = "combat"; w._edit = true;
    await w.render();
    await settle();
    out.fields = ["name", "system.attributes.level.value"].map(n => w.element.querySelector(`[name="${n}"]`).value);
    // An emptied number field goes back to what it was.
    const hp = w.element.querySelector('[name="system.attributes.hp.value"]'), was = hp.value;
    const temp = w.element.querySelector('[name="system.attributes.hp.temp"]');
    hp.value = ""; hp.dispatchEvent(new Event("change", { bubbles: true }));
    temp.value = ""; temp.dispatchEvent(new Event("change", { bubbles: true }));
    out.emptied = [hp.value === was, temp.value];
    await settle();
    // Narrow: every tab stays inside.
    w.element.style.width = "480px";
    await settle();
    const tabs = w.element.querySelector(".l13a-tabs").getBoundingClientRect();
    out.narrow = [...w.element.querySelectorAll(".l13a-tabs button")].every(b => b.getBoundingClientRect().right <= tabs.right + 1);
    // An observer: Foundry disables every button; the tabs still work.
    await w.close();
    wizard.isOwner = false;
    const proto = Object.getPrototypeOf(Object.getPrototypeOf(Sheet)).prototype, render = proto._onRender;
    proto._onRender = async function (...args) { await render?.apply(this, args); for (const b of this.element.querySelectorAll("button")) b.disabled = true; };
    const o = await new Sheet({ document: wizard, id: "o9", position: { width: 860, height: 900, left: 10, top: 10 } }).render(true);
    await settle();
    out.observer = [o.element.querySelector('[data-action="showTab"]').disabled, o.element.querySelector('[data-action="initiative"]')?.disabled ?? true];
    if (render) proto._onRender = render; else delete proto._onRender;
    wizard.isOwner = true;
    // The share of the HP at which a feat lets a hero die.
    fighter.items[0].system.feats = { 0: { isActive: { value: true }, description: { value: "<p>You no longer die at negative hit points equal to half your maximum; you die at negative hit points equal to two-thirds of it.</p>" } } };
    const f = await new Sheet({ document: fighter, id: "f9", position: { width: 860, height: 900, left: 10, top: 10 } }).render(true);
    await settle();
    out.dead = txt(f.element.querySelector(".l13a-hp-sub"));
    // Off and quickly on again, with a sheet open: it stays registered.
    registered.length = 0; unregistered.length = 0;
    const order = [], cfg = foundry.applications.apps.DocumentSheetConfig, { registerSheet, unregisterSheet } = cfg;
    cfg.registerSheet = (...a) => { order.push("on"); registerSheet(...a); };
    cfg.unregisterSheet = (...a) => { order.push("off"); unregisterSheet(...a); };
    game.settings.set(M, "archmageSheet_enabled", false);
    game.settings.set(M, "archmageSheet_enabled", true);
    await settle(300);
    out.order = order;
    return out;
  });
  console.log(JSON.stringify(r9, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r9.bonus, [[9, ""], [9, ""], [9, "+1d4"], [5, "-1d4"], [5, ""]]);
  assert.deepStrictEqual(r9.damage, ["5d10+3", "2d6-1d4+1"]);
  assert.deepStrictEqual(r9.defs, ["19▲4PD", "19▲4AC", "20▲4MD"]);
  assert.strictEqual(r9.featuresOpen, 0);
  assert.strictEqual(r9.oneThing, "One unique thingLevel 3");
  assert.strictEqual(r9.tempTip, true);
  console.log("tips", r9.acTips);
  assert.match(r9.acTips[0], /DEX \+4.*here \+4/i);
  assert.match(r9.acTips[1], /INT \+6.*here \+5/i);
  assert.ok(/Fire & ice, see Dazed now Cursed by the Lich King\./.test(r9.rowOwner), r9.rowOwner);
  assert.ok(/Fire & ice, see Dazed now/.test(r9.rowObserver) && !/Lich/.test(r9.rowObserver), r9.rowObserver);
  assert.deepStrictEqual(r9.fields, ["Corin (stored)", "3"]);
  assert.deepStrictEqual(r9.emptied, [true, "0"]);
  assert.strictEqual(r9.narrow, true);
  assert.deepStrictEqual(r9.observer, [false, true]);
  assert.ok(/dead at −64/.test(r9.dead), r9.dead);
  assert.deepStrictEqual(r9.order, ["off", "on"]);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
