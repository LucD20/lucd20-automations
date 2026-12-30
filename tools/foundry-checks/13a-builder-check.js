/* 13th Age character builder: checks to run once inside Foundry (docs/PLAN.md §35).
 * Paste into a new macro of type "Script" and run it as GM in a 13th Age world with the "13th-age-core-2e" module on.
 * It makes temporary heroes named "LUCD CHECK", reads what the system does with them, deletes them again and shows a
 * report to copy. It changes nothing else. */
const REPORT = [], MADE = [];
const say = (...parts) => REPORT.push(parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" "));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PACK = "13th-age-core-2e";
const test = async (title, fn) => {
  say(`\n== ${title}`);
  try { await fn(); } catch (e) { say("ERROR", e.message ?? String(e)); }
};
const numbers = (a) => {
  const t = a.system.attributes, v = (x) => ({ base: x?.base, value: x?.value });
  return { ac: v(t.ac), pd: v(t.pd), md: v(t.md), hp: { base: t.hp?.base, max: t.hp?.max, value: t.hp?.value },
    rec: { base: t.recoveries?.base, max: t.recoveries?.max, value: t.recoveries?.value, dice: t.recoveries?.dice, avg: t.recoveries?.avg },
    init: t.init?.mod ?? t.init?.value, melee: t.weapon?.melee?.dice, ranged: t.weapon?.ranged?.dice };
};
const hero = async (label, system = {}) => {
  const a = await Actor.create({ name: `LUCD CHECK ${label}`, type: "character", system });
  MADE.push(a);
  await wait(400);
  return a;
};
const get = async (pack, id) => {
  const doc = await fromUuid(`Compendium.${PACK}.${pack}.Item.${id}`);
  if (!doc) throw new Error(`not found: ${pack} ${id}`);
  return doc;
};
const openWindows = () => new Set([
  ...foundry.applications.instances.values(), ...Object.values(ui.windows ?? {}),
]);
const add = async (a, docs) => {
  const before = openWindows();
  const data = docs.map((d) => {
    const o = game.items.fromCompendium(d);
    foundry.utils.setProperty(o, "_stats.compendiumSource", d.uuid);
    return o;
  });
  const made = a.createEmbeddedDocuments("Item", data);
  const done = await Promise.race([made.then(() => true, (e) => `failed: ${e.message}`), wait(5000).then(() => "still waiting after 5 s")]);
  await wait(800);
  const opened = [...openWindows()].filter((w) => !before.has(w));
  if (done !== true) say("adding:", String(done));
  if (opened.length) say("windows opened:", opened.map((w) => `${w.constructor.name} "${w.title ?? ""}"`));
  for (const w of opened) { try { await w.close(); } catch (e) { /* already closed */ } }
  return a.items.contents;
};
const SCORES = Object.fromEntries(Object.entries({ str: 19, con: 17, dex: 14, int: 10, wis: 13, cha: 12 }).map(([k, v]) => [k, { value: v }]));

if (game.system.id !== "archmage") return ui.notifications.error("Run this in a 13th Age world.");
if (!game.user.isGM) return ui.notifications.error("Run this as GM.");
if (!game.modules.get(PACK)?.active) return ui.notifications.error("Switch on the 13th Age 2e core module first.");
ui.notifications.info("13th Age builder check: running, about half a minute...");

