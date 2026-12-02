import { MODULE_ID, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { convertDc, levelDc } from "../../conversion/dc.js";

/**
 * Adventure Conversion (unfinished; PLAN §23, §25). GM only.
 *
 * The Foundry side of converting 1e adventures. So far only the DC converter: a 1e DC (PF1e or
 * SF1e) at a party level → the 2e DC, the minimum proficiency and the difficulty, from the owner's
 * sheet (`scripts/conversion/dc.js`, the same numbers the Claude-session tools use). Still to come
 * (§25.5): the Conversion Review + Build window, the journal audit, NPC drafts.
 */

const t = (key, data) => localize(`LUCD20.Conversion.${key}`, data);
const esc = value => Handlebars.escapeExpression(String(value ?? ""));

function resultHtml(dc1e, level, source) {
  if (!Number.isFinite(dc1e) || !Number.isFinite(level)) return `<span class="hint">${t("EnterNumbers")}</span>`;
  const r = convertDc(dc1e, level, source);
  return `<strong>${t("Result", { dc: r.dc })}</strong>
    <span>${t(`Proficiency.${r.proficiency}`)} · ${t(`Difficulty.${r.difficulty}`)}</span>
    <span class="hint">${t("Maths", { level: Math.round(level), base: levelDc(level), offset: r.offset >= 0 ? `+${r.offset}` : r.offset })}</span>
    ${r.capped ? `<span class="hint">${t("Capped")}</span>` : ""}`;
}

async function openConverter(feature) {
  const { DialogV2 } = foundry.applications.api;
  const level = feature.get("level");
  const source = feature.get("source");
  const options = ["pf1e", "sf1e"].map(s => `<option value="${s}" ${s === source ? "selected" : ""}>${esc(t(`Source.${s}`))}</option>`).join("");
  const content = `<div class="lucd20-conv">
      <label>${t("Dc1e")} <input type="number" name="dc" min="0" max="80" step="1" autofocus></label>
      <label>${t("Level")} <input type="number" name="level" min="0" max="25" step="1" value="${level}"></label>
      <label>${t("SourceLabel")} <select name="source">${options}</select></label>
      <div class="lucd20-conv-result">${resultHtml(NaN, level, source)}</div>
    </div>`;
  await DialogV2.wait({
    window: { title: t("Title"), icon: "fa-solid fa-right-left" },
    position: { width: 380 },
    content,
    buttons: [{ action: "close", label: t("Close"), default: true }],
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog.element ?? event?.target?.element;
      const form = root?.querySelector(".lucd20-conv");
      if (!form) return;
      const update = () => {
        const dc = parseFloat(form.querySelector("[name=dc]").value);
        const lvl = parseFloat(form.querySelector("[name=level]").value);
        const src = form.querySelector("[name=source]").value;
        form.querySelector(".lucd20-conv-result").innerHTML = resultHtml(dc, lvl, src);
        if (Number.isFinite(lvl) && lvl !== feature.get("level")) feature.set("level", Math.round(lvl));
        if (src !== feature.get("source")) feature.set("source", src);
      };
      form.addEventListener("input", update);
      form.addEventListener("change", update);
    }
  });
}

defineFeature({
  id: "adventureConversion",
  category: "pf2e",
  systems: ["pf2e"],
  gmOnly: true,
  unfinished: true,
  defaultEnabled: false,
  settings: {
    level: { kind: "number", default: 1 },
    source: { kind: "select", choices: { pf1e: "LUCD20.Conversion.Source.pf1e", sf1e: "LUCD20.Conversion.Source.sf1e" }, default: "pf1e" }
  },

  enable(feature) {
    const module = game.modules.get(MODULE_ID);
    if (module?.api) {
      module.api.conversion = { convertDc, levelDc, open: () => openConverter(feature) };
      feature.onCleanup(() => { delete module.api.conversion; });
    }
  },

  renderPanel() {
    return `<div class="lucd20-conv-panel">
      <button type="button" data-action="featureAction" data-feature="adventureConversion" data-feature-action="open">
        <i class="fa-solid fa-right-left"></i> ${t("Open")}</button>
      <span class="hint">${t("PanelHint")}</span>
    </div>`;
  },

  hubActions: {
    open: feature => { if (feature.isEnabled) openConverter(feature); else ui.notifications.info(t("TurnOnFirst")); }
  },

  onSettingChange() {}
});

export const _test = { resultHtml, openConverter };
