import { MODULE_ID, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { broadcast, onBroadcast } from "../../core/socket.js";
import { watchDOM } from "../../core/dom-watch.js";
import { addChatControl } from "../../core/chat-controls.js";
import {
  ENTITY_TYPES, buildSessionHtml, escapeHtml, linkify, matchExisting, normalizeName, parseInput, stripTags, validateAll
} from "./data.js";
import { LEADS, buildChronicle, flagOf, hasSessions, publishChronicle, sessionEntries, viewerLabels } from "./chronicle-data.js";
import { createChronicleView, createIntroCard } from "./viewer.js";

/**
 * Session Chronicle (unfinished; brought in from the owner's local `session-chronicle` module 1.0.0).
 *
 * Imports player-facing session reports (JSON from the owner's Player Project), shows the newest
 * recap once to each player when they join, and keeps a journal per character, NPC, place and
 * faction with a page per session. Everything imported is readable by all players: the preview
 * step is where the GM checks for secrets.
 *
 * - GM: "Import session" in the Journal sidebar's header, in the chat's Automations menu, or
 *   `/chronicle`; `/chronicle show` sends the latest recap again.
 * - Entities are matched by flag `key`, sessions by flag `session`, pages by their session flag, so
 *   re-importing replaces instead of duplicating. Journals made by the old local module (flags under
 *   `session-chronicle`) are found too.
 * - Show once: the world setting `sessionChronicle_latest` holds { uuid, number, stamp }; each user
 *   keeps flag `chronicleSeen`. A newer stamp plays the "Previously on…" card for that user; Continue
 *   opens the Session Chronicle window (viewer.js, PLAN §30.2–30.3) on that session.
 * - Each session journal keeps its report as data (flag `report`) for the window and the website;
 *   the GM's client saves the player-facing chronicle as Data/lucd20-chronicle/<world>.json (§30.4).
 */

const LATEST = "sessionChronicle_latest";
const SEEN = "chronicleSeen";
const t = (key, data) => localize(`LUCD20.SessionChronicle.${key}`, data);
const errorText = e => t(`Error.${e.key}`, e.data);
const state = { feature: null, app: null, view: null, intro: null, refresh: null, publish: null };
const getLatest = () => game.settings.get(MODULE_ID, LATEST) ?? {};

/* -------------------------------------------- */
/*  Showing the recap                           */
/* -------------------------------------------- */

function shouldShowToThisUser() {
  return !game.user.isGM || state.feature?.get("showToGM");
}

async function showRecap(uuid, stamp, { force = false } = {}) {
  if (!uuid || (!force && !shouldShowToThisUser())) return;
  const entry = await fromUuid(uuid);
  if (!entry?.testUserPermission(game.user, "OBSERVER")) return;
  if (stamp) await game.user.setFlag(MODULE_ID, SEEN, stamp);
  // Imported before 0.95.0 (no report data): the journal, as before.
  if (!flagOf(entry, "report")) return entry.sheet.render({ force: true });
  openIntro(flagOf(entry, "session"));
}

/* -------------------------------------------- */
/*  The "Previously on…" card and the window    */
/* -------------------------------------------- */

function openIntro(number) {
  const data = buildChronicle(state.feature);
  if (!data.sessions.length) return;
  state.intro?.close();
  state.intro = createIntroCard({
    data,
    session: number ?? data.sessions.at(-1).number,
    labels: viewerLabels(),
    onContinue: n => openChronicle({ view: "session", session: n }),
    onSkip: () => {}
  });
}

/**
 * The Session Chronicle window: an ordinary Foundry window (move, resize, minimise, sits among the
 * others, so the file picker and sheets open above it) holding the shared viewer.
 */
const { ApplicationV2 } = foundry.applications.api;

class ChronicleWindow extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "lucd20-chronicle",
    classes: ["lucd20-chronicle-app"],
    window: { title: "LUCD20.SessionChronicle.Viewer.Title", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 1380, height: 820 }
  };

  constructor(options = {}) {
    // Fit a smaller screen.
    const w = globalThis.innerWidth ?? 1600;
    const h = globalThis.innerHeight ?? 900;
    const width = Math.min(1380, Math.max(700, w - 120));
    const height = Math.min(820, Math.max(480, h - 100));
    super({ ...options, position: { width, height, left: Math.max(10, (w - width) / 2), top: Math.max(10, (h - height) / 2) } });
    this.start = options.start ?? {};
  }

  async _renderHTML() {
    return "";
  }

  _replaceHTML(result, content) {
    if (this.view) return;
    content.classList.add("lucd20-chronicle-content");
    this.view = createChronicleView({
      root: content,
      data: buildChronicle(state.feature),
      labels: viewerLabels(),
      isGM: game.user.isGM,
      start: this.start,
      onReplay: n => openIntro(n),
      onResolve: game.user.isGM ? resolveLead : null,
      onPortrait: game.user.isGM ? pickPortrait : null
    });
    state.view = this.view;
  }

  async _onClose(options) {
    await super._onClose?.(options);
    this.view?.destroy();
    if (state.view === this.view) state.view = null;
    this.view = null;
    if (state.app === this) state.app = null;
  }
}

