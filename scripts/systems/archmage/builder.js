/**
 * 13th Age: the character builder (PLAN §35; docs/mockups/13a-builder-guided.html). A "Build a Hero" button in the
 * Actors tab, unfinished heroes under it, and "Open in the builder" on heroes it made. Needs the owner's own rules
 * module (`13th-age-core-2e`): the builder holds ids and numbers, the texts and items come from there.
 */
import { MODULE_ID } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { onGMRequest } from "../../core/socket.js";
import { watchDOM } from "../../core/dom-watch.js";
import { contextEntry } from "../../core/context-entry.js";
import { openBuilder, G } from "./builder/app.js";
import { createHero, addCompanion, hasCore, className } from "./builder/create.js";
import { drafts, dropDraft } from "./builder/drafts.js";
import { STEPS, kinOf, repair } from "./builder/rules.js";
import { L, esc } from "./builder/text.js";

let on = false;
const usable = () => on && hasCore() && (!CONFIG.ARCHMAGE || CONFIG.ARCHMAGE.is2e !== false);

/** The state a hero was made from; null for other actors and for heroes past level 1 (the builder makes level 1). */
function stateOf(actor) {
  if (actor?.type !== "character" || Number(actor.system?.attributes?.level?.value ?? 1) > 1) return null;
  try { const s = JSON.parse(actor.flags?.[MODULE_ID]?.builder ?? "null"); return s?.cls ? repair(s) : null; } catch { return null; }
}
/** Name, portrait, One Unique Thing and backgrounds may have been changed on the sheet: the sheet's count. */
function readSheet(s, actor) {
  s.name = actor.name; s.step = "rev";
  s.img = actor.img && actor.img !== actor.constructor?.DEFAULT_ICON && !/mystery-man|default-tokens/.test(actor.img) ? actor.img : "";
  const out = actor.system?.details?.out?.value;
  if (typeof out === "string") {
    const doc = new DOMParser().parseFromString(out.replace(/<\/p>\s*<p>|<br\s*\/?>/g, "\n"), "text/html");
    s.out = doc.body.textContent.trim();
  }
  const bgs = Object.values(actor.system?.backgrounds ?? {}).map(b => ({ name: String(b?.name?.value ?? "").trim(), pts: Number(b?.bonus?.value) || 0 })).filter(b => b.name && b.pts > 0);
  if (bgs.length) s.bgs = bgs;
  return repair(s);
}
const reopen = actor => { const s = stateOf(actor); if (s) openBuilder(readSheet(s, actor), { actor }); };

/* ---- the Actors tab ---- */

function drawSidebar() {
  for (const tab of document.querySelectorAll("#actors, .actors-sidebar, #actors-popout")) {
    const head = tab.querySelector(".directory-header");
    if (!head) continue;
    const box = head.querySelector(".lucd20-13a-build");
    if (!usable()) { box?.remove(); continue; }
    const list = drafts(), now = JSON.stringify(list.map(s => [s.id, s.name, s.cls, s.kin, s.step]));
    if (box && box.dataset.now === now) continue;
    const el = document.createElement("div");
    el.className = "lucd20-13a-build";
    el.dataset.now = now;
    el.innerHTML = `<button type="button" class="build" data-do="new">${G.hero(16)} ${esc(L("BuildHero"))}</button>${list.map(s => {
      const who = [kinOf(s)?.name, s.cls ? className(s) : ""].filter(Boolean).join(" ");
      const where = L("DraftAt", { n: STEPS.indexOf(s.step) + 1, of: STEPS.length, step: L(`Step.${s.step}.Name`) });
      return `<div class="cont"><b>${esc(s.name.trim() || L("NewHero"))}</b><small>${esc([who, where].filter(Boolean).join(" \u00b7 "))}</small><button type="button" class="go" data-do="go" data-id="${esc(s.id)}">${esc(L("Continue"))}</button><button type="button" class="del" data-do="del" data-id="${esc(s.id)}" title="${esc(L("DeleteDraft"))}" aria-label="${esc(L("DeleteDraft"))}">${G.x(11)}</button></div>`;
    }).join("")}`;
    el.addEventListener("click", async ev => {
      const b = ev.target.closest("[data-do]");
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      const s = drafts().find(x => x.id === b.dataset.id);
      if (b.dataset.do === "new") openBuilder();
      if (b.dataset.do === "go" && s) openBuilder(s);
      if (b.dataset.do === "del" && s) {
        const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: L("DeleteDraft") }, content: `<p>${esc(L("DeleteDraftText", { name: s.name.trim() || L("NewHero") }))}</p>` });
        if (ok) { foundry.applications.instances?.get?.(`lucd20-hero-builder-${s.id}`)?.discard?.(); await dropDraft(s.id); drawSidebar(); }
      }
    });
    if (box) box.replaceWith(el);
    else (head.querySelector(".header-actions, .action-buttons") ?? head).after?.(el);
    if (!el.isConnected) head.append(el);
  }
}

