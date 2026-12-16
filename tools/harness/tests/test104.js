const { chromium } = require("playwright");
const assert = require("assert");
const out = __dirname;

/**
 * Combat Tracker Window, docked style (default): full and collapsed sizes, GM and
 * player views (hidden combatants, HP only when observable), buttons, placement
 * against the sidebar and above the 4e HUD band, drag + reset, PF2e HUD yield,
 * 13th Age escalation die, 4e action pips.
 */
async function setupMocks(page, { started = true, turn = 1 } = {}) {
  await page.evaluate(({ started, turn }) => {
    const sidebar = document.createElement("aside");
    sidebar.id = "sidebar";
    sidebar.style.cssText = "position:fixed;right:0;top:0;width:300px;height:100%;background:#333";
    document.body.append(sidebar);
    const iface = document.createElement("div");
    iface.id = "interface";
    document.body.append(iface);
    document.body.style.background = "#4a5a3a";
    foundry.utils.mergeObject ??= (a, b) => ({ ...a, ...b, used: { ...a.used, ...(b.used ?? {}) } });
    CONST.TOKEN_DISPOSITIONS = { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
    CONFIG.specialStatusEffects = { DEFEATED: "dead" };
    window.__calls = [];
    const isGM = game.user.isGM;
    const scene = { id: "s1" };
    canvas.scene = scene;
    canvas.ping = p => __calls.push(["ping", p]);
    canvas.animatePan = p => __calls.push(["pan", p]);
    game.user.targets = new Set();
    game.user.color = { css: "#ff0" };
    const mk = (id, name, init, { hp = 20, max = 30, temp = 0, disp = -1, hidden = false, owner = false, observer = owner, defeated = false, pc = false } = {}) => {
      const actor = {
        id: "a" + id, img: "icons/svg/mystery-man.svg", hasPlayerOwner: pc,
        system: { attributes: { hp: { value: hp, max, temp } } },
        testUserPermission: (u, level) => isGM || (level === "OBSERVER" ? observer : owner),
        toggleStatusEffect: async (s, o) => __calls.push(["status", id, s, o.active]),
        sheet: { render: () => __calls.push(["sheet", id]) }
      };
      const tokenObj = { visible: !hidden || isGM, center: { x: 1, y: 2 }, targeted: new Set(),
        control: o => __calls.push(["control", id, o.releaseOthers]),
        setTarget: (v, o) => { __calls.push(["target", id, v]); v ? game.user.targets.add(tokenObj) : game.user.targets.delete(tokenObj); Hooks.callAll("targetToken", game.user, tokenObj, v); } };
      const token = { id: "t" + id, parent: scene, disposition: disp, texture: { src: "icons/svg/mystery-man.svg" }, object: tokenObj };
      tokenObj.document = token;
      const c = { id, name, initiative: init, hidden, isOwner: owner || isGM, actor, actorId: actor.id, tokenId: token.id, token, img: actor.img,
        get visible() { return isGM || !this.hidden || owner; }, defeated, get isDefeated() { return this.defeated; },
        flags: {}, getFlag(scope, key) { return this.flags[`${scope}.${key}`]; },
        update: async ch => { __calls.push(["update", id, ch]); Object.assign(c, ch); Hooks.callAll("updateCombatant", c, ch); } };
      return c;
    };
    const list = [
      mk("c1", "Valeros", 24, { disp: 1, owner: true, pc: true, hp: 25, max: 30 }),
      mk("c2", "Goblin Warrior", 18, { hp: 3, max: 15 }),
      mk("c3", "Hidden Assassin", 16, { hidden: true }),
      mk("c4", "Ezren", 12, { disp: 1, pc: true, observer: true, hp: 10, max: 20, temp: 4 }),
      mk("c5", "Goblin Archer", 9, { defeated: true }),
      mk("c6", "Goblin Boss", null)
    ];
    const combatants = new Map(list.map(c => [c.id, c]));
    combatants[Symbol.iterator] = function () { return this.values(); };
    const combat = {
      id: "cb1", scene, round: started ? 2 : 0, started, turn,
      combatants, turns: list,
      get combatant() { return this.started ? this.turns[this.turn] : null; },
      getFlag: () => undefined
    };
    for (const c of list) c.combat = combat;
    for (const m of ["startCombat", "endCombat", "previousRound", "previousTurn", "nextRound", "rollAll", "rollNPC", "resetAll"]) combat[m] = async () => __calls.push([m]);
    combat.nextTurn = async () => { __calls.push(["nextTurn"]); combat.turn = (combat.turn + 1) % list.length; Hooks.callAll("updateCombat", combat, { turn: combat.turn }); };
    combat.rollInitiative = async ids => __calls.push(["rollInitiative", ...ids]);
    window.__combat = combat;
    window.__mk = mk;
    ui.combat = { viewed: null, renderPopout() {} };
    game.combats = [combat];
  }, { started, turn });
}

const show = page => page.evaluate(() => { ui.combat.viewed = __combat; Hooks.callAll("createCombat", __combat, {}, "u1"); });
const rows = page => page.$$eval("#lucd20-tracker .lt-row", els => els.map(e => e.querySelector(".lt-name").textContent.trim()));
const box = page => page.$eval("#lucd20-tracker", e => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width) }; });
const wait = page => page.waitForTimeout(120);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (q, opts) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.on("pageerror", e => errors.push(`${q}: ${e.message}`));
    page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(`${q}: ${m.text()}`));
    await page.goto(`http://localhost:8765/index.html?${q}`);
    await page.waitForFunction(() => window.__done);
    await page.evaluate(() => { localStorage.clear(); document.querySelector(".lucd20-hub").style.display = "none"; document.getElementById("core-config").style.display = "none"; });
    await setupMocks(page, opts);
    return page;
  };

  // ---------- GM, full ----------
  let page = await open("gm=1");
  assert.strictEqual(await page.evaluate(() => game.settings.get("lucd20-automations", "combatTrackerWindow_style")), "docked", "docked by default");
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 0, "nothing without a combat");
  await show(page);
  await wait(page);
  assert.deepStrictEqual(await rows(page), ["Valeros", "Goblin Warrior", "Hidden Assassin", "Ezren", "Goblin Archer", "Goblin Boss"], "GM: every combatant");
  let b = await box(page);
  console.log("GM docked:", b);
  assert.strictEqual(b.right, 900 - 8, "against the sidebar's left edge");
  assert.strictEqual(b.bottom, 800 - 8, "at the bottom");
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c2"]', e => e.classList.contains("active")), "current turn marked");
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c3"]', e => e.classList.contains("lt-hidden")), "hidden dimmed for the GM");
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c5"]', e => e.classList.contains("defeated")), "defeated marked");
  assert.strictEqual(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c2"] .lt-hp', e => e.textContent.trim()), "3", "GM sees enemy HP");
  assert.strictEqual(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c4"] .lt-hp', e => e.textContent.trim()), "14", "HP + temp");
  assert.strictEqual(await page.$$eval('#lucd20-tracker .lt-row[data-combatant-id="c6"] button.lt-roll', e => e.length), 1, "unrolled: roll button");
  assert.strictEqual(await page.$eval("#lucd20-tracker .lt-round-text", e => e.textContent.trim()), "Round 2");
  assert.strictEqual(await page.$$eval("#lucd20-tracker .lt-head .lt-btn", e => e.length), 4, "GM header: 4 turn/round buttons + End");
  await page.screenshot({ path: `${out}/test104-gm-full.png`, clip: { x: 600, y: 300, width: 600, height: 500 } });

  // Buttons
  await page.click('#lucd20-tracker .lt-head [data-action="nextTurn"]');
  await wait(page);
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c3"]', e => e.classList.contains("active")), "next turn re-draws");
  await page.click('#lucd20-tracker [data-action="endCombat"]');
  await page.hover('#lucd20-tracker .lt-row[data-combatant-id="c2"]');
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c2"] .lt-controls', e => getComputedStyle(e).display !== "none"), "row buttons on hover");
  await page.screenshot({ path: `${out}/test104-gm-hover.png`, clip: { x: 600, y: 300, width: 600, height: 500 } });
  await page.click('#lucd20-tracker .lt-row[data-combatant-id="c2"] [data-action="toggleDefeated"]');
  await page.click('#lucd20-tracker .lt-row[data-combatant-id="c2"] [data-action="toggleTarget"]');
  await wait(page);
  await page.hover('#lucd20-tracker .lt-row[data-combatant-id="c2"]');
  await page.click('#lucd20-tracker .lt-row[data-combatant-id="c2"] [data-action="ping"]');
  await page.click('#lucd20-tracker .lt-row[data-combatant-id="c6"] [data-action="roll"]');
  await page.click('#lucd20-tracker .lt-row[data-combatant-id="c1"] .lt-name');
  await page.dblclick('#lucd20-tracker .lt-row[data-combatant-id="c4"] .lt-name');
  let calls = await page.evaluate(() => __calls.map(c => c.join(":")));
  console.log("calls:", calls);
  for (const c of ["nextTurn", "endCombat", "update:c2:[object Object]", "status:c2:dead:true", "target:c2:true", "ping:[object Object]", "rollInitiative:c6", "control:c1:true", "pan:[object Object]", "sheet:c4"]) {
    assert.ok(calls.includes(c), `call ${c}`);
  }
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c2"] [data-action="toggleTarget"]', e => e.classList.contains("on")), "targeted shown");

  // Collapsed: current + 2 next (defeated skipped, wraps to the next round)
  await page.click('#lucd20-tracker [data-action="toggleCollapsed"]');
  await wait(page);
  await page.evaluate(() => { __combat.turn = 3; Hooks.callAll("updateCombat", __combat, { turn: 3 }); });
  await wait(page);
  let names = await rows(page);
  console.log("collapsed:", names);
  assert.deepStrictEqual(names, ["Ezren", "Goblin Boss", "Valeros"], "current + 2 next, skipping the defeated");
  assert.ok(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c1"]', e => e.classList.contains("lt-wrap")), "next round marked");
  assert.strictEqual(await page.$$eval("#lucd20-tracker .lt-head", e => e.length), 0, "collapsed: no header");
  assert.strictEqual(await page.$$eval('#lucd20-tracker .lt-foot [data-action="nextTurn"]', e => e.length), 1, "collapsed: next turn in the footer");
  b = await box(page);
  assert.strictEqual(b.bottom, 792, "collapsed: still at the bottom");
  await page.screenshot({ path: `${out}/test104-gm-collapsed.png`, clip: { x: 600, y: 500, width: 600, height: 300 } });
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("lucd20-automations.tracker")).collapsed), "collapsed remembered");
  await page.evaluate(() => game.settings.set("lucd20-automations", "combatTrackerWindow_collapsedNext", 1));
  await wait(page);
  assert.deepStrictEqual(await rows(page), ["Ezren", "Goblin Boss"], "1 next");

  // Above the 4e HUD band
  await page.evaluate(() => { const band = document.createElement("section"); band.id = "lucd20-hud4e"; band.style.cssText = "position:fixed;left:0;bottom:0;width:850px;height:168px;background:#222"; document.getElementById("interface").append(band); });
  await wait(page);
  b = await box(page);
  assert.strictEqual(b.bottom, 800 - 168 - 8, "sits above the 4e HUD");
  await page.evaluate(() => document.getElementById("lucd20-hud4e").remove());
  await wait(page);

  // Drag by the round, double-click puts it back
  const r = await page.$eval("#lucd20-tracker .lt-round", e => { const x = e.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
  await page.mouse.move(r.x, r.y);
  await page.mouse.down();
  await page.mouse.move(r.x - 300, r.y - 200, { steps: 5 });
  await page.mouse.up();
  await wait(page);
  b = await box(page);
  assert.ok(b.right < 700 && b.bottom < 650, `dragged (${JSON.stringify(b)})`);
  await page.evaluate(() => Hooks.callAll("updateCombat", __combat, {}));
  await wait(page);
  const b2 = await box(page);
  assert.strictEqual(b2.top, b.top, "stays where it was put after a re-draw");
  await page.dblclick("#lucd20-tracker .lt-round");
  await wait(page);
  b = await box(page);
  assert.deepStrictEqual([b.right, b.bottom], [892, 792], "double-click: back in place");

  // PF2e HUD's tracker showing → ours steps aside
  await page.evaluate(() => { const el = document.createElement("section"); el.id = "pf2e-hud-tracker"; document.body.append(el); });
  await wait(page);
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 0, "yields to PF2e HUD");
  await page.evaluate(() => document.getElementById("pf2e-hud-tracker").remove());
  await wait(page);
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 1, "back when PF2e HUD's tracker goes");

  // Combat ends → gone; switched off → gone
  await page.evaluate(() => { ui.combat.viewed = null; game.combats = []; Hooks.callAll("deleteCombat", __combat, {}, "u1"); });
  await wait(page);
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 0, "gone when the combat ends");
  await page.evaluate(() => { ui.combat.viewed = __combat; game.combats = [__combat]; Hooks.callAll("createCombat", __combat, {}, "u1"); });
  await wait(page);
  await page.evaluate(() => game.settings.set("lucd20-automations", "combatTrackerWindow_enabled", false));
  await wait(page);
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 0, "off: gone");
  await page.close();

  // ---------- GM, not started ----------
  page = await open("gm=1", { started: false, turn: 0 });
  await show(page);
  await wait(page);
  assert.strictEqual(await page.$eval("#lucd20-tracker .lt-head", e => e.textContent.trim()), "Begin Encounter");
  assert.strictEqual(await page.$eval("#lucd20-tracker .lt-round-text", e => e.textContent.trim()), "Not started");
  assert.strictEqual(await page.$$eval("#lucd20-tracker .lt-row.active", e => e.length), 0, "no current turn");
  await page.click('#lucd20-tracker [data-action="startCombat"]');
  assert.ok((await page.evaluate(() => __calls.map(c => c[0]))).includes("startCombat"));
  await page.close();

  // ---------- Player ----------
  page = await open("gm=0");
  await show(page);
  await wait(page);
  names = await rows(page);
  assert.ok(!names.includes("Hidden Assassin"), "player: no hidden combatant");
  assert.strictEqual(await page.$$eval('#lucd20-tracker .lt-row[data-combatant-id="c2"] .lt-hp', e => e.length), 0, "player: no enemy HP");
  assert.strictEqual(await page.$eval('#lucd20-tracker .lt-row[data-combatant-id="c4"] .lt-hp', e => e.textContent.trim()), "14", "player: observed ally HP");
  assert.strictEqual(await page.$$eval("#lucd20-tracker .lt-head", e => e.length), 0, "player: no GM header");
  assert.strictEqual(await page.$$eval('#lucd20-tracker [data-action="toggleHidden"], #lucd20-tracker [data-action="toggleDefeated"]', e => e.length), 0, "player: no GM buttons");
  assert.strictEqual(await page.$$eval('#lucd20-tracker .lt-row[data-combatant-id="c6"] button.lt-roll', e => e.length), 0, "player: no roll for others");
  assert.strictEqual(await page.$$eval('#lucd20-tracker [data-action="nextTurn"]', e => e.length), 0, "not their turn: no End Turn");
  await page.evaluate(() => { __combat.turn = 0; Hooks.callAll("updateCombat", __combat, { turn: 0 }); });
  await wait(page);
  assert.strictEqual(await page.$$eval('#lucd20-tracker [data-action="nextTurn"]', e => e.length), 1, "their turn: End Turn");
  await page.screenshot({ path: `${out}/test104-player.png`, clip: { x: 600, y: 300, width: 600, height: 500 } });
  // Collapsed while a hidden combatant has the turn: starts from the next one they see
  await page.click('#lucd20-tracker [data-action="toggleCollapsed"]');
  await page.evaluate(() => { __combat.turn = 2; Hooks.callAll("updateCombat", __combat, { turn: 2 }); });
  await wait(page);
  names = await rows(page);
  console.log("player collapsed, hidden turn:", names);
  assert.deepStrictEqual(names, ["Ezren", "Goblin Boss", "Valeros"], "hidden current: from the next visible");
  assert.strictEqual(await page.$$eval("#lucd20-tracker .lt-row.active", e => e.length), 0, "hidden current not shown");
  // Only hidden combatants → nothing
  await page.evaluate(() => { for (const c of __combat.turns) c.hidden = true; __combat.turns.forEach(c => c.isOwner = false); Object.defineProperty(__combat.turns[0], "visible", { get: () => false }); Hooks.callAll("updateCombat", __combat, {}); });
  await wait(page);
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 0, "player: nothing when nothing is visible");
  await page.close();

  // ---------- 13th Age: escalation die ----------
  page = await open("gm=1&system=archmage", { turn: 0 });
  await page.evaluate(() => { __combat.round = 4; });
  await show(page);
  await wait(page);
  assert.strictEqual(await page.$eval("#lucd20-tracker .lt-ed", e => e.textContent.trim()), "3", "escalation die = round − 1");
  await page.screenshot({ path: `${out}/test104-archmage.png`, clip: { x: 600, y: 300, width: 600, height: 500 } });
  await page.close();

  // ---------- D&D 4e: action pips ----------
  page = await open("gm=1&system=dnd4e");
  await show(page);
  await wait(page);
  const pipsOn = await page.evaluate(() => game.settings.get("lucd20-automations", "dnd4eActionTracker_enabled"));
  if (pipsOn) {
    assert.ok(await page.$$eval("#lucd20-tracker .lt-row .d4ea-pip", e => e.length) > 0, "4e: action pips in rows");
    await page.screenshot({ path: `${out}/test104-dnd4e.png`, clip: { x: 600, y: 300, width: 600, height: 500 } });
  } else console.log("4e Action Tracker off by default: pips not checked");
  await page.close();

  // ---------- Foundry's pop-out style still works ----------
  page = await open("gm=1");
  await page.evaluate(() => {
    window.__opens = 0;
    ui.combat = { popout: null, async renderPopout() { __opens++; this.popout = { rendered: true, element: document.createElement("div"), setPosition() {}, close() {} }; } };
  });
  await page.evaluate(() => game.settings.set("lucd20-automations", "combatTrackerWindow_style", "popout"));
  await page.waitForTimeout(100); // the feature restarts with the new style
  await page.evaluate(() => { const c = { id: "p1", scene: canvas.scene, combatants: [] }; Hooks.callAll("createCombat", c, {}, "u1"); });
  await page.waitForTimeout(300);
  assert.strictEqual(await page.evaluate(() => __opens), 1, "pop-out style pops Foundry's tracker out");
  assert.strictEqual(await page.$$eval("#lucd20-tracker", e => e.length), 0, "and no docked tracker");
  await page.close();

  assert.deepStrictEqual(errors, [], "no page errors");
  console.log("PHASE 104 CHECKS PASSED");
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
