const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 101: 13th Age (archmage) — HP-Threshold Targeting, and Apply Attack Results skipping invalid targets. */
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
    game.users = Object.assign([{ id: "gm", isGM: true }, { id: "p1", isGM: false }], { get(id) { return this.find(u => u.id === id); } });
    const registry = {};
    window.fromUuidSync = u => registry[u];
    const flagged = o => Object.assign(o, { getFlag(ns, k) { return this.flags?.[ns]?.[k]; }, async setFlag(ns, k, v) { ((this.flags ??= {})[ns] ??= {})[k] = v; } });
    game.messages = [];
    window.ChatMessage = { create: async d => { game.messages.push(d); return d; } };
    window.Roll = class { static fromJSON(j) { return Object.assign(new Roll(), JSON.parse(j)); } };
    const text = m => { const d = document.createElement("div"); d.innerHTML = m.content.replace(/<\/(li|header)>/g, " "); return d.textContent.replace(/\s+/g, " ").trim(); };
    const roll = (total, natural) => `<a class="inline-result" data-roll="${encodeURIComponent(JSON.stringify({ total, terms: [{ faces: 20, results: [{ result: natural, active: true }] }] }))}">${total}</a>`;
    const mk = (id, name, hp, { hidden = false, type = "npc" } = {}) => {
      const actor = { uuid: `Actor.${id}`, name, type, statuses: new Set(), system: { attributes: { hp: { value: hp, max: 100 }, md: { value: 12 }, level: { value: 3 } }, details: {} } };
      const doc = { uuid: `Scene.s.Token.${id}`, name, actor, hidden, displayName: 50 };
      registry[doc.uuid] = doc;
      registry[actor.uuid] = actor;
      return doc;
    };
    const wizard = mk("wiz", "Wizard", 30, { type: "character" });
    const goblin = mk("gob", "Goblin", 22);
    const ogre = mk("ogre", "Ogre", 70);
    const shade = mk("shade", "Shade", 10, { hidden: true });
    const card = (targetLine, targets) => flagged({ id: `c${Math.random()}`, author: { id: "p1" }, flags: { archmage: { actor: "Actor.wiz", item: "Item.spell", targets: targets.map(t => t.uuid) } },
      content: `<div class="card-prop"><strong>Target:</strong> ${targetLine}</div>`
        + `<div class="card-prop"><strong>Attack:</strong> ${targets.map(() => roll(18, 12)).join(" ")} vs. MD</div>`
        + `<div class="card-prop"><strong>Hit:</strong> The target is <a class="effect-link" data-type="condition" data-id="confused" data-ends="NormalSaveEnds" data-name="Confused">confused</a>.</div>` });

    await game.settings.set(M, "archmageThreshold_enabled", false);
    await game.settings.set(M, "archmageThreshold_enabled", true);
    const T = await import("/modules/lucd20-automations/scripts/systems/archmage/threshold.js");
    const A = await import("/modules/lucd20-automations/scripts/systems/archmage/apply.js");

    const c1 = card("One nearby enemy with 40 hp or fewer", [goblin, ogre]);
    out.rule1 = T.thresholdFor(c1);
    await T._test.announce(c1);
    out.card1 = text(game.messages.at(-1));
    out.whisper1 = game.messages.at(-1).whisper;
    await T._test.announce(c1);
    out.once = game.messages.length;
    out.apply1 = A.resolveAttack(c1).results.map(x => [x.name, x.outcome, x.effects.length, x.notes.join("|")]);

    // A hidden target: the GM only.
    const c2 = card("One nearby enemy with 40 hp or fewer", [shade]);
    await T._test.announce(c2);
    out.whisper2 = game.messages.at(-1).whisper;

    // Fewer hit points than you (the wizard has 30).
    const c3 = card("One nearby creature with fewer hit points than you", [goblin, ogre]);
    out.rule3 = T.thresholdFor(c3);
    await T._test.announce(c3);
    out.card3 = text(game.messages.at(-1));

    // Control threshold: unchecked until the table is set; level 3 → the third number.
    const c4 = card("One nearby enemy under your control threshold", [goblin, ogre]);
    out.noTable = T.thresholdFor(c4);
    await game.settings.set(M, "archmageThreshold_table", "10, 15, 25, 30");
    out.rule4 = T.thresholdFor(c4);
    out.eligible4 = [T.eligible(c4, goblin.actor), T.eligible(c4, ogre.actor)];

    // No threshold on the card: nothing.
    const before = game.messages.length;
    await T._test.announce(card("One nearby enemy", [ogre]));
    out.none = game.messages.length - before;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.rule1, { kind: "number", max: 40 });
  assert.strictEqual(r.card1, "Valid targets (40 hp or fewer) Goblin: valid target. Ogre: not a valid target; the spell has no effect on it.");
  assert.ok(!/22|70/.test(r.card1));
  assert.deepStrictEqual(r.whisper1, ["gm", "p1"]);
  assert.strictEqual(r.once, 1);
  assert.deepStrictEqual(r.apply1, [["Goblin", "hit", 1, ""], ["Ogre", "ineligible", 0, "too many hit points for this spell: no effect"]]);
  assert.deepStrictEqual(r.whisper2, ["gm"]);
  assert.deepStrictEqual(r.rule3, { kind: "self", max: 29 });
  assert.ok(/fewer hit points than the caster\) Goblin: valid target\. Ogre: not a valid/.test(r.card3), r.card3);
  assert.strictEqual(r.noTable, null);
  assert.deepStrictEqual(r.rule4, { kind: "table", max: 25 });
  assert.deepStrictEqual(r.eligible4, [true, false]);
  assert.strictEqual(r.none, 0);
  await browser.close();
  console.log("PHASE 101 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
