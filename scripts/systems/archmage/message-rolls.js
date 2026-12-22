import { MODULE_ID } from "../../core/constants.js";
import { registerRollReader } from "../../core/message-rolls.js";

/**
 * 13th Age's power cards have no `message.rolls`: the rolls are inline in the card's text. With Chat Cards' damage
 * step the damage comes later, by an update of the same message (`archmageCard.rolled`).
 */
function inlineRolls(message, selector = "a.inline-result") {
  const template = document.createElement("template");
  template.innerHTML = message.content ?? "";
  const out = [];
  for (const a of template.content.querySelectorAll(selector)) {
    let json = null;
    for (const decode of [decodeURIComponent, unescape]) {
      try {
        json = JSON.parse(decode(a.dataset.roll ?? ""));
        break;
      } catch {
        /* next */
      }
    }
    const dice = (json?.terms ?? []).filter(t => t.faces);
    if (dice.length) out.push({ dice });
  }
  return out;
}
const isCard = message => !!message.flags?.archmage?.item || !!message.flags?.archmage?.targets;

registerRollReader({
  system: "archmage",
  read: message => (isCard(message) ? inlineRolls(message) : []),
  later: (message, changes) => (isCard(message) && foundry.utils.getProperty(changes, `flags.${MODULE_ID}.archmageCard.rolled`)
    ? inlineRolls(message, "a.lucd20-dmg-roll") : null),
  hidden: message => (message.flags?.archmage?.targets ?? []).some(uuid => fromUuidSync(uuid)?.hidden)
});