function openChronicle(start = {}) {
  if (!hasSessions()) return ui.notifications.info(t("NothingYet"));
  if (state.app?.view) {
    state.view.update(buildChronicle(state.feature));
    if (start.view) state.view.show(start.view, start.session ?? start.person);
    state.app.render?.({ force: true });
    state.app.bringToFront?.();
    if (state.app.minimized) state.app.maximize?.();
    return state.app;
  }
  state.app = new ChronicleWindow({ start });
  state.app.render({ force: true });
  return state.app;
}

function closeChronicle() {
  return state.app?.close();
}

/** Redraw an open window (journals or resolved leads changed). */
function refreshChronicle() {
  if (!state.view) return;
  clearTimeout(state.refresh);
  state.refresh = setTimeout(() => state.view?.update(buildChronicle(state.feature)), 120);
}

/** GM: save the website's file a moment after the last change. */
function schedulePublish() {
  if (!game.user.isGM || !state.feature?.get("publish")) return;
  clearTimeout(state.publish);
  state.publish = setTimeout(() => publishChronicle(state.feature), 1500);
}

async function resolveLead(id, done) {
  if (!game.user.isGM) return;
  const map = { ...(game.settings.get(MODULE_ID, LEADS) ?? {}) };
  const newest = sessionEntries().at(-1);
  if (done) map[id] = newest ? flagOf(newest, "session") : true;
  else delete map[id];
  await game.settings.set(MODULE_ID, LEADS, map);
  refreshChronicle();
  schedulePublish();
}

function pickPortrait(key) {
  const entry = findEntityEntry(key);
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  if (!entry || !FP) return;
  new FP({
    type: "image",
    current: flagOf(entry, "img") ?? "",
    callback: async path => {
      await entry.setFlag(MODULE_ID, "img", path);
      refreshChronicle();
      schedulePublish();
    }
  }).render(true);
}

/** Opens the latest recap if this user hasn't seen it since it was last sent. */
async function showLatestIfUnseen({ force = false } = {}) {
  const latest = getLatest();
  if (!latest?.uuid) {
    if (force) ui.notifications.info(t("NothingYet"));
    return;
  }
  const seen = game.user.getFlag(MODULE_ID, SEEN) ?? 0;
  if (force || latest.stamp > seen) await showRecap(latest.uuid, latest.stamp, { force });
}

/** GM: send the latest recap again to everyone, online now or joining later. */
async function showLatestToAll() {
  if (!game.user.isGM) return;
  const latest = getLatest();
  if (!latest?.uuid) return ui.notifications.warn(t("NothingYet"));
  const stamp = Date.now();
  await game.settings.set(MODULE_ID, LATEST, { ...latest, stamp });
  broadcast("chronicleShow", { uuid: latest.uuid, stamp });
  if (shouldShowToThisUser()) showRecap(latest.uuid, stamp);
  ui.notifications.info(t("Sent"));
}

/* -------------------------------------------- */
/*  Importing                                   */
/* -------------------------------------------- */

/** The chronicle's entity journals, for matching names: [{ key, names, entry }]. */
function existingEntities() {
  return game.journal
    .filter(j => flagOf(j, "key"))
    .map(j => ({ key: flagOf(j, "key"), names: [j.name, ...(flagOf(j, "aliases") ?? [])], entry: j }))
    .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
}

