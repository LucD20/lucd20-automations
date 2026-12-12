const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");

/**
 * v0.95.0: Session Chronicle's "Previously on…" card and window (style A, PLAN §30.2–30.3) and the
 * website file (§30.4): the report stored at import, the card on first join, Continue → the window,
 * the views (session, people, leads, learned, search), GM: resolve a lead, portraits only when every
 * player may see them, the JSON saved to Data/lucd20-chronicle/. Screenshots for a look.
 */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=pf2e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  await page.evaluate(() => { document.querySelector(".lucd20-hub").style.display = "none"; document.getElementById("core-config").style.display = "none"; });

  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = {};
    let nid = 0;
    const id = () => `id${++nid}`.padEnd(16, "x");
    const flagsApi = {
      getFlag(ns, k) { return this.flags?.[ns]?.[k]; },
      async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; },
      async update(u) {
        for (const [k, v] of Object.entries(u)) {
          const m = k.match(/^(.*)\.-=(\w+)$/);
          if (m) delete foundry.utils.getProperty(this, m[1])?.[m[2]];
          else foundry.utils.setProperty(this, k, v);
        }
        return this;
      }
    };
    game.folders = [];
    game.journal = [];
    game.world = { id: "test-world", title: "The Drowned Parish" };
    const registry = {};
    window.CONST.DOCUMENT_OWNERSHIP_LEVELS = { NONE: 0, LIMITED: 1, OBSERVER: 2 };
    window.CONST.JOURNAL_ENTRY_PAGE_FORMATS = { HTML: 1 };
    CONFIG.Folder = { documentClass: { create: async d => { const f = { id: id(), ...d, folder: d.folder ? game.folders.find(x => x.id === d.folder) : null }; game.folders.push(f); return f; } } };
    const mkPage = d => Object.assign(Object.create(flagsApi), { id: id(), flags: {}, ...d });
    CONFIG.JournalEntry = { documentClass: { create: async d => {
      const j = Object.assign(Object.create(flagsApi), { id: id(), pages: [], flags: {}, ...d });
      j.uuid = `JournalEntry.${j.id}`;
      j.testUserPermission = () => true;
      j.sheet = { render: () => { window.__opened = (window.__opened ?? []).concat(j.name); } };
      j.createEmbeddedDocuments = async (t, docs) => docs.map(p => { const pg = mkPage(p); j.pages.push(pg); return pg; });
      registry[j.uuid] = j; game.journal.push(j); Hooks.callAll("createJournalEntry", j); return j;
    } } };
    window.fromUuid = async u => registry[u] ?? null;
    game.user.flags = {};
    Object.assign(game.user, { getFlag: flagsApi.getFlag, setFlag: flagsApi.setFlag });
    game.socket.emit = () => {};
    // Actors: Maroth's portrait is visible to players (Limited by default); Vask's is not.
    game.actors = [
      { name: "Doctor Ilvane Maroth", img: "worlds/test/maroth.webp", ownership: { default: 1 } },
      { name: "Tobren Vask", img: "worlds/test/vask-secret.webp", ownership: { default: 0 } }
    ];
    // The website file: FilePicker.upload is recorded.
    const uploads = [];
    foundry.applications.apps = { FilePicker: { implementation: {
      createDirectory: async () => {},
      upload: async (source, target, file) => { uploads.push({ source, target, name: file.name, text: await file.text() }); return { path: `${target}/${file.name}` }; }
    } } };

    await game.settings.set(M, "sessionChronicle_enabled", true);
    await settle();
    const api = game.modules.get(M).api.sessionChronicle;
    const md = (n, title, brief, recap, people, leads, learned, table = []) => [
      `# Session ${n} — ${title}`, "", "## In brief", "", brief, "", "## Recap", "", ...recap.flatMap(p => [p, ""]),
      ...table.map(t => `> *${t}*\n`),
      "## What we learned", "", ...learned.map(x => `- ${x}`), "", "## Cliffhangers", "", ...leads.map(x => `- ${x}`), "",
      "## New NPCs", "", ...people.map(([name, note]) => `- **${name}** — ${note}`)
    ].join("\n");
    await api.importFromText(md(9, "The Second Letter", "A second letter came. Nella sold the paper.",
      ["A second letter waited at the Heron. Nella Brightwater sold the grey paper by the quire."],
      [["Nella Brightwater", "Parish clerk. Sells the grey letter paper."], ["Doctor Ilvane Maroth", "Buys the grey paper by the ream."]],
      ["Where does the grey letter paper come from?"], ["The second letter came on the same grey paper."]), { show: false });
    await api.importFromText(md(10, "Ink and Sawdust", "A third letter sent us to the mill. Brenn lay dead on a saw that never cut him. We ended at midnight with the dead man sitting up.",
      ["The letter was under Mirela's door before the rain stopped.", "At the mill Tobren Vask offered to pay for the burial. Dr. Maroth signed the death a day early."],
      [["Tobren Vask", "Mill owner. Paid the night crew to stay home."], ["Doctor Ilvane Maroth", "Signed the death a day early."]],
      ["Who is the Friend at the Window?", "Why does the doctor want the key?"], ["Brenn was killed elsewhere.", "He drowned."],
      ["Kai: I'd like to roll to not be in this room.", "We are NOT splitting the party in a morgue.", "The GM took the cliffhanger as a compliment."]), { show: true });
    await settle(1700);

    // Stored report + the website file.
    const s10 = game.journal.find(j => j.flags[M]?.session === 10);
    out.report = Object.keys(s10.flags[M].report).sort();
    const data = api.data();
    out.data = {
      campaign: data.campaign, sessions: data.sessions.map(s => s.number), people: Object.keys(data.people).sort(),
      maroth: data.people[Object.keys(data.people).find(k => data.people[k].name === "Doctor Ilvane Maroth")],
      vaskImg: data.people[Object.keys(data.people).find(k => data.people[k].name === "Tobren Vask")].img,
      recapLinks: [...data.sessions[1].recap.matchAll(/data-person="([^"]+)">([^<]+)</g)].map(m => m[2]),
      leads: data.sessions[1].leads.map(l => [l.id.split("-")[0], l.resolvedIn])
    };
    out.uploads = uploads.map(u => `${u.source}:${u.target}/${u.name}`);
    const saved = JSON.parse(uploads.at(-1)?.text ?? "{}");
    out.savedSessions = saved.sessions?.map(s => s.title);
    out.savedNoSecrets = !uploads.at(-1)?.text.includes("vask-secret") && !uploads.at(-1)?.text.includes("[check");

    // First join: the card plays; the user is marked as having seen it.
    game.user.flags = {};
    game.user.isGM = false;
    await api.showLatest();
    await settle(80);
    const card = document.querySelector(".lcv-intro");
    out.card = card ? card.textContent.replace(/\s+/g, " ").trim() : null;
    out.cardLines = card?.querySelectorAll(".lcv-intro-brief p").length;
    window.__cardShot = true;
    return out;
  });

  await page.waitForTimeout(4500);
  await page.screenshot({ path: path.join(__dirname, "test85-card.png") });

  const r2 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = {};
    // Continue → the window on session 10.
    document.querySelector(".lcv-intro [data-act=continue]").click();
    await settle(350);
    const win = document.querySelector(".lucd20-chronicle-app .lcv");
    out.cardGone = !document.querySelector(".lcv-intro");
    out.title = win?.querySelector(".lcv-vhead h3")?.textContent;
    out.rail = [...win.querySelectorAll(".lcv-nav button")].map(b => b.textContent.replace(/\s+/g, " ").trim());
    out.timeline = [...win.querySelectorAll(".lcv-tl button")].map(b => b.querySelector("b").textContent);
    out.peopleCol = [...win.querySelectorAll(".lcv-people .nm")].map(e => e.textContent);
    out.talk = win.querySelectorAll(".lcv-talk .lcv-q").length;
    out.noResolveForPlayer = !win.querySelector("input[data-lead]");
    // The "At the table" fold opens in place; clicking plain text does nothing (no redraw, no scroll).
    const recap = win.querySelector(".lcv-recap");
    const marker = recap.firstElementChild;
    const fold = win.querySelector(".lcv-fold");
    fold.querySelector("summary").click();
    await settle();
    recap.querySelector("p").click();
    await settle();
    out.fold = [fold.isConnected, fold.open, win.querySelector(".lcv-fold .lcv-q")?.textContent, recap.firstElementChild === marker];
    // An ordinary Foundry window (moves, sits among the others), not a layer over the screen.
    const app = foundry.applications.instances.get("lucd20-chronicle");
    out.window = [!!app, app?.element?.classList.contains("lucd20-chronicle-app"), !!app?.element?.querySelector(".window-header"),
      !document.querySelector(".lcv-overlay"), !win.querySelector('[data-act="close"]')];
    // Arrow keys belong to the canvas unless the pointer or focus is in the window.
    document.activeElement?.blur?.();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    await settle();
    const before = win.querySelector(".lcv-vhead h3")?.textContent;
    win.querySelector(".lcv-hb.nav").focus();
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    await settle();
    out.keys = [before, document.querySelector(".lucd20-chronicle-app .lcv-vhead h3")?.textContent];
    document.querySelector(".lucd20-chronicle-app .lcv-hb.nav:not([disabled])")?.focus();
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await settle();
    return out;
  });
  await page.screenshot({ path: path.join(__dirname, "test85-session.png") });

  const r3 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = {};
    const win = () => document.querySelector(".lucd20-chronicle-app .lcv");
    // A name in the recap opens People on that person.
    win().querySelector(".lcv-recap a.lcv-npc").click();
    await settle();
    out.person = win().querySelector(".lcv-pdet h3")?.textContent;
    out.personTimeline = [...win().querySelectorAll(".lcv-ptl li > b")].map(b => b.textContent);
    out.portrait = win().querySelector(".lcv-pdet .lcv-av img")?.getAttribute("src") ?? win().querySelector(".lcv-pdet .lcv-av")?.textContent;
    return out;
  });
  await page.screenshot({ path: path.join(__dirname, "test85-people.png") });

  const r4 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const chron = await import(`/modules/${M}/scripts/features/session-chronicle/session-chronicle.js`);
    const out = {};
    const win = () => document.querySelector(".lucd20-chronicle-app .lcv");
    // Search
    const input = win().querySelector(".lcv-search input");
    input.value = "letter";
    input.dispatchEvent(new Event("input"));
    await settle();
    out.search = [win().querySelector(".lcv-vhead h3")?.textContent, win().querySelectorAll(".lcv-hit").length, win().querySelectorAll("mark").length > 0];
    // Esc (in the window) clears the search.
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();
    out.afterEsc = [win()?.dataset.current, win()?.querySelector(".lcv-search input").value];
    // Learned
    win().querySelector('[data-view="learned"]').click();
    await settle();
    out.learned = [...win().querySelectorAll(".lcv-kg .sh > b")].map(b => b.textContent);
    // GM: Leads with the Resolved box; tick one.
    await chron._test.closeChronicle();
    game.user.isGM = true;
    chron._test.openChronicle({ view: "leads" });
    await settle();
    out.openLeads = win().querySelectorAll(".lcv-lc:not(.done)").length;
    const box = win().querySelector("input[data-lead]");
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(300);
    out.resolved = [win().querySelectorAll(".lcv-lc.done").length, win().querySelector(".lcv-lc.done .res")?.textContent.trim(), game.settings.get(M, "sessionChronicle_leads")];
    return out;
  });
  await page.screenshot({ path: path.join(__dirname, "test85-leads.png") });

  const r5 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    const out = {};
    // Entry points: Journal sidebar (everyone) and the chat's Automations menu.
    const dir = document.createElement("section");
    dir.id = "journal";
    dir.innerHTML = `<header class="directory-header"><div class="header-actions action-buttons"></div></header>`;
    document.body.append(dir);
    await settle(100);
    out.journalButtons = [...document.querySelectorAll("#journal .header-actions button")].map(b => b.textContent.trim());
    // /chronicle open; closing the window removes it.
    const chron = await import(`/modules/${M}/scripts/features/session-chronicle/session-chronicle.js`);
    await chron._test.closeChronicle();
    Hooks.call("chatMessage", {}, "<p>/chronicle open</p>", {});
    await settle();
    out.opened = !!document.querySelector(".lucd20-chronicle-app .lcv");
    await chron._test.closeChronicle();
    await settle();
    out.closed = !document.querySelector(".lucd20-chronicle-app");
    // Off: everything goes.
    await game.settings.set(M, "sessionChronicle_enabled", false);
    await settle(80);
    out.off = [document.querySelectorAll(".lucd20-chron-open, .lucd20-chron-import, .lucd20-chronicle-app, .lcv-intro").length];
    return out;
  });

  const all = { ...r, ...r2, ...r3, ...r4, ...r5 };
  console.log(JSON.stringify(all, null, 1));
  assert.deepStrictEqual(all.report, ["brief", "date", "learned", "looseEnds", "names", "notes", "number", "people", "recap", "subtitle", "tableNotes", "title"]);
  assert.strictEqual(all.data.campaign, "The Drowned Parish", "world title by default");
  assert.deepStrictEqual(all.data.sessions, [9, 10]);
  assert.strictEqual(all.data.people.length, 3);
  assert.strictEqual(all.data.maroth.img, "worlds/test/maroth.webp", "a portrait every player may see");
  assert.ok(all.data.maroth.aliases.includes("Dr. Maroth"), "Doctor ~ Dr.");
  assert.strictEqual(all.data.vaskImg, null, "no portrait from an actor players can't see");
  assert.ok(all.data.recapLinks.includes("Tobren Vask") && all.data.recapLinks.includes("Dr. Maroth"), all.data.recapLinks.join(","));
  assert.deepStrictEqual(all.data.leads, [["10", null], ["10", null]]);
  assert.ok(all.uploads.length >= 1 && all.uploads.every(u => u === "data:lucd20-chronicle/test-world.json"), all.uploads.join(","));
  assert.deepStrictEqual(all.savedSessions, ["The Second Letter", "Ink and Sawdust"]);
  assert.ok(all.savedNoSecrets, "no hidden portrait in the website file");
  assert.ok(all.card && all.card.includes("Previously on…") && all.card.includes("The Drowned Parish") && all.card.includes("Session 10 · Ink and Sawdust"), all.card);
  assert.strictEqual(all.cardLines, 3, "the In brief line by line");
  assert.ok(all.cardGone);
  assert.strictEqual(all.title, "Ink and Sawdust");
  assert.deepStrictEqual(all.rail, ["Sessions2", "People3", "Leads3", "Learned3"]);
  assert.deepStrictEqual(all.timeline, ["10", "9"]);
  assert.deepStrictEqual(all.peopleCol, ["Tobren Vask", "Doctor Ilvane Maroth"]);
  assert.strictEqual(all.talk, 2);
  assert.ok(all.noResolveForPlayer, "players can't resolve leads");
  assert.deepStrictEqual(all.fold, [true, true, "The GM took the cliffhanger as a compliment.", true], "the fold opens in place; text clicks don't redraw");
  assert.ok(["Tobren Vask", "Doctor Ilvane Maroth"].includes(all.person), all.person);
  assert.ok(all.personTimeline.length >= 1);
  assert.strictEqual(all.search[0], "“letter”");
  assert.ok(all.search[1] >= 3 && all.search[2], "hits with the word marked");
  assert.deepStrictEqual(all.afterEsc, ["people", ""], "Esc clears the search first, back to the view it was on");
  assert.deepStrictEqual(all.learned, ["10", "9"]);
  assert.strictEqual(all.openLeads, 3);
  assert.strictEqual(all.resolved[0], 1);
  assert.strictEqual(all.resolved[1], "✓ resolved in Session 10");
  assert.strictEqual(Object.values(all.resolved[2])[0], 10);
  assert.deepStrictEqual(all.journalButtons, ["Session Chronicle", "Import session"]);
  assert.ok(all.opened && all.closed, "/chronicle open; closing removes it");
  assert.deepStrictEqual(all.window, [true, true, true, true, true], "a Foundry window with its own header, no overlay, no second close button");
  assert.deepStrictEqual(all.keys, ["Ink and Sawdust", "The Second Letter"], "arrows ignored outside the window, used inside");
  assert.deepStrictEqual(all.off, [0]);
  assert.deepStrictEqual(errors.filter(e => !e.includes("fonts.googleapis")), [], errors.join("\n"));
  console.log("PHASE 85 CHECKS PASSED");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
