const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 93: 13th Age (archmage) — Apply Attack Results and Turn Automation (PLAN §33). */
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
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = {};
    const registry = {};
    window.fromUuidSync = uuid => registry[uuid];
    window.fromUuid = async uuid => registry[uuid];
    CONFIG.ARCHMAGE = { is2e: true };
    CONFIG.statusEffects = [
      { id: "vulnerable", name: "Vulnerable", img: "v.svg" }, { id: "dazed", name: "Dazed", img: "d.svg" },
      { id: "stunned", name: "Stunned", img: "s.svg" }, { id: "dead", name: "Dead", img: "x.svg" }
    ];
    // Dice: d20s come from a queue.
    window.__d20 = [];
    window.Roll = class {
      constructor(formula) { this.formula = formula; }
      async evaluate() { const n = window.__d20.shift() ?? 10; const bonus = Number((this.formula.match(/\+\s*(\d+)/) ?? [])[1] ?? 0);
        this.terms = [{ faces: 20, results: [{ result: n, active: true }] }]; this.total = n + bonus; return this; }
      static fromJSON(json) { return Object.assign(new Roll(""), JSON.parse(json)); }
    };
    const rollHTML = (total, natural, cls = "") => {
      const data = natural ? { formula: "d20+8", total, terms: [{ faces: 20, results: [{ result: natural, active: true }] }] }
        : { formula: String(total), total, terms: [{ class: "NumericTerm", number: total }] };
      return `<a class="inline-result ${cls}" data-roll="${encodeURIComponent(JSON.stringify(data))}">${total}</a>`;
    };

    game.user.isActiveGM = true;
    game.users = Object.assign([{ id: "u1", isGM: true }, { id: "p1", isGM: false }], { get(id) { return this.find(u => u.id === id); }, activeGM: null });
    let mid = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    const mkMsg = d => ({ id: `m${++mid}`, author: { id: "p1" }, isAuthor: false, flags: {}, whisper: [], ...d,
      getFlag(ns, k) { return this.flags[ns]?.[k]; }, async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; },
      async unsetFlag(ns, k) { delete this.flags[ns]?.[k]; } });
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { const m = mkMsg(d); game.messages.push(m); return m; } };

    let eid = 0;
    const makeActor = (id, name, type, attrs, details = {}, statuses = []) => {
      const actor = {
        id, uuid: `Actor.${id}`, name, type,
        system: { attributes: { level: { value: 3 }, saves: { bonus: 0, deathFails: { value: 0, max: 5 } }, ...attrs }, details },
        effects: Object.assign([], { get(i) { return this.find(e => e.id === i); } }),
        get statuses() { return new Set(this.effects.filter(e => e.active).flatMap(e => [...e.statuses])); },
        async update(changes) {
          for (const [k, v] of Object.entries(changes)) {
            // The system takes damage from temp HP first.
            if (k === "system.attributes.hp.value" && !("system.attributes.hp.temp" in changes)) {
              const hp = this.system.attributes.hp; let delta = v - hp.value;
              if (delta < 0 && hp.temp) { const used = Math.min(hp.temp, -delta); hp.temp -= used; delta += used; }
              hp.value += delta;
            } else foundry.utils.setProperty(this, k, v);
          }
        },
        async createEmbeddedDocuments(_t, datas) {
          return datas.map(d => { const e = mkEffect(this, d); this.effects.push(e); return e; });
        },
        async deleteEmbeddedDocuments(_t, ids) { for (const i of ids) this.effects.splice(this.effects.findIndex(e => e.id === i), 1); },
        async toggleStatusEffect(sid) { this.effects.push(mkEffect(this, { name: sid, statuses: [sid] })); },
        async rollRecovery() { this.recovered = (this.recovered ?? 0) + 1; this.system.attributes.hp.value = 12; },
        async rechargeDesperate() { this.desperate = true; }
      };
      for (const s of statuses) actor.effects.push(mkEffect(actor, { name: s, statuses: [s] }));
      registry[actor.uuid] = actor;
      const token = { uuid: `Scene.s.Token.${id}`, name, actor, hidden: false, displayName: 50 };
      registry[token.uuid] = token;
      return { actor, token };
    };
    const mkEffect = (actor, d) => ({ id: `e${++eid}`, active: true, ...structuredClone(d), statuses: new Set(d.statuses ?? []), parent: actor,
      async update(u) { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); },
      async delete() { actor.effects.splice(actor.effects.indexOf(this), 1); } });

    const hpOf = (v, max = 40) => ({ hp: { value: v, max, temp: 0 }, ac: { value: 16 }, pd: { value: 14 }, md: { value: 12 } });
    const attacker = makeActor("pc", "Seren", "character", hpOf(30));
    const orc = makeActor("orc", "Orc", "npc", hpOf(40), {}, ["vulnerable"]);           // hit, vulnerable +6
    const elemental = makeActor("ele", "Fire Imp", "npc", hpOf(40), { resistance: { value: "fire 16+" } }); // hit, natural 12 < 16: halved
    const ogre = makeActor("ogre", "Ogre", "npc", hpOf(60));                            // crit
    const rat = makeActor("rat", "Rat", "npc", hpOf(20));                               // natural 1
    const goblin = makeActor("gob", "Goblin", "npc", hpOf(20));                         // miss
    goblin.actor.system.attributes.hp.temp = 2;

    const content = `<div class="archmage chat-card item-card"><div class="card-content">
      <div class="card-prop"><strong>Target:</strong> five nearby enemies</div>
      <div class="card-prop"><strong>Attack:</strong> ${rollHTML(22, 17)} ${rollHTML(17, 12)} ${rollHTML(28, 20, "dc-crit")} ${rollHTML(9, 1, "dc-fail")} ${rollHTML(10, 2)} vs. PD</div>
      <div class="card-prop"><strong>Hit:</strong> ${rollHTML(9)} fire damage, and <a class="effect-link" data-type="ongoing-damage" data-id="ongoing" data-value="5" data-damage-type="fire " data-ends="NormalSaveEnds" data-source="Actor.pc" data-name="Firebolt">5 ongoing fire damage (save ends)</a></div>
      <div class="card-prop"><strong>Miss:</strong> ${rollHTML(3)} damage.</div>
      <div class="card-prop trigger-active"><strong>Natural even hit:</strong> the target is <a class="effect-link" data-type="condition" data-id="dazed" data-ends="EndOfNextTurn" data-source="Actor.pc">dazed until the end of its next turn</a>.</div>
    </div></div>`;
    const card = mkMsg({ content, flags: { archmage: { actor: "Actor.pc", item: "Item.x", targets: [orc, elemental, ogre, rat, goblin].map(x => x.token.uuid) } } });
    game.messages.push(card);

    // The button on the card (13th Age Chat Cards, on by default, replaces it with its own control: test102).
    await game.settings.set(M, "archmageCards_enabled", false);
    const el = document.createElement("div");
    el.innerHTML = content;
    document.body.append(el);
    Hooks.callAll("renderChatMessageHTML", card, el);
    const button = el.querySelector(".lucd20-am-apply");
    out.button = button?.textContent.trim();

    const { resolveAttack } = await import("/modules/lucd20-automations/scripts/systems/archmage/apply.js");
    out.resolved = resolveAttack(card).results.map(x => [x.name, x.outcome, x.damage, x.effects.length]);

    button.click();
    await settle(150);
    const hp = a => a.actor.system.attributes.hp.value;
    out.hp = [hp(orc), hp(elemental), hp(ogre), hp(rat), hp(goblin), goblin.actor.system.attributes.hp.temp];
    out.orcEffects = orc.actor.effects.map(e => e.name).sort();
    const ongoing = a => a.actor.effects.find(e => e.flags?.archmage?.ongoingDamage);
    out.ogreOngoing = [ongoing(ogre)?.flags.archmage.ongoingDamageMultiplier, ongoing(ogre)?.flags.archmage.duration];
    out.eleResisted = ongoing(elemental)?.flags?.[M]?.resisted;
    out.goblinEffects = goblin.actor.effects.length;
    out.ratEffects = rat.actor.effects.length;
    const summary = game.messages.find(m => m.flags[M]?.archmageApplyUndo);
    const gmNotes = game.messages[game.messages.indexOf(summary) + 1];
    out.gmNotes = [gmNotes?.whisper, gmNotes?.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()];
    out.summaryWhisper = summary?.whisper;
    out.summaryText = summary?.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    out.done = card.flags[M]?.archmageApplied;

    // Undo.
    const sEl = document.createElement("div");
    sEl.innerHTML = summary.content;
    document.body.append(sEl);
    Hooks.callAll("renderChatMessageHTML", summary, sEl);
    sEl.querySelector("[data-lucd20-undo]").click();
    await settle(150);
    out.afterUndo = [hp(orc), hp(elemental), hp(ogre), hp(goblin), goblin.actor.system.attributes.hp.temp, orc.actor.effects.length, ogre.actor.effects.length];
    out.doneAfterUndo = card.flags[M]?.archmageApplied;

    // Apply again (for the turn test), then turns.
    await game.modules; // no-op
    const { executeAsGM } = await import("/modules/lucd20-automations/scripts/core/socket.js");
    await executeAsGM("archmageApply", { messageId: card.id });
    out.ogreAgain = hp(ogre);

    // Turn Automation: combat with Ogre (ongoing ×2, save ends), then two dying PCs.
    const dying = makeActor("pc2", "Brana", "character", hpOf(-2));
    const doomed = makeActor("pc3", "Tavi", "character", hpOf(-1));
    doomed.actor.system.attributes.saves.deathFails.value = 4;
    const comb = (id, t) => ({ id, name: t.token.name, actor: t.actor, token: t.token, hidden: false });
    const cs = [comb("c0", ogre), comb("c1", dying), comb("c2", doomed)];
    const combat = { id: "cb", started: true, round: 1, turn: 0, combatants: Object.assign(cs, { get(id) { return this.find(c => c.id === id); } }) };
    Object.defineProperty(combat, "combatant", { get() { return cs[this.turn]; } });
    game.combats = [];
    Hooks.callAll("updateCombat", combat, { round: 1, turn: 0 });  // the encounter begins: Ogre's turn starts
    await settle(100);
    // Ogre's turn ends: 10 ongoing (×2 first tick), save 14 (success) removes it. Brana's starts: death save 17.
    window.__d20 = [14, 17];
    const ogreBefore = hp(ogre);
    combat.turn = 1;
    Hooks.callAll("updateCombat", combat, { turn: 1 });
    await settle(200);
    out.ogreTick = ogreBefore - hp(ogre);
    out.ogreEffectsLeft = ogre.actor.effects.map(e => e.name);
    out.brana = [dying.actor.recovered, hp(dying)];
    // Brana's turn ends (nothing); Tavi's starts: death save 5, fifth skull, dead.
    window.__d20 = [5];
    combat.turn = 2;
    Hooks.callAll("updateCombat", combat, { turn: 2 });
    await settle(200);
    out.tavi = [doomed.actor.system.attributes.saves.deathFails.value, doomed.actor.statuses.has("dead"), doomed.actor.desperate];
    out.turnCards = game.messages.filter(m => m.flags[M]?.archmageTurn).map(m => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    // Death by damage: negative half max.
    const deep = makeActor("pc4", "Odo", "character", hpOf(5));
    deep.actor.system.attributes.hp.value = -20;
    Hooks.callAll("updateActor", deep.actor, { system: { attributes: { hp: { value: -20 } } } });
    await settle(60);
    out.odoDead = deep.actor.statuses.has("dead");
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(r.button, "Apply to targets");
  assert.deepStrictEqual(r.resolved, [["Orc", "hit", 15, 1], ["Fire Imp", "hit", 4, 2], ["Ogre", "crit", 18, 2], ["Rat", "fumble", 0, 0], ["Goblin", "miss", 3, 0]]);
  // Goblin: natural 2 counts as two-weapon only when the system marks it; total 10 < PD 14 is a miss here.
  assert.deepStrictEqual(r.hp, [25, 36, 42, 20, 19, 0]);
  assert.deepStrictEqual(r.orcEffects, ["Firebolt", "vulnerable"], "natural 17 is odd: no daze for the orc");
  assert.deepStrictEqual(r.ogreOngoing, [2, "NormalSaveEnds"]);
  assert.strictEqual(r.eleResisted, true);
  assert.strictEqual(r.ratEffects, 0);
  assert.deepStrictEqual(r.summaryWhisper, ["u1", "p1"]);
  assert.ok(/Orc hit .*15 damage/.test(r.summaryText), r.summaryText);
  assert.ok(!/resists|vulnerable/.test(r.summaryText), "the author's summary does not tell what a target resists");
  assert.ok(/Orc vulnerable \+6.*Fire Imp resists fire 16\+: halved/.test(r.gmNotes[1]), r.gmNotes[1]);
  assert.deepStrictEqual(r.gmNotes[0], ["u1"]);
  assert.strictEqual(r.done, true);
  assert.deepStrictEqual(r.afterUndo, [40, 40, 60, 20, 2, 1, 0]);
  assert.strictEqual(r.doneAfterUndo, undefined);
  assert.strictEqual(r.ogreAgain, 42);
  assert.strictEqual(r.ogreTick, 10);
  assert.ok(!r.ogreEffectsLeft.includes("Firebolt"), "save 14 ends the ongoing damage");
  assert.deepStrictEqual(r.brana, [1, 12]);
  assert.deepStrictEqual(r.tavi, [5, true, true]);
  assert.strictEqual(r.odoDead, true);
  await browser.close();
  console.log("PHASE 93 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
