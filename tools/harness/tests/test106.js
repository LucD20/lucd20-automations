const { chromium } = require("playwright");
const assert = require("assert");

/**
 * Phase 106: 13th Age (archmage) — the audit's last batch (PLAN §33.24): resistance lists, half-failed applies, names
 * and notes players don't get, opportunity attacks called off, no-trigger without Engagement, disengaging while
 * grabbed, several encounters, the removed current combatant, dice in power cards. Chat Cards and sheet: 102, 103.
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
    const M = "lucd20-automations", out = {};
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const base = `/modules/${M}/scripts/systems/archmage/`;
    const registry = {};
    window.fromUuidSync = uuid => registry[uuid];
    CONFIG.ARCHMAGE = { is2e: true };
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONST.TOKEN_DISPLAY_MODES = { NONE: 0, HOVER: 30, ALWAYS: 50 };
    CONFIG.statusEffects = [{ id: "vulnerable", name: "Vulnerable" }];
    window.__dice = [];
    window.Roll = class { constructor(f) { this.formula = f; } async evaluate() { this.total = window.__dice.shift() ?? 10; this.dice = [{ faces: 20, results: [] }]; return this; }
      static fromJSON(json) { return Object.assign(new Roll(), JSON.parse(json)); } };
    const roll = (total, natural, cls = "") => `<a class="inline-result ${cls}" data-roll="${encodeURIComponent(JSON.stringify(natural
      ? { total, terms: [{ faces: 20, results: [{ result: natural, active: true }] }] } : { total, terms: [{ faces: 6, results: [{ result: total, active: true }] }] }))}">${total}</a>`;
    game.user.id = "u1";
    game.user.isActiveGM = true;
    game.users = Object.assign([game.user, { id: "p1", isGM: false, name: "Player" }], { get(id) { return this.find(u => u.id === id); }, activeGM: null });
    const flags = o => Object.assign(o, { flags: o.flags ?? {}, getFlag(ns, k) { return this.flags[ns]?.[k]; }, async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; }, async unsetFlag(ns, k) { delete this.flags[ns]?.[k]; } });
    let mid = 0, eid = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    const mkMsg = d => { const m = flags({ id: `m${++mid}`, author: { id: "u1", isGM: true }, isAuthor: true, whisper: [], rolls: [], ...d });
      m.update = async function (u) { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); };
      game.messages.push(m); return m; };
    window.ChatMessage = { getSpeaker: ({ token, actor } = {}) => ({ token: token?.id, actor: actor?.id }), create: async d => mkMsg(d) };
    const last = () => game.messages.at(-1);
    const text = m => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    /** What a viewer sees: the render hook run on the stored content. */
    const seen = (m, gm) => { const el = document.createElement("div"); el.innerHTML = m.content; document.body.append(el); game.user.isGM = gm; Hooks.callAll("renderChatMessageHTML", m, el); game.user.isGM = true;
      const t = el.innerText.replace(/\s+/g, " ").trim(); el.remove(); return t; };
    const warned = [];
    ui.notifications = { warn: t => warned.push(t), info: t => warned.push(t), error: t => warned.push(t) };

    const scene = { id: "s", tokens: [], grid: { size: 100 } };
    const mk = (id, name, col, row, { type = "npc", disposition = -1, hp = 40, max = hp, display = 50, statuses = [], items = [], details = {}, owner = null, resources = {}, inScene = scene } = {}) => {
      const actor = { id, uuid: `Actor.${id}`, name, type, items, statuses: new Set(statuses), hasPlayerOwner: !!owner, isOwner: false,
        testUserPermission: u => u.id === owner,
        system: { attributes: { level: { value: 3 }, hp: { value: hp, max, temp: 0 }, ac: { value: 15 }, pd: { value: 14 }, saves: { bonus: 0, deathFails: { value: 0, max: 5 } } }, details, resources: { perCombat: resources } },
        effects: Object.assign([], { get(i) { return this.find(e => e.id === i); } }), recoveries: 0,
        async update(u) { if (this.broken) throw new Error("refused"); const change = {}; for (const [k, v] of Object.entries(u)) { foundry.utils.setProperty(this, k, v); foundry.utils.setProperty(change, k, v); } Hooks.callAll("updateActor", this, change); },
        async rollRecovery() { this.recoveries++; },
        async toggleStatusEffect(s, { active }) { this.statuses[active ? "add" : "delete"](s); },
        async createEmbeddedDocuments(_t, l) { const made = l.map(d => ({ id: `e${++eid}`, active: true, ...d, statuses: new Set(d.statuses ?? []) })); this.effects.push(...made); return made; },
        async deleteEmbeddedDocuments(_t, ids) { for (const i of ids) this.effects.splice(this.effects.findIndex(e => e.id === i), 1); } };
      const doc = { id, uuid: `Scene.${inScene.id}.Token.${id}`, name, actor, actorId: id, actorLink: true, hidden: false, displayName: display, disposition, x: col * 100, y: row * 100, width: 1, height: 1, parent: inScene };
      doc.object = { id, name, actor, visible: true, document: doc, setTarget() {} };
      inScene.tokens.push(doc); registry[doc.uuid] = doc; registry[actor.uuid] = actor;
      return doc;
    };
    const on = async (...ids) => { for (const id of ids) { await game.settings.set(M, `${id}_enabled`, false); await game.settings.set(M, `${id}_enabled`, true); } await settle(); };
    const off = async id => { await game.settings.set(M, `${id}_enabled`, false); await settle(); };
    Object.assign(canvas, { ready: true, scene, grid: { size: 100, type: 1 }, interface: new PIXI.Container(),
      tokens: { controlled: [], get placeables() { return scene.tokens.map(t => t.object); }, get(id) { return this.placeables.find(t => t.id === id); } } });
    canvas.controls = canvas.interface;
    const fight = (id, docs, extra = {}) => flags({ id, started: true, round: 1, turn: 0, ...extra,
      combatants: Object.assign(docs.map(d => flags({ id: `c-${d.id}`, tokenId: d.id, name: d.name, actor: d.actor, token: d })), { get(i) { return this.find(c => c.id === i); } }) });
    const C = await import(base + "card.js");
    const A = await import(base + "apply.js");
    const S = await import(`/modules/${M}/scripts/core/socket.js`);
    const { getFeature } = await import(`/modules/${M}/scripts/core/registry.js`);
    const row = (label, html) => `<div class="card-prop"><strong>${label}:</strong> ${html}</div>`;
    const attackCard = (actor, targets, rolls, hit, extra = {}) => mkMsg({ content: row("Attack", rolls.join(" ") + " vs. AC") + row("Hit", hit), flags: { archmage: { actor: actor.uuid, targets: targets.map(t => t.uuid) } }, ...extra });

    // 1. Resistance and vulnerability texts; the roll that is the damage.
    const hero = mk("hero", "Hero", 2, 2, { type: "character", disposition: 1, owner: "p1" });
    const res = (value, type) => { const x = C.resistanceFor({ system: { details: { resistance: { value } } } }, type); return x ? x.min : null; };
    out.resist = [res("fire and cold 16+", "fire"), res("fire and cold 16+", "cold"), res("fire, cold 16+", "fire"), res("fire 16+, cold 12+", "fire"), res("fire 16+, cold 12+", "cold"),
      res("Resist damage 14+", "acid"), res("resist damage 14+", null), res("damage 16+ to fire, holy, and necro", "holy"), res("damage 16+ to fire, holy, and necro", "negative energy"),
      res("damage 16+ to fire, holy, and necro", "cold"), res("damage 16+ to fire, cold 12+", "cold"), res("energy 16+", "fire"), res("weapons 18+", null), res("fire damage 16+", "fire"), res("all 12+", "cold"), res("resist 16+ vs. fire and cold", "cold")];
    out.vulnerable = C.vulnerabilitiesOf({ system: { details: { vulnerability: { value: "Necro, fire and cold damage" } } } });
    const div = document.createElement("div");
    div.innerHTML = row("Hit", `${roll(3)} enemies each take ${roll(11)} fire damage`);
    const plain = document.createElement("div");
    plain.innerHTML = row("Hit", `${roll(8)} <b>cold</b> damage, and ${roll(4)} damage to another`);
    const either = document.createElement("div");
    either.innerHTML = row("Hit", `${roll(6)} or ${roll(9)} damage`);
    out.rowDamage = [div, plain, either].map(d => C.rowDamage(d.firstChild));

    // 2. Apply: untouched targets aren't "applied", a failure keeps what was done, no sender no apply.
    await on("archmageApply", "archmageThreshold");
    await off("archmageCards");
    const orc = mk("orc", "Secret Vampire", 3, 2, { display: 0, details: { resistance: { value: "fire 16+" } } });
    const elf = mk("elf", "Elf", 8, 8, {});
    const ghost = mk("ghost", "Ghost", 8, 9, {});
    const HIT = () => roll(22, 14);
    const c1 = attackCard(hero.actor, [orc, elf, ghost], [HIT(), HIT(), HIT()], `${roll(10)} fire damage`, { author: { id: "p1" }, isAuthor: false });
    c1.flags[M] = { amInvisible: [{ target: ghost.uuid, roll: 5, missed: true }] };
    const apply = getFeature("archmageApply");
    out.noSender = [(await CONFIG.queries[`${M}.gm`]({ type: "archmageApplyTargets", payload: { messageId: c1.id, entries: [{ index: 0 }] } })).reason, orc.actor.system.attributes.hp.value];
    elf.actor.broken = true;
    const failed = await A.applyTargets(apply, c1.id, "p1", [0, 1, 2].map(index => ({ index })));
    out.failed = [failed.reason, Object.keys(c1.flags[M].archmageTargets), orc.actor.system.attributes.hp.value];
    elf.actor.broken = false;
    // The summary card: the player reads neither the hidden name nor what the target resists; the GM does.
    const c2 = attackCard(hero.actor, [orc], [HIT()], `${roll(10)} fire damage`, { author: { id: "p1" }, isAuthor: false });
    await S.executeAsGM("archmageApply", { messageId: c2.id });
    const [sum, gmCard] = game.messages.slice(-2);
    out.summary = [sum.whisper, seen(sum, false), seen(sum, true), /Vampire|resists/.test(sum.content), gmCard.whisper, text(gmCard)];
    // Every target refused: nothing is marked, it can be tried again.
    orc.actor.broken = true;
    const c3 = attackCard(hero.actor, [orc], [HIT()], `${roll(10)} damage`);
    out.allFailed = [(await S.executeAsGM("archmageApply", { messageId: c3.id })).reason, !!c3.flags[M]?.archmageApplied];
    orc.actor.broken = false;
    // HP thresholds: hidden names, and once more after Retarget.
    const spell = mkMsg({ content: row("Target", "One enemy with 20 hp or fewer") + row("Attack", HIT() + " vs. AC"), flags: { archmage: { actor: hero.actor.uuid, targets: [orc.uuid] } }, author: { id: "p1" }, isAuthor: false });
    Hooks.callAll("createChatMessage", spell);
    await settle();
    out.threshold = [seen(last(), false), seen(last(), true)];
    const n = game.messages.length;
    spell.flags.archmage.targets = [elf.uuid];
    Hooks.callAll("updateChatMessage", spell, { flags: { archmage: { targets: [elf.uuid] } } }, {}, "p1");
    await settle();
    out.thresholdAgain = [game.messages.length - n, text(last())];
    await off("archmageThreshold");

    // 3. Opportunity attacks.
    await on("archmageEngagement");
    const E = await import(base + "engagement.js");
    game.combat = fight("cb", [hero, orc, elf]);
    game.combat.combatant = game.combat.combatants[0];
    game.combats = [game.combat];
    const actionOf = (name, range = "") => ({ type: "action", name, system: { range: { value: range } } });
    const power = (name, usage, range = "Melee attack") => ({ type: "power", name, system: { range: { value: range }, powerUsage: { value: usage } } });
    const pick = (type, items) => E.opportunityItem({ type, items })?.name ?? null;
    out.pick = [pick("npc", [actionOf("CQ: Fire Breath"), actionOf("Claw")]), pick("npc", [actionOf("R: Bow"), actionOf("CQ: Fire Breath")]), pick("npc", [actionOf("R: Bow")]),
      pick("character", [power("Smite", "daily"), power("Jab", "at-will")]), pick("character", [power("Smite", "daily")])];
    const can = () => E.canTakeOpportunity(orc.object, hero.object);
    out.canTake = [can()];
    for (const s of ["charmed", "confused"]) { orc.actor.statuses.add(s); out.canTake.push(can()); orc.actor.statuses.delete(s); }
    const step = (x, y) => ({ x: x * 100, y: y * 100, action: "walk" });
    out.onto = [E.provokedAlong(hero.object, { x: 200, y: 200 }, [step(3, 2)]).size, E.provokedAlong(hero.object, { x: 200, y: 200 }, [step(3, 2), step(5, 2)]).size];
    // The card: hidden names; called off, it stays open and the next attack keeps its riders; a third player can't close it.
    let answer = null;
    const claw = { type: "action", name: "Claw", async roll() {
      if (answer === null) return null;
      const m = mkMsg({ flags: { archmage: { actor: orc.actor.uuid, item: "Item.x" } }, speaker: {} });
      Hooks.callAll("createChatMessage", m); window.__attack = m; return m; } };
    orc.actor.items = [claw];
    hero.actor.items = [power("Melee Basic Attack", "at-will")];
    E._test.onMoveToken(hero, { origin: { x: 200, y: 200 }, passed: { waypoints: [step(1, 2), step(0, 2)] } }, {});
    await settle();
    const oa = game.messages.findLast(m => m.flags[M]?.amOpportunity);
    out.oaText = [seen(oa, false), seen(oa, true)];
    await E._test.onCardButton(oa, "attack");
    const free = mkMsg({ flags: { archmage: { actor: orc.actor.uuid } }, speaker: {} });
    Hooks.callAll("createChatMessage", free);
    await settle();
    out.calledOff = [oa.flags[M].amOpportunity.done, !!free.flags[M]?.noTrigger];
    await CONFIG.queries[`${M}.gm`]({ type: "archmageOADone", payload: { id: oa.id }, senderId: "p1" });
    out.stranger = oa.flags[M].amOpportunity.done;
    answer = true;
    await E._test.onCardButton(oa, "attack");
    await settle();
    out.attacked = [oa.flags[M].amOpportunity.done, !!window.__attack.flags[M]?.noTrigger];

    // 4. Conditions.
    CONFIG.Item = { documentClass: class { async roll() { const m = mkMsg({ flags: { archmage: { actor: this.actor.uuid } }, speaker: {} }); Hooks.callAll("createChatMessage", m); return m; } } };
    await on("archmageConditions");
    await off("archmageEngagement");
    orc.actor.statuses.add("hindered");
    const basic = Object.assign(new CONFIG.Item.documentClass(), { type: "action", name: "Claw", actor: orc.actor, system: { attack: { value: "[[d20]] vs. AC" } } });
    orc.actor.items = [basic];
    const swing = await basic.roll();
    await settle();
    out.hindered = !!swing.flags[M]?.noTrigger;
    orc.actor.statuses.delete("hindered");
    hero.actor.statuses.add("grabbed");
    game.user.isGM = false;
    const move = () => Hooks.call("preMoveToken", hero, {}, {});
    out.grabbed = [move()];
    game.combat.combatants[0].flags[M] = { amDisengaged: { turn: "1:0", from: ["orc"] } };
    out.grabbed.push(move());
    game.user.isGM = true;
    hero.actor.statuses.delete("grabbed");
    const Cond = await import(base + "conditions.js");
    const before = game.messages.length;
    const wild = mk("wild", "Wild", 5, 5, { hp: 0, statuses: ["confused"] });
    await Cond._test.confusedTurn({ actor: wild.actor, token: wild, tokenId: "wild" });
    out.confusedDying = game.messages.length - before;
    // Retarget onto an invisible creature: rolled then; the first result stays.
    ghost.actor.statuses.add("invisible"); elf.actor.statuses.add("invisible");
    const shot = attackCard(hero.actor, [ghost], [HIT()], "x");
    shot.flags[M] = { amInvisible: [{ target: ghost.uuid, roll: 80, missed: false }] };
    shot.flags.archmage.targets = [ghost.uuid, elf.uuid];
    window.__dice = [30];
    Hooks.callAll("updateChatMessage", shot, { flags: { archmage: { targets: [] } } }, {}, "p1");
    Hooks.callAll("updateChatMessage", shot, { flags: { archmage: { targets: shot.flags.archmage.targets } } }, {}, "u1");
    await settle();
    out.invisible = shot.flags[M].amInvisible.map(x => [x.target.split(".").at(-1), x.roll, x.missed]);
    ghost.actor.statuses.clear(); elf.actor.statuses.clear();

    // 5. Turns: killed by ongoing damage, no save; a feat's later death; the current combatant removed.
    game.combats = [];
    await on("archmageTurns");
    const burn = v => ({ id: `e${++eid}`, active: true, name: "Fire", statuses: new Set(), flags: { archmage: { ongoingDamage: v, duration: "NormalSaveEnds" } }, async delete() {} });
    const rat = mk("rat", "Rat", 9, 9, { hp: 4 }), cat = mk("cat", "Cat", 9, 8, { hp: 30 });
    rat.actor.effects.push(burn(5)); cat.actor.effects.push(burn(5));
    const turns = fight("t1", [rat, cat, elf]);
    Object.defineProperty(turns, "turns", { get() { return this.combatants; } });
    Object.defineProperty(turns, "combatant", { get() { return this.combatants[this.turn]; } });
    turns.turn = 0;
    game.combat = turns; game.combats = [turns];
    await on("archmageTurns");
    const turnCards = () => game.messages.filter(m => m.flags[M]?.archmageTurn).map(text);
    const count = turnCards().length;
    turns.turn = 1;
    Hooks.callAll("updateCombat", turns, { turn: 1 });
    await settle(120);
    out.killed = turnCards().slice(count);
    // The Cat's turn: it is removed. The Elf (stunned) is up, with the same `turn`; its turn also ends.
    elf.actor.statuses.add("stunned"); elf.actor.effects.push(burn(3));
    const gone = turns.combatants.splice(1, 1)[0];
    gone.parent = turns;
    Hooks.callAll("deleteCombatant", gone);
    await settle(120);
    out.removed = turnCards().slice(count + 1);
    // Previous Turn, then Next Turn: the start already told isn't told again.
    for (const turn of [0, 1]) { turns.turn = turn; Hooks.callAll("updateCombat", turns, { turn }); await settle(120); }
    out.steppedBack = turnCards().length - count - 2;
    turns.round = 2; turns.turn = 0;
    Hooks.callAll("updateCombat", turns, { round: 2, turn: 0 });
    await settle(120);
    out.removedEnd = turnCards().slice(count + 2);
    elf.actor.statuses.clear(); elf.actor.effects.length = 0;
    const tough = mk("tough", "Tough", 9, 7, { type: "character", max: 60, hp: 10, items: [{ system: { feats: { 0: { isActive: { value: true }, description: { value: "You also die at negative 75% of your hit points, not 50%." } } } } }] });
    await tough.actor.update({ "system.attributes.hp.value": -40 });
    await settle();
    out.tough = [C.deathShare(tough.actor), C.deathShare(hero.actor), tough.actor.statuses.has("dead")];
    await tough.actor.update({ "system.attributes.hp.value": -45 });
    await settle();
    out.tough.push(tough.actor.statuses.has("dead"));
    await off("archmageTurns");

    // 6. Two encounters: uses and rallies go to the creature's own; per-battle resources reset on joining.
    const rogue = mk("rogue", "Rogue", 1, 9, { type: "character", disposition: 1, owner: "p1", hp: 20, max: 40, resources: { bravado: { current: 3, default: 0 } } });
    const viewed = fight("viewed", [elf]), other = fight("other", [rogue]);
    game.combat = viewed; game.combats = [viewed, other];
    await on("archmageUsage", "archmageRally");
    const U = await import(base + "usage.js");
    await U._test.countUse(mkMsg({ flags: { archmage: { actor: rogue.actor.uuid, item: "Item.y" } }, speaker: {} }));
    out.uses = [viewed.flags[M]?.amUses ?? null, other.flags[M]?.amUses?.length];
    const ask = senderId => CONFIG.queries[`${M}.gm`]({ type: "archmageRally", payload: { op: "rally", tokenUuid: rogue.uuid }, senderId });
    game.users.push({ id: "p2", isGM: false, name: "Stranger" });
    out.rally = [(await ask("p2")).warn, (await ask("p1")).rallied, rogue.actor.recoveries];
    const next = fight("next", [rogue], { started: false, round: 0 });
    game.combats = [next];
    next.combatants[0].parent = next;
    await U._test.joined(next.combatants[0]);
    const bravado = rogue.actor.system.resources.perCombat.bravado;
    out.bravado = [bravado.current];
    bravado.current = 1; // from the initiative roll
    next.started = true; next.round = 1;
    await U._test.battleStart(next);
    out.bravado.push(bravado.current);
    // Two encounters prepared ahead: the second still resets what the first one gave.
    const [first, second] = ["f1", "f2"].map(id => { const f = fight(id, [rogue], { started: false, round: 0 }); f.combatants[0].parent = f; return f; });
    game.combats = [first, second];
    for (const f of [first, second]) await U._test.joined(f.combatants[0]);
    first.started = true; await U._test.battleStart(first);
    bravado.current = 4; first.started = false; game.combats = [second];
    second.started = true; await U._test.battleStart(second);
    out.bravado.push(bravado.current);

    // 7. Monster triggers: two sentences of one length are two triggers.
    await on("archmageTriggers");
    const T = await import(base + "triggers.js");
    const item = { id: "i1", type: "trait", name: "Fury", system: { description: { value: "<p>When this creature is staggered it gains a claw attack.</p><p>When this creature is staggered it gains a tail attack.</p>" } } };
    const wyrm = mk("wyrm", "Wyrm", 1, 1, { items: [item] });
    game.combat = fight("w", [wyrm]); game.combats = [game.combat];
    await T._test.onStatus(wyrm.actor, "staggered");
    out.triggers = (text(last()).match(/it gains a \w+/g) ?? []).length;

    // 8. An old battle card after a full heal-up counts nothing.
    await on("archmageBattle");
    const B = await import(base + "battle.js");
    await game.settings.set(M, "archmageArc", { arc: 1, battles: 0 });
    await B._test.onEnd(fight("old", [hero]));
    const battle = last();
    await game.settings.set(M, "archmageArc", { arc: 2, battles: 1 });
    await B._test.onCardButton(battle, { dataset: { lucd20Battle: "count", n: "0" } });
    out.oldCard = [B._test.arcState().battles, warned.at(-1)];

    // 9. Mooks on a scene nobody views: their damage carries over too.
    const cellar = { id: "cellar", tokens: [] };
    const mooks = ["k1", "k2"].map((id, i) => { const d = mk(id, `Kobold ${i}`, i, 0, { hp: 6, details: { role: { value: "mook" } }, inScene: cellar, display: 0 }); d.actorId = "kob"; d.actorLink = false; d.actor.isToken = true; d.actor.token = d; return d; });
    game.scenes = Object.assign([scene, cellar], { get(id) { return this.find(x => x.id === id); } });
    game.actors = Object.assign([mooks[0].actor], { get: id => (id === "kob" ? mooks[0].actor : null) });
    await on("archmageMooks");
    await mooks[0].actor.update({ "system.attributes.hp.value": -8 });
    await settle(120);
    out.cellar = [mooks.map(m => m.actor.system.attributes.hp.value), seen(last(), false), seen(last(), true)];

    // 10. Dice Stats: the dice in a power card, and the damage rolled into it later.
    await on("diceStats");
    const stats = () => { const u = game.settings.get(M, "diceStats_data")?.users?.u1?.session?.public?.dice ?? {}; return [u[20]?.n ?? 0, u[6]?.n ?? 0]; };
    await settle(1200);
    const was = stats();
    const p = mkMsg({ content: row("Attack", HIT()), flags: { archmage: { item: "Item.z", targets: [elf.uuid] } } });
    Hooks.callAll("createChatMessage", p);
    p.content += row("Hit", roll(5).replace("inline-result", "inline-result lucd20-dmg-roll"));
    Hooks.callAll("updateChatMessage", p, { flags: { [M]: { archmageCard: { rolled: true } } } }, {}, "u1");
    await settle(1200);
    out.dice = stats().map((v, i) => v - was[i]);
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  // The two refused writes are logged as errors on purpose.
  assert.deepStrictEqual(errors.filter(e => !/a target failed/.test(e)), []);
  assert.deepStrictEqual(r.resist, [16, 16, 16, 16, 12, 14, 14, 16, 16, null, 12, 16, 18, 16, 12, 16]);
  assert.deepStrictEqual(r.vulnerable, ["negative energy", "fire", "cold"]);
  assert.deepStrictEqual(r.rowDamage, [11, 8, 6]);
  assert.deepStrictEqual(r.noSender, ["notAuthor", 40]);
  assert.deepStrictEqual(r.failed, ["failed", ["0"], 35], "the first target is kept, the failed one open, the missed one untouched");
  assert.deepStrictEqual(r.summary[0], ["u1", "p1"]);
  assert.ok(/Unknown creature/.test(r.summary[1]) && !/Vampire|resists/.test(r.summary[1]), r.summary[1]);
  assert.ok(/Secret Vampire/.test(r.summary[2]) && !/resists/.test(r.summary[2]), r.summary[2]);
  assert.deepStrictEqual(r.summary[4], ["u1"]);
  assert.ok(/Secret Vampire resists fire 16\+/.test(r.summary[5]), r.summary[5]);
  assert.strictEqual(r.summary[3], false, "the stored text has no hidden name and no resistance");
  assert.deepStrictEqual(r.allFailed, ["failed", false]);
  assert.ok(/Unknown creature: not a valid/.test(r.threshold[0]) && /Secret Vampire: not a valid/.test(r.threshold[1]), r.threshold.join(" | "));
  assert.strictEqual(r.thresholdAgain[0], 1);
  assert.ok(/Elf: not a valid/.test(r.thresholdAgain[1]), r.thresholdAgain[1]);
  assert.deepStrictEqual(r.pick, ["Claw", "CQ: Fire Breath", null, "Jab", null]);
  assert.deepStrictEqual(r.canTake, [true, false, false]);
  assert.deepStrictEqual(r.onto, [0, 1]);
  assert.ok(/^(?!.*Vampire).*Unknown creature may make/.test(r.oaText[0]) && /Secret Vampire may make .* against Hero/.test(r.oaText[1]), r.oaText.join(" | "));
  assert.deepStrictEqual(r.calledOff, [false, false]);
  assert.strictEqual(r.stranger, false);
  assert.deepStrictEqual(r.attacked, [true, true]);
  assert.strictEqual(r.hindered, true);
  assert.deepStrictEqual(r.grabbed, [false, true]);
  assert.strictEqual(r.confusedDying, 0);
  assert.deepStrictEqual(r.invisible, [["ghost", 80, false], ["elf", 30, true]]);
  assert.strictEqual(r.killed.length, 1);
  assert.ok(/5 .*damage/.test(r.killed[0]) && !/save \d/.test(r.killed[0]), r.killed[0]);
  assert.ok(r.removed.length === 1 && /Elf/.test(r.removed[0]), r.removed.join(" | "));
  assert.strictEqual(r.steppedBack, 0);
  assert.ok(/End of Elf/.test(r.removedEnd[0]), r.removedEnd.join(" | "));
  assert.deepStrictEqual(r.tough, [0.75, 0.5, false, true]);
  assert.deepStrictEqual(r.uses, [null, 1]);
  assert.deepStrictEqual(r.rally, ["NotYours", true, 1]);
  assert.deepStrictEqual(r.bravado, [0, 1, 0]);
  assert.strictEqual(r.triggers, 2);
  assert.strictEqual(r.oldCard[0], 1);
  assert.ok(/earlier arc/.test(r.oldCard[1]), r.oldCard[1]);
  assert.deepStrictEqual(r.cellar[0], [0, 0]);
  assert.ok(!/Kobold/.test(r.cellar[1]) && /Kobold 1/.test(r.cellar[2]), r.cellar.slice(1).join(" | "));
  assert.deepStrictEqual(r.dice, [1, 1]);
  await browser.close();
  console.log("PHASE 106 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
