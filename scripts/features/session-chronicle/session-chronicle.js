import { MODULE_ID, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { broadcast, onBroadcast } from "../../core/socket.js";
import { watchDOM } from "../../core/dom-watch.js";
import { addChatControl } from "../../core/chat-controls.js";
import { ENTITY_TYPES, buildSessionHtml, escapeHtml, linkify, parseInput, stripTags, validateAll } from "./data.js";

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

async function openImporter(initialText = "", errors = []) {
  if (!game.user.isGM) return ui.notifications.warn(t("GMOnly"));
  const { DialogV2 } = foundry.applications.api;

  const errorHtml = errors.length
    ? `<div class="lucd20-chron-errors"><p>${t("FixErrors")}</p><ul>${errors.slice(0, 8)
      .map(e => `<li>${escapeHtml(e)}</li>`).join("")}</ul></div>`
    : "";
  const content = `${errorHtml}
    <p class="lucd20-chron-hint">${t("PasteHint")}</p>
    <textarea name="json" class="lucd20-chron-input" rows="16" spellcheck="false">${escapeHtml(initialText)}</textarea>`;

  const text = await DialogV2.prompt({
    window: { title: t("ImportTitle") },
    position: { width: 640 },
    content,
    ok: {
      label: t("Preview"),
      icon: "fa-solid fa-eye",
      callback: (event, button) => button.form.elements.json.value
    },
    rejectClose: false
  });
  if (text === null || text === undefined) return;

  let sessions;
  try {
    const result = validateAll(parseInput(text));
    if (result.errors.length) return openImporter(text, result.errors.map(errorText));
    sessions = result.sessions;
  } catch (err) {
    return openImporter(text, [err.key ? errorText(err) : err.message]);
  }

  const choice = await previewImport(sessions);
  if (!choice || typeof choice !== "object") return;
  await importSessions(sessions, choice);
}

/** Shows everything that will become visible to players, before anything is written. */
async function previewImport(sessions) {
  const { DialogV2 } = foundry.applications.api;
  const latest = getLatest();
  const newest = sessions.at(-1).number;
  const showByDefault = !latest?.number || newest >= latest.number;

  const sections = sessions.map(s => {
    const entities = s.entities.map(e => {
      const status = findEntityEntry(e.key) ? t("Updated") : t("New");
      const note = e.note ? `<div class="lucd20-chron-note">${escapeHtml(stripTags(e.note))}</div>` : "";
      return `<li><strong>${escapeHtml(e.name)}</strong> <span class="lucd20-chron-tag">${t(`Folder.${e.type}`)}, ${status}</span>${note}</li>`;
    }).join("");
    const replaces = findSessionEntry(s.number) ? ` ${t("Replaces")}` : "";
    return `<section class="lucd20-chron-session">
      <h3>${t("SessionTitle", { number: s.number, title: escapeHtml(s.title) })}${replaces}</h3>
      <p>${escapeHtml(stripTags(s.recap))}</p>
      ${entities ? `<ul class="lucd20-chron-entities">${entities}</ul>` : ""}
    </section>`;
  }).join("");

  const content = `<div class="lucd20-chron-preview">
      <p class="lucd20-chron-warning">${t("Warning")}</p>
      ${sections}
    </div>
    <label class="lucd20-chron-check"><input type="checkbox" name="show" ${showByDefault ? "checked" : ""}>
      ${t("ShowToPlayers", { number: newest })}</label>`;

  return DialogV2.wait({
    window: { title: t("PreviewTitle") },
    position: { width: 720 },
    content,
    buttons: [{
      action: "import",
      label: t("Import"),
      icon: "fa-solid fa-file-import",
      default: true,
      callback: (event, button) => ({ show: button.form.elements.show.checked })
    }, {
      action: "cancel",
      label: t("Cancel")
    }],
    rejectClose: false
  });
}

/** Macro-friendly import without the dialogs. */
async function importFromText(text, { show = true } = {}) {
  const result = validateAll(parseInput(text));
  if (result.errors.length) throw new Error(result.errors.map(errorText).join("\n"));
  return importSessions(result.sessions, { show });
}

async function importSessions(sessions, { show = true } = {}) {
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
        flags: { [MODULE_ID]: { key: entity.key, type: entity.type } }
      });
    } else {
      const update = {};
      if (entry.name !== entity.name) update.name = entity.name;
      if (!entry.flags?.[MODULE_ID]?.key) update[`flags.${MODULE_ID}`] = { key: entity.key, type: entity.type };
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
    links.push({ name: entity.name, aliases: entity.aliases, uuid: entry.uuid });
  }

  const recap = state.feature.get("autoLink") ? linkify(session.recap, links, new DOMParser()) : session.recap;
  const content = buildSessionHtml({ ...session, recap }, links, {
    learned: t("Learned"), looseEnds: t("LooseEnds"), appearing: t("Appearing")
  });
  const name = t("SessionTitle", { number: session.number, title: session.title });

  let entry = findSessionEntry(session.number);
  if (!entry) {
    entry = await JournalEntryClass.create({
      name,
      folder: reportsFolder.id,
      sort: session.number * 1000,
      ownership,
      flags: { [MODULE_ID]: { session: session.number } }
    });
  } else {
    const update = {};
    if (entry.name !== name) update.name = name;
    if (entry.flags?.[MODULE_ID]?.session === undefined) update[`flags.${MODULE_ID}.session`] = session.number;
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

export const _test = { ENTITY_TYPES, findEntityEntry, findSessionEntry, importFromText, showLatestToAll, showLatestIfUnseen };
