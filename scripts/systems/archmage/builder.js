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
import { createHero, hasCore, className } from "./builder/create.js";
import { drafts, dropDraft } from "./builder/drafts.js";
import { STEPS, kinOf, status, repair } from "./builder/rules.js";
import { L, esc } from "./builder/text.js";

let on = false;
const usable = () => on && hasCore() && (!CONFIG.ARCHMAGE || CONFIG.ARCHMAGE.is2e !== false);

/** The state a hero was made from; null for other actors and for heroes past level 1 (the builder makes level 1). */
function stateOf(actor) {
  if (actor?.type !== "character" || Number(actor.system?.attributes?.level?.value ?? 1) > 1) return null;
  try { const s = JSON.parse(actor.flags?.[MODULE_ID]?.builder ?? "null"); return s?.cls ? repair(s) : null; } catch { return null; }
}
const reopen = actor => { const s = stateOf(actor); if (s) { s.name = actor.name; s.step = "rev"; openBuilder(s, { actor }); } };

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
    onGMRequest("archmageBuilderCreate", async ({ state, actor }, senderId) => {
      if (!usable()) throw new Error(L("Error.Off"));
      const s = repair(JSON.parse(state));
      const sender = game.users.get(senderId);
      if (!sender) throw new Error(L("Error.NotMade"));
      if (actor) {
        const hero = await fromUuid(actor);
        if (!hero || !stateOf(hero) || !hero.testUserPermission(sender, "OWNER")) throw new Error(L("Error.NotYours"));
        return createHero(s, { actor: hero });
      }
      const chosen = sender.isGM ? game.users.get(s.owner)?.id ?? null : sender.id;
      delete s.owner;
      return createHero(s, { ownerId: chosen });
    });
  },
  enable(feature) {
    on = true;
    feature.onCleanup(watchDOM("archmage-builder", drawSidebar));
    feature.on("updateUser", u => { if (u === game.user) drawSidebar(); });
    feature.onCleanup(() => {
      on = false;
      for (const el of document.querySelectorAll(".lucd20-13a-build")) el.remove();
      for (const app of [...(foundry.applications.instances?.values?.() ?? [])]) if (String(app.id).startsWith("lucd20-hero-builder-")) app.close();
    });
  }
});

/** For tests. */
export const _test = { stateOf, drawSidebar };
