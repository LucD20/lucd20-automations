/**
 * 13th Age 2e character builder: a player's unfinished heroes, kept in their own user data (PLAN §35), so they are on
 * every computer they play from and need no GM. One JSON text: Foundry merges objects in flags, which would bring back
 * what was taken off.
 */
import { MODULE_ID } from "../../../core/constants.js";
import { repair } from "./rules.js";

const KEY = "heroDrafts", MAX = 12;

export function drafts(user = game.user) {
  try {
    const list = JSON.parse(user?.getFlag?.(MODULE_ID, KEY) || "[]");
    return Array.isArray(list) ? list.filter(s => s?.id).map(repair) : [];
  } catch {
    return [];
  }
}
const write = list => game.user.setFlag(MODULE_ID, KEY, JSON.stringify(list.slice(0, MAX)));
let queue = Promise.resolve();
const next = fn => (queue = queue.catch(() => {}).then(fn));
/** Newest first. */
export const saveDraft = s => { const copy = JSON.parse(JSON.stringify(s)); return next(() => write([copy, ...drafts().filter(x => x.id !== copy.id)])); };
export const dropDraft = id => next(() => (drafts().some(x => x.id === id) ? write(drafts().filter(x => x.id !== id)) : null));
