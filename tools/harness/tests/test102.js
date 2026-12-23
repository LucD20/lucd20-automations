const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");

/**
 * Phase 102: 13th Age (archmage) Chat Cards (PLAN §33.16): the restyled power card (one title, the stored fields,
 * fade and open), attack first and damage second (the _rollRender wrap, Roll damage in the same message), the
 * per-target control (Apply / ½ / ×2 / Heal, ticked effects, undo, Apply all), the player's view (hidden tokens,
 * hidden names, no HP or defenses), the other cards, and the system's card back when switched off.
 * Screenshots: test102-attack.png, test102-targets.png, test102-other.png (light and dark columns).
 */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });

  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const out = {};
    // As Foundry: core CSS, then the system's, then every module stylesheet (stand-ins: tools/harness/*-standin.css).
    for (const href of ["/foundry-core-standin.css", "/archmage-system-standin.css", ...["archmage.css", "archmage-cards.css", "archmage-sheet.css"].map(f => `/modules/${M}/styles/${f}`)]) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      const loaded = new Promise(res => { link.onload = res; link.onerror = res; });
      document.head.append(link);
      await loaded;
    }
    document.querySelector("form.application")?.remove();
    document.querySelectorAll(".application").forEach(a => a.remove());
    document.getElementById("core-config")?.remove();

    // ---- i18n: the system's labels ----
    const sys = {
      "ARCHMAGE.CHAT.target": "Target", "ARCHMAGE.CHAT.attack": "Attack", "ARCHMAGE.CHAT.hit": "Hit", "ARCHMAGE.CHAT.hitEven": "Even Hit",
      "ARCHMAGE.CHAT.hitOdd": "Odd Hit", "ARCHMAGE.CHAT.miss": "Miss", "ARCHMAGE.CHAT.missOdd": "Odd Miss", "ARCHMAGE.CHAT.crit": "Crit",
      "ARCHMAGE.CHAT.special": "Special", "ARCHMAGE.CHAT.breathWeapon": "Breath Weapon", "ARCHMAGE.CHAT.effect": "Effect",
      "ARCHMAGE.ongoing": "ongoing", "ARCHMAGE.ac.key": "AC", "ARCHMAGE.pd.key": "PD", "ARCHMAGE.md.key": "MD",
      "ARCHMAGE.SAVE.death": "Death Save", "ARCHMAGE.recovery": "Recovery", "ARCHMAGE.Positive": "Positive",
      "ARCHMAGE.Negative": "Negative", "ARCHMAGE.Conflicted": "Conflicted", "ARCHMAGE.dazed": "Dazed"
    };
    const has = game.i18n.has, loc = game.i18n.localize;
    game.i18n.has = k => k in sys || has(k);
    game.i18n.localize = k => sys[k] ?? loc(k);

    // ---- documents ----
    const registry = {};
    window.fromUuidSync = uuid => registry[uuid];
    window.fromUuid = async uuid => registry[uuid];
    CONFIG.ARCHMAGE = { is2e: true, powerUsages: {} };
    CONFIG.statusEffects = [{ id: "dazed", name: "ARCHMAGE.dazed", img: "d.svg" }, { id: "weakened", name: "Weakened", img: "w.svg" }];
    window.CONST.TOKEN_DISPLAY_MODES = { NONE: 0, CONTROL: 10, OWNER_HOVER: 20, HOVER: 30, OWNER: 40, ALWAYS: 50 };

    // Dice: d20s and damage totals come from queues.
    window.__d20 = [];
    window.__dmg = [];
    window.Roll = class Roll {
      constructor(formula, data = {}) {
        const resolved = String(formula).replace(/@([\w.]+)/g, (_, p) => foundry.utils.getProperty(data, p) ?? 0);
        this.formula = resolved.replace(/\s*([+\-*])\s*/g, " $1 ").replace(/\s+/g, " ").trim();
        this.isDeterministic = !/\d*d\d+/i.test(this.formula);
      }
      evaluateSync() {
        this.terms = [];
        let total = 0;
        for (const part of this.formula.split(" + ")) {
          const m = part.match(/^(\d*)d(\d+)(kh)?$/);
          if (m && Number(m[2]) === 20) {
            const n = window.__d20.shift() ?? 10;
            this.terms.push({ class: "Die", number: Number(m[1] || 1), faces: 20, modifiers: m[3] ? ["kh"] : [], results: [{ result: n, active: true }] });
            total += n;
          } else if (m) {
            const v = window.__dmg.shift() ?? Number(m[1] || 1) * Math.ceil(Number(m[2]) / 2);
            this.terms.push({ class: "Die", number: Number(m[1] || 1), faces: Number(m[2]), results: [{ result: v, active: true }] });
            total += v;
          } else {
            this.terms.push({ class: "NumericTerm", number: Number(part) });
            total += Number(part) || 0;
          }
        }
        this.total = total;
        return this;
      }
      async evaluate() { return this.evaluateSync(); }
      toJSON() { return { class: "Roll", formula: this.formula, total: this.total, terms: this.terms }; }
      toAnchor() {
        const a = document.createElement("a");
        a.className = "inline-roll inline-result";
        a.dataset.roll = escape(JSON.stringify(this.toJSON()));
        a.dataset.tooltipText = this.formula;
        a.innerHTML = `<i class="fas fa-dice-d20"></i>${this.total}`;
        return a;
      }
      static fromJSON(json) { return Object.assign(new Roll(""), JSON.parse(json)); }
    };

    const users = [{ id: "u1", isGM: true, name: "GM" }, { id: "p1", isGM: false, name: "Harg's player" }];
    game.users = Object.assign(users, { get(id) { return this.find(u => u.id === id); }, activeGM: users[0] });
    let eid = 0;
    const mkEffect = (actor, d) => ({ id: `e${++eid}`, active: true, ...structuredClone(d), statuses: new Set(d.statuses ?? []), parent: actor });
    const actors = new Map();
    game.actors = { get: id => actors.get(id) };
    const makeActor = (id, name, type, { hp = 40, ac = 18, pd = 14, md = 12, level = 5, owner = false, hidden = false, display = 50, details = {} } = {}) => {
      const actor = {
        id, uuid: `Actor.${id}`, name, type, isOwner: owner, hasPlayerOwner: type === "character", img: `icons/${id}.svg`,
        system: { attributes: { level: { value: level }, hp: { value: hp, max: hp, temp: 0 }, ac: { value: ac }, pd: { value: pd }, md: { value: md },
          saves: { bonus: 0, deathFails: { value: 0, max: 5 } }, recoveries: { value: 4, max: 9 } }, details },
        items: { getName: n => (n === "Resist Energy" ? { system: { recharge: { value: 11 } } } : null) },
        effects: Object.assign([], { get(i) { return this.find(e => e.id === i); } }),
        async update(changes) { for (const [k, v] of Object.entries(changes)) foundry.utils.setProperty(this, k, v); },
        async createEmbeddedDocuments(_t, datas) { return datas.map(d => { const e = mkEffect(this, d); this.effects.push(e); return e; }); },
        async deleteEmbeddedDocuments(_t, ids) { for (const i of ids) this.effects.splice(this.effects.findIndex(e => e.id === i), 1); }
      };
      registry[actor.uuid] = actor;
      actors.set(id, actor);
      const token = { uuid: `Scene.s.Token.${id}`, name, actor, hidden, displayName: display, texture: { src: `icons/${id}.svg` } };
      registry[token.uuid] = token;
      return { actor, token };
    };
    const harg = makeActor("harg", "Harg", "character", { hp: 88, owner: false });
    const vessa = makeActor("vessa", "Vessa", "character", { hp: 64 });
    const orc = makeActor("orc", "Orc berserker", "npc", { hp: 60, ac: 20 });
    const hob = makeActor("hob", "Hobgoblin warrior", "npc", { hp: 72, pd: 17 });
    const dragon = makeActor("dragon", "White dragon", "npc", { hp: 38, pd: 17, display: 0, details: { resistance: { value: "cold 12+" } } });
    const shaman = makeActor("shaman", "Orc shaman", "npc", { hp: 54, pd: 18 });
    const lurker = makeActor("lurker", "Hidden lurker", "npc", { hp: 30, pd: 15, hidden: true });

    // ---- chat messages and a chat log in two themes ----
    let mid = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    const mkMsg = d => {
      const m = {
        id: `m${++mid}`, author: { id: "p1", avatar: "icons/p1.svg" }, flags: {}, whisper: [], rolls: [], ...d,
        get isAuthor() { return this.author.id === game.user.id; },
        get alias() { return this.speaker?.alias ?? ""; },
        getFlag(ns, k) { return this.flags[ns]?.[k]; },
        async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; window.ui.chat.updateMessage(this); },
        async unsetFlag(ns, k) { delete this.flags[ns]?.[k]; window.ui.chat.updateMessage(this); },
        async update(changes) {
          for (const [k, v] of Object.entries(changes)) foundry.utils.setProperty(this, k, v);
          Hooks.callAll("updateChatMessage", this, foundry.utils.expandObject ? foundry.utils.expandObject(changes) : changes, {});
          window.ui.chat.updateMessage(this);
        }
      };
      return m;
    };
    foundry.utils.expandObject = obj => {
      const o = {};
      for (const [k, v] of Object.entries(obj)) foundry.utils.setProperty(o, k, v);
      return o;
    };
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { const m = mkMsg(d); game.messages.push(m); renderAll(m); return m; } };

    const stage = document.createElement("div");
    stage.id = "stage";
    stage.style.cssText = "position:absolute;left:0;top:0;display:flex;gap:24px;padding:16px;background:#3a3a40;align-items:flex-start";
    document.body.append(stage);
    const columns = {};
    const playerCols = new Set();
    const addColumn = (key, theme, label, player = false) => {
      if (player) playerCols.add(key);
      const col = document.createElement("div");
      col.style.cssText = "width:300px";
      col.innerHTML = `<p style="font:600 11px sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#bbb;margin:0 0 6px">${label}</p>`;
      const log = document.createElement("ol");
      log.className = `chat-log themed theme-${theme}`;
      // One log carries the id the system's CSS aims at (#chat-log .message: an ID beats our classes).
      if (key === "dark") log.id = "chat-log";
      log.style.cssText = `list-style:none;margin:0;padding:6px 5px;display:flex;flex-direction:column;gap:6px;border-radius:4px;background:${theme === "light" ? "#cfc7b6" : "#1C1219"}`;
      col.append(log);
      stage.append(col);
      columns[key] = log;
    };
    addColumn("light", "light", "Light · GM");
    addColumn("dark", "dark", "Dark · GM");

    const renderOne = (m, log) => {
      const li = document.createElement("li");
      li.className = "chat-message message flexcol";
      li.dataset.messageId = m.id;
      li.innerHTML = `<header class="message-header flexrow"><h4 class="message-sender">${m.speaker?.alias ?? ""}</h4>
        <span class="message-metadata"><time class="message-timestamp">2m ago</time><a class="message-delete" data-action="deleteMessage"><i class="fa-solid fa-trash"></i></a></span></header>
        <div class="message-content">${m.content}</div>`;
      Hooks.callAll("renderChatMessageHTML", m, li, {});
      return li;
    };
    const shown = new Set();
    const renderAll = m => {
      if (!shown.has(m.id)) return;
      for (const [key, log] of Object.entries(columns)) {
        const asPlayer = playerCols.has(key) && game.user.isGM;
        if (asPlayer) { game.user.isGM = false; game.user.id = "p1"; }
        let li;
        try { li = renderOne(m, log); } finally { if (asPlayer) { game.user.isGM = true; game.user.id = "u1"; } }
        const old = log.querySelector(`[data-message-id="${m.id}"]`);
        if (old) old.replaceWith(li);
        else log.append(li);
      }
    };
    const show = m => { shown.add(m.id); renderAll(m); };
    window.ui.chat = { updateMessage: m => renderAll(m) };
    const li = (m, col = "light") => columns[col].querySelector(`[data-message-id="${m.id}"]`);
    const txt = el => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
    const clearLogs = () => { for (const log of Object.values(columns)) log.innerHTML = ""; shown.clear(); };
    window.__t87 = { columns, addColumn, clearLogs, show, li, txt, settle, stage };

    // ---- the system: _rollRender renders and enriches every [[…]] ----
    const anchor = (expr, data, cls = "") => {
      const roll = new Roll(expr, data).evaluateSync();
      const a = roll.toAnchor();
      if (cls) a.classList.add(cls);
      return a.outerHTML;
    };
    class ItemArchmage {
      async _rollRender(_iu, _au, itemToRender, rollData) {
        const s = itemToRender.system;
        const label = { always: "Always", target: "Target", attack: "Attack", hit: "Hit", hitEven: "Even Hit", hitOdd: "Odd Hit", miss: "Miss", missOdd: "Odd Miss" };
        const props = Object.keys(label).filter(k => s[k]?.value).map(k => `<div class="card-prop"><strong>${label[k]}:</strong> ${s[k].value}</div>`).join("");
        const effects = [["special", "Special"], ["breathWeapon", "Breath Weapon"]].filter(([k]) => s[k]?.value)
          .map(([k, l]) => `<div class="card-row"><div class="card-prop"><strong class="card-label">${l}:</strong> ${s[k].value}</div></div>`).join("");
        const feats = (s.feats ?? []).map(f => `<div class="tag tag--feat tag--active tag--adventurer"><strong>Adventurer Feat:</strong><div class="description">${f}</div></div>`).join("");
        let content = `<div class="archmage chat-card item-card" data-actor-id="harg"><header class="card-header flexrow"><img src="i.svg" width="36" height="36"/>
          <h3 class="ability-usage ability-usage--${itemToRender.usage}">${itemToRender.name}</h3></header>
          <div class="item-summary"><div class="card-content"><div class="card-row">${props}${effects}${feats}</div></div>
          <footer class="card-footer"><span>Standard</span><span>Once per battle</span></footer></div></div>`;
        content = content.replace(/\[\[(?!\/)(.+?)\]\]/g, (_, expr) => anchor(expr, rollData));
        return { content, speaker: { alias: itemToRender.actorName, actor: itemToRender.actorId } };
      }
    }
    CONFIG.Item = { documentClass: ItemArchmage };
    // Switch the feature off and on: enable() wraps the class that now exists.
    await game.settings.set(M, "archmageCards_enabled", false);
    await game.settings.set(M, "archmageCards_enabled", true);

    /** The system's handler, in short: crit/fumble classes, target names, effect links, trigger marks. */
    const handle = (content, targets, { critFrom = 20 } = {}) => {
      const root = document.createElement("div");
      root.innerHTML = content;
      const rows = [...root.querySelectorAll(".card-prop")];
      const attack = rows.find(r => r.querySelector("strong")?.textContent === "Attack:");
      const naturals = [];
      for (const a of attack.querySelectorAll("a.inline-result")) {
        const json = JSON.parse(unescape(a.dataset.roll));
        const n = json.terms.find(t => t.faces === 20).results[0].result;
        naturals.push(n);
        if (n >= critFrom) a.classList.add("dc-crit");
        if (n === 1) a.classList.add("dc-fail");
      }
      const tRow = rows.find(r => r.querySelector("strong")?.textContent === "Target:");
      tRow.append(document.createTextNode(` (${targets.map(t => t.token.name).join(", ")})`));
      for (const row of rows) {
        row.innerHTML = row.innerHTML
          .replace(/(<a [^>]*><i class="fas fa-dice-d20"><\/i>)(\d+)<\/a> ongoing (\w+) damage \((\w+) save ends\)/g,
            (_, _a, v, type, ends) => `<a class="effect-link" draggable="true" data-type="ongoing-damage" data-id="ongoing" data-value="${v}" data-damage-type="${type} " data-ends="${ends[0].toUpperCase()}${ends.slice(1)}SaveEnds" data-source="Actor.vessa" data-name="Breath"><img class="effects-icon" src="icons/svg/degen.svg"/> ${v} ongoing ${type} damage (${ends} save ends)</a>`)
          .replace(/dazed until the end of your next turn/g, `<a class="effect-link" draggable="true" data-type="condition" data-id="dazed" data-source="Actor.harg" data-ends="EndOfNextSourceTurn"><img class="effects-icon" src="d.svg"/>dazed until the end of your next turn</a>`);
        const label = row.querySelector("strong")?.textContent ?? "";
        if (/Even/.test(label)) row.classList.add(naturals.some(n => n % 2 === 0) ? "trigger-active" : "trigger-inactive");
        if (/Odd/.test(label)) row.classList.add(naturals.some(n => n % 2 === 1) ? "trigger-active" : "trigger-inactive");
        if (label === "Hit:") row.querySelector("strong").insertAdjacentHTML("afterend", `<span class='dc-target'> (${targets[0].token.name}) </span>`);
      }
      return root.innerHTML;
    };
    const use = async (item, rollData, targets, opts = {}) => {
      const chatData = await new ItemArchmage()._rollRender({}, {}, item, rollData, null, {});
      chatData.content = handle(chatData.content, targets, opts);
      chatData.flags.archmage = { actor: `Actor.${item.actorId}`, item: `Item.${item.name}`, targets: targets.map(t => t.token.uuid), numTargets: targets.length };
      const m = mkMsg(chatData);
      m.author = { id: item.author ?? "p1", avatar: "" };
      game.messages.push(m);
      return m;
    };
    const rollData = { ed: 2, lvl: 5, str: { dmg: 9 }, wpn: { m: { dice: "5d8" } } };

    // ======== 1. Thump & Bash: one target, attack only ========
    const thump = {
      name: "Thump & Bash", usage: "once-per-battle", actorName: "Harg", actorId: "harg",
      system: {
        target: { value: "One enemy" },
        attack: { value: "[[d20+12]] vs. AC" },
        hit: { value: "[[@wpn.m.dice+@str.dmg]] damage" },
        hitEven: { value: "The target is dazed until the end of your next turn." },
        miss: { value: "[[@lvl]] damage. If you are wielding a two-handed weapon, the miss does not use up this use of Thump & Bash." },
        special: { value: "From 7th level on, a natural even hit leaves the target weakened rather than dazed. This line is long enough to need a third line in a narrow chat column, so it fades and opens on a click." }
      }
    };
    window.__d20 = [14];
    const m1 = await use(thump, rollData, [orc]);
    out.held = [structuredClone(m1.flags[M]?.archmageCard), (m1.content.match(/lucd20-dmg/g) ?? []).length, /data-formula="5d8 \+ 9"/.test(m1.content)];
    out.flatMissRolled = /<strong>Miss:<\/strong> <a class="inline-roll inline-result"/.test(m1.content);
    show(m1);
    let el = li(m1);
    out.oneTitle = [el.querySelectorAll(".l13a-nm").length, txt(el.querySelector(".l13a-nm")), getComputedStyle(el.querySelector(".card-header")).display,
      getComputedStyle(el.querySelector(".message-header")).display, el.querySelector(".l13a-who .message-timestamp") !== null];
    out.usage = [txt(el.querySelector(".l13a-us")), txt(el.querySelector(".l13a-ed"))];
    out.labels = [...el.querySelectorAll(".l13a-pl .l13a-dt")].map(txt);
    out.targetText = txt(el.querySelector('[data-f="target"] .l13a-dd'));
    out.attackText = txt(el.querySelector('[data-f="attack"] .l13a-dd'));
    out.hitText = txt(el.querySelector('[data-f="hit"] .l13a-dd'));
    out.row1 = txt(el.querySelector(".l13a-t .l13a-tr"));
    out.lit = [...el.querySelectorAll(".l13a-lit")].map(r => r.dataset.f);
    out.rollButton = txt(el.querySelector('[data-l13a-act="roll"]'));
    out.applyBefore = el.querySelectorAll(".l13a-ap").length;
    out.noSystemButton = el.querySelector(".lucd20-am-apply") === null;
    await settle(150);
    el = li(m1);
    out.clip = [...el.querySelectorAll(".l13a-dd.l13a-clip")].map(d => d.closest("[data-f]")?.dataset.f);
    const box = el.querySelector(".l13a-pl");
    const specialDD = el.querySelector('[data-f="special"] .l13a-dd');
    const closedH = specialDD.clientHeight;
    box.querySelector('[data-f="special"] .l13a-dd').click();
    out.opened = [box.classList.contains("l13a-open"), specialDD.clientHeight > closedH];
    box.querySelector('[data-f="special"] .l13a-dd').click();
    out.closedAgain = !box.classList.contains("l13a-open");
    // Keep one copy opened for the screenshot.
    const openCopy = li(m1, "dark").querySelector(".l13a-pl");

    // ======== 2. Roll damage: the same message ========
    window.__dmg = [23];
    el.querySelector('[data-l13a-act="roll"]').click();
    await settle(150);
    el = li(m1);
    out.afterRoll = [txt(el.querySelector('[data-f="hit"] .l13a-dd')), txt(el.querySelector('[data-f="hit"] .l13a-dice')),
      m1.flags[M].archmageCard.rolled, (m1.content.match(/lucd20-dmg-roll/g) ?? []).length, el.querySelectorAll('[data-l13a-act="roll"]').length];
    out.control = [txt(el.querySelector(".l13a-seg")), txt(el.querySelector(".l13a-hp")), txt(el.querySelector(".l13a-fx"))];
    const s2 = m1;

    // ======== 3. Apply, undo, ½, ×2, Heal, unticked effect ========
    const hp = a => a.actor.system.attributes.hp.value;
    el.querySelector('.l13a-seg [data-mode="full"]').click();
    await settle(150);
    el = li(m1);
    out.applied = [hp(orc), orc.actor.effects.map(e => e.name), txt(el.querySelector(".l13a-rs")), !!el.querySelector(".l13a-undo")];
    const appliedCopy = m1.content;
    el.querySelector(".l13a-undo").click();
    await settle(150);
    el = li(m1);
    out.undone = [hp(orc), orc.actor.effects.length, !!el.querySelector(".l13a-ap"), m1.flags[M].archmageTargets?.[0] ?? null];
    const modes = {};
    for (const mode of ["half", "double", "heal"]) {
      li(m1).querySelector(`.l13a-seg [data-mode="${mode}"]`).click();
      await settle(150);
      modes[mode] = [hp(orc), orc.actor.effects.length, txt(li(m1).querySelector(".l13a-rs .l13a-neg"))];
      li(m1).querySelector(".l13a-undo").click();
      await settle(150);
    }
    out.modes = modes;
    li(m1).querySelector(".l13a-fx input").checked = false;
    li(m1).querySelector('.l13a-seg [data-mode="full"]').click();
    await settle(150);
    out.unticked = [hp(orc), orc.actor.effects.length];
    // The summary flow refuses what the per-target control already did.
    const { applyTargets } = await import(`/modules/${M}/scripts/systems/archmage/apply.js`);
    const { getFeature } = await import(`/modules/${M}/scripts/core/registry.js`);
    out.notAuthor = await applyTargets(getFeature("archmageApply"), m1.id, "p2", [{ index: 0 }]);
    out.twice = await applyTargets(getFeature("archmageApply"), m1.id, "u1", [{ index: 0 }]);
    void s2; void appliedCopy; void openCopy;

    // ======== 4. Three targets: crit (hidden name), hit, miss; a hidden token ========
    const poison = {
      name: "Breath of Green Poison", usage: "daily", actorName: "Vessa", actorId: "vessa", author: "p1",
      system: {
        target: { value: "Up to three nearby enemies in one group" },
        attack: { value: "[[d20+12]], [[d20+12]], [[d20+12]], [[d20+12]] vs. PD" },
        hit: { value: "[[9d6]] poison damage, and [[10]] ongoing poison damage (hard save ends)" },
        miss: { value: "[[10]] damage" },
        breathWeapon: { value: "The escalation die also widens this spell's crit range by its value." },
        feats: ["Wild Breath: each time you cast this spell, one more nearby enemy that the spell is not already targeting takes 10 damage (20 from 8th level)."]
      }
    };
    window.__d20 = [18, 13, 5, 16];
    const m2 = await use(poison, rollData, [dragon, hob, shaman, lurker], { critFrom: 18 });
    out.ongoingKept = /data-type="ongoing-damage"/.test(m2.content) && /data-formula="9d6"/.test(m2.content);
    show(m2);
    el = li(m2);
    out.targets = [...el.querySelectorAll(".l13a-t")].map(t => txt(t.querySelector(".l13a-tr")));
    window.__dmg = [35];
    el.querySelector('[data-l13a-act="roll"]').click();
    await settle(150);
    el = li(m2);
    out.multi = {
      segs: [...el.querySelectorAll(".l13a-seg")].map(s => [txt(s.querySelector(".l13a-b")), s.classList.contains("l13a-q")]),
      fx: [...el.querySelectorAll(".l13a-t")].map(t => [...t.querySelectorAll(".l13a-fx")].map(txt)),
      all: txt(el.querySelector('[data-l13a-act="all"]')),
      notes: [...el.querySelectorAll(".l13a-note")].map(txt)
    };
    // Player's view (the author, Vessa's player): no hidden token, no hidden name, no HP, no defenses, no Undo.
    game.user.isGM = false;
    game.user.id = "p1";
    renderAll(m2);
    el = li(m2);
    out.player = {
      rows: [...el.querySelectorAll(".l13a-t")].map(t => txt(t.querySelector(".l13a-tr"))),
      gm: el.querySelectorAll(".l13a-gm").length,
      text: txt(el),
      segs: [...el.querySelectorAll(".l13a-seg .l13a-b")].map(txt),
      undo: el.querySelectorAll(".l13a-undo").length
    };
    game.user.isGM = true;
    game.user.id = "u1";
    renderAll(m2);
    li(m2).querySelector('[data-l13a-act="all"]').click();
    await settle(200);
    el = li(m2);
    out.allApplied = [hp(dragon), hp(hob), hp(shaman), hp(lurker), [...el.querySelectorAll(".l13a-rs")].map(txt), dragon.actor.effects.map(e => e.flags?.archmage?.ongoingDamageMultiplier)];
    game.user.isGM = false;
    game.user.id = "p1";
    renderAll(m2);
    out.playerApplied = [...li(m2).querySelectorAll(".l13a-rs")].map(txt);
    game.user.isGM = true;
    game.user.id = "u1";
    renderAll(m2);

    // ======== 5. Screenshots: the attack card's steps ========
    const fresh = () => makeActor(`orc${++mid}`, "Orc berserker", "npc", { hp: 60, ac: 20 });
    clearLogs();
    const steps = [];
    for (let i = 0; i < 4; i++) {
      window.__d20 = [14];
      const t = fresh();
      const m = await use(thump, rollData, [t]);
      show(m);
      steps.push(m);
    }
    await settle(150);
    for (const col of ["light", "dark"]) li(steps[1], col).querySelector('[data-f="special"] .l13a-dd').click();
    for (const m of steps.slice(2)) { window.__dmg = [23]; li(m).querySelector('[data-l13a-act="roll"]').click(); await settle(120); }
    li(steps[3]).querySelector('.l13a-seg [data-mode="full"]').click();
    await settle(200);
    out.stepTexts = steps.map(m => txt(li(m).querySelector(".l13a-t")));
    window.__shot1 = true;
    window.__t102 = { ...window.__t87, use, makeActor, thump, rollData, mkEffect };
    // ======== Roll damage on a miss, and a lit row's colours in the dark theme (PLAN §33.23) ========
    {
      const wall = makeActor("wall", "Wall", "npc", { ac: 30, hp: 100 });
      const attack = async (d20, sys) => {
        window.__d20 = [d20];
        const m = await use({ ...thump, system: { target: { value: "One enemy" }, attack: { value: "[[d20+12]] vs. AC" }, hit: { value: "[[3d6]] fire damage" }, ...sys } }, rollData, [wall]);
        show(m);
        return m;
      };
      const button = m => !!li(m).querySelector('[data-l13a-act="roll"]');
      const half = await attack(5, { miss: { value: "Half damage." } });
      const first = button(half);
      window.__dmg = [11];
      li(half).querySelector('[data-l13a-act="roll"]').click();
      await settle(150);
      out.missButtons = { half: first, offered: txt(li(half).querySelector('.l13a-seg [data-mode="full"]')), after: button(half),
        plain: button(await attack(5, { miss: { value: "\u2014" } })), always: button(await attack(5, { always: { value: "[[2d6]] damage to you" }, miss: { value: "\u2014" } })),
        fumble: button(await attack(1, { miss: { value: "Half damage." } })) };
      const lit = await attack(18, { hitEven: { value: "[[2d6]] more damage" } });
      window.__dmg = [11, 7];
      li(lit).querySelector('[data-l13a-act="roll"]').click();
      await settle(150);
      const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      out.litContrast = [];
      for (const row of document.querySelectorAll(`.theme-dark [data-message-id="${lit.id}"] .l13a-lit`)) {
        const bg = lum(getComputedStyle(row.querySelector(".l13a-dd")).backgroundColor);
        for (const x of row.querySelectorAll(".l13a-n, .l13a-dice, .l13a-dt")) {
          const fg = lum(getComputedStyle(x).color);
          out.litContrast.push(Math.round((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)));
        }
      }
    }
    return out;
  });
  await page.waitForTimeout(300);
  await page.locator("#stage").screenshot({ path: path.join(__dirname, "test102-attack.png") });

  // ======== 6. Three targets: GM and player, light and dark ========
  const r2 = await page.evaluate(async () => {
    const { columns, addColumn, clearLogs, show, li, txt, settle } = window.__t87;
    addColumn("lightP", "light", "Light · player (author)", true);
    addColumn("darkP", "dark", "Dark · player (author)", true);
    clearLogs();
    const m2 = game.messages.find(m => /Green Poison/.test(m.content));
    // A fresh copy of the multi-target card, damage rolled, not applied yet; and the applied one.
    const copy = structuredClone({ content: m2.content, flags: m2.flags, speaker: m2.speaker });
    delete copy.flags["lucd20-automations"].archmageTargets;
    const m3 = await ChatMessage.create({ ...copy, author: { id: "p1" } });
    show(m3);
    show(m2);
    await settle(150);
    return { cols: Object.keys(columns), p: txt(li(m3, "lightP").querySelector(".l13a-pl")) };
  });
  await page.waitForTimeout(300);
  await page.locator("#stage").screenshot({ path: path.join(__dirname, "test102-targets.png") });

  // ======== 7. The other cards ========
  const r3 = await page.evaluate(async () => {
    const { columns, clearLogs, show, li, txt, settle } = window.__t87;
    for (const k of ["lightP", "darkP"]) columns[k].parentElement.remove(), delete columns[k];
    clearLogs();
    const out = {};
    const dice = (formula, natural, total) => `<div class="dice-roll"><div class="dice-result"><div class="dice-formula">${formula}</div>
      <div class="dice-tooltip"><section class="tooltip-part"><div class="dice"><header class="part-header flexrow"><span class="part-formula">${formula.replace(/ >=.*/, "")}</span>
      <span class="part-total">${total}</span></header><ol class="dice-rolls"><li class="roll die d20">${natural}</li></ol></div></section></div>
      <h4 class="dice-total">${total}</h4></div></div>`;
    const ok = good => `<div class="card-row" style="padding-top: 5px;"><div class="card-prop"><span style="color: ${good ? "green" : "red"};"><b>${good ? "Succeeded" : "Failed"}</b></span></div></div>`;
    const speaker = (alias, actor) => ({ alias, actor });
    game.actors.get("harg").system.attributes.saves.deathFails.value = 3;
    const cards = {
      save: { speaker: speaker("Vessa", "vessa"), content: `<div class="archmage chat-card"><header class="card-header"><h3 class="ability-usage ability-usage--recharge">Normal Save</h3></header>
        <div class="card-content">${dice("1d20 + 1 >= 11", 15, 16)}${ok(true)}</div></div>` },
      death: { speaker: speaker("Harg", "harg"), content: `<div class="archmage chat-card"><header class="card-header"><h3 class="ability-usage ability-usage--recharge">Death Save</h3></header>
        <div class="card-content">${dice("1d20 >= 16", 9, 9)}${ok(false)}</div></div>` },
      recharge: { speaker: speaker("Vessa", "vessa"), content: `<div class="archmage chat-card"><header class="card-header"><h3 class="ability-usage ability-usage--recharge">Recharge Roll</h3></header>
        <div class="card-content"><p class="recharge-text">Rolling recharge: <strong>Resist Energy</strong>.</p>${dice("1d20", 18, 18).replace('<div class="dice-formula">1d20</div>', "")}${ok(true)}</div></div>` },
      icon: { speaker: speaker("Vessa", "vessa"), content: `<div class="archmage chat-card icon-roll"><header class="card-header flexrow"><img src="a.svg" width="36" height="36" />
        <h3 class="ability-usage ability-usage--recharge">Icon Relationship Roll</h3></header><div class="card-content">
        <h4 class="ability-usage ability-usage--recharge">Archmage: 2 Positive</h4><div class="dice-tooltip"><section class="tooltip-part"><div class="dice"><ol class="dice-rolls second-edition"><li class="roll die d6 result-6">6</li><li class="roll die d6 result-3">3</li></ol></div></section></div>
        <div class="card-row"><div class="card-prop"><span style="color: green;"><b>Advantages: </b>1</span></div></div>
        <h4 class="ability-usage ability-usage--recharge">Lich King: 1 Negative</h4><div class="dice-tooltip"><section class="tooltip-part"><div class="dice"><ol class="dice-rolls second-edition"><li class="roll die d6 result-2">2</li></ol></div></section></div>
        <div class="card-row"><div class="card-prop"><span><b>Advantages: </b>0</span></div></div></div></div>` },
      recovery: { speaker: speaker("Harg", "harg"), content: `<div class="archmage chat-card"><header class="card-header flexrow"><img src="h.svg" width="36" height="36"/><h3 class="ability-usage ability-usage--recharge">Recovery</h3></header>
        <div class="card-content"><div class="card-row"><div class="card-prop"><strong>Recovery:</strong> ${new Roll("5d10 + 6").evaluateSync().toAnchor().outerHTML}</div></div></div></div>` },
      rest: { speaker: speaker("Vessa", "vessa"), content: `<div class="archmage chat-card"><header class="card-header flexrow"><img src="v.svg" width="36" height="36"/><h3 class="ability-usage ability-usage--once-per-battle">Quick Rest</h3></header>
        <div class="card-content"><div class="card-row"><div class="card-prop"><strong>Recoveries:</strong> rolled 2 healing 37 HP</div></div>
        <div class="card-row"><div class="card-prop"><strong>Shield:</strong> recharged</div></div></div></div>` },
      ongoing: { speaker: speaker("Harg", "harg"), content: `<div class="archmage chat-card ongoing-effects"><header class="card-header"><h3 class="ability-usage ability-usage--recharge">Harg: end of turn</h3></header>
        <div class="card-content"><div class="card-row save-ends"><h4>The following Effects <strong>require a Save</strong> to end</h4><div class="effects-wrapper flexcol">
        <div class="grid grid-7col effect" data-effect-id="x1" data-uuid="Actor.harg" data-save="NormalSaveEnds"><a class="effect-link grid-span-4" draggable="true" data-type="ongoing-damage" data-ends="NormalSaveEnds"><img class="effects-icon" src="icons/svg/degen.svg"/> <span class="effect-name">10 ongoing fire</span></a>
        <div class="effect-actions flexrow grid-span-3"><button data-action="apply" class="effect-damage effect-control"><i class="fas fa-tint"></i></button><button data-action="save" class="effect-save effect-control"><i class="fas fa-dice-d20"></i></button><button data-action="remove" class="effect-remove effect-control"><i class="fas fa-trash"></i></button></div></div>
        <div class="grid grid-7col effect" data-effect-id="x2" data-uuid="Actor.harg" data-save="HardSaveEnds"><a class="effect-link grid-span-5" draggable="true" data-type="ActiveEffect" data-ends="HardSaveEnds"><img class="effects-icon" src="w.svg"/> <span class="effect-name">Weakened</span></a>
        <div class="effect-actions flexrow grid-span-2"><button data-action="save" class="effect-save effect-control"><i class="fas fa-dice-d20"></i></button><button data-action="remove" class="effect-remove effect-control"><i class="fas fa-trash"></i></button></div></div>
        </div></div></div></div>` }
    };
    const msgs = {};
    for (const [k, d] of Object.entries(cards)) {
      msgs[k] = await ChatMessage.create(d);
      show(msgs[k]);
    }
    await settle(150);
    const head = m => [txt(li(m).querySelector(".l13a-nm")), txt(li(m).querySelector(".l13a-us"))];
    out.save = [...head(msgs.save), txt(li(msgs.save).querySelector(".l13a-roll"))];
    out.death = [...head(msgs.death), txt(li(msgs.death).querySelector(".l13a-badge")), li(msgs.death).classList.contains("l13a-u-dead"),
      li(msgs.death).querySelectorAll(".l13a-skulls .f").length, li(msgs.death).querySelectorAll(".l13a-skulls .new").length];
    out.recharge = [...head(msgs.recharge), txt(li(msgs.recharge).querySelector(".l13a-badge")), li(msgs.recharge).classList.contains("l13a-u-recharge")];
    out.icon = [...li(msgs.icon).querySelectorAll(".l13a-icr")].map(txt);
    out.iconGold = li(msgs.icon).querySelectorAll(".l13a-d6.c").length;
    out.recovery = [...head(msgs.recovery), txt(li(msgs.recovery).querySelector(".card-prop"))];
    out.rest = head(msgs.rest);
    out.ongoing = [head(msgs.ongoing)[0], [...li(msgs.ongoing).querySelectorAll(".l13a-fxr a.effect-link")].map(txt)];
    out.hidden = [...li(msgs.save).querySelectorAll(".dice-roll")].map(d => getComputedStyle(d).display);
    return out;
  });
  await page.waitForTimeout(300);
  await page.locator("#stage").screenshot({ path: path.join(__dirname, "test102-other.png") });

  // ======== 8. Switched off: the system's card again; on again ========
  const r4 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const { clearLogs, show, li, settle } = window.__t87;
    clearLogs();
    const m1 = game.messages.find(m => /Thump/.test(m.content) && m.flags?.[M]?.archmageTargets);
    show(m1);
    await game.settings.set(M, "archmageCards_enabled", false);
    await settle(100);
    const el = li(m1);
    const off = [el.classList.contains("lucd20-13a"), getComputedStyle(el.querySelector(".card-header")).display !== "none",
      !!el.querySelector(".lucd20-am-apply"), el.querySelectorAll(".l13a-t, .l13a-mh").length, /lucd20-dmg-roll/.test(m1.content)];
    await game.settings.set(M, "archmageCards_enabled", true);
    await settle(100);
    const on = [li(m1).classList.contains("lucd20-13a"), !!li(m1).querySelector(".lucd20-am-apply"), li(m1).querySelectorAll(".l13a-t").length];
    return { off, on };
  });
  // ======== 9. After the first Foundry test (PLAN §33.21): run-in block text, no targets, a free-text label, Retarget ========
  // The sheet's stylesheet, Foundry's core CSS and the system's chat CSS (stand-ins) are all on this page.
  const r5 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const { clearLogs, show, li, txt, settle } = window.__t87;
    clearLogs();
    const mk = (content, flags) => {
      const m = { id: `x${Math.random().toString(36).slice(2, 8)}`, author: { id: game.user.id, avatar: "" }, flags, whisper: [], rolls: [], content,
        speaker: { alias: "Divine Paladin" },
        get isAuthor() { return this.author.id === game.user.id; }, get alias() { return this.speaker.alias; },
        getFlag(ns, k) { return this.flags[ns]?.[k]; }, async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; window.ui.chat.updateMessage(this); },
        async update(changes) { for (const [k, v] of Object.entries(changes)) foundry.utils.setProperty(this, k, v); window.ui.chat.updateMessage(this); } };
      game.messages.push(m);
      show(m);
      return m;
    };
    const roll = (expr, cls = "") => { const a = new Roll(expr, {}).evaluateSync().toAnchor(); if (cls) a.classList.add(cls); return a.outerHTML; };
    const card = (usage, name, rows) => `<div class="archmage chat-card item-card"><header class="card-header flexrow"><img src="i.svg" width="36" height="36"/>
      <h3 class="ability-usage ability-usage--${usage}">${name}</h3></header><div class="item-summary"><div class="card-content"><div class="card-row">${rows}</div></div>
      <footer class="card-footer"><span>Free</span></footer></div></div>`;
    const out = {};

    // The owner's Halo card from Foundry: an effect field whose text is a <p>, a hidden feat.
    const halo = mk(card("once-per-battle", "Halo", `<div class="card-row"><em>(Embedded Macro)</em></div>
      <div class="card-row"><div class="card-prop"><strong class="card-label">Effect:</strong> <p>As a free action during your turn, gain a +2 bonus to all defenses until you are hit by an attack (or until the battle ends).</p></div></div>
      <div class="tag tag--feat tag--inactive hide tag--champion"><strong>Champion Feat:</strong><div class="description"><p>Halo also activates automatically any time you heal using a recovery.</p></div></div>`),
      { archmage: { actor: "Actor.harg", item: "Item.Halo" } });
    await settle(150);
    let el = li(halo, "dark");
    const dd = el.querySelector('[data-l13a-label="effect"] .l13a-dd');
    const dt = dd.querySelector(".l13a-dt"), p = dd.querySelector("p");
    out.halo = { ddDisplay: getComputedStyle(dd).display, pDisplay: getComputedStyle(p).display, sameLine: Math.abs(dt.getBoundingClientRect().top - p.getClientRects()[0].top) < 3,
      pMargin: getComputedStyle(p).marginBottom, featShown: getComputedStyle(el.querySelector(".tag--feat")).display, ed: el.querySelectorAll(".l13a-ed").length,
      bg: getComputedStyle(el).backgroundColor };

    // An attack with no targets: a row with the d20 and the total against the defense.
    window.__d20 = [17];
    const solo = mk(card("at-will", "Melee attack", `<div class="card-prop"><strong>Target:</strong> One enemy</div>
      <div class="card-prop"><strong>Attack:</strong> ${roll("d20+12")} vs. AC</div>
      <div class="card-prop"><strong>Hit:</strong> ${roll("1d8+4")} damage</div>
      <div class="card-prop"><strong>1d6 Improved Sneak Attack Damage:</strong> +${roll("1d6")} damage</div>`),
      { archmage: { actor: "Actor.harg", item: "Item.Melee", targets: [] } });
    await settle(150);
    el = li(solo, "dark");
    out.solo = { rows: [...el.querySelectorAll(".l13a-t")].map(txt), natural: el.querySelectorAll(".natural-rolls").length,
      scale: getComputedStyle(el.querySelector(".l13a-tot a.inline-result")).transform };
    const free = el.querySelector('[data-l13a-label="1d6 improved sneak attack damage"]');
    out.freeLabel = [free?.classList.contains("l13a-blk"), free?.classList.contains("l13a-run"),
      el.querySelector('[data-f="hit"] .l13a-dt').getBoundingClientRect().width < 60];
    out.rtButtons = el.querySelectorAll(".l13a-rt").length;

    // Retarget: no targets yet → a warning; with a target → the flag and a target row.
    const warned = [];
    const warn = ui.notifications.warn;
    ui.notifications.warn = t => warned.push(t);
    game.user.targets = new Set();
    el.querySelector(".l13a-rt").click();
    await settle(50);
    const orcUuid = game.messages.find(m => /Thump/.test(m.content))?.flags.archmage.targets[0];
    game.user.targets = new Set([{ document: fromUuidSync(orcUuid) }]);
    li(solo, "dark").querySelector(".l13a-rt").click();
    await settle(150);
    ui.notifications.warn = warn;
    el = li(solo, "dark");
    out.retarget = { warned: warned.length, flag: solo.flags.archmage.targets, rows: [...el.querySelectorAll(".l13a-t")].map(txt) };

    // Target names the system wrote: gone with brackets in them, after a rename, and through Retarget; the power's own
    // brackets stay, with its text known or (nothing left to compare) not.
    const known = window.fromUuidSync;
    window.fromUuidSync = u => (u === "Item.known" ? { system: { target: { value: "One enemy (not a mook)" } } } : known(u));
    const named = async (text, item, extra = {}) => {
      const m = mk(card("at-will", "Melee attack", `<div class="card-prop"><strong>Target:</strong> ${text}</div>
        <div class="card-prop"><strong>Attack:</strong> ${roll("d20+12")} vs. AC</div>`), { archmage: { actor: "Actor.harg", item, targets: [orcUuid] }, ...extra });
      await settle(80);
      return m;
    };
    const targetOf = m => txt(li(m, "dark").querySelector('[data-f="target"] .l13a-dd'));
    out.names = [];
    for (const [text, item] of [["One enemy (Goblin (1), Goblin (2))", "Item.gone"], ["One enemy (Renamed)", "Item.gone"],
      ["One enemy (not a mook) (Goblin (1))", "Item.known"], ["One enemy (not a mook) (Odd ) name)", "Item.known"], ["One enemy (not a mook)", "Item.known"]]) {
      out.names.push(targetOf(await named(text, item)));
    }
    const again = await named("One enemy (near) (Goblin (1))", "Item.gone");
    li(again, "dark").querySelector(".l13a-rt").click();
    await settle(150);
    out.names.push(targetOf(again), /Goblin/.test(again.content));
    window.fromUuidSync = known;
    return out;
  });
  await page.locator("#stage").screenshot({ path: path.join(__dirname, "test102-foundry.png") });
  console.log(JSON.stringify(r5, null, 1));

  console.log(JSON.stringify({ r2, r3, r4 }, null, 1));
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);

  assert.deepStrictEqual(r5.names, ["One enemy", "One enemy", "One enemy (not a mook)", "One enemy (not a mook)", "One enemy (not a mook)", "One enemy (near)", false]);

  // The damage step.
  assert.deepStrictEqual(r.held, [{ ed: 2, held: 1, rolled: false }, 1, true]);
  assert.ok(r.flatMissRolled, "a flat value ([[@lvl]]) stays an inline roll");
  // One title, Foundry's header and the system's card title hidden, the time in our header.
  assert.deepStrictEqual(r.oneTitle, [1, "Thump & Bash", "none", "none", true]);
  assert.deepStrictEqual(r.usage, ["1/battle", "2"]);
  assert.deepStrictEqual(r.labels, ["Target", "Attack", "Hit", "Even hit", "Miss", "Special"]);
  assert.strictEqual(r.targetText, "One enemy", "the system's appended target names are gone");
  assert.strictEqual(r.attackText, "d20 + 12 vs. AC");
  assert.strictEqual(r.hitText, "5d8 + 9 damage");
  assert.ok(/^14 .*Orc berserker 26 vs AC 20 ?Hit$/.test(r.row1), r.row1);
  assert.deepStrictEqual(r.lit, ["hitEven"]);
  assert.strictEqual(r.rollButton, "Roll damage");
  assert.strictEqual(r.applyBefore, 0);
  assert.ok(r.noSystemButton, "no Apply to targets button while the cards are on");
  assert.ok(r.clip.includes("special") && r.clip.includes("miss"), JSON.stringify(r.clip));
  assert.ok(!r.clip.includes("target") && !r.clip.includes("hit"));
  assert.deepStrictEqual(r.opened, [true, true]);
  assert.ok(r.closedAgain);
  // Roll damage fills the formula in the same message.
  assert.deepStrictEqual(r.afterRoll, ["5d8 + 9 32 damage", "5d8 + 9", true, 1, 0]);
  assert.deepStrictEqual(r.missButtons, { half: true, offered: "Apply 6", after: false, plain: false, always: true, fumble: false });
  assert.ok(r.litContrast.length >= 3 && r.litContrast.every(c => c >= 5), r.litContrast);
  assert.deepStrictEqual(r.control, ["Apply 32½×2Heal", "60 → 28", "Dazed · until the end of your next turn"]);
  // Apply, undo, the modes, an unticked effect.
  assert.strictEqual(r.applied[0], 28);
  assert.deepStrictEqual(r.applied[1], ["Dazed"]);
  assert.ok(/^−3228 left · staggered · dazed$/.test(r.applied[2]), r.applied[2]);
  assert.ok(r.applied[3]);
  assert.deepStrictEqual(r.undone, [60, 0, true, null]);
  assert.deepStrictEqual(r.modes, { half: [44, 1, "−16"], double: [-4, 1, "−64"], heal: [92, 0, "+32"] });
  assert.deepStrictEqual(r.unticked, [28, 0]);
  assert.deepStrictEqual(r.notAuthor, { ok: false, reason: "notAuthor" });
  assert.deepStrictEqual(r.twice, { ok: false, reason: "done" });
  // Three targets.
  assert.ok(r.ongoingKept, "the ongoing clause is the system's link; the 9d6 is held");
  assert.strictEqual(r.targets.length, 4);
  assert.ok(/^18 .*White dragon 30 vs PD 17 ?Crit$/.test(r.targets[0]), r.targets[0]);
  assert.ok(/Hidden lurker/.test(r.targets[3]), "the GM sees the hidden token");
  assert.deepStrictEqual(r.multi.segs, [["Apply 70", true], ["Apply 35", true], ["Apply 10", true], ["Apply 35", true]]);
  assert.strictEqual(r.multi.all, "Apply all");
  assert.ok(r.multi.fx[0].some(f => /10 ongoing poison · hard save ends, 16\+/.test(f)), JSON.stringify(r.multi.fx));
  assert.deepStrictEqual(r.multi.fx[2], [], "a miss gets no hit effects");
  assert.ok(r.multi.notes.some(n => /crit ×2/.test(n)) && r.multi.notes.some(n => /resists cold 12\+/.test(n)) === false);
  // Player view.
  assert.strictEqual(r.player.rows.length, 3, "the hidden token is left out");
  assert.ok(/Unknown creature/.test(r.player.rows[0]), r.player.rows[0]);
  assert.ok(!/White dragon|Hidden lurker/.test(r.player.text), "no hidden names anywhere");
  assert.strictEqual(r.player.gm, 0);
  assert.ok(!/vs PD ?\d|→/.test(r.player.rows.join(" ")), "no defenses or HP for players");
  assert.deepStrictEqual(r.player.segs, ["Apply", "Apply", "Apply"]);
  assert.strictEqual(r.player.undo, 0);
  assert.deepStrictEqual(r.allApplied.slice(0, 4), [-32, 37, 44, -5]);
  assert.deepStrictEqual(r.allApplied[5], [2]);
  assert.ok(r.playerApplied.every(t => !/left|−/.test(t)), JSON.stringify(r.playerApplied));
  // Screenshot steps: attack only, opened, damage rolled (control), applied.
  assert.ok(/Dazed · until the end of your next turnApply 32/.test(r.stepTexts[2]), r.stepTexts[2]);
  assert.ok(/−3228 left · staggered · dazed$/.test(r.stepTexts[3]), r.stepTexts[3]);
  assert.ok(/Unknown creature/.test(r2.p) && !/White dragon|Hidden lurker/.test(r2.p), "player columns: no hidden names");
  // The other cards.
  assert.deepStrictEqual(r3.save, ["Normal Save", "Save 11+", "15 161d20 + 1Saved"]);
  assert.deepStrictEqual(r3.death, ["Death Save", "", "Skull", true, 3, 1]);
  assert.deepStrictEqual(r3.recharge, ["Resist Energy", "Recharge 11+", "Recharged", true]);
  assert.deepStrictEqual(r3.icon, ["Archmage+ 63", "Lich King− 2"]);
  assert.strictEqual(r3.iconGold, 1);
  assert.deepStrictEqual(r3.recovery.slice(0, 2), ["Recovery", "4 of 9 left"]);
  assert.deepStrictEqual(r3.ongoing, ["Harg: end of turn", ["10 ongoing fire · save ends, 11+", "Weakened · hard save ends, 16+"]]);
  assert.deepStrictEqual(r3.hidden, ["none"]);
  // After the first Foundry test: with the sheet's CSS, Foundry's and the system's on the page.
  assert.deepStrictEqual(r5.halo, { ddDisplay: "block", pDisplay: "inline", sameLine: true, pMargin: "0px", featShown: "none", ed: 0, bg: "rgb(36, 24, 33)" },
    "the label runs into its text; the sheet's .l13a-dd and the system's #chat-log rules do not reach the card");
  assert.deepStrictEqual(r5.solo, { rows: ["17 29 vs AC"], natural: 0, scale: "none" });
  assert.deepStrictEqual(r5.freeLabel, [true, true, true], "a free-text label runs in and leaves the label column narrow");
  assert.strictEqual(r5.rtButtons, 1);
  assert.strictEqual(r5.retarget.warned, 1, "Retarget without targets warns");
  assert.deepStrictEqual(r5.retarget.flag, ["Scene.s.Token.orc"]);
  assert.ok(/^17 Orc berserker 29 vs AC 20 ?Hit/.test(r5.retarget.rows[0]), r5.retarget.rows[0]);
  // Off: the system's card (its title, apply.js's button), nothing of ours; the stored rolls stay. On again.
  assert.deepStrictEqual(r4.off, [false, true, true, 0, true]);
  assert.deepStrictEqual(r4.on, [true, false, 1]);

  // ======== 9. The audit's last batch (PLAN §33.24) ========
  const r9 = await page.evaluate(async () => {
    const { clearLogs, show, li, txt, settle, use, makeActor, thump, rollData, mkEffect } = window.__t102;
    const M = "lucd20-automations", out = {};
    const base = `/modules/${M}/scripts/systems/archmage/`;
    const C = await import(base + "cards.js");
    const A = await import(base + "apply.js");
    const { getFeature } = await import(`/modules/${M}/scripts/core/registry.js`);
    const set = async (k, v) => { await game.settings.set(M, k, v); await settle(120); };
    clearLogs();
    const as = (player, fn) => { game.user.isGM = !player; game.user.id = player ? "p1" : "u1"; try { return fn(); } finally { game.user.isGM = true; game.user.id = "u1"; } };
    const lit = m => [...li(m).querySelectorAll(".l13a-lit")].map(x => x.dataset.f);
    // Trigger rows: not for a no-trigger attack, an invisible miss, or (players) a hidden target's roll.
    const a = makeActor("n1", "Boar", "npc", { ac: 10, hp: 90 }), h = makeActor("n2", "Imp", "npc", { ac: 10, hidden: true });
    const attack = async (d20s, targets, sys = {}) => { window.__d20 = [...d20s]; const m = await use({ ...thump, system: { ...thump.system, attack: { value: d20s.map(() => "[[d20+12]]").join(", ") + " vs. AC" }, ...sys } }, rollData, targets); show(m); return m; };
    const m1 = await attack([14], [a]);
    out.lit = [lit(m1)];
    await m1.setFlag(M, "noTrigger", true);
    out.lit.push(lit(m1));
    const m2 = await attack([14], [a]);
    await m2.setFlag(M, "amInvisible", [{ target: a.token.uuid, roll: 12, missed: true }]);
    out.lit.push(lit(m2));
    const m3 = await attack([13, 14], [a, h]);
    out.lit.push(lit(m3));
    as(true, () => ui.chat.updateMessage(m3));
    out.lit.push(lit(m3));
    // Another player's hero is named whatever its token says.
    const pc = makeActor("n3", "Lia", "character", { display: 0 });
    out.names = as(true, () => [C.visibleName(pc.token, pc.actor), C.visibleName({ ...a.token, displayName: 0 }, a.actor)]);
    // Two people press "Roll damage": the first one's roll stays.
    game.modules.get = id => (id === "dice-so-nice" ? { active: true } : null);
    let ms = 60;
    game.dice3d = { showForRoll: () => new Promise(res => setTimeout(res, ms)) };
    const m4 = await attack([14], [a]);
    window.__dmg = [23, 5];
    const first = C.rollDamage(m4);
    await settle(20);
    ms = 200;
    await Promise.all([first, C.rollDamage(m4)]);
    game.modules.get = () => null;
    out.once = [A.resolveAttack(m4).results[0].damage, (m4.content.match(/lucd20-dmg-roll/g) ?? []).length];
    show(m4);
    // The HP preview follows the creature.
    out.preview = [txt(li(m4).querySelector(".l13a-hp"))];
    a.actor.system.attributes.hp.value = 50;
    Hooks.callAll("updateActor", a.actor, { system: { attributes: { hp: { value: 50 } } } });
    out.preview.push(txt(li(m4).querySelector(".l13a-hp")));
    // Switching Apply Attack Results off and on: the cards in the log lose and get their control.
    const seg = () => !!li(m4).querySelector(".l13a-seg");
    out.toggle = [seg()];
    await set("archmageApply_enabled", false);
    out.toggle.push(seg());
    await set("archmageApply_enabled", true);
    out.toggle.push(seg());
    // Applied with the summary card's button: no live control, no Retarget.
    await m4.setFlag(M, "archmageApplied", true);
    out.doneAll = [seg(), txt(li(m4).querySelector(".l13a-rs")), !!li(m4).querySelector(".l13a-rt")];
    // Only messages in the log are drawn again.
    const calls = [], real = ui.chat.updateMessage;
    ui.chat.updateMessage = m => { calls.push(m.id); real(m); };
    game.messages.push(Object.assign(Object.create(m4), { id: "old" }));
    const { redrawCards } = await import(base + "card.js");
    redrawCards();
    await settle(50);
    out.redraw = [calls.includes("old"), calls.includes(m4.id)];
    ui.chat.updateMessage = real;
    game.messages.pop();
    // One mook at half HP is not staggered; its mark says so.
    const mook = makeActor("n4", "Rat", "npc", { ac: 10, hp: 60, details: { role: { value: "mook" } } });
    const m5 = await attack([14], [mook]);
    window.__dmg = [23];
    await C.rollDamage(m5);
    await A.applyTargets(getFeature("archmageApply"), m5.id, "u1", [{ index: 0, effects: [] }]);
    out.mook = [txt(li(m5).querySelector(".l13a-rs"))];
    mook.actor.statuses = new Set(["staggered"]);
    ui.chat.updateMessage(m5);
    out.mook.push(txt(li(m5).querySelector(".l13a-rs")));
    // Drawn while the chat is hidden: the long text is measured when it is shown.
    const log = li(m1).parentElement;
    log.style.display = "none";
    const m6 = await attack([14], [a]);
    await settle(100);
    const clips = () => li(m6).querySelectorAll(".l13a-clip").length;
    out.clip = [clips()];
    log.style.display = "flex";
    await settle(150);
    out.clip.push(clips());
    // Retarget onto fewer targets than rolls says so.
    const said = [], info = ui.notifications.info;
    ui.notifications.info = t => said.push(t);
    const m7 = await attack([13, 14], [a, h]);
    game.user.targets = new Set([{ document: a.token }]);
    await C.retarget(m7);
    ui.notifications.info = info;
    out.fewer = said;
    void mkEffect;
    return out;
  });
  console.log(JSON.stringify(r9, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r9.lit, [["hitEven"], [], [], ["hitEven"], []], "trigger rows");
  assert.deepStrictEqual(r9.names, ["Lia", null]);
  assert.deepStrictEqual(r9.once, [32, 1], "rolled once");
  assert.deepStrictEqual(r9.preview, ["90 → 58", "50 → 18"]);
  assert.deepStrictEqual(r9.toggle, [true, false, true]);
  assert.deepStrictEqual(r9.doneAll, [false, "applied", false]);
  assert.deepStrictEqual(r9.redraw, [false, true]);
  assert.ok(!/staggered/i.test(r9.mook[0]) && /staggered/i.test(r9.mook[1]), r9.mook.join(" | "));
  assert.ok(r9.clip[0] === 0 && r9.clip[1] > 0, r9.clip.join());
  assert.ok(/2 attack rolls for 1 target/.test(r9.fewer[0]), r9.fewer[0]);
  await browser.close();
  console.log("PHASE 102 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