/** Text → validated sessions, or the errors to show. Sessions without a number get the next ones. */
function prepare(text) {
  const rawList = parseInput(text);
  let next = Math.max(0, getLatest()?.number ?? 0, ...game.journal.map(j => (flagOf(j, "key") ? 0 : Number(flagOf(j, "session")) || 0))) + 1;
  for (const raw of rawList) {
    if (raw && typeof raw === "object" && (raw.session === null || raw.session === undefined) && raw.warnings) raw.session = next++;
  }
  return validateAll(rawList);
}

async function openImporter(initialText = "", errors = []) {
  if (!game.user.isGM) return ui.notifications.warn(t("GMOnly"));
  const { DialogV2 } = foundry.applications.api;

  const checks = errors.filter(e => e.key === "Check");
  const others = errors.filter(e => e.key !== "Check");
  const errorHtml = [
    others.length ? `<div class="lucd20-chron-errors"><p>${t("FixErrors")}</p><ul>${others.slice(0, 10)
      .map(e => `<li>${escapeHtml(errorText(e))}</li>`).join("")}</ul></div>` : "",
    checks.length ? `<div class="lucd20-chron-errors checks"><p>${t("ResolveChecks", { n: checks.length })}</p><ul>${checks
      .map(e => `<li>${escapeHtml(e.data.text)}</li>`).join("")}</ul></div>` : ""
  ].join("");
  const content = `${errorHtml}
    <p class="lucd20-chron-hint">${t("PasteHint")}</p>
    <label class="lucd20-chron-files"><i class="fa-solid fa-file-lines"></i> ${t("ChooseFiles")}
      <input type="file" name="files" accept=".md,.markdown,.txt,.json" multiple></label>
    <textarea name="json" class="lucd20-chron-input" rows="16" spellcheck="false">${escapeHtml(initialText)}</textarea>`;

  const text = await DialogV2.prompt({
    window: { title: t("ImportTitle") },
    position: { width: 680 },
    content,
    ok: {
      label: t("Preview"),
      icon: "fa-solid fa-eye",
      callback: (event, button) => button.form.elements.json.value
    },
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      const input = root?.querySelector("input[name=files]");
      input?.addEventListener("change", async () => {
        const parts = await Promise.all([...input.files].map(async f => `<!-- file: ${f.name} -->\n${await f.text()}`));
        root.querySelector("textarea[name=json]").value = parts.join("\n\n");
      });
    },
    rejectClose: false
  });
  if (text === null || text === undefined) return;

  let result;
  try {
    result = prepare(text);
  } catch (err) {
    return openImporter(text, [err.key ? err : { key: "Raw", data: { message: err.message } }]);
  }
  if (result.errors.length) return openImporter(text, result.errors);

  const choice = await previewImport(result.sessions);
  if (!choice) return;
  await importSessions(result.sessions, choice);
}

/** The preview's choice for one entity: "new", "skip" or an existing journal's key. */
function defaultChoice(entity, existing) {
  const match = matchExisting(entity, existing);
  return match ? { value: existing[match.index].key, similar: match.how === "similar" } : { value: "new", similar: false };
}

/**
 * Shows everything that will become visible to players, before anything is written. The GM can
 * change each session's number and title, and say which existing journal a name belongs to.
 * Returns { show, edits: [{ number, title, choices: [...] }] } or null.
 */
