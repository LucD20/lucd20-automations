import { systemMatches } from "./constants.js";

/**
 * The dice on a chat message, for features that count them (Dice Stats, Encounter Report). Usually
 * `message.rolls`; a system that keeps the rolls of some cards in their text registers a reader:
 * { system, read(message) → rolls ([{ dice: [{ faces, results }] }]),
 *   later(message, changes) → rolls added by an update, or null,
 *   hidden(message) → true when players don't see every roll on it }.
 */
const readers = [];
export function registerRollReader(reader) {
  readers.push(reader);
}
const reader = () => readers.find(r => systemMatches(r.system)) ?? null;

export function rollsOf(message) {
  return message.rolls?.length ? message.rolls : reader()?.read(message) ?? [];
}
export const laterRollsOf = (message, changes) => reader()?.later?.(message, changes) ?? [];
export const hiddenRolls = message => !!reader()?.hidden?.(message);
