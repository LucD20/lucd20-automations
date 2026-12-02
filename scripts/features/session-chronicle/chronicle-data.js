import { MODULE_ID, localize } from "../../core/constants.js";
import { escapeHtml, linkify } from "./data.js";

/**
 * The chronicle's data for the viewer (viewer.js) and the website (PLAN §30.4), built from the
 * session journals' `report` flag (stored at import) and the NPC journals.
 *
 * Only player-facing data: what the import already showed to every player, plus portraits that
 * every player may already see (an image set on the NPC's journal, or the image of an actor with
 * the same name whose default ownership is at least Limited). The GM sees exactly what players see.
 */

export const LEGACY = "session-chronicle";
export const LEADS = "sessionChronicle_leads";
export const FOLDER = "lucd20-chronicle";

export const flagOf = (doc, key) => doc?.flags?.[MODULE_ID]?.[key] ?? doc?.flags?.[LEGACY]?.[key];

/** Session journals with a stored report, oldest first. */
export function sessionEntries() {
  return game.journal
    .filter(j => !flagOf(j, "key") && Number.isInteger(flagOf(j, "session")) && flagOf(j, "report"))
    .sort((a, b) => flagOf(a, "session") - flagOf(b, "session"));
}

export function hasSessions() {
  return game.journal?.some?.(j => !flagOf(j, "key") && flagOf(j, "report")) ?? false;
}

/** A short stable id for a lead: session number + a hash of its text. */
export function leadId(number, html) {
  const text = String(html).replace(/<[^>]*>/g, "").trim().toLowerCase();
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return `${number}-${h.toString(36)}`;
}

/** An image every player may already see for this NPC, or null. */
export function portraitFor(entry) {
  const own = flagOf(entry, "img");
  if (own) return own;
  const limited = CONST.DOCUMENT_OWNERSHIP_LEVELS?.LIMITED ?? 1;
  const names = new Set([entry.name, ...(flagOf(entry, "aliases") ?? [])].map(n => String(n).toLowerCase()));
  const actor = game.actors?.find?.(a => names.has(String(a.name).toLowerCase()) && (a.ownership?.default ?? 0) >= limited);
  const img = actor?.img;
  if (!img || /mystery-man|icons\/svg\//.test(img)) return null;
  return img;
}

export function campaignName(feature) {
  return feature?.get?.("campaignName")?.trim() || game.world?.title || localize("LUCD20.SessionChronicle.DefaultFolder");
}

/** The viewer's data. */
export function buildChronicle(feature) {
  const resolved = game.settings.get(MODULE_ID, LEADS) ?? {};
  const entities = new Map(game.journal.filter(j => flagOf(j, "key")).map(j => [flagOf(j, "key"), j]));
  const people = {};
  const sessions = sessionEntries().map(entry => {
    const r = flagOf(entry, "report");
    const keys = (r.people ?? []).filter(k => entities.has(k));
    for (const k of keys) {
      if (people[k]) continue;
      const j = entities.get(k);
      people[k] = { name: j.name, aliases: (flagOf(j, "aliases") ?? []).filter(a => a !== j.name), img: portraitFor(j) };
    }
    const links = keys.map(k => ({ key: k, name: people[k].name, aliases: [...people[k].aliases, ...(r.names?.[k] ?? [])] }));
    const recap = links.length && typeof DOMParser !== "undefined"
      ? linkify(r.recap ?? "", links, new DOMParser(), (l, text) => `<a class="lcv-npc" data-person="${escapeHtml(l.key)}">${escapeHtml(text)}</a>`)
      : r.recap ?? "";
    return {
      number: r.number,
      title: r.title,
      subtitle: r.subtitle ?? "",
      date: r.date ?? null,
      brief: r.brief ?? "",
      recap,
      learned: r.learned ?? [],
      leads: (r.looseEnds ?? []).map(html => {
        const id = leadId(r.number, html);
        return { id, html, resolvedIn: resolved[id] ?? null };
      }),
      table: r.tableNotes ?? [],
      people: keys,
      notes: Object.fromEntries(keys.filter(k => r.notes?.[k]).map(k => [k, r.notes[k]]))
    };
  });
  return { version: 1, campaign: campaignName(feature), world: game.world?.id ?? null, generated: new Date().toISOString(), sessions, people };
}

/** GM: save the chronicle as Data/lucd20-chronicle/<world id>.json for the website. */
export async function publishChronicle(feature, { notify = false } = {}) {
  if (!game.user?.isGM) return false;
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  if (!FP?.upload) return false;
  const data = buildChronicle(feature);
  const file = new File([JSON.stringify(data)], `${game.world.id}.json`, { type: "application/json" });
  try {
    await FP.createDirectory("data", FOLDER).catch(() => {});
    await FP.upload("data", FOLDER, file, {}, { notify: false });
    if (notify) ui.notifications.info(localize("LUCD20.SessionChronicle.Published", { path: `${FOLDER}/${game.world.id}.json` }));
    return true;
  } catch (err) {
    console.error(`${MODULE_ID} | Session Chronicle: saving the website file failed.`, err);
    if (notify) ui.notifications.error(localize("LUCD20.SessionChronicle.PublishFailed"));
    return false;
  }
}

/** The viewer's labels (LUCD20.SessionChronicle.Viewer.*). */
export const VIEWER_KEYS = ["Title", "Search", "Sessions", "People", "Leads", "Learned", "Timeline", "NewestFirst", "New",
  "SessionN", "SessionTitle", "OfN", "Prev", "Next", "ReplayIntro", "Close", "PeopleH", "LearnedH", "LeadsH", "TableTalk",
  "AtTheTable", "PeopleCount", "All", "SeenRecently", "SeenIn", "LastSeen", "AlsoKnown", "SessionBySession", "OpenN",
  "Open", "Resolved", "ResolvedIn", "FromSession", "ResolvedBox", "GM", "LearnedCount", "Results", "Matches", "Everything",
  "NoResults", "NothingYet", "PreviouslyOn", "Continue", "Skip", "KeyContinue", "KeySkip", "SetPortrait"];

export function viewerLabels() {
  return Object.fromEntries(VIEWER_KEYS.map(k => [k, game.i18n.localize(`LUCD20.SessionChronicle.Viewer.${k}`)]));
}
