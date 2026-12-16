const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 100: 13th Age (archmage) — Monster Triggers. */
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
    game.users = Object.assign([{ id: "gm", isGM: true }, { id: "p", isGM: false }], { get(id) { return this.find(u => u.id === id); } });
    const flagged = o => Object.assign(o, { getFlag(ns, k) { return this.flags?.[ns]?.[k]; }, async setFlag(ns, k, v) { ((this.flags ??= {})[ns] ??= {})[k] = v; } });
    game.messages = [];
    window.ChatMessage = { create: async d => { game.messages.push(d); return d; } };
    const text = m => { const d = document.createElement("div"); d.innerHTML = m.content.replace(/<\/(li|header)>/g, " "); return d.textContent.replace(/\s+/g, " ").trim(); };
    const U = await import("/modules/lucd20-automations/scripts/systems/archmage/triggers.js");
    out.classify = [
      "When the troll is first staggered, it heals 20 hp.",
      "The first time each battle the fomori is staggered, each of its enemies takes 10 damage.",
      "When the escalation die is 3+, the dragon can fly.",
      "When the escalation die reaches 2, the spriggan grows.",
      "Unless the escalation die is 6+, roll a d6 at the start of the turn.",
      "While the escalation die is 1 or below, it can engage freely.",
      "While staggered, the hound gains a +2 attack bonus.",
      "If the target is staggered, it is dazed until the end of its next turn.",
      "When the lich drops to 0 hit points, it reforms.",
      "When an ally of the necromancer dies it instead heals to full hp.",
      "At the start of each of its turns, roll a d6.",
      "Natural 16+: the target is hampered.",
      "When the werewolf is not staggered at the start of its turn, it heals 6 hp."
    ].map(s => { const c = U.classify(s); return c ? c.event + (c.threshold ? c.threshold : "") : null; });

    const mkItem = (id, type, name, html) => ({ id, type, name, system: { description: { value: html } } });
    const troll = { id: "tr", type: "npc", name: "Troll", statuses: new Set(), items: [
      mkItem("i1", "trait", "Rampage", "<p>When the troll is first staggered, it makes a free bite attack.</p><p>While staggered, it gains +2 to attacks.</p>"),
      mkItem("i2", "nastierSpecial", "Fury", "<p>When the escalation die is 2+, the troll's attacks deal [[5]] extra damage.</p>"),
      mkItem("i3", "trait", "Regrowth", "<p>At the start of each of its turns, the troll heals 10 hp.</p><p>When the troll dies, it bursts.</p>"),
      mkItem("i4", "action", "Claw", "<p>Natural 16+: the target is hampered.</p>")
    ] };
    troll.token = { id: "t1", name: "Troll" };
    const goblin = { id: "gb", type: "npc", name: "Goblin", statuses: new Set(), items: [mkItem("g1", "action", "Spear", "")] };
    const combatants = [{ tokenId: "t1", name: "Troll", actor: troll }, { tokenId: "t2", name: "Goblin", actor: goblin }];
    game.combat = flagged({ id: "cb", started: true, round: 1, flags: {}, combatants });
    await game.settings.set(M, "archmageTriggers_enabled", false);
    await game.settings.set(M, "archmageTriggers_enabled", true);
    out.found = U.triggersOf(troll).map(t => `${t.item.name}:${t.event}`);

    // Round 2 (die 1): nothing; round 3 (die 2): Fury; round 4: not again.
    game.combat.round = 2; await U._test.onRound(game.combat);
    out.die1 = game.messages.length;
    game.combat.round = 3; await U._test.onRound(game.combat);
    out.die2 = text(game.messages.at(-1));
    out.whisper = game.messages.at(-1).whisper;
    game.combat.round = 4; await U._test.onRound(game.combat);
    out.die3 = game.messages.length;

    // Staggered (the system's status): the first time only.
    Hooks.callAll("createActiveEffect", { parent: troll, statuses: new Set(["staggered"]) });
    await new Promise(res => setTimeout(res, 30));
    out.staggered = text(game.messages.at(-1));
    const n = game.messages.length;
    Hooks.callAll("createActiveEffect", { parent: troll, statuses: new Set(["staggered"]) });
    await new Promise(res => setTimeout(res, 30));
    out.staggeredAgain = game.messages.length - n;

    // Start of its turn, staggered: the turn line and the while-staggered line.
    troll.statuses.add("staggered");
    await U._test.onTurnStart(combatants[0]);
    out.turn = text(game.messages.at(-1));
    const m = game.messages.length;
    await U._test.onTurnStart(combatants[1]);
    out.goblinTurn = game.messages.length - m;

    Hooks.callAll("createActiveEffect", { parent: troll, statuses: new Set(["dead"]) });
    await new Promise(res => setTimeout(res, 30));
    out.death = text(game.messages.at(-1));
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.classify, ["staggered", "staggered", "escalation3", "escalation2", null, null, "whileStaggered", null, "death", null, "turnStart", null, "turnStart"]);
  assert.deepStrictEqual(r.found, ["Rampage:staggered", "Rampage:whileStaggered", "Fury:escalation", "Regrowth:turnStart", "Regrowth:death"]);
  assert.strictEqual(r.die1, 0);
  assert.ok(/^Escalation die 2 Troll — Fury: When the escalation die is 2\+, the troll's attacks deal 5 extra damage\.$/.test(r.die2), r.die2);
  assert.deepStrictEqual(r.whisper, ["gm"]);
  assert.strictEqual(r.die3, 1);
  assert.ok(/^Troll is staggered Troll — Rampage: When the troll is first staggered.* Troll — Rampage: While staggered/.test(r.staggered), r.staggered);
  assert.strictEqual(r.staggeredAgain, 0);
  assert.ok(/^Troll: start of turn Troll — Rampage: While staggered.*Troll — Regrowth: At the start of each of its turns/.test(r.turn), r.turn);
  assert.strictEqual(r.goblinTurn, 0);
  assert.ok(/^Troll dies Troll — Regrowth: When the troll dies, it bursts\.$/.test(r.death), r.death);
  await browser.close();
  console.log("PHASE 100 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