async function previewImport(sessions, { values = null, problem = null } = {}) {
  const { DialogV2 } = foundry.applications.api;
  const latest = getLatest();
  const existing = existingEntities();

  const sections = sessions.map((s, i) => {
    const v = values?.[i];
    const warnings = [...(problem?.[i] ?? []), ...s.warnings.map(w => t(`Notice.${w.key}`, w.data))];
    const entities = s.entities.map((e, j) => {
      const def = defaultChoice(e, existing);
      const chosen = v?.choices?.[j] ?? def.value;
      const options = [
        `<option value="new" ${chosen === "new" ? "selected" : ""}>${t("NewJournal")}</option>`,
        ...existing.map(x => `<option value="${escapeHtml(x.key)}" ${chosen === x.key ? "selected" : ""}>${t("SameAs", { name: escapeHtml(x.entry.name) })}${def.similar && def.value === x.key ? ` ${t("Similar")}` : ""}</option>`),
        `<option value="skip" ${chosen === "skip" ? "selected" : ""}>${t("Skip")}</option>`
      ].join("");
      const note = e.note ? `<div class="lucd20-chron-note">${escapeHtml(stripTags(e.note))}</div>` : "";
      return `<li><strong>${escapeHtml(e.name)}</strong>
        <select name="ent-${i}-${j}" class="${def.similar ? "similar" : ""}">${options}</select>${note}</li>`;
    }).join("");
    const replaces = findSessionEntry(v?.number ?? s.number) ? `<span class="lucd20-chron-tag">${t("Replaces")}</span>` : "";
    const table = s.tableNotes.length ? `<p class="lucd20-chron-tag">${t("TableCount", { n: s.tableNotes.length })}</p>` : "";
    return `<section class="lucd20-chron-session">
      <div class="lucd20-chron-head">
        <label>${t("Number")} <input type="number" name="num-${i}" min="1" step="1" value="${v?.number ?? s.number}"></label>
        <label class="title">${t("TitleLabel")} <input type="text" name="title-${i}" value="${escapeHtml(v?.title ?? s.title)}"></label>
        ${replaces}
      </div>
      <label class="lucd20-chron-brief-edit">${t("BriefLabel")}
        <textarea name="brief-${i}" rows="2" placeholder="${escapeHtml(t("BriefMissing"))}">${escapeHtml(v?.brief ?? s.brief)}</textarea></label>
      ${s.source ? `<p class="lucd20-chron-tag">${escapeHtml(s.source)}</p>` : ""}
      ${warnings.length ? `<ul class="lucd20-chron-warn">${warnings.map(w => `<li>${escapeHtml(w)}</li>`).join("")}</ul>` : ""}
      <p>${escapeHtml(stripTags(s.recap))}</p>
      ${table}
      ${entities ? `<ul class="lucd20-chron-entities">${entities}</ul>` : ""}
    </section>`;
  }).join("");

  const newest = Math.max(...sessions.map((s, i) => values?.[i]?.number ?? s.number));
  const showByDefault = !latest?.number || newest >= latest.number;
  const content = `<div class="lucd20-chron-preview">
      <p class="lucd20-chron-warning">${t("Warning")}</p>
      ${sections}
    </div>
    <label class="lucd20-chron-check"><input type="checkbox" name="show" ${(values?.show ?? showByDefault) ? "checked" : ""}>
      ${t("ShowToPlayers")}</label>`;

  const choice = await DialogV2.wait({
    window: { title: t("PreviewTitle") },
    position: { width: 760 },
    content,
    buttons: [{
      action: "import",
      label: t("Import"),
      icon: "fa-solid fa-file-import",
      default: true,
      callback: (event, button) => {
        const f = button.form.elements;
        const edits = sessions.map((s, i) => ({
          number: Number(f[`num-${i}`]?.value),
          title: String(f[`title-${i}`]?.value ?? "").trim(),
          brief: String(f[`brief-${i}`]?.value ?? "").trim(),
          choices: s.entities.map((e, j) => f[`ent-${i}-${j}`]?.value ?? "new")
        }));
        edits.show = f.show.checked;
        return edits;
      }
    }, {
      action: "cancel",
      label: t("Cancel")
    }],
    rejectClose: false
  });
  if (!Array.isArray(choice)) return null;

  // Check the edits: whole numbers, no session twice, a title each.
  const problems = sessions.map(() => []);
  const seen = new Map();
  choice.forEach((edit, i) => {
    if (!Number.isInteger(edit.number) || edit.number < 1) problems[i].push(t("Error.Number", { n: i + 1 }));
    else if (seen.has(edit.number)) problems[i].push(t("Error.SessionDuplicate", { number: edit.number }));
    else seen.set(edit.number, i);
    if (!edit.title) problems[i].push(t("Error.Title", { n: i + 1 }));
  });
  if (problems.some(p => p.length)) return previewImport(sessions, { values: choice, problem: problems });
  return { show: choice.show, edits: choice };
}

/** Applies the preview's edits: numbers, titles, and which journal each name goes to. */
function applyEdits(sessions, edits) {
  sessions.forEach((s, i) => {
    const edit = edits?.[i];
    if (!edit) return;
    s.number = edit.number;
    s.title = edit.title;
    s.brief = edit.brief ?? s.brief;
    s.entities = s.entities.flatMap((e, j) => {
      const c = edit.choices[j];
      if (c === "skip") return [];
      if (c && c !== "new" && c !== e.key) return [{ ...e, key: c, merged: true }];
      if (c === "new" && findEntityEntry(e.key)) return [{ ...e, key: uniqueKey(e.key) }];
      return [e];
    });
  });
  sessions.sort((a, b) => a.number - b.number);
}

