const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 99: 13th Age (archmage) — Usage Rules: monster N/battle, 2 per arc once a battle, per-battle resources. */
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
    const expand = v => {
      // As Foundry: keys with dots become nested objects (PLAN §26.6).
      if (Array.isArray(v)) return v.map(expand);
      if (!v || typeof v !== "object") return v;
      const o = {};
      for (const [k, x] of Object.entries(v)) foundry.utils.setProperty(o, k, expand(x));
      return o;
    };
    const flagged = o => Object.assign(o, { getFlag(ns, k) { return this.flags?.[ns]?.[k]; }, async setFlag(ns, k, v) { ((this.flags ??= {})[ns] ??= {})[k] = expand(v); } });
    class ItemArchmage {
      constructor(d) { Object.assign(this, d); }
      async resolveMaxQuantity() { return this.system?.maxQuantity?.value ?? null; }
      async roll() { window.__rolled.push(this.name); await Hooks.callAll("createChatMessage", { flags: { archmage: { item: this.uuid } } }); return true; }
    }
    CONFIG.Item = { documentClass: ItemArchmage };
    window.__asked = [];
    window.__confirm = false;
    foundry.applications.api.DialogV2 = { confirm: async o => { window.__asked.push(o.content.replace(/<[^>]+>/g, "")); return window.__confirm; } };
    window.__rolled = [];
    const npc = { type: "npc" };
    const pc = { type: "character", uuid: "Actor.pc", system: { resources: { perCombat: { momentum: { current: 1 }, focus: { current: 0 }, bravado: { current: 3, default: 1 }, commandPoints: { current: 2 } } } },
      async update(c) { out.resourceUpdate = c; } };
    const missiles = new ItemArchmage({ uuid: "Scene.s.Token.n.Actor.n.Item.fm", name: "Force missiles", actor: npc, system: { description: { value: "<p>Limited use: 1/battle.</p>" } } });
    const breath = new ItemArchmage({ uuid: "Item.br", name: "Breath (twice per battle)", actor: npc, system: { description: { value: "" } } });
    const bite = new ItemArchmage({ uuid: "Item.bite", name: "Bite", actor: npc, system: { description: { value: "<p>Natural 16+: the target is dazed.</p>" } } });
    const smite = new ItemArchmage({ uuid: "Item.smite", name: "Big Spell", actor: pc, system: { powerUsage: { value: "daily" }, maxQuantity: { value: 2 } } });
    const strike = new ItemArchmage({ uuid: "Item.strike", name: "Arc Strike", actor: pc, system: { powerUsage: { value: "daily" }, maxQuantity: { value: 1 } } });
    game.combat = flagged({ id: "cb", started: true, round: 1, flags: {}, combatants: [{ actor: pc }, { actor: pc }] });

    await game.settings.set(M, "archmageUsage_enabled", false);
    await game.settings.set(M, "archmageUsage_enabled", true);
    const U = await import("/modules/lucd20-automations/scripts/systems/archmage/usage.js");
    out.limits = [U.battleLimit(missiles), U.battleLimit(breath), U.battleLimit(bite)];
    out.twice = [await U.isTwicePerArc(smite), await U.isTwicePerArc(strike)];

    for (const item of [missiles, missiles, breath, breath, breath, bite, bite, smite, smite, strike, strike]) await item.roll();
    out.rolled = [...window.__rolled];
    out.asked = [...window.__asked];
    out.uses = Object.fromEntries(game.combat.flags[M].amUses.map(u => [u.item, u.count]));
    window.__confirm = true;
    window.__rolled = [];
    await missiles.roll();
    out.anyway = [...window.__rolled];

    // Per-battle resources when round 1 begins (once).
    Hooks.callAll("updateCombat", game.combat, { round: 1 });
    await new Promise(res => setTimeout(res, 50));
    out.resources = out.resourceUpdate;
    delete out.resourceUpdate;
    Hooks.callAll("updateCombat", game.combat, { round: 1 });
    await new Promise(res => setTimeout(res, 50));
    out.again = out.resourceUpdate ?? null;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.limits, [1, 2, 0]);
  assert.deepStrictEqual(r.twice, [true, false]);
  assert.deepStrictEqual(r.rolled, ["Force missiles", "Breath (twice per battle)", "Breath (twice per battle)", "Bite", "Bite", "Big Spell", "Arc Strike", "Arc Strike"]);
  assert.strictEqual(r.asked.length, 3);
  assert.ok(/Force missiles is limited to 1 per battle \(used this battle: 1\)/.test(r.asked[0]), r.asked[0]);
  assert.ok(/Breath .* limited to 2 per battle \(used this battle: 2\)/.test(r.asked[1]), r.asked[1]);
  assert.ok(/Big Spell \(2 per arc\) was already used this battle/.test(r.asked[2]), r.asked[2]);
  assert.deepStrictEqual(r.uses, { "Scene.s.Token.n.Actor.n.Item.fm": 1, "Item.br": 2, "Item.bite": 2, "Item.smite": 1, "Item.strike": 2 });
  assert.deepStrictEqual(r.anyway, ["Force missiles"]);
  assert.deepStrictEqual(r.resources, { "system.resources.perCombat.momentum.current": 0, "system.resources.perCombat.bravado.current": 1 });
  assert.strictEqual(r.again, null);
  await browser.close();
  console.log("PHASE 99 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
