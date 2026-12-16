import { localize } from "../../core/constants.js";

/* Small helpers shared by the Skill Challenge windows (GM runner, players' window, editor). */

export const FLAG = "skillChallenge";
/** World setting the GM's client writes for players: only what they may know (engine: publicView). */
export const PUBLIC_KEY = "skillChallenge_public";

export const esc = value => Handlebars.escapeExpression(String(value ?? ""));
export const L = (key, data) => localize(`LUCD20.SkillChallenge.${key}`, data);
export const signed = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

export const skillIds = () => Object.keys(CONFIG.DND4E?.skills ?? {});

export function skillLabel(id) {
	const label = CONFIG.DND4E?.skills?.[id]?.label;
	return label ? game.i18n.localize(label) : id;
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/**
 * Successes and failures: a big count and a row of square pips each (v0.100.0, owner's pick: the Chronicle
 * look with square pips, PLAN §32.6). `def` needs successes / failures; `st` the counts. `stages` (GM only:
 * players never get the stages) groups the success pips by stage, each labelled under its pips.
 */
export function tallyHTML(def, st, { stages = null, current = -1 } = {}) {
	const pip = (on, cls) => `<i class="pip ${cls}${on ? " on" : ""}"></i>`;
	const count = (n, max) => `<b class="count">${Math.min(n, max)}<small>/${max}</small></b>`;
	let successes;
	if (stages?.length) {
		let start = 0;
		const groups = stages.map((stage, i) => {
			const last = i === stages.length - 1;
			const size = Math.max(0, Math.min(last ? def.successes - start : (stage.successes || 0), def.successes - start));
			const from = start;
			start += size;
			const pips = Array.from({ length: size }, (_, k) => pip(from + k < st.successes, "success")).join("");
			return size ? `<span class="group${i === current ? " current" : ""}${start <= st.successes ? " done" : ""}"><span class="pips">${pips}</span><span class="stage">${ROMAN[i] ?? i + 1} · ${esc(stage.name)}</span></span>` : "";
		}).join("");
		successes = `<span class="groups">${groups}</span>`;
	} else {
		successes = `<span class="pips">${Array.from({ length: def.successes }, (_, i) => pip(i < st.successes, "success")).join("")}</span>`;
	}
	const failures = Array.from({ length: def.failures }, (_, i) => pip(i < st.failures, "failure")).join("");
	return `<div class="lucd20-sc-tally">
		<span class="track success">${count(st.successes, def.successes)}<span class="col"><span class="label">${L("Successes")}</span>${successes}</span></span>
		<span class="track failure"><span class="col"><span class="label">${L("Failures")}</span><span class="pips">${failures}</span></span>${count(st.failures, def.failures)}</span>
	</div>`;
}

/** The DC in a seal (GM only). */
export function sealHTML(dc, rising, tooltip = "") {
	return `<span class="seal chip dc${rising ? " rising" : ""}" ${tooltip ? `data-tooltip="${esc(tooltip)}"` : ""}><small>${L("DCLabel")}</small><b>${dc}</b>${rising ? `<i class="fa-solid fa-arrow-trend-up"></i>` : ""}</span>`;
}

/** The players' word for how hard a skill is, with a three-bar meter. */
export function difficultyHTML(difficulty) {
	const n = { easier: 1, easy: 1, medium: 2, hard: 3, harder: 3 }[difficulty] ?? 0;
	return `<span class="chip diff ${esc(difficulty)}" data-tooltip="${esc(L("Difficulty.Hint"))}"><span class="bars">${[1, 2, 3].map(k => `<i${k <= n ? ` class="on"` : ""}></i>`).join("")}</span>${L(`Difficulty.${difficulty}`)}</span>`;
}

/** A row of character portraits; click one to choose who rolls. */
export function portraitsHTML(actors, activeId) {
	return `<div class="lucd20-sc-pcs" role="radiogroup" aria-label="${esc(L("Character"))}">
		${actors.length ? actors.map(a => `<button type="button" class="pc${a.id === activeId ? " active" : ""}" role="radio" aria-checked="${a.id === activeId}" data-action="pick" data-actor="${esc(a.id)}" data-tooltip="${esc(a.name)}">
			<img src="${esc(a.img || "icons/svg/mystery-man.svg")}" alt=""><span>${esc(a.name)}</span></button>`).join("") : `<span class="label">${L("NoCharacters")}</span>`}
	</div>`;
}
