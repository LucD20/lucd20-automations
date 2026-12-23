const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 94: 13th Age (archmage) — Mooks: shared damage, overflow, mob staggered, tracker count (PLAN §33). */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const out = {};
    CONFIG.ARCHMAGE = { is2e: true };
    game.user.isActiveGM = true;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { game.messages.push(d); return d; } };

    const scene = { id: "s", tokens: [] };
    const mkToken = (id, name, actorId, x, { hp = 9, role = "mook", hidden = false, linked = false } = {}) => {
      const doc = { id, uuid: `Scene.s.Token.${id}`, name, actorId, actorLink: linked, hidden, displayName: 50, x, y: 0, parent: scene };
      const actor = {
        name, isToken: true, token: doc, effects: [],
        system: { attributes: { hp: { value: hp, max: hp } }, details: { role: { value: role } } },
        statuses: new Set(),
        async update(change) {
          const before = this.system.attributes.hp.value;
          foundry.utils.setProperty(this, "system.attributes.hp.value", change["system.attributes.hp.value"]);
          // What the system does on any HP change: staggered at half (per creature), dead at 0.
          const v = this.system.attributes.hp.value;
          if (v <= this.system.attributes.hp.max / 2) this.statuses.add("staggered"); else this.statuses.delete("staggered");
          if (v <= 0) this.statuses.add("dead"); else this.statuses.delete("dead");
          Hooks.callAll("updateActor", this, { system: { attributes: { hp: { value: v } } } });
          return before;
        },
        async toggleStatusEffect(sid, { active }) { if (active) this.statuses.add(sid); else this.statuses.delete(sid); }
      };
      doc.actor = actor;
      scene.tokens.push(doc);
      return doc;
    };
    const g = [1, 2, 3, 4].map(n => mkToken(`g${n}`, `Goblin ${n}`, "gob", n * 100));
    const hiddenOne = mkToken("g5", "Goblin 5", "gob", 50, { hidden: true });
    const boss = mkToken("boss", "Goblin Boss", "boss", 0, { hp: 40, role: "wrecker" });
    const kobold = mkToken("k1", "Kobold", "kob", 120);
    canvas.scene = scene;
    // Switch the feature off and on so it reads the scene.
    await game.settings.set(M, "archmageMooks_enabled", false);
    await game.settings.set(M, "archmageMooks_enabled", true);
    await settle();

    const { mobOf } = await import("/modules/lucd20-automations/scripts/systems/archmage/mooks.js");
    out.mob = mobOf(g[0]).map(t => t.id);
    out.bossMob = mobOf(boss).length;

    // 1. Goblin 4 takes 5: the system marks it staggered by its own HP; the mob is not staggered yet.
    await g[3].actor.update({ "system.attributes.hp.value": 4 });
    await settle();
    out.g4Staggered = g[3].actor.statuses.has("staggered");

    // 2. Goblin 1 takes 25 (HP -16): 16 carries on. Goblin 4 (most hurt, 4) falls, then Goblin 2 (nearest, 9),
    //    Goblin 3 takes the last 3. Three of four down: the mob is staggered.
    await g[0].actor.update({ "system.attributes.hp.value": -16 });
    await settle(150);
    out.hp = [...g, hiddenOne, kobold].map(t => t.actor.system.attributes.hp.value);
    out.g3Staggered = g[2].actor.statuses.has("staggered");
    out.card = game.messages.filter(m => m.flags?.[M]?.archmageMooks).map(m => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

    // 3. The tracker: living / all.
    const combatants = [...g, boss].map(t => ({ id: `c-${t.id}`, token: t }));
    game.combat = { combatants: Object.assign(combatants, { get(id) { return this.find(c => c.id === id); } }) };
    const ol = document.createElement("ol");
    ol.id = "combat";
    ol.innerHTML = combatants.map(c => `<li data-combatant-id="${c.id}"><span class="token-name"><strong>${c.token.name}</strong></span></li>`).join("");
    document.body.append(ol);
    await settle(100);
    out.marks = [...ol.querySelectorAll("li")].map(li => li.querySelector(".lucd20-am-mob")?.textContent ?? null);

    // 4. Off: the marks go.
    await game.settings.set(M, "archmageMooks_enabled", false);
    await settle(100);
    out.marksOff = ol.querySelectorAll(".lucd20-am-mob").length;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.mob, ["g1", "g2", "g3", "g4"], "hidden goblin 5 is not in the mob");
  assert.strictEqual(r.bossMob, 0);
  assert.strictEqual(r.g4Staggered, false, "a single hurt mook is not staggered");
  assert.deepStrictEqual(r.hp, [0, 0, 6, 0, 9, 9]);
  assert.strictEqual(r.g3Staggered, true);
  assert.strictEqual(r.card.length, 1);
  assert.ok(/Goblin 4, Goblin 2 fall/.test(r.card[0]) && /1 of 4 still standing/.test(r.card[0]), r.card[0]);
  assert.deepStrictEqual(r.marks, ["1/4", "1/4", "1/4", "1/4", null]);
  assert.strictEqual(r.marksOff, 0);
  await browser.close();
  console.log("PHASE 94 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
