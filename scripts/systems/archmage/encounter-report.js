import { registerEncounterReportAdapter, noteAttack, noteSource } from "../../features/encounter-report.js";
import { attackerActor } from "./card.js";
import { resolveAttack } from "./apply.js";

/**
 * 13th Age for the Encounter Report (PLAN §33.23): who caused an HP change. Known for damage and healing dealt
 * with Apply Attack Results or Chat Cards (the mob's overflow too) and for ongoing damage (its effect's origin).
 * The system's own damage menu says nothing about the attacker: that stays "missed damage".
 */

/** Active GM side: name the source of what `writeHP` (apply.js) changed. */
export function noteRecord(message, record) {
  const source = attackerActor(message)?.uuid;
  if (!source || !record) return;
  for (const change of [record, ...(record.others ?? [])]) {
    const delta = (change.dhp || 0) + (change.dtemp || 0);
    if (delta) noteSource(change.actorUuid, source, delta < 0 ? "damage" : "heal");
  }
}

/** Active GM side: name the source of an ongoing-damage tick (the effect's origin: an actor, or its item). */
export function noteOngoing(actor, effect, value) {
  if (!value || typeof effect?.origin !== "string") return;
  let origin = null;
  try {
    origin = fromUuidSync(effect.origin);
  } catch {
    /* a broken origin: no source */
  }
  const source = (origin?.actor ?? origin)?.uuid;
  if (source) noteSource(actor.uuid, source, value > 0 ? "damage" : "heal");
}

const OUTCOMES = { crit: "criticalSuccess", hit: "success", miss: "failure", fumble: "criticalFailure" };

registerEncounterReportAdapter({
  system: "archmage",
  /** NPCs go below 0 here; damage past 0 is overkill, or (a mook) dealt again to the next one of the mob. */
  hp: (actor, hp) => (actor.type === "npc" || !actor.hasPlayerOwner ? { ...hp, value: Math.max(0, hp.value) } : hp),
  mount(feature) {
    feature.on("createChatMessage", message => {
      if (!game.user.isActiveGM || !message.flags?.archmage?.targets?.length) return;
      const source = attackerActor(message)?.uuid;
      if (!source) return;
      for (const r of resolveAttack(message)?.results ?? []) if (OUTCOMES[r.outcome]) noteAttack(source, OUTCOMES[r.outcome], r.actorUuid);
    });
  }
});
