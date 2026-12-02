import { MODULE_ID, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { broadcast, onBroadcast } from "../../core/socket.js";
import { watchDOM } from "../../core/dom-watch.js";
import { addChatControl } from "../../core/chat-controls.js";
import {
  ENTITY_TYPES, buildSessionHtml, escapeHtml, linkify, matchExisting, normalizeName, parseInput, stripTags, validateAll
} from "./data.js";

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
 *   keeps flag `chronicleSeen`. A newer stamp opens the session's journal for that user.
 */

const LEGACY = "session-chronicle";
const LATEST = "sessionChronicle_latest";
const SEEN = "chronicleSeen";
const t = (key, data) => localize(`LUCD20.SessionChronicle.${key}`, data);
const errorText = e => t(`Error.${e.key}`, e.data);
const state = { feature: null };

const flagOf = (doc, key) => doc?.flags?.[MODULE_ID]?.[key] ?? doc?.flags?.[LEGACY]?.[key];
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
  entry.sheet.render({ force: true });
  if (stamp) await game.user.setFlag(MODULE_ID, SEEN, stamp);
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
  return newest?.entry;
}

async function importSession(session) {
  const JournalEntryClass = CONFIG.JournalEntry.documentClass;
  const ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER };
  const root = await getFolder(state.feature.get("rootFolder") || t("DefaultFolder"));
  const reportsFolder = await getFolder(t("ReportsFolder"), root, "m");

  const links = [];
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
  }

  const recap = state.feature.get("autoLink") ? linkify(session.recap, links, new DOMParser()) : session.recap;
  const content = buildSessionHtml({ ...session, recap }, links, {
    learned: t("Learned"), looseEnds: t("LooseEnds"), table: t("AtTheTable"), appearing: t("Appearing"), brief: t("BriefLabel")
  });
  const name = t("SessionTitle", { number: session.number, title: session.title });

  let entry = findSessionEntry(session.number);
  if (!entry) {
    entry = await JournalEntryClass.create({
      name,
      folder: reportsFolder.id,
      sort: session.number * 1000,
      ownership,
      flags: { [MODULE_ID]: { session: session.number, brief: session.brief } }
    });
  } else {
    const update = {};
    if (entry.name !== name) update.name = name;
    if (entry.flags?.[MODULE_ID]?.session === undefined) update[`flags.${MODULE_ID}.session`] = session.number;
    if (entry.flags?.[MODULE_ID]?.brief !== session.brief) update[`flags.${MODULE_ID}.brief`] = session.brief;
    if (Object.keys(update).length) await entry.update(update);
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
  if (!game.user.isGM) return;
  const header = document.querySelector("#journal .directory-header .action-buttons, #journal .header-actions");
  if (!header || header.querySelector(".lucd20-chron-import")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lucd20-chron-import";
  button.innerHTML = `<i class="fa-solid fa-scroll"></i> ${t("ImportButton")}`;
  button.addEventListener("click", () => openImporter());
  header.append(button);
}

/** "/chronicle" opens the importer, "/chronicle show" sends the latest recap again. */
function onChatMessage(chatLog, message) {
  // V14's chat input sends HTML (e.g. "<p>/chronicle</p>"), so compare the plain text.
  const command = stripTags(String(message).replace(/&nbsp;| /g, " ")).toLowerCase();
  if (!/^\/chronicle\b/.test(command)) return true;
  if (!game.user.isGM) {
    ui.notifications.warn(t("GMOnly"));
    return false;
  }
  if (command === "/chronicle show") showLatestToAll();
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
    autoLink: { kind: "boolean", default: true },
    showToGM: { kind: "boolean", default: false }
  },

  init() {
    game.settings.register(MODULE_ID, LATEST, {
      scope: "world",
      config: false,
      type: Object,
      default: { uuid: null, number: 0, stamp: 0 }
    });
    onBroadcast("chronicleShow", ({ uuid, stamp } = {}) => {
      if (state.feature?.active) showRecap(uuid, stamp);
    });
  },

  enable(feature) {
    state.feature = feature;
    feature.on("chatMessage", onChatMessage);
    feature.onCleanup(watchDOM("session-chronicle-import", addJournalButton));
    feature.onCleanup(() => document.querySelectorAll(".lucd20-chron-import").forEach(el => el.remove()));
    feature.onCleanup(addChatControl({
      id: "sessionChronicle", icon: "fa-solid fa-scroll", tooltip: t("ImportButton"), order: 60,
      visible: () => game.user.isGM,
      onClick: () => openImporter()
    }));
    const module = game.modules.get(MODULE_ID);
    if (module?.api) {
      module.api.sessionChronicle = {
        openImporter,
        importFromText,
        showLatestToAll,
        showLatest: () => showLatestIfUnseen({ force: true })
      };
      feature.onCleanup(() => { delete module.api.sessionChronicle; });
    }
    showLatestIfUnseen();
  },

  disable() {
    state.feature = null;
  }
});

export const _test = { ENTITY_TYPES, findEntityEntry, findSessionEntry, importFromText, showLatestToAll, showLatestIfUnseen, openImporter, prepare };
