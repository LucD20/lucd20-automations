const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 98: 13th Age (archmage) — End of Battle and the Arc. */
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
    const out = {};
    CONFIG.ARCHMAGE = { is2e: true };
    game.user.isActiveGM = true;
    game.user.isGM = true;
    game.users = Object.assign([game.user], { get(id) { return this.find(u => u.id === id); } });
    const registry = {};
    window.fromUuidSync = u => registry[u];
    const flagged = o => Object.assign(o, { getFlag(ns, k) { return this.flags?.[ns]?.[k]; }, async setFlag(ns, k, v) { ((this.flags ??= {})[ns] ??= {})[k] = v; } });
    let mid = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => {
      const m = flagged({ id: `m${++mid}`, whisper: [], ...d, flags: foundry.utils.deepClone(d.flags ?? {}) });
      m.update = async c => { for (const [k, v] of Object.entries(c)) foundry.utils.setProperty(m, k, v); };
      game.messages.push(m); return m;
    } };
    const log = [];
    const effects = list => Object.assign(list, { get(id) { return this.find(e => e.id === id); } });
    const mk = (id, name, { hp = 30, statuses = [], fx = [], owner = true, type = "character", icons = {} } = {}) => {
      const actor = { id, uuid: `Actor.${id}`, name, type, hasPlayerOwner: owner, statuses: new Set(statuses), effects: effects(fx),
        system: { attributes: { hp: { value: hp, max: 30 } }, icons },
        async rollRecovery() { log.push(`recovery ${name}`); this.system.attributes.hp.value = 10; },
        async restQuick() { log.push(`quick ${name}`); },
        async restFull() { log.push(`full ${name}`); },
        async deleteEmbeddedDocuments(t, ids) { log.push(`delete ${name} ${ids.join(",")}`); this.effects = effects(this.effects.filter(e => !ids.includes(e.id))); },
        sheet: { async rollAndDisplayIconDice(keys) { log.push(`icons ${name} ${keys.join(",")}`); for (const k of keys) actor.system.icons[k].results = window.__icon?.[name] ?? [6]; } } };
      registry[actor.uuid] = actor;
      return actor;
    };
    const fighter = mk("f", "Fighter", { fx: [
      { id: "dz", name: "Dazed", statuses: new Set(["dazed"]), flags: { archmage: { duration: "Unknown" } } },
      { id: "og", name: "Ongoing fire", statuses: new Set(), flags: { archmage: { duration: "NormalSaveEnds", ongoingDamage: 5 } } },
      { id: "bl", name: "Bless", statuses: new Set(), changes: [{ key: "system.attributes.attackMod.value", value: "1" }], flags: { archmage: { duration: "Unknown" } } },
      { id: "nr", name: "Negative recoveries", statuses: new Set(), changes: [{ key: "system.attributes.ac.value", value: "-1" }], flags: { archmage: { duration: "Infinite" } } },
      { id: "cu", name: "Curse", statuses: new Set(), changes: [{ key: "system.attributes.md.value", value: "-2" }], flags: {} }
    ], icons: { i1: { isActive: { value: true }, bonus: { value: 2 }, results: [] }, i2: { isActive: { value: false }, bonus: { value: 1 } } } });
    const cleric = mk("c", "Cleric", { hp: -4, icons: { i1: { isActive: { value: true }, bonus: { value: 1 }, results: [] } } });
    const wizard = mk("w", "Wizard", { hp: -20, statuses: ["dead"] });
    const orc = mk("o", "Orc", { type: "npc", owner: false });
    game.actors = [fighter, cleric, wizard, orc];
    await game.settings.set(M, "archmageBattle_enabled", false);
    await game.settings.set(M, "archmageBattle_enabled", true);
    const B = await import("/modules/lucd20-automations/scripts/systems/archmage/battle.js");
    await game.settings.set(M, "archmageArc", { arc: 1, battles: 0 });
    const text = m => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const combat = flagged({ id: "cb", started: true, round: 3, flags: {}, combatants: [fighter, cleric, wizard, orc].map(a => ({ actor: a })) });

    await B._test.onEnd(combat);
    const card = game.messages.at(-1);
    out.log = [...log];
    out.left = fighter.effects.map(e => e.id);
    out.card = text(card);
    out.whisper = card.whisper;
    out.state1 = B._test.arcState();
    // Count it twice, then the quick rest for the party (not the dead Wizard).
    const btn = (action, n) => ({ dataset: { lucd20Battle: action, ...(n !== undefined ? { n: String(n) } : {}) } });
    await B._test.onCardButton(card, btn("count", 2));
    out.state2 = B._test.arcState();
    out.card2 = text(card);
    log.length = 0;
    await B._test.onCardButton(card, btn("rest"));
    out.rest = [...log];
    out.card3 = text(card);

    // Two more battles: the arc is earned (4 battles).
    await B._test.onEnd(flagged({ id: "cb2", started: true, round: 1, flags: {}, combatants: [] }));
    combat.flags = { [M]: { amRetreat: true } };
    await B._test.onEnd(combat);
    out.retreat = text(game.messages.at(-1));
    out.state3 = B._test.arcState();
    // An encounter that never started is not a battle.
    const before = game.messages.length;
    await B._test.onEnd(flagged({ id: "cb3", started: false, round: 0, flags: {}, combatants: [] }));
    out.unstarted = game.messages.length - before;

    // Full heal-up: the player characters, icon dice (the Cleric rolls no 5 or 6), a new arc.
    log.length = 0;
    window.__icon = { Cleric: [3] };
    await B.fullHealUp({ ask: false });
    out.healUp = [...log];
    out.healCard = text(game.messages.at(-1));
    out.state4 = B._test.arcState();
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.log, ["delete Fighter dz,og,cu", "recovery Cleric"]);
  assert.deepStrictEqual(r.left, ["bl", "nr"]);
  assert.ok(/Fighter: Dazed, Ongoing fire, Curse ended/.test(r.card), r.card);
  assert.ok(/Cleric was dying/.test(r.card), r.card);
  assert.ok(/Battle 1 of 4 in arc 1/.test(r.card), r.card);
  assert.strictEqual(r.whisper.length, 1);
  assert.deepStrictEqual(r.state1, { arc: 1, battles: 1 });
  assert.deepStrictEqual(r.state2, { arc: 1, battles: 2 });
  assert.ok(/Counted twice \(brutal\): 2 of 4/.test(r.card2), r.card2);
  assert.deepStrictEqual(r.rest, ["quick Fighter", "quick Cleric", "quick Orc"].filter(x => !x.includes("Orc")));
  assert.ok(/Quick rest done/.test(r.card3), r.card3);
  assert.ok(/^Retreat .*narrative loss.*Battle 4 of 4 .*earned a full heal-up/.test(r.retreat), r.retreat);
  assert.deepStrictEqual(r.state3, { arc: 1, battles: 4 });
  assert.strictEqual(r.unstarted, 0);
  assert.deepStrictEqual(r.healUp, ["full Fighter", "icons Fighter i1", "full Cleric", "icons Cleric i1"]);
  assert.ok(/Arc 2 begins.*Wizard is dead: not healed.*No 5 or 6 on the icon dice: Cleric/.test(r.healCard), r.healCard);
  assert.deepStrictEqual(r.state4, { arc: 2, battles: 0 });
  await browser.close();
  console.log("PHASE 98 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
