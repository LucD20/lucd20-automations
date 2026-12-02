const { chromium } = require("playwright");
const assert = require("assert");

/**
 * v0.93.0: Session Chronicle (from the owner's local module) and Adventure Conversion's DC converter,
 * both marked Unfinished and off by default.
 */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=pf2e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });

  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = {};

    // Both: registered, off by default, "Unfinished" on their cards.
    out.defaults = [game.settings.get(M, "sessionChronicle_enabled"), game.settings.get(M, "adventureConversion_enabled")];
    out.tags = ["sessionChronicle", "adventureConversion"].map(id =>
      document.querySelector(`.lucd20-feature[data-feature="${id}"] .lucd20-tag.unfinished`)?.textContent.trim() ?? null);
    out.otherTag = !!document.querySelector(`.lucd20-feature[data-feature="chatTrim"] .lucd20-tag.unfinished`);

    // ---- Session Chronicle ----
    let nid = 0;
    const id = () => `id${++nid}`.padEnd(16, "x");
    const flagsApi = {
      getFlag(ns, k) { return this.flags?.[ns]?.[k]; },
      async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; },
      async update(u) { for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); return this; }
    };
    game.folders = [];
    game.journal = [];
    const registry = {};
    window.CONST.DOCUMENT_OWNERSHIP_LEVELS = { OBSERVER: 2 };
    window.CONST.JOURNAL_ENTRY_PAGE_FORMATS = { HTML: 1 };
    CONFIG.Folder = { documentClass: { create: async d => { const f = { id: id(), ...d, folder: d.folder ? game.folders.find(x => x.id === d.folder) : null }; game.folders.push(f); return f; } } };
    const mkPage = d => Object.assign(Object.create(flagsApi), { id: id(), flags: {}, ...d });
    CONFIG.JournalEntry = { documentClass: { create: async d => {
      const j = Object.assign(Object.create(flagsApi), { id: id(), pages: [], flags: {}, ...d });
      j.uuid = `JournalEntry.${j.id}`;
      j.testUserPermission = () => true;
      j.sheet = { render: () => { window.__opened = (window.__opened ?? []).concat(j.name); } };
      j.createEmbeddedDocuments = async (t, docs) => docs.map(p => { const pg = mkPage(p); j.pages.push(pg); return pg; });
      registry[j.uuid] = j; game.journal.push(j); return j;
    } } };
    window.fromUuid = async u => registry[u] ?? null;
    game.user.flags = {};
    Object.assign(game.user, { getFlag: flagsApi.getFlag, setFlag: flagsApi.setFlag });
    const emitted = [];
    game.socket.emit = (name, msg) => emitted.push(msg);
    // A journal the old local module made: found by its legacy flag, not duplicated.
    await CONFIG.JournalEntry.documentClass.create({ name: "Old Mira", folder: null, flags: { "session-chronicle": { key: "mira", type: "npc" } } });

    await game.settings.set(M, "sessionChronicle_enabled", true);
    await settle();
    const api = game.modules.get(M).api.sessionChronicle;
    out.api = !!api;

    const s1 = {
      session: 1, title: "The Road", recap: "We met Mira at the inn.\n\nThe Grey Hand watched.",
      learned: ["The bridge is out."], looseEnds: ["Who sent the letter?"],
      entities: [
        { key: "mira", name: "Mira Vell", type: "npc", aliases: ["Mira"], note: "Runs the inn." },
        { name: "The Grey Hand", type: "faction", note: "Spies <b>everywhere</b>." },
        { key: "ash", name: "Ash", type: "pc" }
      ]
    };
    await api.importFromText("```json\n" + JSON.stringify(s1) + "\n```", { show: true });
    await settle();
    const report = game.journal.find(j => j.flags[M]?.session === 1);
    const mira = game.journal.find(j => j.flags["session-chronicle"]?.key === "mira");
    out.s1 = {
      journals: game.journal.length,
      folders: game.folders.map(f => `${f.folder?.name ?? ""}/${f.name}`).sort(),
      reportName: report?.name,
      reportHtml: report?.pages[0]?.text.content,
      miraRenamed: mira?.name,
      miraNewFlag: mira?.flags[M]?.key,
      miraPages: mira?.pages.map(p => `${p.name}:${p.text.content}`),
      ashPages: game.journal.find(j => j.flags[M]?.key === "ash")?.pages.length,
      latest: game.settings.get(M, "sessionChronicle_latest").number,
      broadcast: emitted.map(m => m.type),
      openedForGM: window.__opened ?? []
    };

    // Re-import with a change: pages replaced, nothing duplicated.
    s1.entities[0].note = "Runs the inn and knows things.";
    await api.importFromText(JSON.stringify({ sessions: [s1] }), { show: false });
    out.reimport = [game.journal.length, mira.pages.length, mira.pages[0].text.content];

    // Validation messages come from lang/en.json.
    try { await api.importFromText('[{"session": 0, "entities": [{"name": "A", "type": "dragon"}]}]'); } catch (e) { out.errors = e.message.split("\n"); }
    try { await api.importFromText("not json"); } catch (e) { out.bad = e.key ?? e.message; }

    // A player who missed the recap sees it when the feature starts; the GM (showToGM off) doesn't.
    await api.showLatestToAll();
    out.sent = [emitted.at(-1)?.type, emitted.at(-1)?.payload?.uuid === report.uuid];

    // The importer: paste → preview (default button: Import, "show" ticked).
    const s2 = { session: 2, title: "The Bridge", recap: "<p>Ash crossed.</p>", entities: [{ key: "ash", name: "Ash", type: "pc", note: "Crossed first." }] };
    foundry.applications.api.DialogV2.prompt = async () => JSON.stringify(s2);
    window.__dialogMode = undefined;
    await api.openImporter();
    await settle();
    out.preview = window.__dialogContent.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    out.s2 = [game.journal.find(j => j.flags[M]?.session === 2)?.name, game.settings.get(M, "sessionChronicle_latest").number];

    // Journal sidebar button and /chronicle.
    const dir = document.createElement("section");
    dir.id = "journal";
    dir.innerHTML = `<header class="directory-header"><div class="header-actions action-buttons"></div></header>`;
    document.body.append(dir);
    await settle(80);
    out.button = document.querySelectorAll("#journal .lucd20-chron-import").length;
    let prompted = 0;
    foundry.applications.api.DialogV2.prompt = async () => { prompted++; return null; };
    const handled = Hooks.call("chatMessage", {}, "<p>/chronicle</p>", {});
    await settle();
    out.command = [handled, prompted];

    // Off: button, API and command gone.
    await game.settings.set(M, "sessionChronicle_enabled", false);
    await settle(80);
    out.off = [document.querySelectorAll("#journal .lucd20-chron-import").length, !!game.modules.get(M).api.sessionChronicle,
      Hooks.call("chatMessage", {}, "<p>/chronicle</p>", {})];

    // ---- Adventure Conversion ----
    const conv = await import(`/modules/${M}/scripts/systems/pf2e/adventure-conversion.js`);
    const text = h => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    out.conv = [text(conv._test.resultHtml(20, 6, "pf1e")), text(conv._test.resultHtml(24, 6, "sf1e")), text(conv._test.resultHtml(NaN, 6, "pf1e")), text(conv._test.resultHtml(60, 1, "pf1e"))];
    await game.settings.set(M, "adventureConversion_enabled", true);
    await settle();
    out.convApi = game.modules.get(M).api.conversion?.convertDc(20, 6, "pf1e").dc;
    await game.settings.set(M, "adventureConversion_enabled", false);
    await settle();
    out.convOff = !!game.modules.get(M).api.conversion;
    return out;
  });

  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(r.defaults, [false, false], "both off by default");
  assert.deepStrictEqual(r.tags, ["Unfinished", "Unfinished"], "Unfinished tag on both cards");
  assert.strictEqual(r.otherTag, false, "no tag on finished features");
  assert.ok(r.api);
  assert.strictEqual(r.s1.journals, 4, "report + Grey Hand + Ash + the old Mira (reused)");
  assert.deepStrictEqual(r.s1.folders, ["/Session Chronicle", "Session Chronicle/Characters", "Session Chronicle/Factions", "Session Chronicle/Session Reports"]);
  assert.strictEqual(r.s1.reportName, "Session 1: The Road");
  assert.ok(r.s1.reportHtml.includes("@UUID[") && r.s1.reportHtml.includes("{Mira}"), "alias linked in the recap");
  assert.ok(r.s1.reportHtml.includes("<h2>What we learned</h2>") && r.s1.reportHtml.includes("<h2>Appearing this session</h2>"));
  assert.strictEqual(r.s1.miraRenamed, "Mira Vell");
  assert.strictEqual(r.s1.miraNewFlag, "mira");
  assert.deepStrictEqual(r.s1.miraPages, ["Session 1:<p>Runs the inn.</p>"]);
  assert.strictEqual(r.s1.ashPages, 0, "no note, no page");
  assert.strictEqual(r.s1.latest, 1);
  assert.deepStrictEqual(r.s1.broadcast, ["chronicleShow"]);
  assert.deepStrictEqual(r.s1.openedForGM, [], "not shown to the GM by default");
  assert.deepStrictEqual(r.reimport, [4, 1, "<p>Runs the inn and knows things.</p>"]);
  assert.ok(r.errors.some(e => e === 'Entry 1: "session" must be a whole number of 1 or more.'), r.errors.join(" | "));
  assert.ok(r.errors.some(e => e.startsWith('Entry 1, entity 1: "type" must be one of')), r.errors.join(" | "));
  assert.strictEqual(r.bad, "BadJson");
  assert.deepStrictEqual(r.sent, ["chronicleShow", true]);
  assert.ok(r.preview.includes("All players will be able to read") && r.preview.includes("Session 2: The Bridge") && r.preview.includes("Characters, updated"), r.preview);
  assert.deepStrictEqual(r.s2, ["Session 2: The Bridge", 2]);
  assert.strictEqual(r.button, 1, "Import session button in the Journal sidebar");
  assert.deepStrictEqual(r.command, [false, 1], "/chronicle opens the importer and posts nothing");
  assert.deepStrictEqual(r.off, [0, false, true], "switched off: no button, no API, /chronicle passes through");
  assert.strictEqual(r.conv[0], "2e DC 23 Expert · Average Level 6 DC 22, +1", "PF1e DC 20 at level 6 (tools/convert/dc.mjs)");
  assert.strictEqual(r.conv[1], r.conv[0], "SF1e DC 24 = PF1e DC 20");
  assert.strictEqual(r.conv[2], "Enter a 1e DC and a level.");
  assert.ok(r.conv[3].includes("capped"), r.conv[3]);
  assert.strictEqual(typeof r.convApi, "number");
  assert.strictEqual(r.convOff, false);
  assert.deepStrictEqual(errors, [], errors.join("\n"));
  console.log("test84 passed");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
