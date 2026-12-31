/**
 * 13th Age 2e character builder: the window (PLAN §35, §36). Left: the hero so far as a painted poster, every number with a
 * "why"; middle: one step; right: the eleven steps as index tabs with what is done.
 * All rules are in rules.js, all rules text comes from the owner's module (text.js).
 */
import { MODULE_ID } from "../../../core/constants.js";
import { executeAsGM } from "../../../core/socket.js";
import * as D from "./data.js";
import * as R from "./rules.js";
import { lib, loadItems, hasCore, createHero, needsCompanion, weaponName, className, iconLabel } from "./create.js";
import { L, esc, signed, describe, basicAttack } from "./text.js";
import { cog, shield, heart, classArt, kinArt, iconBanner } from "../look.js";
import { saveDraft, dropDraft } from "./drafts.js";

const svg = (d, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const G = {
  done: s => svg(`<circle cx="8" cy="8" r="6.6" fill="currentColor" stroke="none"/><path d="M4.8 8.3l2.2 2.2 4.2-4.6" stroke="#fff"/>`, s),
  open: s => svg(`<circle cx="8" cy="8" r="6"/>`, s),
  wait: s => svg(`<circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.3 1.6"/>`, s),
  again: s => svg(`<path d="M8 1.8l6.6 11.6H1.4z"/><path d="M8 6.4v3.2M8 11.6v.2"/>`, s),
  lock: s => svg(`<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>`, s),
  info: s => svg(`<circle cx="8" cy="8" r="6.4"/><path d="M8 7.2v4M8 4.6v.2"/>`, s),
  right: s => svg(`<path d="M6 3.5l4.5 4.5L6 12.5"/>`, s),
  down: s => svg(`<path d="M3.500 6l4.500 4.500L12.500 6"/>`, s),
  check: s => svg(`<path d="M3.200 8.400l3.100 3.100 6.400-7"/>`, s),
  star: s => svg(`<path d="M8 1.800l1.900 4 4.300.5-3.200 3 .9 4.300L8 11.500l-3.900 2.100.9-4.300-3.200-3 4.300-.5z" fill="currentColor" stroke="none"/>`, s),
  x: s => svg(`<path d="M4 4l8 8M12 4l-8 8"/>`, s),
  hero: s => svg(`<circle cx="6.500" cy="5" r="2.600" fill="currentColor" stroke="none"/><path d="M1.500 14c.4-3.300 2.300-4.600 5-4.600 1.200 0 2.300.3 3.100.9"/><path d="M12.200 8.500v5M9.700 11h5"/>`, s)
};

/** Every entry the builder can show or copy. */
function allIds() {
  const out = new Set();
  const walk = o => { if (typeof o === "string") { if (/^[A-Za-z0-9]{16}$/.test(o)) out.add(o); } else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { walk(k); walk(v); } };
  for (const x of [D.CLASSES, D.KINS, D.UNIVERSAL, D.FAMILIAR, D.FEATS, D.CHILDREN, R.I]) walk(x);
  for (const id of R.OVERTURE_ITEMS) out.add(id);
  return [...out];
}

const LATER = ["feat", "out", "bg", "ico"];
let Klass = null;

/** The window class, built when first needed (Foundry's classes are not there while modules load in tests). */
export function builderClass() {
  if (Klass) return Klass;
  const { ApplicationV2 } = foundry.applications.api;
  Klass = class LucD20HeroBuilder extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "lucd20-hero-builder-{id}",
      classes: ["lucd20-13a-builder"],
      window: { title: "LUCD20.Archmage.Builder.Title", icon: "fa-solid fa-user-plus", resizable: true },
      position: { width: 1160, height: 800 },
      actions: {}
    };

    constructor(state, { actor = null, ...options } = {}) {
      super({ ...options, id: windowId(state, actor), position: { ...fit(1160, 800), ...options.position } });
      this.s = R.repair(state);
      this.actor = actor; // set when an existing hero is changed
      this.openRow = ""; // the option shown with its extra lines
      this.why = "";
      this.was = {}; // numbers before the last change
      this.note = "";
      this.library = "load";
      this.saving = null;
    }
    get title() { return L("TitleNamed", { name: this.s.name.trim() || L("NewHero") }); }

    async _renderHTML() { return this.html(); }
    _replaceHTML(result, content) {
      const old = content.querySelector(".l13a-bld");
      const keep = old ? ["sc", "sumsc", "steps"].map(c => [c, old.querySelector(`.${c}`)?.scrollTop ?? 0]) : [];
      const act = document.activeElement, at = act && content.contains(act) ? act.dataset.fk : null;
      const caret = at && act.matches("input, textarea") ? [act.selectionStart, act.selectionEnd] : null;
      const sameStep = old?.dataset.step === this.s.step;
      content.innerHTML = result;
      const now = content.querySelector(".l13a-bld");
      for (const [c, y] of keep) { const el = now.querySelector(`.${c}`); if (el && (c !== "sc" || sameStep)) el.scrollTop = y; }
      const title = this.element?.querySelector(".window-title"); if (title) title.textContent = this.title;
      const again = at ? now.querySelector(`[data-fk="${CSS.escape(at)}"]`) : null;
      // What had the focus may be gone (a closed box, another step): then it goes to the number the box was for, or the page.
      const next = again ?? (at ? (at === "whyx" && this.wasWhy ? now.querySelector(`[data-fk="why-${this.wasWhy}"]`) : null) ?? now.querySelector(".main") : null);
      next?.focus({ preventScroll: true });
      if (caret && caret[0] !== null) try { again?.setSelectionRange(...caret); } catch { /* not a text field */ }
    }
    _onFirstRender(...args) {
      super._onFirstRender?.(...args);
      this.element.addEventListener("click", ev => {
        const b = ev.target.closest("[data-b]");
        if (b && this.element.contains(b)) { ev.preventDefault(); this.act(b.dataset.b, b.dataset, b); return; }
        // A click on an entry's text is a click on the entry (not when the text was being marked)
        const row = ev.target.closest(".opt .tx") && !String(globalThis.getSelection?.() ?? "") ? ev.target.closest(".opt").querySelector("button.oh") : null;
        if (row) this.act(row.dataset.b, row.dataset, row);
      });
      // The line under the icons tells who the one under the pointer is
      const tell = ev => { const c = ev.target.closest?.("[data-cap]"); if (!c || c.dataset.cap === this.cap) return; this.cap = c.dataset.cap; const p = this.element.querySelector(".capt"); if (p) p.innerHTML = this.caption(); };
      this.element.addEventListener("pointerover", tell);
      this.element.addEventListener("focusin", tell);
      // A banner whose picture isn't there (the book's module is missing) keeps a drawn frame, so it can still be clicked.
      this.element.addEventListener("error", ev => { if (ev.target.matches?.(".bnr img")) ev.target.closest(".bnr").classList.add("noart"); }, true);
      this.element.addEventListener("input", ev => { const f = ev.target.closest("[data-in]"); if (f) this.typed(f); });
      this.element.addEventListener("change", ev => { const f = ev.target.closest("[data-set]"); if (f) this.act(f.dataset.set, { ...f.dataset, value: f.value }, f); });
      this.element.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches("input[data-in]")) ev.preventDefault(); });
      if (this.library === "load") {
        loadItems(hasCore() ? allIds() : []).then(() => { this.library = hasCore() ? "ready" : "none"; }, err => { console.error(err); this.library = "fail"; })
          .then(() => { if (this.element) this.redraw(); });
      }
    }
    async _onClose(...args) {
      await super._onClose?.(...args);
      if (this.saving) { clearTimeout(this.saving); this.saving = null; await this.save(); }
    }
    redraw() { return this.render(); }
    /** Changes to a finished hero are not kept as a draft: ask before they are lost. */
    async close(options) {
      if (this.actor && this.dirty && !this.made && !this.sure) {
        const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: this.title }, content: `<p>${esc(L("DropChanges", { name: this.actor.name }))}</p>` });
        if (!ok) return this;
        this.sure = true;
      }
      return super.close(options);
    }
    /** Close without keeping anything (the unfinished hero was deleted). */
    discard() { this.made = true; clearTimeout(this.saving); this.saving = null; return this.close(); }
    /** Keep the unfinished hero in the player's own data. A change to a finished hero is not a draft. */
    later() {
      if (this.actor) this.dirty = true;
      if (this.actor || this.made) return;
      clearTimeout(this.saving);
      this.saving = setTimeout(() => { this.saving = null; this.save(); }, 700);
    }
    async save() {
      if (this.actor || this.made || !R.worthKeeping(this.s)) return;
      try { await saveDraft(this.s); } catch (err) { console.error(`${MODULE_ID} | saving the unfinished hero failed.`, err); }
    }

    /* -------------------------------------------- */
    /*  Doing things                                */
    /* -------------------------------------------- */

    typed(f) {
      const s = this.s, k = f.dataset.in;
      if (k === "name") s.name = f.value;
      if (k === "out") s.out = f.value;
      if (k === "bg") s.bgs[Number(f.dataset.i)].name = f.value;
      if (k === "score") {
        const n = Math.round(Number(f.value));
        s.ab.pool[Number(f.dataset.i)] = f.value !== "" && n >= 3 && n <= 18 ? n : null;
        for (const a of R.AB) if (!s.ab.pool.includes(s.ab.base[a])) s.ab.base[a] = null;
      }
      this.later();
      this.around();
    }
    /** Redraw what surrounds a text field while it is being typed in (not the field itself). */
    around() {
      const root = this.element?.querySelector(".l13a-bld");
      if (!root) return;
      const t = document.createElement("template");
      t.innerHTML = this.html();
      const put = sel => { const a = root.querySelector(sel), b = t.content.querySelector(sel); if (a && b) a.replaceWith(b); };
      const y = root.querySelector(".steps")?.scrollTop ?? 0;
      put(".steps"); put(".sh .k"); put(".foot"); put(".sum .rest"); put(".sum .sub");
      if (root.querySelector(".steps")) root.querySelector(".steps").scrollTop = y;
      const a = document.activeElement;
      for (const other of root.querySelectorAll('[data-in="name"]')) if (other !== a) other.value = this.s.name;
      if (this.s.step === "ab" && a?.dataset.in === "score") put(".abt");
      if (this.s.step === "rev") { put(".todos"); put(".sh p"); put(".revn"); root.querySelector("input[id^=lucd20-bld-name]")?.classList.toggle("bad", !this.s.name.trim()); }
      const h = this.element.querySelector(".window-title"); if (h) h.textContent = this.title;
    }
    async act(what, d, el) {
      const s = this.s, before = R.numbers(s);
      const step = s.step;
      this.note = "";
      switch (what) {
        case "go": this.cap = ""; s.step = d.id; this.openRow = ""; break;
        case "next": s.step = R.STEPS[Math.min(R.STEPS.length - 1, R.STEPS.indexOf(s.step) + 1)]; this.openRow = ""; break;
        case "back": s.step = R.STEPS[Math.max(0, R.STEPS.indexOf(s.step) - 1)]; this.openRow = ""; break;
        case "leave": s.later = [...new Set([...s.later, s.step])]; s.step = R.STEPS[R.STEPS.indexOf(s.step) + 1]; break;
        case "class": s.cls = d.id; break;
        case "down": { const sc = this.element.querySelector(".sc"), to = sc?.querySelector(".detail"); if (to) sc.scrollTo({ top: sc.scrollTop + to.getBoundingClientRect().top - sc.getBoundingClientRect().top - 4, behavior: "smooth" }); return; }
        case "kin": s.kin = d.id; break;
        case "pick": { const r = R.toggle(s, d.key, d.id); if (r === "full") this.note = L("Note.Full"); break; }
        case "open": this.openRow = this.openRow === d.id ? "" : d.id; break;
        case "suggest": R.applySuggestion(s, s.step); break;
        case "score": R.assign(s, d.id, Number(d.v)); break;
        case "plus": if (R.togglePlus(s, d.id) === "full") this.note = L("Note.PlusFull"); break;
        case "mode": R.setMode(s, d.value ?? d.id, []); break;
        case "roll": await this.rollScores(); break;
        case "buy": { const v = (s.ab.base[d.id] ?? 10) + Number(d.v); if (R.BUY.cost[v] !== undefined && R.buySpent(s) - R.BUY.cost[s.ab.base[d.id]] + R.BUY.cost[v] <= R.BUY.points) s.ab.base[d.id] = v; break; }
        case "feat": { const r = R.toggleFeat(s, d.id, d.key); if (r === "full") this.note = L("Note.Full"); if (r === "wizardOnly") this.note = L("Note.WizardOnly"); s.later = s.later.filter(x => x !== "feat"); break; }
        case "featdrop": s.feats = s.feats.filter(f => !(f.item === d.id && f.key === d.key)); break;
        case "starter": s.out = s.out.trim() ? s.out : d.text; break;
        case "bgadd": if (s.bgs.length < 8) s.bgs.push({ name: d.text ?? "", pts: Math.max(1, Math.min(R.bgBudget(s).left, d.text ? 2 : 1)) }); break;
        case "bgdrop": s.bgs.splice(Number(d.i), 1); break;
        case "bg": { const b = s.bgs[Number(d.i)], v = b.pts + Number(d.v); if (v >= 1 && v <= R.bgMax(s, Number(d.i)) && (Number(d.v) < 0 || R.bgBudget(s).left > 0)) b.pts = v; break; }
        case "iconadd": {
          const cur = s.icons[d.id]?.n ?? 0, r = cur >= 3 ? "cap" : R.setIcon(s, d.id, cur + 1);
          if (r === "cap") this.note = L("Note.IconCap");
          if (r === "full") this.note = L("Note.Full");
          break;
        }
        case "icon": {
          const cur = s.icons[d.id]?.n ?? 0, n = Number(d.v);
          const r = R.setIcon(s, d.id, cur === n ? n - 1 : n);
          if (r === "cap") this.note = L("Note.IconCap"); if (r === "full") this.note = L("Note.Full");
          break;
        }
        case "rel": R.setIcon(s, d.id, s.icons[d.id]?.n ?? 1, d.value ?? d.v); break;
        case "gear": R.setGear(s, { [d.k]: d.k === "shield" || d.k === "dual" ? !R.gearOf(s)[d.k] : d.v }); break;
        case "why": if (!R.numbers(s)?.ready) break; this.wasWhy = d.k; this.why = this.why === d.k ? "" : d.k; break;
        case "owner": s.owner = d.value; break;
        case "image": return this.pickImage();
        case "saveclose": return this.close();
        case "create": return this.create();
        default: return;
      }
      if (s.step !== step) this.was = {};
      else if (!["why", "open"].includes(what)) this.was = moved(before, R.numbers(s));
      if (!["go", "next", "back", "why", "open"].includes(what) || !this.actor) this.later();
      await this.redraw();
      if (what === "bgadd") { const all = this.element.querySelectorAll('[data-in="bg"]'); const last = all[all.length - 1]; if (last && !last.value) last.focus(); }
    }
    async rollScores() {
      const Roll_ = globalThis.Roll, pool = [];
      for (let i = 0; i < 6; i++) pool.push((await new Roll_("4d6dl1").evaluate()).total);
      R.setMode(this.s, "rolled", pool);
      // Rolled in the open, so nobody has to take the player's word for it
      try { await ChatMessage.create({ content: `<p>${esc(L("RolledChat", { name: this.s.name.trim() || L("NewHero"), list: [...pool].sort((a, b) => b - a).join(", ") }))}</p>` }); } catch { /* no chat, no matter */ }
    }
    pickImage() {
      const FP = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      if (!FP || (game.user.can && !game.user.can("FILES_BROWSE"))) return ui.notifications.info(L("NoFiles"));
      return new FP({ type: "image", current: this.s.img, callback: path => { this.s.img = path; this.later(); this.redraw(); } }).render({ force: true });
    }
    get needsGM() { return !this.actor && !game.user.isGM && !game.users.activeGM; }
    async create() {
      if (this.busy) return;
      if (R.blockers(this.s).length) { this.s.step = "rev"; return this.redraw(); }
      if (this.needsGM) return ui.notifications.warn(L("NeedsGM"));
      this.busy = true;
      await this.redraw();
      try {
        // An owner may change their hero and a GM may make one; only a player's new hero needs the GM's client
        const r = this.actor ? await createHero(this.s, { actor: this.actor })
          : game.user.isGM ? await createHero(this.s, { ownerId: game.users.get(this.s.owner)?.id ?? null })
          : await executeAsGM("archmageBuilderCreate", { state: JSON.stringify(this.s) });
        if (this.actor && needsCompanion(this.actor)) await executeAsGM("archmageBuilderCompanion", { actor: this.actor.uuid }).catch(e => { console.error(e); ui.notifications.warn(L("CompanionLater")); });
        this.made = true;
        clearTimeout(this.saving); this.saving = null;
        if (!this.actor) await dropDraft(this.s.id);
        ui.notifications.info(L(this.actor ? "Updated" : "Created", { name: r.name }));
        if (r.missing) ui.notifications.warn(L("SomeMissing", { n: r.missing }));
        await this.close();
        const hero = await fromUuid(r.uuid);
        hero?.sheet?.render?.(true);
      } catch (err) {
        console.error(err);
        ui.notifications.error(L(this.actor ? "FailedUpdate" : "Failed", { why: err.message ?? String(err) }));
        this.busy = false;
        await this.redraw();
      }
    }

    /* -------------------------------------------- */
    /*  Drawing                                     */
    /* -------------------------------------------- */

    html() {
      const s = this.s;
      this.st = R.status(s);
      this.n = R.numbers(s);
      this.groups = R.groupsOf(s);
      const main = this.library === "load" ? `<div class="sc">${tip(esc(L("Loading")), "wait")}</div>`
        : this.library !== "ready" ? `<div class="sc">${tip(esc(L(this.library === "none" ? "NoCore" : "NoRead")), "bad")}</div>` : this[`step_${s.step}`]();
      const dark = ["cls", "kin", "ico"].includes(s.step) && this.library === "ready";
      return `<div class="l13g l13a-bld" data-step="${s.step}"><div class="bld">${this.summary()}<section class="l13g-page"><main tabindex="-1" class="main l13g-in${dark ? " l13g-dk" : ""}">${main}</main></section>${this.rail()}</div></div>`;
    }
    rail() {
      return `<nav class="steps" aria-label="${esc(L("Steps"))}">${R.STEPS.map((k, i) => {
        const st = k === "rev" ? { state: this.s.name.trim() && !R.blockers(this.s).length ? "done" : "open" } : this.st[k];
        const v = this.railValue(k), cur = k === this.s.step;
        const g = cur || st.state === "open" ? i + 1 : st.state === "done" ? G.check(17) : st.state === "wait" ? G.wait(17) : G.again(17);
        return `<button type="button" class="stp l13g-tab ${st.state}${cur ? " cur" : ""}" data-b="go" data-id="${k}" data-fk="go-${k}"${cur ? ' aria-current="step"' : ""} title="${esc([L(`State.${st.state}`), v].filter(Boolean).join(": "))}"><span class="g">${g}</span><span class="nm">${esc(L(`Step.${k}.Name`))}</span></button>`;
      }).join("")}</nav>`;
    }
    railValue(k) {
      const s = this.s, st = this.st[k];
      if (st.state === "again") return L("LookAgain");
      const kin = R.kinOf(s), g = id => this.groups.find(x => x.id === id);
      if (k === "cls") return s.cls ? className(s) : "";
      if (k === "kin") return kin ? [kin.name, ...R.kinPowers(s).slice(0, 1).map(p => describe(p.item, s).name)].join(" \u00b7 ") : "";
      if (k === "ab") return R.scoresSet(s) ? [...R.AB].sort((a, b) => R.scoreOf(s, b) - R.scoreOf(s, a)).slice(0, 3).map(a => `${L(`Ab.${a}.Short`)} ${R.scoreOf(s, a)}`).join(", ") : "";
      if (k === "tal") return g("talents")?.picks.length ? this.count("tal")[0] : "";
      if (k === "pow") { const p = this.groups.filter(x => x.step === "pow" && x.id !== "style"); return !s.cls ? "" : p.length ? L("PickedOf", { n: p.reduce((a, x) => a + x.picks.length, 0), of: p.reduce((a, x) => a + (x.optional ? x.picks.length : x.n), 0) }) : L("NothingToPick"); }
      if (k === "feat") { const f = s.cls ? R.featState(s) : null; return f?.picks.length ? f.picks.map(x => describe(x.item, s).name).join(", ") : st.state === "wait" ? L("LeftForLater") : ""; }
      if (k === "out") return s.out.trim() || (st.state === "wait" ? L("LeftForLater") : "");
      if (k === "bg") return s.bgs.length ? L("PointsOf", { n: R.bgBudget(s).spent, of: R.bgBudget(s).total }) : st.state === "wait" ? L("LeftForLater") : "";
      if (k === "ico") return R.iconSpent(s) ? L("PointsOf", { n: R.iconSpent(s), of: R.ICON_POINTS }) : st.state === "wait" ? L("LeftForLater") : "";
      if (k === "gear") { const x = R.gearOf(s); return x.armor ? [L(`Armor.${x.armor}`), x.shield ? L("Gear.Shield") : ""].filter(Boolean).join(", ") : ""; }
      return "";
    }

    head(count, full, intro = null) {
      const k = this.s.step, i = R.STEPS.indexOf(k);
      return `<header class="sh"><div class="k"><span>${esc(L("StepOf", { n: i + 1, of: R.STEPS.length }))}</span>${count ? `<span class="cnt ${full ? "full" : "short"}">${full ? G.check(16) : ""}${esc(count)}</span>` : ""}</div><h1>${esc(L(`Step.${k}.Name`))}</h1><p>${esc(intro ?? L(`Step.${k}.Intro`))}</p></header>`;
    }
    foot() {
      const k = this.s.step, i = R.STEPS.indexOf(k), next = R.STEPS[i + 1];
      const canLeave = LATER.includes(k) && this.st[k].state === "open" && !this.st[k].issues.some(x => x.key === "BgOver");
      const b = (what, label, cls = "", extra = "") => `<button type="button" class="btn ${cls}" data-b="${what}" data-fk="f-${what}"${extra}>${esc(label)}</button>`;
      let go = next ? b("next", L("Next", { step: L(`Step.${next}.Name`) }), "pri") : "";
      if (k === "rev") {
        const n = R.blockers(this.s).length;
        const gm = !this.needsGM;
        go = b("create", this.busy ? L("Working") : n ? L("CreateFix", { n }) : L(this.actor ? "UpdateHero" : "CreateHero"), n || !gm || this.busy ? "off" : "pri", n || !gm || this.busy ? ' aria-disabled="true"' : "");
      }
      const hint = this.note || (k === "rev" && this.needsGM ? L("NeedsGM") : canLeave ? "" : L(this.actor ? "HintEdit" : "Hint"));
      return `<footer class="foot">${b("saveclose", L(this.actor ? "Cancel" : "SaveClose"))}<span class="hint${this.note || (k === "rev" && this.needsGM) ? " now" : ""}" role="status">${esc(hint)}</span><span class="sp"></span>${canLeave ? b("leave", L("LeaveLater")) : ""}${i ? b("back", L("Back")) : ""}${go}</footer>`;
    }
    body(inner) { return `<div class="sc">${inner}</div>${this.foot()}`; }

    /** One choice: name row, whole text, Needs / Changes / Closed lines, and (opened) its feat. */
    option({ id, key = "", b = "pick", name, use = "", html = "", on = false, closed = "", full = false, radio = false, auto = false, u = "", tag = "", lines = [], more = "", data = "" }) {
      const st = auto ? "auto" : on ? "on" : closed || full ? "no" : "";
      const mk = auto ? `<span class="mk">${G.check(17)}</span>` : `<span class="mk ${radio ? "rd" : "ck"}">${on && !radio ? G.check(14) : ""}</span>`;
      const row = `${key}/${id}`, open = this.openRow === row;
      const all = [...lines, closed ? [L("Closed"), closed, ""] : null].filter(Boolean);
      const xs = all.map(([a, t, k]) => `<div class="xr ${k ?? ""}"><span class="xl">${esc(a)}</span><span>${t}</span></div>`).join("");
      const inner = `${mk}<span class="t"><span class="nm">${esc(name)}</span>${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</span><span class="use">${use}${auto ? `${use ? " \u00b7 " : ""}${esc(L("Yours"))}` : ""}</span>`;
      const main = auto ? `<div class="oh">${inner}</div>` : `<button type="button" class="oh" data-b="${b}" data-key="${esc(key)}" data-id="${esc(id)}" data-fk="o-${esc(row)}" ${data} aria-pressed="${on}"${closed || full ? ' aria-disabled="true"' : ""}>${inner}</button>`;
      const car = more ? `<button type="button" class="car" data-b="open" data-id="${esc(row)}" data-fk="c-${esc(row)}" aria-expanded="${open}" title="${esc(L("ShowFeat"))}">${open ? G.down(16) : G.right(16)}</button>` : "";
      return `<div class="opt ${st}${u ? ` u-${u}` : ""}"><div class="orow">${main}${car}</div>${html ? `<div class="tx">${html}</div>` : ""}${xs}${open && more ? `<div class="od">${more}</div>` : ""}</div>`;
    }
    /** The rows of one pick list. */
    list(g, { extra = null, sort = null, under = null } = {}) {
      const s = this.s, full = g.used >= g.n && g.n > 1;
      const opts = sort ? [...g.options].sort(sort) : g.options;
      return `<div class="opts">${opts.map(o => {
        const on = g.picks.includes(o.id);
        const d = o.item ? describe(o.item, s, g.swap?.(o) ?? {}) : { name: L(`Opt.${g.id}.${o.id}.Name`), use: "", html: esc(L(`Opt.${g.id}.${o.id}.Text`)), feats: [], u: "" };
        const lines = [];
        if (o.needsIcon) lines.push([L("Needs"), esc(L("NeedsIcon", { icons: o.needsIcon.map(i => iconLabel(D.ICONS.find(x => x.id === i))).join(", ") })), R.iconMet(s, o.id) ? "ok" : "wait"]);
        if (!on && !o.closed && !full) {
          const c = this.changed(t => { t.picks[g.key] = g.n === 1 ? [o.id] : [...g.picks, o.id]; });
          if (c) lines.push([L("Changes"), c, "ok"]);
        }
        if (extra) lines.push(...(extra(o, on) ?? []));
        const closed = o.closed ? L(`Why.${o.closed[0]}`, { what: o.closed[1] ? describe(g.options.find(x => x.id === o.closed[1])?.item, s).name : "" }) : "";
        const tag = [o.cost > 1 ? L("CostsN", { n: o.cost }) : "", o.type ? L(`Type.${o.type}`) : "", o.from ? L(`Class.${o.from}.Name`) === `LUCD20.Archmage.Builder.Class.${o.from}.Name` ? o.from : L(`Class.${o.from}.Name`) : ""].filter(Boolean).join(" \u00b7 ");
        const more = d.feats.length ? d.feats.map(f => feat(f.html)).join("") : "";
        return this.option({ id: o.id, key: g.key, name: d.name, use: d.use, html: d.html, on, closed, full: !on && full, radio: g.n === 1 && !g.optional, u: d.u, tag, lines, more }) + (on && under ? under(o) : "");
      }).join("")}</div>`;
    }
    /** A list with its heading: what it is for, how many, and "the list is full" said once. */
    section(id, { label = null, text = null, ...opts } = {}) {
      const g = this.groups.find(x => x.id === id);
      if (!g) return "";
      const full = g.used >= g.n;
      const note = g.note ? L(`GroupNote.${g.note}`) : "";
      const parent = g.parent ? this.parentName(g) : "";
      return `<div class="grp">${esc(label ?? L(`Group.${id}`, { what: parent }))} <i>${esc(text ?? (g.optional ? L("Optional") : L("PickN", { n: g.n, of: g.options.length })))}${note ? ` \u00b7 ${esc(note)}` : ""}</i><span class="cnt">${esc(L("PickedOf", { n: g.used, of: g.n }))}</span></div>`
        + (full && g.n > 1 && g.used <= g.n ? `<p class="fullnote">${G.lock(16)}<span>${esc(L("ListFull"))}</span></p>` : "")
        + (g.used > g.n ? tip(esc(L("Issue.TooMany", { n: g.n, have: g.used })), "again") : "")
        + this.list(g, opts);
    }
    parentName(g) {
      const t = D.CLASSES[this.s.cls]?.talents.find(x => x.id === g.parent) ?? R.kinPowers(this.s).find(x => x.id === g.parent);
      return t ? describe(t.item, this.s).name : "";
    }
    changed(fn) {
      const c = R.changes(this.s, fn);
      return c.map(x => `<b>${esc(L(`Num.${x.key}`))} ${esc(show(x.key, x.from))} \u2192 ${esc(show(x.key, x.to))}</b>`).join(" \u00b7 ");
    }
    count(step) {
      const st = this.st[step], g = this.groups.filter(x => x.step === step && !x.optional);
      const have = g.reduce((a, x) => a + Math.min(x.used, x.n), 0), of = g.reduce((a, x) => a + x.n, 0);
      return [L("PickedOf", { n: have, of }), st.state === "done"];
    }
    afterClass() { return this.head("", false) + this.body(tip(`${esc(L("Issue.AfterClass"))}`, "", btn("go", L("GoTo", { step: L("Step.cls.Name") }), 'data-id="cls"'))); }

    /* ---- steps ---- */

    step_cls() {
      const s = this.s, c = R.classOf(s);
      const tiles = Object.entries(D.CLASSES).map(([id, x]) => {
        const g = R.SUGGEST[id].gear;
        const ac = x.armor[g.armor][0] + (g.shield ? 1 : 0);
        return tile({ b: "class", id, on: id === s.cls, name: L(`Class.${id}.Name`), tag: L(`Class.${id}.Ease`), art: classArt(id), hint: `${L(`Class.${id}.Line`)}. ${L("ClassNumbers", { hp: x.hp, ac, rec: x.rec })}` });
      }).join("");
      let detail = "", plaque = `<div class="plq"><p>${esc(L("PlaqueEmpty"))}</p></div>`;
      if (c) {
        const qs = this.groups.filter(g => g.step === "cls");
        const feats = c.always.filter(id => yours(s, id)).map(id => describe(id, s)).filter(d => d.html);
        const pow = this.groups.filter(g => g.step === "pow" && !g.optional && g.id !== "style").reduce((a, g) => a + g.n, 0);
        const sug = R.suggestion(s);
        const arm = ["none", "light", "heavy"].map(k => { const t = structuredClone(s); R.setGear(t, { armor: k }); const pen = R.penalties(t).armor; return `${L(`Armor.${k}`)} ${c.armor[k][0]}${pen ? ` (${L("ToHit", { n: signed(pen) })})` : ""}`; }).join(", ");
        plaque = `<div class="plq"><h3>${esc(className(s))}</h3><p>${esc(L(`Class.${s.cls}.Line`))}</p><p><b>${esc(L("BestAbilities"))}</b>${esc(sug.ab.slice(0, 2).map(a => L(`Ab.${a}.Name`)).join(", "))}</p>${btn("down", L(qs.length ? "OneQuestion" : "ReadMore"))}</div>`;
        detail = `<div class="detail"><h3>${esc(className(s))} <span class="lab">${esc(qs.length ? L("OneQuestion") : L("WhatYouGet"))}</span></h3>${qs.map(g => this.section(g.id)).join("")}
          <dl class="kv"><dt>${esc(L("YouPick"))}</dt><dd>${esc(L(pow ? "YouPickText" : "YouPickNoPowers", { t: c.talents.length, p: pow, of: c.powers.length }))}</dd><dt>${esc(L("BestAbilities"))}</dt><dd>${esc(sug.ab.slice(0, 3).map(a => L(`Ab.${a}.Name`)).join(", "))}</dd><dt>${esc(L("Numbers"))}</dt><dd>${esc(L("ClassNumbersLong", { hp: c.hp, pd: c.pd, md: c.md, rec: this.n.rec, die: this.n.die }))}</dd><dt>${esc(L("ArmorWord"))}</dt><dd>${esc(arm)}; ${esc(L("ShieldPlus", { n: c.armor.shield[1] ? ` (${L("ToHit", { n: signed(c.armor.shield[1]) })})` : "" }))}</dd></dl>
          <div class="grp">${esc(L("ClassFeatures"))} <i>${esc(L("NothingToPickHere"))}</i></div><div class="opts">${feats.map(d => this.option({ id: d.full, name: d.name, use: d.use, html: d.html, auto: true, u: d.u })).join("")}</div></div>`;
      }
      const ok = this.st.cls.state === "done";
      return this.head(s.cls ? (ok ? L("Picked") : L("OneQuestion")) : L("PickOne"), ok) + this.body(`<div class="tiles">${tiles}${plaque}</div>${detail}`);
    }

    step_kin() {
      const s = this.s, kin = R.kinOf(s);
      const tiles = D.KINS.map(k => tile({ b: "kin", id: k.id, on: k.id === s.kin, name: k.name, warn: k.unusual ? L("AskGMShort") : "", art: kinArt(k.id), hint: k.powers.map(p => describe(p.item, s).name).join(", ") })).join("");
      const detail = kin ? `<div class="detail"><h3>${esc(kin.name)}${kin.unusual ? ` <span class="tag warn">${esc(L("AskGM"))}</span>` : ""}</h3>${["kinPower", "concord", "magicker"].map(id => this.section(id)).join("")}</div>` : "";
      const ok = this.st.kin.state === "done";
      return this.head(ok ? L("Picked") : kin ? L("PickPower") : L("PickOne"), ok) + this.body(`<div class="tiles k7">${tiles}</div>${detail}`);
    }

    step_ab() {
      const s = this.s, c = R.classOf(s), sug = R.suggestion(s), pool = R.poolOf(s), mode = s.ab.mode;
      const placed = R.AB.filter(k => Number.isFinite(s.ab.base[k])).length;
      const ok = this.st.ab.issues.every(i => !i.block);
      const vals = pool ?? [], scores = sug && vals.length === 6 ? sug.ab.map((k, i) => `${L(`Ab.${k}.Short`)} ${vals[i]}`).join(", ") : "";
      const sugg = c && mode !== "buy" && scores ? tip(`<b>${esc(L("SuggestedFor", { cls: className(s) }))}</b> ${esc(L("SuggestedScores", { list: scores, plus: sug.plus.map(k => L(`Ab.${k}.Name`)).join(", ") }))}`, "", btn("suggest", L("UseThis"))) : "";
      const modes = `<select data-set="mode" data-fk="mode" aria-label="${esc(L("ScoresToPlace"))}">${["array", "even", "buy", "rolled"].map(m => `<option value="${m}"${m === mode ? " selected" : ""}>${esc(L(`Mode.${m}`))}</option>`).join("")}</select>`;
      const rolled = mode === "rolled" ? `<div class="rolls">${[0, 1, 2, 3, 4, 5].map(i => `<input type="text" inputmode="numeric" maxlength="2" data-in="score" data-i="${i}" data-fk="score-${i}" value="${esc(s.ab.pool[i] ?? "")}" aria-label="${esc(L("RolledScore", { n: i + 1 }))}">`).join("")}${btn("roll", L("RollThem"))}<span class="hint">${esc(L("RollHint"))}</span></div>` : "";
      const uses = this.uses();
     
      const rows = R.AB.map(k => {
        const star = sug && sug.ab.slice(0, 2).includes(k);
        const cur = s.ab.base[k];
        let put;
        if (mode === "buy") {
          const next = (cur ?? 10) + 1, can = R.BUY.cost[next] !== undefined && R.buySpent(s) - R.BUY.cost[cur] + R.BUY.cost[next] <= R.BUY.points;
          put = `<span class="stepper"><button type="button" data-b="buy" data-id="${k}" data-v="-1" data-fk="buy-${k}-m" class="${cur <= 8 ? "off" : ""}" aria-label="${esc(L("Less"))}">\u2212</button><b>${esc(cur)}</b><button type="button" data-b="buy" data-id="${k}" data-v="1" data-fk="buy-${k}-p" class="${can ? "" : "off"}" aria-label="${esc(L("More"))}">+</button></span>`;
        } else {
          let lit = false;
          put = `<span class="chips">${vals.map((v, i) => { const on = !lit && v === cur; if (on) lit = true; const taken = !on && takenCopies(s, vals, v) >= copiesUpTo(vals, i); return Number.isFinite(v) ? `<button type="button" class="chip${on ? " on" : taken ? " used" : ""}" data-b="score" data-id="${k}" data-v="${v}" data-fk="s-${k}-${i}" aria-pressed="${on}" aria-label="${esc(L(`Ab.${k}.Name`))} ${v}">${v}</button>` : ""; }).join("")}</span>`;
        }
        const plus = s.ab.plus.includes(k), fin = R.scoreOf(s, k);
        return `<div class="abr">${cog(fin === null ? "\u2013" : signed(R.mod(fin)))}<div class="an"><h3>${esc(L(`Ab.${k}.Name`))}<b class="fin">${fin ?? "\u2013"}</b>${star ? `<span class="star" title="${esc(L("StarFor", { cls: className(s) }))}">${G.star(15)}</span>` : ""}</h3><p>${esc(uses[k].join(", "))}</p></div>${put}<button type="button" class="p2 ${plus ? "on" : s.ab.plus.length >= 2 ? "none" : ""}" data-b="plus" data-id="${k}" data-fk="p-${k}" aria-pressed="${plus}" title="${esc(plus ? L("PlusOff") : s.ab.plus.length >= 2 ? L("Note.PlusFull") : L("PlusOn"))}">+2</button></div>`;
      }).join("");
      const warn = this.st.ab.issues.filter(i => !i.block).map(i => tip(esc(L(`Issue.${i.key}`, i.args)), "wait")).join("");
      return this.head(L("AbCount", { n: placed, p: s.ab.plus.length }), ok) + this.body(`${sugg}<div class="grp">${esc(L("ScoresToPlace"))} ${modes}${mode === "buy" ? `<span class="cnt">${esc(L("BuyCount", { n: R.buySpent(s), of: R.BUY.points }))}</span>` : ""}</div>${rolled}
        <div class="abt">${rows}</div>${warn}${tip(esc(L("MiddleOfThree")))}`);
    }
    uses() {
      const s = this.s, n = this.n, out = Object.fromEntries(R.AB.map(k => [k, []]));
      const put = (k, key) => out[k].push(L(`Uses.${key}`));
      if (n) {
        const melee = R.meleeAbility(s), ranged = R.rangedAbility(s), spell = R.spellAbility(s);
        if (spell) put(spell, "spells");
        put(melee.hit, melee.hit === melee.dmg ? "melee" : "meleeHit");
        if (melee.hit !== melee.dmg) put(melee.dmg, "meleeDmg");
        put(ranged, "ranged");
      }
      put("con", "hp");
      put(n?.pdDex ?? "dex", "init");
      const acDex = n?.acDex ?? "dex", pdDex = n?.pdDex ?? "dex";
      for (const k of R.AB) {
        const d = [["con", "wis", acDex].includes(k) ? "AC" : "", ["str", "con", pdDex].includes(k) ? "PD" : "", ["int", "wis", "cha"].includes(k) ? "MD" : ""].filter(Boolean);
        if (d.length) out[k].push(d.join(", "));
      }
      return out;
    }

    step_tal() {
      const s = this.s;
      if (!s.cls) return this.afterClass();
      const c = R.classOf(s), sug = R.suggestion(s);
      const easy = tip(`<b>${esc(L("NewToGame"))}</b> ${esc(L("EasyTalents", { list: sug.talents.map(t => describe(c.talents.find(x => x.id === t).item, s).name).join(", ") }))}`, "", btn("suggest", L("UseThese")));
      const [n, ok] = this.count("tal");
      return this.head(n, ok, L("Step.tal.Intro", { cls: className(s), of: c.talents.length })) + this.body(`${easy}${this.section("talents", { label: L("Group.talents"), under: o => this.groups.filter(x => x.step === "tal" && x.parent === o.id).map(x => `<div class="subs">${this.section(x.id)}</div>`).join("") })}`);
    }

    step_pow() {
      const s = this.s;
      if (!s.cls) return this.afterClass();
      const c = R.classOf(s), gs = this.groups.filter(x => x.step === "pow"), sug = R.suggestion(s);
      const easy = gs.length && (sug.powers || sug.atwill) ? tip(`<b>${esc(L("NewToGame"))}</b> ${esc(L("EasyPowers"))}`, "", btn("suggest", L("UseThese"))) : "";
      const mine = R.itemsOf(s), names = new Set(gs.flatMap(g => g.options.map(o => o.item)));
      // What the class and the talents give without picking, so the list is the hero's whole book
      const given = mine.filter(x => !names.has(x.item) && ["class", "talent", "kin", "feat"].includes(x.why)).map(x => ({ x, d: describe(x.item, s, x) }))
        .filter(({ x, d }) => d.u && yours(s, x.item));
      const swaps = Object.fromEntries(mine.filter(x => x.swap).map(x => [x.item, x.swap]));
      for (const g of gs) g.swap = o => (swaps[o.item] ? { swap: swaps[o.item] } : R.borrowSwap(s, g.id) ? { swap: R.borrowSwap(s, g.id) } : {});
      const [n, ok] = this.count("pow");
      const warn = s.cls === "bard" && gs.length && !R.talentsOf(s).includes("overture") && !gs.some(g => g.id === "jack" && g.picks.length) ? tip(esc(L("BardNoAtWill")), "wait") : "";
      return this.head(gs.length ? n : L("NothingToPick"), ok, L(gs.length ? `PowIntro.${s.cls}` : "PowIntro.none")) + this.body(`${easy}${warn}${gs.map(g => this.section(g.id)).join("")}${given.length ? `<div class="grp">${esc(L("GivenPowers"))} <i>${esc(L("NothingToPickHere"))}</i></div><div class="opts">${given.map(({ x, d }) => this.option({ id: x.item, name: d.name, use: d.use, html: d.html, auto: true, u: d.u })).join("")}</div>` : ""}`);
    }

    step_feat() {
      const s = this.s;
      if (!s.cls) return this.afterClass();
      const list = R.featList(s), st = R.featState(s), full = st.left <= 0;
      const row = (f, k, needs) => {
        const d = describe(f.item, s), t = d.feats.find(x => x.key === k);
        const on = R.hasFeat(s, f.item, k);
        const c = !on && !needs && !full ? this.changed(x => { x.feats = [...x.feats, { item: f.item, key: k }]; }) : "";
        const lines = [c ? [L("Changes"), c, "ok"] : null];
        return this.option({ id: f.item, key: k, b: "feat", name: d.name, html: t?.html ?? "", on, radio: st.slots.total === 1, full: !on && full && st.slots.total > 1, closed: !needs ? "" : f.spells ? L("Why.FeatSpells", { list: f.spells.map(x => describe(x, s).name).join(", ") }) : L("Why.FeatNeeds", { what: d.name }), lines });
      };
      const groups = ["class", "talent", "power", "feat", "kin", "any"].map(w => {
        const fs = list.open.filter(f => f.why === w);
        return fs.length ? `<div class="grp">${esc(L(`FeatFrom.${w}`))}</div><div class="opts">${fs.map(f => f.keys.map(k => row(f, k)).join("")).join("")}</div>` : "";
      }).join("");
      const lost = st.lost.map(f => tip(`<b>${esc(describe(f.item, s).name)}:</b> ${esc(L("FeatLostText"))}`, "again", btn("featdrop", L("TakeOff"), `data-id="${esc(f.item)}" data-key="${esc(f.key)}"`))).join("");
      const notes = [st.slots.general > 1 ? L("FeatResourceful") : "", st.slots.wizard ? L("FeatProdigious") : ""].filter(Boolean).map(t => tip(esc(t))).join("");
      const free = R.freeFeats(s).map(f => describe(f.item, s).name);
      return this.head(L("PickedOf", { n: st.picks.length, of: st.slots.total }), st.left === 0 && !st.over && !st.lost.length) + this.body(`${lost}${notes}${free.length ? tip(esc(L("FeatFree", { list: free.join(", ") })), "ok") : ""}${full && st.slots.total > 1 ? `<p class="fullnote">${G.lock(16)}<span>${esc(L("ListFull"))}</span></p>` : ""}${groups}${list.closed.length ? `<div class="grp">${esc(L("FeatClosed"))} <i>${esc(L("FeatClosedWhy"))}</i></div><div class="opts">${list.closed.map(f => f.keys.map(k => row(f, k, true)).join("")).join("")}</div>` : ""}`);
    }

    step_out() {
      const s = this.s;
      return this.head(s.out.trim() ? L("Written") : L("NotYet"), !!s.out.trim()) + this.body(`<textarea class="inp area" rows="3" data-in="out" data-fk="out" placeholder="${esc(L("OutPlaceholder"))}" aria-label="${esc(L("Step.out.Name"))}">${esc(s.out)}</textarea>
        ${tip(`<b>${esc(L("OutGood"))}</b> ${esc(L("OutGoodText"))} <b>${esc(L("OutNot"))}</b> ${esc(L("OutNotText"))}`)}
        <div class="grp">${esc(L("OutStuck"))}</div><div class="pr2">${["Origin", "Only", "Loss", "Senses", "Destiny", "Icons"].map(k => `<div><b>${esc(L(`OutQ.${k}.Name`))}</b>${esc(L(`OutQ.${k}.Text`))}</div>`).join("")}</div>
        <div class="grp">${esc(L("OutStarters"))}</div><div class="btns">${L("OutStarterList").split("|").map((t, i) => btn("starter", t, `data-text="${esc(t.replace(/\u2026/g, "\u2026"))}" data-fk="st-${i}"`)).join("")}</div>
        ${tip(esc(L("OutLater")), "wait")}`);
    }

    step_bg() {
      const s = this.s, b = R.bgBudget(s), ok = this.st.bg.state === "done";
      const pts = Array.from({ length: b.total }, (_, i) => `<i class="pt ${i < b.spent ? "on" : ""}"></i>`).join("");
      const rows = s.bgs.map((x, i) => `<div class="bgr"><input class="inp" type="text" data-in="bg" data-i="${i}" data-fk="bg-${i}" value="${esc(x.name)}" placeholder="${esc(L("BgPlaceholder"))}" aria-label="${esc(L("BgName", { n: i + 1 }))}"><span class="stepper"><button type="button" class="${x.pts <= 1 ? "off" : ""}" data-b="bg" data-i="${i}" data-v="-1" data-fk="bgm-${i}" aria-label="${esc(L("Less"))}">\u2212</button><b>+${esc(x.pts)}</b><button type="button" class="${b.left <= 0 || x.pts >= R.bgMax(s, i) ? "off" : ""}" data-b="bg" data-i="${i}" data-v="1" data-fk="bgp-${i}" aria-label="${esc(L("More"))}">+</button><button type="button" class="drop" data-b="bgdrop" data-i="${i}" data-fk="bgd-${i}" title="${esc(L("Remove"))}" aria-label="${esc(L("Remove"))}">${G.x(16)}</button></span></div>`).join("");
      const mayAdd = b.left > 0 && b.room > 0;
      const extra = [b.extra ? L("BgExtra") : "", b.lore ? L("BgLore") : ""].filter(Boolean).map(t => tip(esc(t))).join("");
      const ideas = s.cls ? L(`BgIdeas.${s.cls}`).split("|") : L("BgIdeas.any").split("|");
      return this.head(L("PointsSpent", { n: b.spent, of: b.total }), ok) + this.body(`${this.st.bg.issues.filter(i => i.again).map(i => tip(esc(L(`Issue.${i.key}`, i.args)), "again")).join("")}<div class="grp">${esc(L("YourBackgrounds"))} <span class="cnt"><span class="pts">${pts}</span></span></div><div>${rows}</div>
        <div class="btns">${btn("bgadd", L("BgAdd"), mayAdd ? 'data-fk="bgadd"' : 'data-fk="bgadd" disabled')}${!mayAdd && s.bgs.length ? `<span class="hint">${esc(L(b.room > 0 ? "BgAllSpent" : "BgAllRows"))}</span>` : ""}</div>${extra}
        ${tip(`<b>${esc(L("BgCheck"))}</b> ${esc(L("BgCheckText"))}`)}${tip(`<b>${esc(L("BgWrite"))}</b> ${esc(L("BgWriteText"))}`)}
        <div class="grp">${esc(L(s.cls ? "BgIdeasFor" : "BgIdeasTitle", { cls: s.cls ? className(s) : "" }))} <i>${esc(L("ClickToAdd"))}</i></div><div class="btns">${ideas.map((t, i) => btn("bgadd", t, `data-text="${esc(t)}" data-fk="idea-${i}"${mayAdd ? "" : " disabled"}`)).join("")}</div>`);
    }

    step_ico() {
      const s = this.s, spent = R.iconSpent(s), left = R.ICON_POINTS - spent;
      const wants = Object.entries(R.ICON_NEEDS).filter(([t]) => R.talentsOf(s).includes(t));
      const tips = wants.map(([t, ids]) => { const name = describe(R.classOf(s).talents.find(x => x.id === t).item, s).name; const met = R.iconMet(s, t); return tip(`<b>${esc(name)}</b> ${esc(L(met ? "IconMet" : "IconWants", { icons: ids.map(i => iconLabel(D.ICONS.find(x => x.id === i))).join(", ") }))}`, met ? "ok" : "wait"); }).join("");
      const rows = D.ICONS.map(i => {
        const r = s.icons[i.id], cap = R.ICON_CAPS[i.cat], name = iconLabel(i);
        const n = r?.n ?? 0, next = Math.min(3, n + 1);
        const tie = r ? `<select class="tie" data-set="rel" data-id="${i.id}" data-fk="rel-${i.id}" aria-label="${esc(L("TieWith", { icon: name }))}">${["p", "c", "n"].map(k => `<option value="${k}"${r.t === k ? " selected" : ""}>${esc(L(`Rel.${k}`))}</option>`).join("")}</select>` : `<span class="cat">${esc(L(`Cat.${i.cat}`))}</span>`;
        const pts = `<span class="pts">${[1, 2, 3].map(n => { const on = r && n <= r.n, no = !on && (left <= 0 || n > cap[r?.t ?? "p"]); return `<button type="button" class="pt ${on ? "on" : ""}${no ? " no" : ""}" data-b="icon" data-id="${i.id}" data-v="${n}" data-fk="ic-${i.id}-${n}" aria-label="${esc(L("IconPoint", { icon: name, n }))}" aria-pressed="${!!on}"></button>`; }).join("")}</span>`;
        return `<div class="icr ${r ? "on" : ""}" data-cap="${i.id}"><button type="button" class="bnr" data-b="iconadd" data-id="${i.id}" data-v="${next}" data-fk="ib-${i.id}" aria-label="${esc(L("IconPoint", { icon: name, n: next }))}"><img src="${esc(iconBanner(i.id))}" alt="" draggable="false"></button><h3>${esc(name.replace(/^The (?!Three)/, ""))}</h3>${tie}${pts}</div>`;
      }).join("");
      return this.head(L("PointsPlaced", { n: spent, of: R.ICON_POINTS }), !left) + this.body(`${tips}<div class="icb">${rows}</div><p class="capt" aria-live="polite">${this.caption()}</p>`);
    }
    /** Under the icons: who the one under the pointer is and how many points it takes, else what is left to place. */
    caption() {
      const i = D.ICONS.find(x => x.id === this.cap), left = R.ICON_POINTS - R.iconSpent(this.s);
      if (!i) return esc(left ? L("IconLeft", { n: left }) : L("IconFull"));
      const cap = R.ICON_CAPS[i.cat], want = Object.entries(R.ICON_NEEDS).find(([t, ids]) => ids.includes(i.id) && R.talentsOf(this.s).includes(t));
      const what = want ? describe(R.classOf(this.s).talents.find(x => x.id === want[0]).item, this.s).name : "";
      return `<b>${esc(iconLabel(i))}:</b> ${esc(L(`Icon.${i.id}`))}${want ? `, ${esc(L("CountsFor", { what }))}` : ""}. ${esc(L("IconCap", { cat: L(`Cat.${i.cat}`), p: cap.p, c: cap.c, n: cap.n }))}`;
    }

    step_gear() {
      const s = this.s;
      if (!s.cls) return this.afterClass();
      const c = R.classOf(s), g = R.gearOf(s), n = this.n, ready = n.ready;
      const at = change => { const t = structuredClone(s); R.setGear(t, change); return R.numbers(t); };
      const row = (k, v, on, name, small, value, radio = true) => `<button type="button" class="gr ${on ? "on" : ""}" data-b="gear" data-k="${k}" data-v="${v}" data-fk="g-${k}-${v}" aria-pressed="${on}"><span class="mk ${radio ? "rd" : "ck"}">${on && !radio ? G.check(14) : ""}</span><span class="nm">${esc(name)}${small ? `<small>${small}</small>` : ""}</span><span class="v">${value}</span></button>`;
      const pen = v => (v ? `<b class="bad">${esc(L("ToHit", { n: signed(v) }))}</b>` : "");
      const usual = R.suggestion(s).gear;
      const armor = ["heavy", "light", "none"].map(k => { const x = at({ armor: k }); return row("armor", k, g.armor === k, L(`Armor.${k}`), [k === usual.armor ? esc(L("Usual")) : "", pen(x.pen.armor)].filter(Boolean).join(", "), ready ? `AC ${x.ac}` : esc(L("Base", { n: x.acBase + x.acShield }))); }).join("");
      const sh = at({ armor: g.armor || usual.armor, shield: true });
      const shield = row("shield", "1", g.shield, L("Gear.Shield"), [esc(L("Gear.ShieldText")), pen(sh.pen.shield)].filter(Boolean).join(", "), "+1 AC", false);
      const dual = R.canDual(s) || g.dual ? row("dual", "1", g.dual, L("Gear.SecondWeapon"), esc(L("Gear.SecondText")), "", false) : "";
      const cells = kind => Object.keys(c.weapons).filter(k => k.startsWith("melee") === (kind === "melee")).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map(cell => {
        const t = structuredClone(s); R.setGear(t, { [kind]: cell });
        const a = basicAttack(t, kind === "melee" ? "Melee" : "Ranged"), p = R.penalties(t)[kind];
        const small = [esc(L(`Cell.${cell}`)), pen(p)].filter(Boolean).join(", ");
        return row(kind, cell, g[kind] === cell, weaponName(s, cell), small, ready && a ? esc(`${a.attack}, ${a.dmg}`) : c.weapons[cell][0]);
      }).join("");
      const caster = ["sorcerer", "wizard"].includes(s.cls), notes = [];
      if (n.pen.all) notes.push(tip(esc(L("PenaltyAll", { n: signed(n.pen.all) })), "wait"));
      if (caster && n.pen.spells) notes.push(tip(esc(L("PenaltySpells", { n: signed(n.pen.spells) })), "wait"));
      if (["bard", "cleric", "sorcerer", "wizard"].includes(s.cls)) notes.push(tip(esc(L("FreeHand"))));
      if (g.ranged.startsWith("thrown")) notes.push(tip(esc(L(R.thrownStr(s) ? "Thrown" : "ThrownDex"))));
      for (const i of this.st.gear.issues.filter(x => x.again)) notes.unshift(tip(esc(L(`Issue.${i.key}`)), "again"));
      const ok = this.st.gear.state === "done";
      const have = ["armor", "melee", "ranged"].filter(k => g[k]).length;
      return this.head(L("PickedOf", { n: have, of: 3 }), ok) + this.body(`${tip(`<b>${esc(L("SuggestedFor", { cls: className(s) }))}</b> ${esc([L(`Armor.${usual.armor}`), usual.shield ? L("Gear.Shield") : "", weaponName(s, usual.melee), weaponName(s, usual.ranged)].filter(Boolean).join("; "))}`, "", btn("suggest", L("UseThis")))}
        <div class="gcols"><div><div class="grp">${esc(L("ArmorWord"))}</div>${armor}<div class="grp">${esc(L("OtherHand"))}</div>${shield}${dual}<div class="grp">${esc(L("AlsoYours"))}</div><div class="gr"><span class="mk plain">${G.check(17)}</span><span class="nm">${esc(L("Potion"))}<small>${esc(L("PotionText"))}</small></span><span class="v"></span></div></div>
        <div><div class="grp">${esc(L("MeleeWeapon"))} <i>${esc(L("TwoHandNote"))}</i></div>${cells("melee")}<div class="grp">${esc(L("RangedWeapon"))}</div>${cells("ranged")}</div></div>${notes.join("")}`);
    }

    step_rev() {
      const s = this.s, fix = R.blockers(s), wait = R.waiting(s), n = this.n;
      const line = (i, w) => { const what = i.args?.group ? this.groupLabel(i.args.group) : i.args?.talent ? describe(R.classOf(s).talents.find(x => x.id === i.args.talent).item, s).name : ""; return `<div class="todo ${w ? "wait" : ""}"><span class="i">${w ? G.wait(20) : G.again(20)}</span><div><b>${esc(i.step === "rev" ? L("Name") : L(`Step.${i.step}.Name`))}</b><span>${esc(L(`Issue.${i.key}`, { ...i.args, what }))}</span></div>${i.step === "rev" ? "<span></span>" : btn("go", L("GoTo", { step: L(`Step.${i.step}.Name`) }), `data-id="${i.step}" data-fk="fix-${i.step}-${i.key}"`)}</div>`; };
      const todos = `<div class="todos">${fix.length ? `<div class="grp bad">${esc(L("FixFirst"))}</div>${fix.map(i => line(i)).join("")}` : ""}${wait.length ? `<div class="grp">${esc(L("CanWait"))}</div>${wait.map(i => line(i, true)).join("")}` : ""}</div>`;
      const id = `<div class="idr"><button type="button" class="slot" data-b="image" data-fk="slot" title="${esc(L("PickPortrait"))}">${s.img ? `<img src="${esc(s.img)}" alt="">` : esc(L("PickImage"))}</button><div><label class="lab" for="lucd20-bld-name-${esc(s.id)}">${esc(L("Name"))}</label><input id="lucd20-bld-name-${esc(s.id)}" class="inp ${s.name.trim() ? "" : "bad"}" type="text" data-in="name" data-fk="name2" value="${esc(s.name)}" placeholder="${esc(L("NamePlaceholder"))}"></div></div>`;
      const gm = game.user.isGM && !this.actor ? `<div class="rv"><span class="k">${esc(L("GiveTo"))}</span><span><select data-set="owner" data-fk="owner" aria-label="${esc(L("GiveTo"))}"><option value="">${esc(L("Nobody"))}</option>${[...game.users].filter(u => !u.isGM).map(u => `<option value="${esc(u.id)}"${s.owner === u.id ? " selected" : ""}>${esc(u.name)}</option>`).join("")}</select></span><span></span></div>` : "";
      const notes = [];
      if (R.hasFeat(s, R.I.heritageSword)) notes.push(tip(esc(L("NoteHeritage")), "wait"));
      if (/^\d/.test(n?.die ?? "")) notes.push(tip(esc(L("NoteTwoDice")), "wait"));
      if (R.talentsOf(s).includes("animal-companion") && !this.actor) notes.push(tip(esc(L("NoteCompanion"))));
      if (this.actor) notes.push(tip(esc(L("NoteUpdate")), "wait"));
      const ok = !fix.length;
      const nums = ok ? tip(`<b>${esc(L("NumbersOnSheet"))}</b> ${esc(L("NumbersLine", { ac: n.ac, pd: n.pd, md: n.md, hp: n.hp, rec: n.rec, die: `${n.dieShown}${n.recBonus ? signed(n.recBonus) : ""}`, init: signed(n.init) }))}`, "ok") : "";
      return this.head(ok ? L("Ready") : L("ToFix", { n: fix.length }), ok, L(ok ? "Step.rev.Intro" : "RevNotYet")) + this.body(`${id}${todos}<div>${this.review()}${gm}</div><div class="revn">${nums}${notes.join("")}</div>`);
    }
    groupLabel(id) { const g = this.groups.find(x => x.id === id); return g ? L(`Group.${id}`, { what: g.parent ? this.parentName(g) : "" }) : ""; }
    review() {
      const s = this.s, c = R.classOf(s), kin = R.kinOf(s), dn = id => describe(id, s).name;
      const names = (g, sep = ", ") => g.picks.map(p => { const o = g.options.find(x => x.id === p); return o.item ? dn(o.item) : L(`Opt.${g.id}.${o.id}.Name`); }).join(sep);
      const by = step => this.groups.filter(g => g.step === step && g.picks.length);
      const none = `<small>${esc(L("NothingYet"))}</small>`;
      const rows = [
        ["cls", c ? esc([className(s), ...by("cls").map(g => names(g))].join(" \u00b7 ")) : none],
        ["kin", kin ? esc([kin.name, ...by("kin").map(g => names(g))].join(" \u00b7 ")) : none],
        ["ab", R.scoresSet(s) ? R.AB.map(k => `${esc(L(`Ab.${k}.Short`))} ${R.scoreOf(s, k)} <small>(${signed(R.mod(R.scoreOf(s, k)))})</small>`).join(" \u00b7 ") : none],
        ["tal", by("tal").length ? by("tal").map(g => (g.parent ? `<small>${esc(L(`Group.${g.id}`, { what: this.parentName(g) }))}: ${esc(names(g))}</small>` : esc(names(g)))).join("<br>") : none],
        ["pow", c ? (by("pow").length ? by("pow").map(g => esc(names(g))).join(" \u00b7 ") : `<small>${esc(L("NothingToPick"))}</small>`) : none],
        ["feat", s.feats.length ? esc(s.feats.map(f => dn(f.item)).join(", ")) : this.st.feat.state === "wait" ? `<small>${esc(L("LeftForLater"))}</small>` : none],
        ["out", s.out.trim() ? `<i>${esc(s.out.trim())}</i>` : this.st.out.state === "wait" ? `<small>${esc(L("LeftForLater"))}</small>` : none],
        ["bg", s.bgs.length ? esc(s.bgs.map(b => `${b.name || "?"} +${b.pts}`).join(" \u00b7 ")) : none],
        ["ico", R.iconSpent(s) ? esc(D.ICONS.filter(i => s.icons[i.id]).map(i => `${iconLabel(i)}, ${L(`Rel.${s.icons[i.id].t}`).toLowerCase()} ${s.icons[i.id].n}`).join(" \u00b7 ")) : none],
        ["gear", c && R.gearOf(s).armor ? esc([L(`Armor.${R.gearOf(s).armor}`), R.gearOf(s).shield ? L("Gear.Shield") : "", weaponName(s, R.gearOf(s).melee), R.gearOf(s).dual ? L("Gear.SecondWeapon") : "", weaponName(s, R.gearOf(s).ranged), L("Potion")].filter(Boolean).join("; ")) : none]
      ];
      return rows.map(([k, v]) => `<div class="rv"><span class="k">${esc(L(`Step.${k}.Name`))}</span><span>${v}</span><button type="button" class="lnk" data-b="go" data-id="${k}" data-fk="ch-${k}" aria-label="${esc(L("ChangeWhat", { what: L(`Step.${k}.Name`) }))}">${esc(L("Change"))}</button></div>`).join("");
    }

    /* ---- the hero so far ---- */

    summary() {
      const s = this.s, n = this.n, kin = R.kinOf(s), ready = n?.ready, lib = this.library === "ready";
      const was = k => (this.was[k] !== undefined ? `<span class="chg ${(k === "init" ? n.init : n[k]) < this.was[k] ? "dn" : ""}">${esc(L("Was", { n: this.was[k] }))}</span>` : "");
      const why = `title="${esc(L("WhyTitle"))}"`;
      const who = `<div class="who"><input class="inp" type="text" data-in="name" data-fk="name" value="${esc(s.name)}" placeholder="${esc(L("NamePlaceholder"))}" aria-label="${esc(L("Name"))}"><div class="sub">${esc([kin?.name, s.cls ? className(s) : ""].filter(Boolean).join(" ") || L("NewHero"))}, ${esc(L("Level1").toLowerCase())}</div></div>`;
      const num = (k, draw, cls = "") => `<button type="button" class="shield ${k}${this.was[k] !== undefined ? " new" : ""}" data-b="why" data-k="${k}" data-fk="why-${k}" ${why}>${was(k)}${draw(ready ? n[k] : "\u2013", cls)}<span class="lab">${k === "hp" ? esc(L("HitPoints")) : k.toUpperCase()}</span></button>`;
      const defs = `<div class="defs">${num("pd", shield)}${num("ac", shield, "big")}${num("md", shield)}${num("hp", heart)}</div>`;
      const six = `<div class="abm">${R.AB.map(k => `<div><b>${ready ? signed(n.mods[k]) : "\u2013"}</b>${esc(L(`Ab.${k}.Short`).toUpperCase())}</div>`).join("")}</div>`;
      const line = (label, html, k = "") => `<${k ? `button type="button" data-b="why" data-k="${k}" data-fk="why-${k}" ${why}` : "div"} class="ln"><span>${esc(label)}</span><span>${html}</span></${k ? "button" : "div"}>`;
      const b = x => `<b>${esc(x)}</b>`;
      let lines = n ? line(L("RecoveriesWord"), `${b(n.rec)}, ${esc(L("Each"))} ${b(ready ? n.dieShown + (n.recBonus ? signed(n.recBonus) : "") : n.die)}`) : "";
      if (ready && lib) {
        const sp = R.spellAbility(s), at = (k, kind) => { const a = basicAttack(s, kind); return a ? line(L(kind), `${b(a.attack)} ${esc(L("VsAC"))}, ${n.gear[k] ? b(a.dmg) : esc(L("NoWeaponYet"))}`, k) : ""; };
        if (sp) lines += line(L("Spells"), b(signed(n.mods[sp] + 1 + n.pen.all + n.pen.spells)));
        lines += at("melee", "Melee") + at("ranged", "Ranged");
      }
      if (ready) lines += line(L("InitiativeWord"), `${b(signed(n.init))}${this.was.init !== undefined ? ` <small>${esc(L("Was", { n: signed(this.was.init) }))}</small>` : ""}`, "init");
      const box = this.why && ready ? this.whyBox(this.why) : "";
      const note = !s.cls ? L("PickClassFirst") : !ready ? L("SetAbilities") : n.gear.assumed ? L("AcAssumes", { armor: L(`Armor.${n.gear.armor}`) }) : "";
      const art = s.img ? `background-image:url('${s.img.replace(/\\/g, "/").replace(/['"()]/g, c => `%${c.charCodeAt(0).toString(16)}`)}')` : s.cls ? classArt(s.cls, { ratio: 1.6, cy: .27, zoom: .66 }) : "";
      return `<aside class="sum l13g-dk" aria-label="${esc(L("HeroSoFar"))}"><div class="fig${s.img ? " own" : ""}" style="${esc(art)}"></div><div class="sumsc">${who}<button type="button" class="portrait" data-b="image" data-fk="portrait" title="${esc(L("PickPortrait"))}"><span>${esc(L("PickPortrait"))}</span></button><div class="rest">${defs}${box}${six}<div class="lns">${lines}</div>${note ? `<p class="sumnote">${esc(note)}</p>` : ""}</div></div></aside>`;
    }
    whyBox(k) {
      const s = this.s, n = this.n, m = n.mods, Ab = x => `${L(`Ab.${x}.Short`)} ${signed(m[x])}`;
      const row = (a, b, small = "") => `<div class="r"><span>${esc(a)}${small ? ` <small>${esc(small)}</small>` : ""}</span><b>${esc(b)}</b></div>`;
      const tot = (a, b) => `<div class="r tot"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
      const mid = (ks, v) => row(L("MiddleOf"), signed(v), ks.map(Ab).join(", "));
      const lvl = row(L("Level"), "+1");
      let rows = "", title = "";
      if (k === "ac") { title = `AC ${n.ac}`; rows = row(`${L(`Armor.${n.gear.armor}`)}, ${className(s)}`, n.acBase) + (n.acShield ? row(L("Gear.Shield"), "+1") : "") + (n.acDual ? row(L("Gear.SecondWeapon"), "+1") : "") + mid(["con", n.acDex, "wis"], n.acMid) + lvl + tot("AC", n.ac); }
      if (k === "pd") { title = `PD ${n.pd}`; rows = row(className(s), n.pdBase) + mid(["str", "con", n.pdDex], n.pdMid) + lvl + tot("PD", n.pd); }
      if (k === "md") { title = `MD ${n.md}`; rows = row(className(s), n.mdStart) + n.mdWhy.map(([w, v]) => row(L(`Part.${w}`), signed(v))).join("") + mid(["int", "wis", "cha"], n.mdMid) + lvl + tot("MD", n.md); }
      if (k === "init") { title = `${L("Init")} ${signed(n.init)}`; rows = row(L(`Ab.${n.pdDex}.Name`), signed(m[n.pdDex])) + lvl + (n.initExtra ? row(L("Part.Extra"), signed(n.initExtra)) : "") + tot(L("Init"), signed(n.init)); }
      if (k === "hp") { title = `${L("HitPoints")} ${n.hp}`; rows = row(className(s), n.hpBase) + row(L("Ab.con.Name"), signed(m.con)) + row(L("Times3"), "\u00d73", `(${n.hpBase} ${m.con < 0 ? "\u2212" : "+"} ${Math.abs(m.con)}) \u00d7 3`) + (n.tough ? row(L("Part.Toughness"), signed(n.tough)) : "") + tot(L("HitPoints"), n.hp) + row(L("StaggeredAt"), n.staggered, L("RoundedDown")) + n.recWhy.map(([w, v]) => row(`${L("Recoveries")}: ${L(`Part.${w}`)}`, signed(v))).join(""); }
      if (k === "melee" || k === "ranged") {
        const a = basicAttack(s, k === "melee" ? "Melee" : "Ranged"), cell = n.gear[k];
        const ab = k === "melee" ? R.meleeAbility(s).hit : R.rangedAbility(s);
        title = `${L(k === "melee" ? "Melee" : "Ranged")} ${a?.attack ?? ""}`;
        rows = row(L(`Ab.${ab}.Name`), signed(m[ab])) + lvl + (n.pen.armor ? row(L(`Armor.${n.gear.armor}`), signed(n.pen.armor)) : "") + (n.pen.shield ? row(L("Gear.Shield"), signed(n.pen.shield)) : "") + (n.pen[k] ? row(weaponName(s, cell), signed(n.pen[k])) : "") + tot(L("AttackWord"), a?.attack ?? "") + (cell ? row(L("Damage"), a?.dmg ?? "", weaponName(s, cell)) : "");
      }
      return `<div class="whyb"><div class="h"><span>${esc(title)}</span><button type="button" data-b="why" data-k="${k}" data-fk="whyx" aria-label="${esc(L("CloseWhy"))}">${G.x(16)}</button></div>${rows}</div>`;
    }
  };
  return Klass;
}

const ORDER = ["melee-s1", "melee-l1", "melee-h1", "melee-s2", "melee-l2", "melee-h2", "thrown-s", "thrown-l", "crossbow-s", "crossbow-l", "crossbow-h", "bow-l", "bow-h"];
const tip = (html, kind = "", button = "") => `<div class="tip ${kind}"><span class="i">${kind === "again" || kind === "bad" ? G.again(18) : kind === "ok" ? G.check(18) : kind === "wait" ? G.wait(18) : G.info(18)}</span><span>${html}</span>${button || "<span></span>"}</div>`;
const btn = (what, label, attrs = "") => `<button type="button" class="btn sm" data-b="${what}"${/data-fk/.test(attrs) ? "" : ` data-fk="b-${what}"`} ${attrs}>${esc(label)}</button>`;
const feat = html => `<div class="ft"><span class="a" title="${esc(L("AdventurerFeat"))}">A</span><span>${esc(L("FeatLater"))} ${html}</span></div>`;
const tile = ({ b, id, on, name, tag = "", warn = "", art = "", hint = "" }) => `<button type="button" class="tile ${on ? "on" : ""}" data-b="${b}" data-id="${id}" data-fk="t-${id}" aria-pressed="${on}" title="${esc(hint)}"><span class="ban"><span class="in"><span class="art" style="${esc(art)}"></span>${tag ? `<span class="nm">${esc(name)}</span><span class="ln">${esc(tag)}</span>` : ""}</span></span>${tag ? "" : `<span class="nm">${esc(name)}</span><span class="ln">${esc(warn)}</span>`}</button>`;
/** The size asked for, or what the screen has. */
const fit = (width, height) => ({ width: Math.min(width, Math.max(700, globalThis.innerWidth - 20)), height: Math.min(height, Math.max(520, globalThis.innerHeight - 20)) });
/** Worth listing as "yours": not the basic attacks (they are in the hero's panel), and an entry that is only a feat when the hero has it. */
const yours = (s, id) => { const n = lib(id)?.name ?? ""; return !/Basic (Melee|Ranged) Attack/.test(n) && (!/^\w+ Feat: /.test(n) || R.hasFeat(s, id, R.featKeys(id)[0])); };
const show = (k, v) => (["init", "disengage", "penalty"].includes(k) ? signed(v) : String(v).replace(/-/g, "\u2212"));
/** The numbers that a change moved, with their old value. */
const moved = (a, b) => (a?.ready && b?.ready ? Object.fromEntries(["ac", "pd", "md", "hp", "init"].filter(k => a[k] !== b[k]).map(k => [k, a[k]])) : {});
const takenCopies = (s, vals, v) => R.AB.filter(a => s.ab.base[a] === v).length;
const copiesUpTo = (vals, i) => vals.slice(0, i + 1).filter(x => x === vals[i]).length;

/** A finished hero's own id: a copy of a hero carries the same state. */
const windowId = (s, actor) => `lucd20-hero-builder-${actor?.id ?? s.id}`;
/** Open the builder: a new hero, an unfinished one (its state), or a finished one (its actor). */
export function openBuilder(state = null, { actor = null } = {}) {
  const s = state ?? R.newState(foundry.utils.randomID());
  const id = windowId(s, actor);
  const open = foundry.applications.instances?.get?.(id);
  if (open) { open.bringToFront?.(); return open; }
  const app = new (builderClass())(s, { actor });
  app.render({ force: true });
  return app;
}