defineFeature({
  id: "archmageBuilder",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  init() {
    // The menu's entries are read once, when the list is first drawn
    const entry = li => game.actors.get(li?.dataset?.entryId ?? li?.dataset?.documentId);
    const add = (app, options) => {
      const list = Array.isArray(options) ? options : Array.isArray(app) ? app : null;
      if (!list || list.some(e => (e.label ?? e.name) === "LUCD20.Archmage.Builder.Reopen")) return;
      list.push(contextEntry({
        label: "LUCD20.Archmage.Builder.Reopen", icon: '<i class="fa-solid fa-user-pen"></i>',
        when: li => { const a = entry(li); return usable() && !!a?.isOwner && !!stateOf(a); },
        run: li => reopen(entry(li))
      }));
    };
    Hooks.on("getActorContextOptions", add);
    Hooks.on("getActorDirectoryEntryContext", add);
    // Only a new hero for the player who asks: the sender's id comes from their client, so it can earn no more than that.
    // A GM makes heroes on their own client, and an owner changes their hero on theirs (app.js).
    const running = new Map();
    onGMRequest("archmageBuilderCreate", ({ state }, senderId) => {
      if (!usable()) throw new Error(L("Error.Off"));
      const s = repair(JSON.parse(state)), sender = game.users.get(senderId);
      if (!sender || sender.isGM) throw new Error(L("Error.NotMade"));
      delete s.owner;
      if (!sender.can?.("FILES_BROWSE")) s.img = "";
      // Asked twice for the same hero (the first answer came too late): the one that was made
      const key = `${sender.id}.${s.id}`;
      const made = s.id && [...game.actors].find(a => a.testUserPermission(sender, "OWNER") && stateOf(a)?.id === s.id);
      if (made) return { uuid: made.uuid, name: made.name, missing: 0 };
      if (!running.has(key)) {
        running.set(key, createHero(s, { ownerId: sender.id }).then(r => { ui.notifications.info(L("MadeBy", { who: sender.name, name: r.name })); return r; }).finally(() => running.delete(key)));
      }
      return running.get(key);
    });
    onGMRequest("archmageBuilderCompanion", async ({ actor }) => {
      const hero = await fromUuid(actor);
      if (usable() && stateOf(hero)) await addCompanion(hero);
    });
  },
  enable(feature) {
    on = true;
    feature.onCleanup(watchDOM("archmage-builder", drawSidebar));
    feature.on("updateUser", u => { if (u === game.user) drawSidebar(); });
    feature.onCleanup(() => {
      on = false;
      for (const el of document.querySelectorAll(".lucd20-13a-build")) el.remove();
      for (const app of [...(foundry.applications.instances?.values?.() ?? [])]) if (String(app.id).startsWith("lucd20-hero-builder-")) { app.sure = true; app.close(); }
    });
  }
});

/** For tests. */
export const _test = { stateOf, readSheet, drawSidebar };