try {
  await test("Versions", async () => {
    say(`Foundry ${game.version}, archmage ${game.system.version}, ${PACK} ${game.modules.get(PACK).version}`);
    for (const s of game.settings.settings.values()) {
      if (s.namespace === "archmage" && s.scope === "world") { try { say(s.key, "=", game.settings.get("archmage", s.key)); } catch (e) { /* unreadable */ } }
    }
    say("who may create actors:", game.settings.get("core", "permissions")?.ACTOR_CREATE, "| run script macros:", game.settings.get("core", "permissions")?.MACRO_SCRIPT);
  });

  let fighter;
  await test("1. Class name fills base stats", async () => {
    fighter = await hero("fighter", { abilities: SCORES });
    say("empty   ", numbers(fighter));
    await fighter.update({ "system.details.class.value": "Fighter" });
    await wait(800);
    say("Fighter ", numbers(fighter));
    say("resources", fighter.system.resources);
    await fighter.update({ "system.attributes.ac.base": 16, "system.attributes.hp.base": 8, "system.attributes.recoveries.base": 9, "system.attributes.recoveries.dice": "d10" });
    await wait(500);
    say("ours    ", numbers(fighter));
    await fighter.update({ "system.details.race.value": "Dwarf", "system.attributes.weapon.melee.shield": true });
    await wait(500);
    say("shield  ", numbers(fighter));
  });

  await test("2. Everything in one go (class and our own base stats together)", async () => {
    const a = await hero("one go", { abilities: SCORES, details: { class: { value: "Bard" } },
      attributes: { ac: { base: 14 }, hp: { base: 9 }, recoveries: { base: 9, dice: "d10" } } });
    say("Bard, ours AC 14 hp 9 rec 9 d10:", numbers(a));
  });

  await test("3. Item effects: do numbers change just by owning the item?", async () => {
    say("before", numbers(fighter), "effects", fighter.effects.size);
    await add(fighter, [await get("cleric-2e", "NiD6jec0oKA0QGC1"), await get("fighter-2e", "bbki4qIfBeOSx0RY"), await get("barbarian-2e", "AYbvUaiHIg7tGzci")]);
    say("after Shield of Faith, Extra Tough, Rage", numbers(fighter));
    say("effects on the hero", [...fighter.allApplicableEffects()].map((e) => ({ name: e.name, active: e.active, transfer: e.transfer })));
    say("items now", fighter.items.map((i) => ({ name: i.name, source: i._stats?.compendiumSource ?? null })));
  });

  await test("4. Linked items: does adding one bring the others?", async () => {
    const a = await hero("ranger", { abilities: SCORES, details: { class: { value: "Ranger" } } });
    const items = await add(a, [await get("ranger-2e", "ighf6041a9FhCgNw")]);
    say("added Elemental Nature only; items on the hero:", items.map((i) => i.name));
    say("its children field", items.find((i) => i.name === "Elemental Nature")?.system.children);
  });

  await test("5. Uses and missing resources", async () => {
    const a = await hero("rogue", { abilities: SCORES, details: { class: { value: "Rogue" } } });
    const items = await add(a, [await get("rogue-2e", "cdJvRFSKbQBMKjab"), await get("bard-2e", "rFB2IrHZyizkaD9v")]);
    for (const i of items) say(i.name, "quantity", i.system.quantity, "max", i.system.maxQuantity, "| level", i.system.powerLevel?.value);
    const data = a.getRollData();
    say("roll data keys", Object.keys(data), "rsc", data.rsc ?? null, "std", data.std, "atk", data.atk);
    for (const f of ["1d20 + @rsc.frenzy", "1d20 + @rsc.smitebonus", "1d20 + @str.mod + @std + @atk.m.bonus"]) {
      try { const r = await new Roll(f, data).evaluate(); say(f, "->", r.formula, "ok"); } catch (e) { say(f, "-> ERROR", e.message); }
    }
  });

  await test("6. Settings a class needs", async () => {
    const f = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`flags.archmage.${k}`, v]));
    const a = await hero("flags", { abilities: { ...SCORES, dex: { value: 8 }, cha: { value: 18 }, int: { value: 18 } }, details: { class: { value: "Paladin" } } });
    say("none      ", numbers(a));
    await a.update(f({ dexToCha: true })); await wait(300); say("dexToCha  ", numbers(a));
    await a.update(f({ dexToCha: false, dexToInt: true })); await wait(300); say("dexToInt  ", numbers(a));
    await a.update(f({ dexToInt: false, strongRecovery: true })); await wait(300); say("strongRec ", numbers(a));
    await a.update({ ...f({ strongRecovery: false }), "system.abilities.con.value": 8 }); await wait(300); say("Con 8     ", numbers(a));
  });

  await test("7. Story fields", async () => {
    const a = await hero("story", {});
    await a.update({
      "system.details.out.value": "Only check", "system.backgrounds.bg1.name.value": "Sailor", "system.backgrounds.bg1.bonus.value": 4, "system.backgrounds.bg1.isActive.value": true,
      "system.icons.i1.name.value": "Emperor", "system.icons.i1.relationship.value": "Positive", "system.icons.i1.bonus.value": 2, "system.icons.i1.isActive.value": true,
    });
    say("unique", a.system.details.out, "| bg1", a.system.backgrounds?.bg1, "| i1", a.system.icons?.i1);
    say("item types", Object.keys(CONFIG.Item.dataModels ?? {}), game.documentTypes?.Item);
  });

  await test("8. Damage tables and old links", async () => {
    for (const p of game.packs.filter((x) => x.documentName === "RollTable")) say(p.collection, [...(await p.getIndex())].map((t) => t.name));
    for (const u of [`Compendium.${PACK}.paladin-2e.kW4EzEWhfiYv55EV`, "Compendium.archmage.system-rolltables.DvSTFFWi24BeGhWy"]) {
      let d = null; try { d = await fromUuid(u); } catch (e) { say(u, "ERROR", e.message); }
      say(u, "->", d?.name ?? "nothing");
    }
  });
} finally {
  for (const a of MADE) { try { if (game.actors.has(a.id)) await a.delete(); } catch (e) { say(`could not delete ${a.name}: ${e.message}`); } }
}

const text = REPORT.join("\n");
console.log(text);
const area = document.createElement("textarea");
area.readOnly = true; area.style.cssText = "width:100%;height:420px;font-family:monospace;font-size:12px"; area.textContent = text;
await foundry.applications.api.DialogV2.wait({
  window: { title: "13th Age builder check: copy this and send it to Claude" }, position: { width: 760 }, content: area.outerHTML, rejectClose: false,
  buttons: [
    { action: "copy", label: "Copy", default: true, callback: () => game.clipboard.copyPlainText(text) },
    { action: "close", label: "Close" },
  ],
});