function uniqueKey(key) {
  let n = 2;
  while (findEntityEntry(`${key}-${n}`)) n++;
  return `${key}-${n}`;
}

/** Macro-friendly import without the dialogs (names go to journals with the same key or name). */
async function importFromText(text, { show = true } = {}) {
  const result = prepare(text);
  if (result.errors.length) throw new Error(result.errors.map(errorText).join("\n"));
  const existing = existingEntities();
  for (const s of result.sessions) {
    s.entities = s.entities.map(e => {
      const def = defaultChoice(e, existing);
      return def.value !== "new" && !def.similar && def.value !== e.key ? { ...e, key: def.value, merged: true } : e;
    });
  }
  return importSessions(result.sessions, { show });
}

async function importSessions(sessions, { show = true, edits = null } = {}) {
  if (edits) applyEdits(sessions, edits);
  ui.notifications.info(t("Importing", { n: sessions.length }));
  let newest;
  for (const session of sessions) newest = { session, entry: await importSession(session) };

  if (show && newest) {
    const stamp = Date.now();
    await game.settings.set(MODULE_ID, LATEST, { uuid: newest.entry.uuid, number: newest.session.number, stamp });
    broadcast("chronicleShow", { uuid: newest.entry.uuid, stamp });
    if (shouldShowToThisUser()) showRecap(newest.entry.uuid, stamp);
  }
  ui.notifications.info(t("Imported", { list: sessions.map(s => s.number).join(", ") }));
  refreshChronicle();
  if (game.user.isGM && state.feature?.get("publish")) await publishChronicle(state.feature);
  return newest?.entry;
}

async function importSession(session) {
  const JournalEntryClass = CONFIG.JournalEntry.documentClass;
  const ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER };
  const root = await getFolder(state.feature.get("rootFolder") || t("DefaultFolder"));
  const reportsFolder = await getFolder(t("ReportsFolder"), root, "m");

  const links = [];
  const report = { people: [], notes: {}, names: {} };
  for (const entity of session.entities) {
    let entry = findEntityEntry(entity.key);
    if (!entry) {
      const folder = await getFolder(t(`Folder.${entity.type}`), root);
      entry = await JournalEntryClass.create({
        name: entity.name,
        folder: folder.id,
        ownership,
        flags: { [MODULE_ID]: { key: entity.key, type: entity.type, aliases: entity.aliases ?? [] } }
      });
    } else {
      const update = {};
      const aliases = new Set(flagOf(entry, "aliases") ?? []);
      const before = aliases.size;
      if (entity.merged) {
        // Another spelling of a known name: keep the journal's name, remember this one.
        if (normalizeName(entity.name) !== normalizeName(entry.name)) aliases.add(entity.name);
      } else if (entry.name !== entity.name) {
        update.name = entity.name;
      }
      for (const a of entity.aliases ?? []) if (a !== entry.name) aliases.add(a);
      if (!entry.flags?.[MODULE_ID]?.key) update[`flags.${MODULE_ID}.key`] = entity.key;
      if (!entry.flags?.[MODULE_ID]?.type) update[`flags.${MODULE_ID}.type`] = flagOf(entry, "type") ?? entity.type;
      if (aliases.size !== before || !entry.flags?.[MODULE_ID]?.aliases) update[`flags.${MODULE_ID}.aliases`] = [...aliases];
      if (Object.keys(update).length) await entry.update(update);
    }
    if (entity.note) {
      await upsertPage(entry, {
        name: t("SessionPage", { number: session.number }),
        content: entity.note,
        session: session.number,
        sort: session.number * 1000
      });
    }
    const aliases = [entity.name, ...(entity.aliases ?? []), ...(flagOf(entry, "aliases") ?? [])].filter(a => a !== entry.name);
    if (!links.some(l => l.uuid === entry.uuid)) links.push({ name: entry.name, aliases: [...new Set(aliases)], uuid: entry.uuid });
    const key = flagOf(entry, "key");
    if (!report.people.includes(key)) report.people.push(key);
    if (entity.note) report.notes[key] = entity.note;
    const names = [entity.name, ...(entity.aliases ?? [])].filter(n => n !== entry.name);
    if (names.length) report.names[key] = [...new Set([...(report.names[key] ?? []), ...names])];
  }

  const recap = state.feature.get("autoLink") ? linkify(session.recap, links, new DOMParser()) : session.recap;
  const content = buildSessionHtml({ ...session, recap }, links, {
    learned: t("Learned"), looseEnds: t("LooseEnds"), table: t("AtTheTable"), appearing: t("Appearing"), brief: t("BriefLabel")
  });
  const name = t("SessionTitle", { number: session.number, title: session.title });

  let entry = findSessionEntry(session.number);
  Object.assign(report, {
    number: session.number, title: session.title, subtitle: session.subtitle ?? "", brief: session.brief ?? "",
    recap: session.recap, learned: session.learned, looseEnds: session.looseEnds, tableNotes: session.tableNotes ?? [],
    date: flagOf(entry, "report")?.date ?? new Date().toISOString()
  });
  if (!entry) {
    entry = await JournalEntryClass.create({
      name,
      folder: reportsFolder.id,
      sort: session.number * 1000,
      ownership,
      flags: { [MODULE_ID]: { session: session.number, brief: session.brief, report } }
    });
  } else {
    const update = {};
    if (entry.name !== name) update.name = name;
    if (entry.flags?.[MODULE_ID]?.session === undefined) update[`flags.${MODULE_ID}.session`] = session.number;
    if (entry.flags?.[MODULE_ID]?.brief !== session.brief) update[`flags.${MODULE_ID}.brief`] = session.brief;
    if (Object.keys(update).length) await entry.update(update);
    // Replace the stored report whole (an update would merge old notes into the new one).
    if (entry.flags?.[MODULE_ID]?.report) await entry.update({ [`flags.${MODULE_ID}.-=report`]: null });
    await entry.update({ [`flags.${MODULE_ID}.report`]: report });
  }
  await upsertPage(entry, { name: session.title, content, session: session.number, sort: 0 });
  return entry;
}

