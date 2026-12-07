import { sectionTexts } from "../movement/parse.mjs";

/*
 * Monster powers (owner, 2026-12-07: "automate all creatures from Slaying Stone, one by one"), read from the
 * power's text so the same wording in any monster works (the compendium's too). English only for now: the
 * owner's monsters are in English. Pure functions (no Foundry calls), tested in test 86.
 *
 *   hitRidersFor(item)      conditions, ongoing damage and defence penalties a hit leaves on the target, with
 *                           their duration; "the target is marked"; "the target marks the ankheg"
 *   damageAltFor(item)      "1d6 + 5 damage, or 2d6 + 5 against a prone target" → the extra dice and when
 *   attackAltFor(item)      "+10 vs. AC, or +12 while the drake is bloodied" → +2 while bloodied
 *   splashFor(item)         "one creature within 5 squares of the target takes 5 lightning damage"
 */

const AP = "['’]";
const CONDITIONS = ["dazed", "stunned", "slowed", "immobilized", "weakened", "blinded", "deafened", "restrained", "dominated"];
const COND_RE = new RegExp(`\\b(${CONDITIONS.join("|")})\\b`, "gi");
const DEFENCES = { ac: "ac", "armor class": "ac", fortitude: "fort", reflex: "ref", will: "wil" };
const DAMAGE_TYPES = ["acid", "cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder"];

const clean = (t) => String(t ?? "").replace(/[–—−]/g, "-").replace(/\s+/g, " ").trim();
/** Sentences of a text ("1d8 damage. The target…" → two). */
const sentences = (t) => clean(t).split(/(?<=[.!])\s+(?=[A-Z])/).filter(Boolean);

/**
 * The duration a sentence gives: "saveEnd", "endOfUserTurn" (until the end of the attacker's next turn),
 * "endOfTargetTurn", "endOfEncounter", "grab" (until the grab ends), or null.
 */
export function durationOf(text) {
	const t = clean(text);
	if (/\(save ends/i.test(t)) return "saveEnd";
	if (/until the grab ends/i.test(t)) return "grab";
	if (/until the end of the encounter/i.test(t)) return "endOfEncounter";
	if (new RegExp(`until the end of (?:the target${AP}s|its|his|her|their) next turn`, "i").test(t)) return "endOfTargetTurn";
	if (new RegExp(`until the end of [^.]*?${AP}s next turn|until the end of your next turn`, "i").test(t)) return "endOfUserTurn";
	if (/until the start of (?:the target|its)/i.test(t)) return "startOfTargetTurn";
	if (/until the start of/i.test(t)) return "startOfUserTurn";
	return null;
}

/**
 * Riders of the Hit line: [{ statuses, dots: [{ amount, types }], changes: [{ defence, value }], duration,
 * text, originSquare }] plus { mark: duration } and { marksOther: { name, duration } }.
 * One entry per sentence part with its own duration ("slowed and takes ongoing 5 acid damage (save ends
 * both)" is one entry). Prone and grabbed are left to the existing riders (movement/parse.mjs).
 */
export function hitRidersFor(item) {
	const hit = sectionTexts(item).hit;
	return ridersIn(hit);
}

export function ridersIn(text) {
	const out = [];
	for (const sentence of sentences(text)) {
		// "…, and the target is dazed until the end of Krayd's next turn." Clauses split where a new duration starts.
		for (const part of sentence.split(/(?<=\))\s*,\s*(?:and\s+)?/)) {
			const entry = riderIn(part);
			if (entry) out.push(entry);
		}
	}
	return out;
}

