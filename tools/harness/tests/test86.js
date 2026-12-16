const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 86: 4e monster powers (PLAN §31): hit riders, conditional damage / attacks, splash, specials. */
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const page = await browser.newPage();
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=dnd4e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const out = await page.evaluate(async () => {
    const P = await import("/modules/lucd20-automations/scripts/systems/dnd4e/monsters/parse.mjs");
    const M = await import("/modules/lucd20-automations/scripts/systems/dnd4e/monsters/powers.mjs");
    const o = {};
    // Made-up wording in the style of 4e stat blocks (no book text in the repository).
    const pw = (hit, extra = {}) => ({ name: "Test Power", img: "x.svg", system: { hit: { detail: hit }, attack: { detail: extra.attack ?? "" }, effect: { detail: extra.effect ?? "" } }, effects: [] });
    const strip = r => r.map(x => { const { text, ...rest } = x; return rest; });
    o.both = strip(P.hitRidersFor(pw("1d6 + 2 cold damage, and the target is immobilized and takes ongoing 3 cold damage (save ends both).")));
    o.userTurn = strip(P.hitRidersFor(pw("2d4 damage, and the target is weakened until the end of the troll’s next turn.")));
    o.targetTurn = strip(P.hitRidersFor(pw("The target is deafened until the end of its next turn.")))[0]?.duration;
    o.two = strip(P.hitRidersFor(pw("1d8 damage, the target takes ongoing 2 damage (save ends), and the target is slowed until the end of the imp's next turn.")));
    o.penalty = strip(P.hitRidersFor(pw("1d4 acid damage, and the target takes a –1 penalty to Will (save ends).")));
    o.notRider = P.hitRidersFor(pw("1d6 + 3 damage, or 2d6 + 3 against a dazed target."));
    o.mark = strip(P.hitRidersFor(pw("1d6 damage, and the target is marked until the end of the guard's next turn.")));
    o.marksOther = strip(P.hitRidersFor(pw("1d4 poison damage, and the target marks the owlbear (save ends).")));
    o.grab = strip(P.hitRidersFor(pw("1d4 damage, and the target is grabbed (escape DC 10). The target takes ongoing 3 damage until the grab ends.")));
    o.origin = strip(P.hitRidersFor(pw("1d4 damage, and if the target is in the origin square of the burst, it takes ongoing 2 damage (save ends).")))[0]?.originSquare;
    o.alt = [
      "1d8 + 2 damage, or 2d8 + 2 against a prone target.",
      "3 damage, or 4 if the kobold has combat advantage against the target.",
      "1d10 + 4 fire damage, or 1d10 + 9 fire damage while bloodied.",
      "1d6 + 1 damage, or 1d6 + 4 if the rat moved at least 3 squares this turn.",
      "1d6 damage, or 1d8 against a prone target."
    ].map(t => P.damageAltFor(pw(t)));
    o.attackAlt = P.attackAltFor(pw("", { attack: "Melee 1 (one creature); +7 vs. AC, or +9 while the beast is bloodied" }));
    o.splash = P.splashFor(pw("1d6 + 2 thunder damage, and one enemy within 3 squares of the target takes 4 thunder damage."));
    o.special = P.specialOf(pw("", { effect: "The hound moves half its speed and pulls a creature it has grabbed with it." }));
    o.specials6 = [P.specialOf(pw("1d6 damage. The beetle then shifts 3 squares and pulls the target to a square adjacent to its new location.")),
      P.specialOf(pw("", { effect: "One ally in the burst can make a melee basic attack as a free action." }))];
    o.e7 = [P.specialOf(pw("", { effect: "Roll a d4 to determine which of the following powers the imp uses:" })),
      P.specialOf(pw("", { effect: "A fire beetle appears in a square adjacent to the imp. Roll initiative for the beetle." })),
      P.rolledFaces("Wild Book rolled ⚄ ⚅.", "Wild Book"), P.rolledFaces("Other Book rolled ⚄.", "Wild Book"), P.perEncounterLimit("no more than two beetles per encounter"),
      P.monsterTriggersOf({ type: "power", system: { actionType: "reaction", trigger: "The imp is missed by an attack." } }).map(x => x.kind)];
    o.e8 = [P.specialOf(pw("", { effect: "One allied beast within 8 squares of the gnoll can use a free action to shift half its speed and make a melee attack in either order." })),
      P.specialOf(pw("", { effect: "The gnoll and one allied beast within 4 squares of the triggering enemy can each shift half its speed." })),
      P.specialOf(pw("", { effect: "The hyena shifts half its speed and makes a melee basic attack at any point during that move." })),
      P.specialOf(pw("", { effect: "The archer moves up to half its speed. At any point during that movement, it makes one ranged attack without provoking opportunity attacks." })),
      P.traitOf({ system: { effect: { detail: "Whenever an enemy adjacent to the porcupine attacks it, that enemy takes 2 damage." } } }),
      P.traitOf({ system: { effect: { detail: "When any allied beast within the aura drops to 0 hit points, the beast can make a basic attack." } } }),
      P.monsterTriggersOf({ type: "power", system: { actionType: "free", trigger: "An enemy hits the ogre with an opportunity attack." } }).map(x => x.kind),
      P.monsterTriggersOf({ type: "power", system: { actionType: "reaction", trigger: "An adjacent enemy that is marked by the boar makes an attack that does not include the boar." } }).map(x => x.kind)];
    o.guard = P.monsterTriggersOf({ type: "power", system: { actionType: "reaction", trigger: "An adjacent enemy attacks a creature guarded by the golem." } }).map(x => x.kind);
    o.pursue = P.traitOf({ system: { effect: { detail: "When the hound makes an opportunity attack, it shifts 1 square before and after the attack." } } });
    o.diff = [P.formulaDiff("1d6 + 5", "2d6 + 5"), P.formulaDiff("4", "6"), P.formulaDiff("1d6", "1d8")];

    // Riders applied on a hit (GM: effects created directly on the target).
    const created = [];
    const mkActor = (id, type = "NPC") => ({ id, uuid: `Actor.${id}`, name: id, type, isOwner: true, statuses: new Set(), effects: [], items: [],
      system: { attributes: { hp: { value: 20, max: 30 } }, movement: { walk: { value: 6 } } },
      async createEmbeddedDocuments(kind, data) { created.push(...data.map(d => ({ on: id, ...d }))); return data; },
      getActiveTokens() { return []; } });
    const actors = {};
    window.fromUuidSync = () => null;
    window.fromUuid = async (u) => actors[u] ?? null;
    CONFIG.statusEffects = [{ id: "immobilized", name: "Immobilized", img: "immo.svg" }, { id: "slowed", name: "Slowed", img: "slow.svg" }];
    const ankheg = mkActor("ankheg"), pc = mkActor("pc", "Player Character");
    actors[ankheg.uuid] = ankheg; actors[pc.uuid] = pc;
    const pcTok = { id: "tpc", name: "Hero", actor: pc, document: { x: 100, y: 0, width: 1, height: 1, hidden: false, disposition: 1 } };
    canvas.grid = { size: 100 }; canvas.tokens = { placeables: [pcTok], controlled: [] };
    await M.onAttackRolled(pw("1d6 damage, and the target is slowed and takes ongoing 5 acid damage (save ends both)."), { targetHit: [pcTok], targets: [pcTok] }, ankheg);
    o.created = created.map(e => ({ on: e.on, name: e.name, statuses: e.statuses, dur: e.system.durationType, dots: e.system.dots, origin: e.origin }));
    created.length = 0;
    // Not for player characters' powers, not when the power has its own hit effects.
    await M.onAttackRolled(pw("The target is slowed (save ends)."), { targetHit: [pcTok] }, pc);
    const own = pw("The target is slowed (save ends)."); own.effects = [{ system: { powerEffectType: "hit" } }];
    await M.onAttackRolled(own, { targetHit: [pcTok] }, ankheg);
    o.skipped = created.length;

    // Damage window: "or 2d6 + 5 against a prone target", prone before the attack.
    const wolfTok = { id: "tw", name: "Wolf", actor: ankheg, document: { x: 0, y: 0, width: 1, height: 1, disposition: -1 } };
    ankheg.getActiveTokens = () => [wolfTok];
    pc.statuses = new Set(["prone"]);
    M.onPreAttackRoll({ id: "bite" }, wolfTok, pcTok, { commonAttackBonuses: { comAdv: { shouldApply: true } } });
    pc.statuses = new Set(); // knocked prone by this very hit wouldn't count; here it stood up after
    const bite = pw("1d6 + 5 damage, or 2d6 + 5 against a prone target.");
    o.extraProne = M.damageExtra({ actor: ankheg, item: bite, targets: [pcTok] });
    M._test.snapshots.clear();
    o.extraStanding = M.damageExtra({ actor: ankheg, item: bite, targets: [pcTok] })?.checked;
    o.extraPc = M.damageExtra({ actor: pc, item: bite, targets: [wolfTok] });
    // Bloodied: the attack bonus.
    const drake = pw("", { attack: "Melee 1; +10 vs. AC, or +12 while the drake is bloodied" });
    o.atkHealthy = M.attackModifiers(drake, wolfTok, pcTok).length;
    ankheg.system.attributes.hp.value = 10;
    o.atkBloodied = M.attackModifiers(drake, wolfTok, pcTok).map(m => m.value);
    // E4: traits and movement triggers.
    const chats = [];
    window.ChatMessage = { create: async (d) => chats.push(d), getSpeaker: () => ({}) };
    const T = await import("/modules/lucd20-automations/scripts/systems/dnd4e/monsters/traits.mjs");
    const trig = (trigger, actionType = "reaction") => ({ type: "power", system: { trigger, actionType } });
    o.triggers = [
      trig("An adjacent enemy shifts away from the troll or an enemy moves adjacent to it."),
      trig("An enemy within 3 squares of the hound moves."),
      trig("An enemy within 3 squares of the hound moves.", "standard")
    ].map(t => P.monsterTriggersOf(t).map(x => x.kind + (x.range ?? "")));
    const trait = (effect) => ({ type: "power", name: "Trait", img: "t.svg", system: { effect: { detail: effect } } });
    o.traits = [trait("The gnoll gains a +1 bonus to attack rolls per gnoll ally adjacent to its target."),
      trait("The first time the bandit is hit during an encounter, its shield breaks, and it takes a –2 penalty to AC until the end of the encounter.")].map(P.traitOf);
    const k1 = mkActor("k1"), k2 = mkActor("k2"), hero = mkActor("hero", "Player Character");
    actors[k1.uuid] = k1; actors[hero.uuid] = hero;
    k1.items = [trait("The kobold gains a +1 bonus to attack rolls per kobold ally adjacent to its target.")];
    const tok = (actor, name, x, y, disp) => ({ id: `t${actor.id}`, name, actor, document: { x: x * 100, y: y * 100, width: 1, height: 1, disposition: disp, hidden: false } });
    const tk1 = tok(k1, "Kobold A", 0, 0, -1), tk2 = tok(k2, "Kobold B", 2, 1, -1), th = tok(hero, "Hero", 1, 1, 1);
    canvas.tokens.placeables = [tk1, tk2, th];
    o.mob = T.attackModifiers({}, tk1, th).map(m => m.value);
    k2.items = [trait("The first time the kobold is hit during an encounter, its homemade armor falls apart, and it takes a –4 penalty to AC until the end of the encounter.")];
    actors[k2.uuid] = k2;
    created.length = 0;
    await T.onAttackRolled({}, { targetHit: [tk2] }, hero);
    o.ramshackle = created.map(e => [e.on, e.system.durationType, e.system.changes[0].value]);
    o.ramshackleChat = chats.length;
    // E5: swarm aura at the turn's start, no forced movement from melee, +5 AC while grabbing.
    const swarm = mkActor("swarm"), stirge = mkActor("stirge");
    actors[swarm.uuid] = swarm; actors[stirge.uuid] = stirge;
    swarm.items = [{ ...trait("Any enemy that starts its turn within the aura takes 3 damage, and the swarm slides it 1 square."), system: { auraSize: 1, effect: { detail: "Any enemy that starts its turn within the aura takes 3 damage, and the swarm slides it 1 square." } } },
      trait("The swarm can share a space. The swarm cannot be pulled, pushed, or slid by melee or ranged attacks.")];
    stirge.items = [trait("While grabbing a target, the bat can't attack and gains a +4 bonus to AC and Reflex.")];
    const ts = tok(swarm, "Swarm", 2, 2, -1), tst = tok(stirge, "Bat", 5, 5, -1);
    canvas.tokens.placeables = [ts, tst, th];
    const cards = [];
    const DA = await import("/modules/lucd20-automations/scripts/systems/dnd4e/damage-apply.mjs");
    window.Roll = class { constructor(f) { this.formula = f; this.options = {}; } async evaluate() { this.total = 3; return this; } async toMessage(d) { cards.push({ formula: this.formula, targets: d.flags }); } };
    game.users.activeGM = { isSelf: true };
    canvas.scene = canvas.scene ?? {};
    await T.onTurnStart({ started: true, combatant: { token: { object: th } } }).catch(e => o.auraErr = e.message);
    o.aura = cards.map(c => c.formula);
    const melee = { system: { rangeType: "melee", attack: { def: "ac" } } }, burst = { system: { rangeType: "closeBurst", attack: { def: "ac" } } };
    o.immune = [T.forcedImmune(ts, melee), T.forcedImmune(ts, burst), T.forcedImmune(th, melee)];
    o.notGrabbing = T.attackModifiers(melee, th, tst).length;
    hero.effects = [{ statuses: new Set(["grabbed"]), origin: stirge.uuid, flags: {} }];
    o.grabbing = T.attackModifiers(melee, th, tst).map(m => m.value);
    o.grabbingWill = T.attackModifiers({ system: { attack: { def: "wil" } } }, th, tst).length;
    // E11-13: made-up wording in the same shape.
    const sp = (effect) => ({ type: "power", system: { effect: { detail: effect } } });
    o.e11sp = [sp("The ogre makes a melee basic attack, shifts half its speed, and makes another melee basic attack."),
      sp("The gnoll makes a melee basic attack against two different creatures, with a –1 penalty to the attack rolls. It can shift half its speed between the attacks."),
      sp("Vesk uses vesk's dagger and targets his choice of Will or Reflex instead of AC."),
      sp("Close burst 2 (enemies in burst). Each target is marked until the end of the captain's next turn."),
      sp("Melee 1. The ogre pushes the target 2 squares, then shifts 2 squares into the space that the target left."),
      sp("The sergeant makes a melee basic attack against one creature she hit with this power."),
      sp("One ally in the sergeant's line of sight gains a +1 bonus to attack rolls and saving throws until the sergeant uses this power again or until she drops to 0 hit points.")].map(P.specialOf);
    o.e11tr = [trait("The troll regains 5 hit points whenever it starts its turn and has at least 1 hit point."),
      trait("If, on its turn, the kobold ends its move at least 3 squares away from its starting point, it deals 1d4 extra damage on its ranged attacks until the start of its next turn."),
      trait("The captain gains a +2 bonus to AC while at least one orc or ogre ally is adjacent to her, and each orc ally adjacent to her gains a +1 bonus to AC."),
      trait("While the lizard is bloodied, its rider gains a +1 bonus to attack rolls and damage rolls with melee attacks."),
      trait("While bloodied, the gnoll takes a –3 penalty to AC."),
      trait("When any enemy within the aura who is flanked by the captain's allies moves willingly, one of the flanking allies can make a melee basic attack against that enemy as an opportunity action.")].map(P.traitOf);
    o.e11trig = ["The knight is hit by an attack while mounted.", "The gnoll is first bloodied.", "The ogre drops to 0 hit points."]
      .map(t => P.monsterTriggersOf(trig(t, "free")).map(x => x.kind));
    // Regeneration at the turn's start
    foundry.utils.escapeHTML ??= (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    canvas.ready = true; canvas.tokens.controlled ??= [];
    const users = [{ isGM: true, id: "gm" }]; users.activeGM = { isSelf: true }; game.users = users;
    const troll = mkActor("troll");
    troll.items = [trait("The troll regains 5 hit points whenever it starts its turn and has at least 1 hit point. If it takes fire damage, it doesn't regenerate on its next turn.")];
    troll.update = async (d) => { o.regen = d["system.attributes.hp.value"]; };
    const ttroll = tok(troll, "Troll", 9, 9, -1);
    canvas.tokens.placeables = [ttroll];
    chats.length = 0;
    await T.onTurnStart({ started: true, combatant: { token: { object: ttroll } } });
    o.regenNote = chats.length && /fire damage/.test(chats[0].content);
    // Phalanx (AC), heedless (bloodied), raging mount (on the drake's token, drake bloodied)
    const capt = mkActor("capt"), orc = mkActor("orc"), lizard = mkActor("lizard"), gnoll = mkActor("gnoll");
    capt.name = "Ogre Captain"; orc.name = "Orc Grunt";
    capt.items = [trait("The captain gains a +2 bonus to AC while at least one orc or ogre ally is adjacent to her, and each orc ally adjacent to her gains a +1 bonus to AC.")];
    lizard.items = [trait("While the lizard is bloodied, its rider gains a +1 bonus to attack rolls and damage rolls with melee attacks.")];
    gnoll.items = [trait("While bloodied, the gnoll takes a –3 penalty to AC.")];
    const tc = tok(capt, "Captain", 3, 3, -1), to = tok(orc, "Orc", 4, 3, -1), tl = tok(lizard, "Lizard", 3, 3, -1), tg = tok(gnoll, "Gnoll", 8, 8, -1), th2 = tok(hero, "Hero", 3, 4, 1);
    capt.getActiveTokens = () => [tc];
    canvas.tokens.placeables = [tc, to, th2, tg];
    const vsAc = { system: { rangeType: "melee", attack: { def: "ac" } } };
    o.phalanx = [T.attackModifiers(vsAc, th2, tc).map(m => m.value), T.attackModifiers(vsAc, th2, to).map(m => m.value), T.attackModifiers({ system: { attack: { def: "wil" } } }, th2, tc).length];
    o.heedless = [T.attackModifiers(vsAc, th2, tg).length];
    gnoll.system.attributes.hp.value = 10;
    o.heedless.push(T.attackModifiers(vsAc, th2, tg).map(m => m.value));
    canvas.tokens.placeables = [tc, tl, th2];
    o.mount = [T.attackModifiers(vsAc, tc, th2).length];
    lizard.system.attributes.hp.value = 10;
    o.mount.push(T.attackModifiers(vsAc, tc, th2).map(m => m.value), T.damageExtras({ actor: capt, item: vsAc, targets: [th2] }).map(e => e.formula));
    // Skirmish: a box, not ticked when it hasn't moved; only on its kind of attack
    const kob = mkActor("kob");
    kob.items = [trait("If, on its turn, the kobold ends its move at least 3 squares away from its starting point, it deals 1d4 extra damage on its ranged attacks until the start of its next turn.")];
    const tkob = tok(kob, "Kobold", 1, 9, -1);
    kob.getActiveTokens = () => [tkob];
    canvas.tokens.placeables = [tkob, th2];
    o.skirmish = [T.damageExtras({ actor: kob, item: { system: { rangeType: "range" } }, targets: [th2] }).map(e => [e.formula, e.checked]),
      T.damageExtras({ actor: kob, item: vsAc, targets: [th2] }).length];
    // 0 hit points: a basic attack card
    const ogre = mkActor("ogre");
    ogre.items = [{ type: "power", name: "Club", system: { rangeType: "melee", attack: { isBasic: true, def: "ac" } } },
      { type: "power", name: "Last Swing", system: { actionType: "none", trigger: "The ogre drops to 0 hit points.", effect: { detail: "The ogre makes a melee basic attack." } } }];
    const togre = tok(ogre, "Ogre", 6, 6, -1);
    ogre.getActiveTokens = () => [togre];
    canvas.tokens.placeables = [togre, th2];
    game.combat = { started: true, getFlag: () => null, setFlag: async () => {} };
    chats.length = 0;
    ogre.system.attributes.hp.value = 0;
    await T.onUpdateActor(ogre, { system: { attributes: { hp: { value: 0 } } } });
    await T.onUpdateActor(ogre, { system: { attributes: { hp: { value: -2 } } } });
    o.down = chats.filter(c => c.flags?.["lucd20-automations"]?.monsterBasic).length;
    return o;
  });
  console.log(JSON.stringify(out));
  const S = (statuses, dots = [], changes = [], duration = "saveEnd") => ({ statuses, dots, changes, duration, originSquare: false, cumulative: false });
  assert.deepStrictEqual(out.both, [S(["immobilized"], [{ amount: "3", types: ["cold"] }])], "one effect for 'save ends both'");
  assert.deepStrictEqual(out.userTurn, [S(["weakened"], [], [], "endOfUserTurn")], "until the end of the attacker's next turn");
  assert.strictEqual(out.targetTurn, "endOfTargetTurn");
  assert.deepStrictEqual(out.two, [S([], [{ amount: "2", types: [] }]), S(["slowed"], [], [], "endOfUserTurn")], "two parts, two durations");
  assert.deepStrictEqual(out.penalty, [S([], [], [{ defence: "wil", value: -1 }])], "a defence penalty");
  assert.deepStrictEqual(out.notRider, [], "'against a dazed target' is not a rider");
  assert.deepStrictEqual(out.mark, [{ mark: "endOfUserTurn" }]);
  assert.deepStrictEqual(out.marksOther, [{ marksOther: { name: "owlbear", duration: "saveEnd" } }]);
  assert.deepStrictEqual(out.grab, [S([], [{ amount: "3", types: [] }], [], "grab")], "ongoing damage until the grab ends");
  assert.strictEqual(out.origin, true, "only in the origin square");
  assert.deepStrictEqual(out.alt.map(a => a && [a.extra, a.when.kind]), [["1d8", "prone"], ["1", "combatAdvantage"], ["5", "bloodied"], ["3", "moved"], null]);
  assert.deepStrictEqual(out.attackAlt, { bonus: 2, when: { kind: "bloodied" } });
  assert.deepStrictEqual(out.splash, { who: "enemy", range: 3, amount: "4", type: "thunder" });
  assert.strictEqual(out.special, "dragAway");
  assert.deepStrictEqual(out.specials6, ["shiftPull", "allyBasicInBurst"]);
  assert.deepStrictEqual([out.guard, out.pursue], [["guardAttacked"], "pursue"]);
  assert.deepStrictEqual(out.e8, ["commandBeast", "blockEscape", "moveAndAttack", "moveAndAttack", "spikes", "lastInstinct", ["hitByOpportunity"], ["markedAttacksOther"]]);
  assert.deepStrictEqual(out.e7, ["rollTable", "summon", [5, 6], null, 2, ["missed"]]);
  assert.deepStrictEqual(out.diff, ["1d6", "2", null]);
  assert.deepStrictEqual(out.created, [{ on: "pc", name: "Test Power: Slowed, ongoing 5 acid", statuses: ["slowed"], dur: "saveEnd", dots: [{ amount: "5", types: ["acid"] }], origin: "Actor.ankheg" }]);
  assert.strictEqual(out.skipped, 0, "not for player characters, not when the power has its own effects");
  assert.deepStrictEqual([out.extraProne?.formula, out.extraProne?.checked], ["1d6", true], "prone before the attack: ticked");
  assert.strictEqual(out.extraStanding, false, "standing: not ticked");
  assert.strictEqual(out.extraPc, null, "not for player characters");
  assert.deepStrictEqual([out.atkHealthy, out.atkBloodied], [0, [2]], "+2 while bloodied");
  assert.deepStrictEqual(out.triggers, [["shiftsAway", "enemyAdjacent"], ["enemyNearMoves3"], []], "movement triggers (not on a standard action)");
  assert.deepStrictEqual(out.traits, ["mob", "ramshackle"]);
  assert.deepStrictEqual(out.mob, [1], "+1 per kobold ally adjacent to the target");
  assert.deepStrictEqual(out.ramshackle, [["k2", "endOfEncounter", "-4"]], "the first hit: -4 AC until the end of the encounter");
  assert.strictEqual(out.ramshackleChat, 1, "a chat line says so");
  assert.deepStrictEqual(out.aura, ["3"], "an enemy starting its turn in the swarm's aura takes its damage");
  assert.deepStrictEqual(out.immune, [true, false, false], "a swarm: melee and ranged don't move it; close and area do");
  assert.deepStrictEqual([out.notGrabbing, out.grabbing, out.grabbingWill], [0, [-4], 0], "+4 AC while it grabs, not Will");
  assert.deepStrictEqual(out.e11sp, ["basicShiftBasic", "basicShiftBasic", "altDefence", "markBurst", "shieldPush", "basicAfterHit", "allyBoost"]);
  assert.deepStrictEqual(out.e11tr, ["regeneration", "skirmish", "phalanx", "ragingMount", "heedless", "mercenaryTrap"]);
  assert.deepStrictEqual(out.e11trig, [["hitWhileMounted"], ["bloodied"], ["dropsToZero"]]);
  assert.deepStrictEqual([out.regen, out.regenNote], [25, true], "regeneration at the turn's start, with its exception noted");
  assert.deepStrictEqual(out.phalanx, [[-2], [-1], 0], "phalanx leader +2 AC, adjacent orc +1, not Will");
  assert.deepStrictEqual(out.heedless, [0, [3]], "+3 to hit only while bloodied");
  assert.deepStrictEqual(out.mount, [0, [1], ["1"]], "rider +1 attack and damage while the mount is bloodied");
  assert.deepStrictEqual(out.skirmish, [[["1d4", false]], 0], "a box on ranged attacks, unticked when it hasn't moved");
  assert.strictEqual(out.down, 1, "one basic attack card when it drops to 0");
  assert.deepStrictEqual(errors, []);
  console.log("PHASE 86 CHECKS PASSED");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
