const { chromium } = require("playwright");
const assert = require("assert");

/**
 * Phase 105: 13th Age (archmage) — the audit's medium batch (PLAN §33.23): crit and ×2, vulnerability and half
 * damage on a miss, hit or miss kept as rolled, automatic mode waiting for the roller's client, a mob's bodies
 * (hidden, deleted), sources for the Encounter Report. Chat Cards' and the sheet's part: tests 102 and 103.
 */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const wait = ms => new Promise(res => setTimeout(res, ms));
    const registry = {};
    window.fromUuidSync = uuid => registry[uuid];
    CONFIG.ARCHMAGE = { is2e: true };
    CONFIG.statusEffects = [{ id: "vulnerable", name: "Vulnerable" }, { id: "dazed", name: "Dazed" }, { id: "weakened", name: "Weakened" }];
    window.__d100 = [];
    window.Roll = class { async evaluate() { this.total = window.__d100.shift() ?? 99; return this; } static fromJSON(json) { return Object.assign(new Roll(), JSON.parse(json)); } };
    const rollHTML = (total, natural, cls = "") => {
      const data = natural ? { formula: "d20+8", total, terms: [{ faces: 20, results: [{ result: natural, active: true }] }] }
        : { formula: String(total), total, terms: [{ class: "NumericTerm", number: total }] };
      return '<a class="inline-result ' + cls + '" data-roll="' + encodeURIComponent(JSON.stringify(data)) + '">' + total + '</a>';
    };
    game.user.isActiveGM = true;
    game.users = Object.assign([{ id: "u1", isGM: true }, { id: "p1", isGM: false }], { get(id) { return this.find(u => u.id === id); }, activeGM: null });
    let mid = 0, DELAY = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    const mkMsg = d => ({ id: "m" + (++mid), author: { id: "p1" }, isAuthor: false, flags: {}, whisper: [], ...d,
      getFlag(ns, k) { return this.flags[ns]?.[k]; },
      async setFlag(ns, k, v) { if (DELAY) await wait(DELAY); (this.flags[ns] ??= {})[k] = v; Hooks.callAll("updateChatMessage", this, { flags: { [ns]: { [k]: v } } }); },
      async unsetFlag(ns, k) { if (DELAY) await wait(DELAY); delete this.flags[ns]?.[k]; },
      async update(u) { if (DELAY) await wait(DELAY); for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); } });
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { const m = mkMsg(d); game.messages.push(m); return m; } };
    let eid = 0;
    const mkEffect = (actor, d) => ({ id: "e" + (++eid), active: true, ...structuredClone(d), statuses: new Set(d.statuses ?? []), parent: actor });
    const makeActor = (id, name, attrs, details = {}, statuses = []) => {
      const actor = { id, uuid: "Actor." + id, name, type: "npc",
        system: { attributes: { level: { value: 3 }, ...attrs }, details },
        effects: Object.assign([], { get(i) { return this.find(e => e.id === i); } }),
        get statuses() { return new Set(this.effects.filter(e => e.active).flatMap(e => [...e.statuses])); },
        async update(changes) {
          if (DELAY) await wait(DELAY);
          for (const [k, v] of Object.entries(changes)) {
            if (k === "system.attributes.hp.value" && !("system.attributes.hp.temp" in changes)) {
              const hp = this.system.attributes.hp; let delta = v - hp.value;
              if (delta < 0 && hp.temp) { const used = Math.min(hp.temp, -delta); hp.temp -= used; delta += used; }
              hp.value += delta;
            } else foundry.utils.setProperty(this, k, v);
          }
        },
        async createEmbeddedDocuments(_t, datas) { if (DELAY) await wait(DELAY); return datas.map(d => { const e = mkEffect(this, d); this.effects.push(e); return e; }); },
        async deleteEmbeddedDocuments(_t, ids) { for (const i of ids) this.effects.splice(this.effects.findIndex(e => e.id === i), 1); } };
      for (const s of statuses) actor.effects.push(mkEffect(actor, { name: s, statuses: [s] }));
      registry[actor.uuid] = actor;
      const token = { uuid: "Scene.s.Token." + id, name, actor, hidden: false };
      registry[token.uuid] = token;
      return { actor, token };
    };
    const hpOf = (v, max = 40) => ({ hp: { value: v, max, temp: 0 }, ac: { value: 16 }, pd: { value: 14 }, md: { value: 12 } });
    const hp = a => a.actor.system.attributes.hp.value;
    const A = await import("/modules/lucd20-automations/scripts/systems/archmage/apply.js");
    const S = await import("/modules/lucd20-automations/scripts/core/socket.js");
    const R = await import("/modules/lucd20-automations/scripts/core/registry.js");
    const out = {};
    const scene = { id: "s", tokens: [] };
    const mkToken = (id, name, actorId, x, { hpv = 9, role = "mook", hidden = false } = {}) => {
      const doc = { id, uuid: "Scene.s.Token." + id, name, actorId, actorLink: false, hidden, x, y: 0, parent: scene };
      const actor = { name, uuid: doc.uuid + ".Actor." + actorId, isToken: true, token: doc, effects: Object.assign([], { get() {} }),
        system: { attributes: { level: { value: 1 }, hp: { value: hpv, max: hpv, temp: 0 }, ac: { value: 16 } }, details: { role: { value: role } } },
        statuses: new Set(),
        async update(change) {
          if (DELAY) await wait(DELAY);
          const v = change["system.attributes.hp.value"];
          if (v === undefined || v === this.system.attributes.hp.value) return; // no change: no hook
          this.system.attributes.hp.value = v;
          if (v <= this.system.attributes.hp.max / 2) this.statuses.add("staggered"); else this.statuses.delete("staggered");
          if (v <= 0) this.statuses.add("dead"); else this.statuses.delete("dead");
          Hooks.callAll("updateActor", this, { system: { attributes: { hp: { value: v } } } });
        },
        async toggleStatusEffect(sid, { active }) { if (active) this.statuses.add(sid); else this.statuses.delete(sid); } };
      doc.actor = actor; scene.tokens.push(doc); registry[doc.uuid] = doc; registry[actor.uuid] = actor; return doc;
    };
    const start = async () => { canvas.scene = scene; await game.settings.set(M, "archmageMooks_enabled", false); await game.settings.set(M, "archmageMooks_enabled", true); await settle(); };
    const hps = list => list.map(t => t.actor.system.attributes.hp.value);
    const pc = makeActor("pc", "PC", hpOf(30));
    const attack = (targets, dmg) => { const c = mkMsg({ flags: { archmage: { actor: "Actor.pc", targets: targets.map(t => t.uuid) } }, content:
      '<div class="card-prop"><strong>Attack:</strong> ' + targets.map(() => rollHTML(22, 14)).join(" ") + ' vs. AC</div>'
      + '<div class="card-prop"><strong>Hit:</strong> ' + rollHTML(dmg) + ' damage</div>' }); game.messages.push(c); return c; };
    const cards = () => game.messages.filter(m => m.flags?.[M]?.archmageMooks).map(m => [m.speaker?.alias, m.whisper ?? [], m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()]);

    const row = (label, html) => `<div class="card-prop"><strong>${label}:</strong> ${html}</div>`;
    const card = (targets, rolls, hit, miss, extra = {}) => { const c = mkMsg({ ...extra, flags: { archmage: { actor: "Actor.pc", targets: targets.map(t => t.token?.uuid ?? t.uuid) } },
      content: row("Attack", rolls.map(([total, nat, cls]) => rollHTML(total, nat, cls)).join(" ") + " vs. AC") + row("Hit", hit) + (miss === null ? "" : row("Miss", miss)) });
      game.messages.push(c); return c; };
    const apply = (c, entries) => S.executeAsGM("archmageApplyTargets", { messageId: c.id, entries });
    const res = c => A.resolveAttack(c).results.map(x => [x.outcome, x.damage, x.doubled, !!x.pending]);
    const HIT = [22, 14], MISS = [10, 5], CRIT = [30, 20, "dc-crit"], ONE = [9, 1, "dc-fail"];
    const held = '<span class="lucd20-dmg" data-formula="3d6">3d6</span>';

    // 1. Damage (attacker level 3): a doubled crit is triple; the vulnerability bonus once, on a miss without miss damage too.
    const orc = makeActor("orc", "Orc", hpOf(100, 100));
    const zombie = makeActor("zombie", "Zombie", hpOf(100, 100), {}, ["vulnerable"]);
    const holy = makeActor("holy", "Wight", hpOf(100, 100), { vulnerability: { value: "holy" }, resistance: { value: "holy 16+" } });
    const all = t => [HIT, CRIT, MISS, ONE].flatMap(x => res(card([t], [x], rollHTML(10) + " holy damage", "\u2014")));
    out.plain = all(orc);
    out.vulnerable = all(zombie);
    out.resists = all(holy);
    out.half = [HIT, MISS].flatMap(x => res(card([zombie], [x], rollHTML(11) + " damage", "Half damage, and you are dazed")));
    out.halfHeld = res(card([orc], [MISS], held + " damage", "Half damage"));
    out.bonusHeld = res(card([zombie], [MISS], held + " damage", "\u2014"));
    out.noDamage = [HIT, MISS].flatMap(x => res(card([zombie], [x], "The target is pushed", "\u2014")));
    const c1 = card([orc], [CRIT], rollHTML(10) + " damage", null);
    await apply(c1, [{ index: 0, mode: "double" }]);
    out.tripled = [hp(orc), c1.flags[M].archmageTargets[0].amount];

    // 2. Hit or miss stays as rolled, whatever happens to the defenses; no defense is stored; Retarget settles it anew.
    const kept = card([orc, zombie], [HIT, MISS], rollHTML(10) + " damage", rollHTML(3) + " damage");
    Hooks.callAll("createChatMessage", kept);
    await settle();
    orc.actor.system.attributes.ac.value = 30;
    zombie.actor.system.attributes.ac.value = 5;
    out.kept = [res(kept).map(x => x[0]), A.resolveAttack(kept).results.map(x => x.defense), JSON.stringify(kept.flags[M].archmageOutcome)];
    kept.flags.archmage.targets = [zombie.token.uuid, orc.token.uuid];
    out.moved = res(kept).map(x => x[0]);
    Hooks.callAll("updateChatMessage", kept, { flags: { archmage: { targets: kept.flags.archmage.targets } } });
    await settle();
    orc.actor.system.attributes.ac.value = zombie.actor.system.attributes.ac.value = 16;
    out.retargeted = res(kept).map(x => x[0]);

    // Retarget of one roll leaves the other as it was, although its target's AC has changed.
    const part = card([orc, zombie], [HIT, MISS], rollHTML(10) + " damage", null);
    Hooks.callAll("createChatMessage", part);
    await settle();
    orc.actor.system.attributes.ac.value = 30;
    part.flags.archmage.targets = [orc.token.uuid, holy.token.uuid];
    Hooks.callAll("updateChatMessage", part, { flags: { archmage: { targets: part.flags.archmage.targets } } });
    await settle();
    out.partMoved = [res(part).map(x => x[0]), part.flags[M].archmageOutcome.map(x => x.target.split(".").pop())];
    orc.actor.system.attributes.ac.value = 16;

    // 3. Automatic mode waits for what the roller's client writes a moment later; and gives up on a client that is gone.
    const C = await import("/modules/lucd20-automations/scripts/systems/archmage/card.js");
    CONFIG.statusEffects.push({ id: "invisible", name: "Invisible" });
    const ghost = makeActor("ghost", "Ghost", hpOf(40), {}, ["invisible"]);
    const wolf = makeActor("wolf", "Wolf", hpOf(40));
    await game.settings.set(M, "archmageApply_mode", "auto");
    DELAY = 30;
    window.__d100 = [20];
    const c3 = card([ghost, wolf], [HIT, HIT], rollHTML(10) + " damage", null, { isAuthor: true });
    Hooks.callAll("createChatMessage", c3);
    await settle(500);
    out.autoInvisible = [hp(ghost), hp(wolf)];
    C.markNoTrigger(pc.actor);
    const c4 = card([wolf], [HIT], rollHTML(10) + " damage", null, { isAuthor: true });
    c4.content += row("Natural even hit", '<a class="effect-link" data-type="condition" data-id="dazed" data-source="Actor.pc" data-ends="Unknown">dazed</a>');
    Hooks.callAll("createChatMessage", c4);
    await settle(500);
    out.autoNoTrigger = [hp(wolf), wolf.actor.effects.map(e => e.name)];
    const c5 = card([wolf], [HIT], rollHTML(10) + " damage", null);
    Hooks.callAll("createChatMessage", c5);
    await settle(500);
    out.autoWaits = hp(wolf);
    await settle(4200);
    out.autoAlone = hp(wolf);
    // This GM becomes the active one only after the card; and nothing is applied once the feature is off.
    game.user.isActiveGM = false;
    const c6 = card([wolf], [HIT], rollHTML(3) + " damage", null);
    Hooks.callAll("createChatMessage", c6);
    game.user.isActiveGM = true;
    await c6.setFlag(M, "archmageReady", true);
    await settle(300);
    out.autoTakeover = hp(wolf);
    Hooks.callAll("createChatMessage", card([wolf], [HIT], rollHTML(3) + " damage", null));
    await game.settings.set(M, "archmageApply_enabled", false);
    await settle(4300);
    out.autoOff = hp(wolf);
    await game.settings.set(M, "archmageApply_enabled", true);
    await game.settings.set(M, "archmageApply_mode", "button");
    DELAY = 0;

    // 4. Bodies count for the mob: hidden by Defeat at 0 HP, or deleted during the fight.
    const cflags = {};
    game.combat = { id: "cb", started: true, round: 1, combatants: [], getFlag: (ns, k) => cflags[ns]?.[k], async setFlag(ns, k, v) { (cflags[ns] ??= {})[k] = v; } };
    const mob = async (id, n) => { const list = Array.from({ length: n }, (_, i) => mkToken(`${id}-${i}`, `Goblin (${i + 1})`, id, (i + 1) * 100)); await start(); return list; };
    const stag = list => list.map(t => t.actor.statuses.has("staggered"));
    const hide = t => { t.hidden = true; t.flags = { [M]: { hiddenAtZero: true } }; };
    const kill = async t => { await t.actor.update({ "system.attributes.hp.value": 0 }); await settle(40); };
    const a = await mob("a", 4);
    for (const t of a.slice(0, 2)) { hide(t); await kill(t); }
    out.hiddenBodies = stag(a.slice(2));
    const b = await mob("b", 4);
    for (const t of b.slice(0, 2)) await kill(t);
    out.before = stag(b.slice(2));
    for (const t of b.slice(0, 2)) { scene.tokens.splice(scene.tokens.indexOf(t), 1); Hooks.callAll("deleteToken", t, {}, "u1"); }
    await settle(40);
    await b[2].actor.update({ "system.attributes.hp.value": 7 }); // the system sets staggered by the mook's own HP
    await settle(40);
    out.deletedBodies = [stag(b.slice(2)), cflags[M].amMookGone.map(g => g.id)];
    // A mob of two, the struck one hidden before the overflow is dealt: it still carries on.
    const d = await mob("d", 2);
    const hit = d[0].actor.update({ "system.attributes.hp.value": -5 });
    hide(d[0]);
    await hit;
    await settle(40);
    out.hiddenSpill = hps(d);

    // 5. Encounter Report: who dealt it, the mob's overflow and ongoing damage too, nothing twice.
    const E = await import("/modules/lucd20-automations/scripts/features/encounter-report.js");
    const O = await import("/modules/lucd20-automations/scripts/systems/archmage/encounter-report.js");
    pc.actor.type = "character"; pc.actor.hasPlayerOwner = true; pc.token.disposition = 1;
    const g = await mob("g", 3);
    const boss = makeActor("boss", "Boss", hpOf(50, 50));
    for (const t of [...g, boss.token]) t.disposition = -1;
    const tell = who => { const up = who.actor.update.bind(who.actor); who.actor.update = async ch => { await up(ch); Hooks.callAll("updateActor", who.actor, {}); }; };
    tell(boss);
    game.actors = [pc.actor, boss.actor];
    game.combats = Object.assign([game.combat], { get: () => game.combat });
    game.combat.combatants = [pc.token, boss.token, ...g].map(t => ({ id: t.id ?? t.uuid, actor: t.actor, token: t, name: t.name }));
    game.combat.combatant = game.combat.combatants[0];
    await game.settings.set(M, "encounterReport_enabled", false);
    await game.settings.set(M, "encounterReport_enabled", true);
    await settle(100);
    const swing = card([g[0], boss], [HIT, CRIT], rollHTML(15) + " damage", null);
    Hooks.callAll("createChatMessage", swing);
    await apply(swing, [{ index: 0 }, { index: 1 }]);
    await boss.actor.update({ "system.attributes.hp.value": hp(boss) - 5 });
    O.noteOngoing(boss.actor, { origin: "Actor.pc" }, 5);
    await settle(300);
    await boss.actor.update({ "system.attributes.hp.value": hp(boss) - 4 }); // by hand: nobody's
    await settle(2600);
    const data = game.combat.getFlag(M, "encounterReport");
    const rep = E.buildReport(data);
    out.report = [rep.rows.map(x => [x.name, x.damage]), rep.missed, data.events.filter(e => e.kind === "attack").map(e => e.outcome)];
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.plain, [["hit", 10, 20, false], ["crit", 20, 30, false], ["miss", 0, 0, false], ["fumble", 0, 0, false]]);
  assert.deepStrictEqual(r.vulnerable, [["hit", 16, 26, false], ["crit", 29, 39, false], ["miss", 6, 6, false], ["fumble", 0, 0, false]]);
  assert.deepStrictEqual(r.resists, [["hit", 8, 13, false], ["crit", 29, 39, false], ["miss", 3, 3, false], ["fumble", 0, 0, false]]);
  assert.deepStrictEqual(r.half, [["hit", 17, 28, false], ["miss", 12, 17, false]]);
  assert.deepStrictEqual(r.halfHeld, [["miss", 0, 0, true]]);
  assert.deepStrictEqual(r.bonusHeld, [["miss", 6, 6, false]]);
  assert.deepStrictEqual(r.noDamage, [["hit", 0, 0, false], ["miss", 0, 0, false]]);
  assert.deepStrictEqual(r.tripled, [70, 30]);
  assert.deepStrictEqual(r.kept.slice(0, 2), [["hit", "miss"], [null, null]]);
  assert.ok(!/16|"(?:ac|defense)"/.test(r.kept[2]), r.kept[2]);
  assert.deepStrictEqual(r.moved, ["hit", "miss"]);
  assert.deepStrictEqual(r.retargeted, ["hit", "miss"]);
  assert.deepStrictEqual(r.autoInvisible, [40, 30]);
  assert.deepStrictEqual(r.autoNoTrigger, [20, []]);
  assert.deepStrictEqual([r.autoWaits, r.autoAlone], [20, 10]);
  assert.deepStrictEqual([r.autoTakeover, r.autoOff], [7, 7]);
  assert.deepStrictEqual(r.partMoved, [["hit", "miss"], ["orc", "holy"]]);
  assert.deepStrictEqual(r.hiddenBodies, [true, true]);
  assert.deepStrictEqual(r.before, [true, true]);
  assert.deepStrictEqual(r.deletedBodies, [[true, true], ["b-0", "b-1"]]);
  assert.deepStrictEqual(r.hiddenSpill, [0, 4]);
  assert.deepStrictEqual(r.report, [[["PC", 50]], 4, ["success", "criticalSuccess"]]);
  await browser.close();
  console.log("PHASE 105 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