function riderIn(part) {
	const duration = durationOf(part);
	const marked = new RegExp(`\\bthe target is marked\\b`, "i").test(part);
	const marksOther = part.match(/\bthe target marks (?:the |an? )?([a-z][\w\s-]*?)(?=\s*\(|\s+until|[.,]|$)/i);
	const statuses = [...new Set([...part.matchAll(COND_RE)].map((m) => m[1].toLowerCase()))]
		// "against a dazed target", "while slowed" are conditions of the attack, not riders
		.filter((s) => !new RegExp(`(against|while|if)\\s+(?:a|an|the)?\\s*${s}`, "i").test(part));
	const dots = [...part.matchAll(new RegExp(`ongoing (\\d+)(?: (${DAMAGE_TYPES.join("|")})(?: and (${DAMAGE_TYPES.join("|")}))?)? damage`, "gi"))]
		.map((m) => ({ amount: m[1], types: [m[2], m[3]].filter(Boolean).map((x) => x.toLowerCase()) }));
	const changes = [...part.matchAll(/-(\d+) penalty to (AC|Armor Class|Fortitude|Reflex|Will|all defenses)/gi)].flatMap((m) => {
		const what = m[2].toLowerCase();
		const keys = what === "all defenses" ? ["ac", "fort", "ref", "wil"] : [DEFENCES[what]];
		return keys.map((defence) => ({ defence, value: -Number(m[1]) }));
	});
	const originSquare = /\bin the origin square\b/i.test(part);
	if (marked) return { mark: duration ?? "endOfUserTurn", text: part };
	if (marksOther) return { marksOther: { name: marksOther[1].trim(), duration: duration ?? "saveEnd" }, text: part };
	if (!statuses.length && !dots.length && !changes.length) return null;
	return { statuses, dots, changes, duration: duration ?? "saveEnd", text: part, originSquare, cumulative: /\bcumulative\b/i.test(part) };
}

/* -------------------------------------------- */
/*  "X damage, or Y <when>"                       */
/* -------------------------------------------- */

const FORMULA = /(\d+d\d+(?:\s*\+\s*\d+)?|\d+)/;

function dice(formula) {
	const m = clean(formula).match(/^(?:(\d+)d(\d+))?\s*(?:\+?\s*(\d+))?$/);
	if (!m) return null;
	return { n: Number(m[1] ?? 0), d: Number(m[2] ?? 0), k: Number(m[3] ?? 0) };
}

/** "2d6 + 5" − "1d6 + 5" = "1d6"; "5" − "4" = "1". Null when the dice differ in size. */
export function formulaDiff(base, alt) {
	const a = dice(base), b = dice(alt);
	if (!a || !b) return null;
	if (a.n && b.n && a.d !== b.d) return null;
	const n = b.n - a.n, k = b.k - a.k, d = b.d || a.d;
	if (n < 0 || k < 0 || (!n && !k)) return null;
	return [n ? `${n}d${d}` : "", k ? String(k) : ""].filter(Boolean).join(" + ");
}

/** The condition of an "or …" clause: { kind: "prone" | "combatAdvantage" | "bloodied" | "moved", squares }. */
export function whenOf(text) {
	const t = clean(text);
	if (/against a prone target/i.test(t)) return { kind: "prone" };
	if (/has combat advantage against the target/i.test(t)) return { kind: "combatAdvantage" };
	if (/\bwhile (?:[\w\s]+ is )?bloodied\b/i.test(t)) return { kind: "bloodied" };
	const moved = t.match(/moved at least (\d+) squares this turn/i);
	if (moved) return { kind: "moved", squares: Number(moved[1]) };
	return null;
}

/** { extra, when, text } for "1d6 + 5 damage, or 2d6 + 5 against a prone target". */
export function damageAltFor(item) {
	const hit = clean(sectionTexts(item).hit);
	const T = `(?: (?:${DAMAGE_TYPES.join("|")})(?: and (?:${DAMAGE_TYPES.join("|")}))?)?`;
	const m = hit.match(new RegExp(`^${FORMULA.source}${T} damage,? or ${FORMULA.source}${T}(?: damage)? ([^.]*)`, "i"));
	if (!m) return null;
	const when = whenOf(m[3]);
	const extra = formulaDiff(m[1], m[2]);
	return when && extra ? { extra, when, text: clean(m[3]).replace(/^(damage\s+)/i, "") } : null;
}

/** { bonus, when } for an attack line "+10 vs. AC, or +12 while the drake is bloodied". */
export function attackAltFor(item) {
	const line = clean(item?.system?.attack?.detail);
	const m = line.match(/\+(\d+) vs\.? [\w]+,? or \+(\d+) ([^;.]*)/i);
	if (!m) return null;
	const when = whenOf(m[3]);
	const bonus = Number(m[2]) - Number(m[1]);
	return when && bonus > 0 ? { bonus, when } : null;
}

/** "one creature within 5 squares of the target takes 5 lightning damage" → { range, amount, type }. */
export function splashFor(item) {
	const hit = clean(sectionTexts(item).hit);
	const m = hit.match(new RegExp(`one (?:other )?(creature|enemy) within (\\d+) squares? of the target takes (\\d+(?:d\\d+)?(?: \\+ \\d+)?)(?: (${DAMAGE_TYPES.join("|")}))? damage`, "i"));
	return m ? { who: m[1].toLowerCase(), range: Number(m[2]), amount: m[3], type: m[4]?.toLowerCase() ?? "" } : null;
}

/* -------------------------------------------- */
/*  Powers with their own code (specials.mjs)     */
/* -------------------------------------------- */

const powerText = (item) => clean([item?.system?.effect?.detail, item?.system?.hit?.detail, item?.system?.description?.value]
	.map((t) => String(t ?? "").replace(/<[^>]+>/g, " ")).join(" "));

/** Text patterns of the powers specials.mjs handles, by key. */
export const SPECIAL_PATTERNS = {
	// E1 Ravenous Wolf, Drag Away
	dragAway: /moves? (?:up to )?half (?:its|his|her) speed and pulls? (?:a|the) creature (?:it|he|she) (?:has grabbed|is grabbing) with (?:it|him|her)/i,
	// E6 Ankheg, Gnaw and Scuttle (after the hit)
	shiftPull: /then shifts (\d+) squares? and pulls the target to a square adjacent to its new (?:location|position|space)/i,
	// E6 Speelock, Animus Rays (after the attack)
	allyBasicInBurst: /one ally in the (?:burst|blast|area) can make a (?:melee )?basic attack as a free action/i,
	// E7 Rort, Chaotic Tome
	rollTable: /roll a d(\d+) to determine which of the following powers/i,
	// E7 Rort, Page of Summoning
	summon: /\ban? ([a-z][\w\s-]*?) appears in a square adjacent to [^.]*\.\s*roll initiative for/i,
	// E8 Goblin Beast Marshal, Command the Predator
	commandBeast: /one allied beast within (\d+) squares of [^.]*? can (?:use a free action to )?shift half its speed and make a melee (?:basic )?attack/i,
	// E8 Goblin Beast Marshal, Block the Escape
	blockEscape: /the [\w\s]+? and one allied beast within (\d+) squares of the triggering enemy can each shift half (?:its|their) speed/i,
	// E8 Wolf Packmate, Predator's Strafe; E12 Goblin Warrior, Mobile Ranged Attack
	moveAndAttack: /(shifts|moves) (?:up to )?half its speed(?: and makes a melee basic attack at any point during that move|\. at any point during that movement, it makes one ranged attack)/i,
	// E11 Kiris Hoyt, Wererat Waltz; E13 Orc Slasher, Two-Scar Step
	basicShiftBasic: /makes a melee basic attack(?: against two different creatures, with a -(\d+) penalty to the attack rolls\. (?:it|he|she) can shift half (?:its|his|her) speed between the attacks|, shifts half (?:its|his|her) speed, and makes another melee basic attack)/i,
	// E11 Triflik, Power of the Blade
	altDefence: /uses ([^.]+?) and targets (?:his|her|its) choice of (Fortitude|Reflex|Will|AC) or (Fortitude|Reflex|Will|AC) instead of (?:AC|Fortitude|Reflex|Will)/i,
	// E12 Hu-Jat, Commander's Call (no attack roll)
	markBurst: /close burst (\d+) \((?:each )?enem(?:y|ies) in (?:the )?burst\)\.? each target is marked until the end of [^.]*? next turn/i,
	// E13 Orc Bludgeoner, Shield Push
	shieldPush: /pushes the target (\d+) squares?, then shifts (\d+) squares? into the space that the target left/i,
	// E13 Vohx, Strike Fear (after the attack)
	basicAfterHit: /makes a melee basic attack against one creature (?:he|she|it) hit with this power/i,
	// E13 Vohx, Eye of Leadership
	allyBoost: /one ally in [^.]*?line of sight gains a \+(\d+) bonus to attack rolls and saving throws until [^.]*? uses this power again or until (?:he|she|it) drops to 0 hit points/i,
};

const FACES = { "⚀": 1, "⚁": 2, "⚂": 3, "⚃": 4, "⚄": 5, "⚅": 6 };
/** "Chaotic Tome rolled ⚂ ⚃." → [3, 4] when the requirement names this parent power, else null. */
export function rolledFaces(requirement, parentName) {
	const t = String(requirement ?? "");
	const i = t.toLowerCase().indexOf(String(parentName).toLowerCase());
	if (i < 0 || !/\brolled\b/i.test(t)) return null;
	const rest = t.slice(i + parentName.length);
	const faces = [...rest].map((c) => FACES[c]).filter(Boolean);
	for (const m of rest.matchAll(/\b([1-9])(?:\s*[-–]\s*([1-9]))?\b/g)) {
		const a = Number(m[1]), b = Number(m[2] ?? m[1]);
		for (let n = a; n <= b; n++) faces.push(n);
	}
	return faces.length ? [...new Set(faces)] : null;
}

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
/** "can summon no more than three oozes per encounter" → 3 (null when the power says nothing). */
export function perEncounterLimit(text) {
	const m = String(text ?? "").match(/no more than (\w+) [\w\s-]*? per encounter/i);
	return m ? (NUMBERS[m[1].toLowerCase()] ?? (Number(m[1]) || null)) : null;
}

/** The key of the special a power is, or null. */
export function specialOf(item) {
	const t = powerText(item);
	return Object.keys(SPECIAL_PATTERNS).find((k) => SPECIAL_PATTERNS[k].test(t)) ?? null;
}

/* -------------------------------------------- */
/*  Triggers (triggers.mjs) and traits (traits.mjs) */
/* -------------------------------------------- */

const REACTION_ACTIONS = ["free", "reaction", "interrupt", "opportunity", "none", "special"];

/** Trigger kinds of a monster power: [{ kind, range }]. One trigger line can hold two ("… or …"). */
export function monsterTriggersOf(item) {
	const sys = item?.system;
	if (item?.type !== "power" || !sys?.trigger || !REACTION_ACTIONS.includes(sys.actionType)) return [];
	const t = String(sys.trigger).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
	const out = [];
	if (/\ban? (?:adjacent )?enemy shifts away from\b/i.test(t)) out.push({ kind: "shiftsAway" });
	if (/\ban? enemy moves adjacent to\b/i.test(t)) out.push({ kind: "enemyAdjacent" });
	const near = t.match(/\ban? enemy within (\d+) squares? of [^.]*? moves\b/i);
	if (near) out.push({ kind: "enemyNearMoves", range: Number(near[1]) });
	if (/\ban? adjacent enemy attacks a creature guarded by\b/i.test(t)) out.push({ kind: "guardAttacked" });
	if (/\bis missed by an attack\b/i.test(t)) out.push({ kind: "missed" });
	if (/\ban? enemy hits [^.]*? with an opportunity attack\b/i.test(t)) out.push({ kind: "hitByOpportunity" });
	if (/\bis hit by an attack while mounted\b/i.test(t)) out.push({ kind: "hitWhileMounted" });
	if (/\bis (?:first )?bloodied\b/i.test(t)) out.push({ kind: "bloodied" });
	if (/\bdrops to 0 hit points\b/i.test(t)) out.push({ kind: "dropsToZero" });
	if (/\ban? adjacent enemy that is marked by [^.]*? makes an attack that does not include\b/i.test(t)) out.push({ kind: "markedAttacksOther" });
	return out;
}


/** Trait patterns (read from a power's Effect text) traits.mjs acts on. */
export const TRAIT_PATTERNS = {
	// E4 Kobold Dragonshield, Mob Attack
	mob: /\+(\d+) bonus to attack rolls per ([\w-]+) ally adjacent to (?:its|the) target/i,
	// E4 Kobold Guttersnipe, Ramshackle Armor
	ramshackle: /first time (?:the [\w\s]+?|it|he|she) is hit during an encounter[^.]*?\.?[^.]*?-(\d+) penalty to AC until the end of the encounter/i,
	// E5 Scurrying Rat Swarm, Swarm Attack (an aura)
	startAura: /enemy that starts its turn within the aura takes (\d+)(?: (acid|cold|fire|force|lightning|necrotic|poison|psychic|radiant|thunder))? damage(?:,? and the [\w\s]+? (slides|pushes|pulls) it (\d+) squares?)?/i,
	// E5 Scurrying Rat Swarm, Swarm
	forcedImmune: /cannot be pulled, pushed, or slid by melee or ranged attacks/i,
	// E5 Stirge, Bloodsucker
	whileGrabbing: /while grabbing a target, [^.]*?can(?:not|['’]t) attack and gains a \+(\d+) bonus to ([A-Za-z ,]+?)(?:\.|$)/i,
	// E6 Iron Defender, Pursue and Attack
	pursue: /when (?:the [\w\s]+?|it) makes an opportunity attack, it shifts (\d+) squares? before and after the attack/i,
	// E8 Bloodmonger Wolf, Jagged Spikes
	spikes: /whenever an enemy adjacent to (?:the [\w\s]+?|it) attacks it, that enemy takes (\d+)(?: (acid|cold|fire|force|lightning|necrotic|poison|psychic|radiant|thunder))? damage/i,
	// E8 Goblin Beast Marshal, Last Instinct (an aura)
	lastInstinct: /when any allied beast within the aura drops to 0 hit points, the beast can make a (?:melee )?basic attack/i,
	// E11 Kiris Hoyt, Regeneration
	regeneration: /\bregains (\d+) hit points whenever [^.]*? starts (?:its|his|her) turn and has at least 1 hit point/i,
	// E11 Kiris Hoyt, Skirmish; E12 Goblin Warrior, Great Position
	skirmish: /if, on (?:its|his|her) turn, [^.]*? ends (?:its|his|her) move at least (\d+) squares away from (?:its|his|her) starting point, (?:it|he|she) deals (\d+d\d+) extra damage on (?:its|his|her) (melee|ranged) attacks/i,
	// E12 Hu-Jat, Goblin Phalanx Leader
	phalanx: /gains a \+(\d+) bonus to AC while at least one ([\w\s]+?) ally is adjacent to (?:him|her|it)(?:, and each ([\w-]+) ally adjacent to (?:him|her|it) gains a \+(\d+) bonus to AC)?/i,
	// E12 Rage Drake, Raging Mount
	ragingMount: /while the [\w\s]+? is bloodied, its rider gains a \+(\d+) bonus to attack rolls and damage rolls with melee attacks/i,
	// E13 Orc Bludgeoner, Heedless Blood
	heedless: /while bloodied, (?:the [\w\s]+?|it|he|she) takes a -(\d+) penalty to (AC|all defen[cs]es|Fortitude|Reflex|Will)/i,
	// E13 Vohx, Mercenary's Trap (an aura)
	mercenaryTrap: /when any enemy within the aura who is flanked by [^.]*? allies moves willingly, one of the flanking allies can make a melee basic attack against that enemy/i,
};

/** The key of the trait a power is, or null. */
export function traitOf(item) {
	const t = powerText(item);
	return Object.keys(TRAIT_PATTERNS).find((k) => TRAIT_PATTERNS[k].test(t)) ?? null;
}