/* -------------------------------------------- */
/*  Document helpers                            */
/* -------------------------------------------- */

function findEntityEntry(key) {
  return game.journal.find(j => flagOf(j, "key") === key);
}

function findSessionEntry(number) {
  return game.journal.find(j => flagOf(j, "session") === number && !flagOf(j, "key"));
}

async function getFolder(name, parent = null, sorting = "a") {
  const parentId = parent?.id ?? null;
  const existing = game.folders.find(f =>
    f.type === "JournalEntry" && f.name === name && (f.folder?.id ?? null) === parentId);
  if (existing) return existing;
  return CONFIG.Folder.documentClass.create({ name, type: "JournalEntry", folder: parentId, sorting });
}

/** One page per session: re-importing the same session replaces its page. */
async function upsertPage(entry, { name, content, session, sort }) {
  const page = entry.pages.find(p => flagOf(p, "session") === session);
  if (page) return page.update({ name, "text.content": content, [`flags.${MODULE_ID}.session`]: session });
  const [created] = await entry.createEmbeddedDocuments("JournalEntryPage", [{
    name,
    type: "text",
    sort,
    text: { content, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
    flags: { [MODULE_ID]: { session } }
  }]);
  return created;
}

/* -------------------------------------------- */
/*  UI entry points                             */
/* -------------------------------------------- */

function addJournalButton() {
  const header = document.querySelector("#journal .directory-header .action-buttons, #journal .header-actions");
  if (!header) return;
  const sessions = hasSessions();
  const open = header.querySelector(".lucd20-chron-open");
  if (sessions && !open) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lucd20-chron-open";
    button.innerHTML = `<i class="fa-solid fa-book-open"></i> ${t("OpenButton")}`;
    button.addEventListener("click", () => openChronicle());
    header.prepend(button);
  } else if (!sessions && open) open.remove();
  if (!game.user.isGM || header.querySelector(".lucd20-chron-import")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lucd20-chron-import";
  button.innerHTML = `<i class="fa-solid fa-scroll"></i> ${t("ImportButton")}`;
  button.addEventListener("click", () => openImporter());
  header.append(button);
}

/**
 * "/chronicle": the GM's importer (players: the window); "/chronicle open": the window;
 * "/chronicle show": the latest recap to everyone again (GM); "/chronicle publish": save the website file (GM).
 */
function onChatMessage(chatLog, message) {
  // V14's chat input sends HTML (e.g. "<p>/chronicle</p>"), so compare the plain text.
  const command = stripTags(String(message).replace(/&nbsp;|\u00a0/g, " ")).toLowerCase();
  if (!/^\/chronicle\b/.test(command)) return true;
  const arg = command.replace(/^\/chronicle\s*/, "");
  if (arg === "open" || !game.user.isGM) {
    if (arg && arg !== "open") ui.notifications.warn(t("GMOnly"));
    else openChronicle();
    return false;
  }
  if (arg === "show") showLatestToAll();
  else if (arg === "publish") publishChronicle(state.feature, { notify: true });
  else openImporter();
  return false;
}

defineFeature({
  id: "sessionChronicle",
  category: "chat",
  gmOnly: true,
  unfinished: true,
  defaultEnabled: false,
  settings: {
    rootFolder: { kind: "string", default: "Session Chronicle" },
    campaignName: { kind: "string", default: "" },
    autoLink: { kind: "boolean", default: true },
    showToGM: { kind: "boolean", default: false },
    publish: { kind: "boolean", default: true }
  },

  init() {
    game.settings.register(MODULE_ID, LATEST, {
      scope: "world",
      config: false,
      type: Object,
      default: { uuid: null, number: 0, stamp: 0 }
    });
    game.settings.register(MODULE_ID, LEADS, { scope: "world", config: false, type: Object, default: {} });
    onBroadcast("chronicleShow", ({ uuid, stamp } = {}) => {
      if (state.feature?.active) showRecap(uuid, stamp);
    });
  },

  enable(feature) {
    state.feature = feature;
    feature.on("chatMessage", onChatMessage);
    feature.onCleanup(watchDOM("session-chronicle-import", addJournalButton));
    feature.onCleanup(() => document.querySelectorAll(".lucd20-chron-import, .lucd20-chron-open").forEach(el => el.remove()));
    feature.onCleanup(addChatControl({
      id: "sessionChronicle", icon: "fa-solid fa-book-open", tooltip: t("OpenButton"), order: 59,
      visible: () => hasSessions(),
      onClick: () => openChronicle()
    }));
    feature.onCleanup(addChatControl({
      id: "sessionChronicleImport", icon: "fa-solid fa-scroll", tooltip: t("ImportButton"), order: 60,
      visible: () => game.user.isGM,
      onClick: () => openImporter()
    }));
    for (const hook of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry", "updateJournalEntryPage"]) feature.on(hook, refreshChronicle);
    feature.on("updateSetting", setting => { if (setting?.key === `${MODULE_ID}.${LEADS}`) refreshChronicle(); });
    feature.onCleanup(() => {
      closeChronicle();
      state.intro?.close();
      clearTimeout(state.publish);
    });
    const module = game.modules.get(MODULE_ID);
    if (module?.api) {
      module.api.sessionChronicle = {
        openImporter,
        importFromText,
        showLatestToAll,
        showLatest: () => showLatestIfUnseen({ force: true }),
        open: start => openChronicle(start),
        playIntro: number => openIntro(number),
        publish: () => publishChronicle(state.feature, { notify: true }),
        data: () => buildChronicle(state.feature)
      };
      feature.onCleanup(() => { delete module.api.sessionChronicle; });
    }
    showLatestIfUnseen();
  },

  disable() {
    state.feature = null;
  },

  renderPanel() {
    const b = (action, icon, label) => `<button type="button" data-action="featureAction" data-feature="sessionChronicle" data-feature-action="${action}">
      <i class="${icon}"></i> ${t(label)}</button>`;
    return `<div class="lucd20-chron-panel">${b("open", "fa-solid fa-book-open", "OpenButton")}${b("import", "fa-solid fa-scroll", "ImportButton")}
      ${b("publish", "fa-solid fa-cloud-arrow-up", "PublishButton")}<span class="hint">${t("PanelHint")}</span></div>`;
  },

  hubActions: {
    open: feature => { if (feature.active) openChronicle(); else ui.notifications.info(t("TurnOnFirst")); },
    import: feature => { if (feature.active) openImporter(); else ui.notifications.info(t("TurnOnFirst")); },
    publish: feature => { if (feature.active) publishChronicle(feature, { notify: true }); else ui.notifications.info(t("TurnOnFirst")); }
  }
});

export const _test = {
  ENTITY_TYPES, findEntityEntry, findSessionEntry, importFromText, showLatestToAll, showLatestIfUnseen, openImporter, prepare,
  openChronicle, closeChronicle, openIntro, resolveLead, state
};
