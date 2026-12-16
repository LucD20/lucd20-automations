# archmage (13th Age) system: data model, sheets and chat cards, for a sheet/card redesign

Source: `github.com/asacolips-projects/13th-age`, commit `ae40d8d` (2026-11-23), system
`1.42.1`, Foundry 14 only (`src/system.yaml:3`, `:15-18`). It is the same commit as the earlier
automation audit (`LucD20/lucd20-personal`, `notes/13th-age-2e/archmage-audit.md`, private), so that audit's line numbers
still hold. This report does not repeat it. It covers data paths, how the UI is built, and the chat
pipeline.

All `file:line` references are relative to `src/`. The build copies `src/module/**`,
`src/templates/**` and `src/scripts/**` to the system root unchanged
(`scripts/build/constants.mjs:18-28`). So `src/module/rolls/HitEvaluation.mjs` is served at
`/systems/archmage/module/rolls/HitEvaluation.mjs`, and a module can import it. Vue is
bundled into `/systems/archmage/vue/components.vue.es.js` (`vite.config.mjs:39-58`).

Shorthand: **S** = stored in the source document; **D** = derived at prepare time and
overwritten on every prepare, so writing to it does nothing; **D\*** = derived only when an
`automatic` switch is on, otherwise stored; **RD** = exists only in `getRollData()`, not on
`actor.system`.

---

## 1. Actor data paths

Model: the old template.json style, with no DataModel (`template.yaml:1-482`). Actor types are
`character` and `npc` (`template.yaml:2-4`). Both use the `standard` template (`:6-144`).
`character` and `npc` also list a `resources` template (`:148`, `:456`) that is **not defined**.
That is harmless, because each type declares `resources` itself.

Preparation order (`module/actor/actor.js:77-96`):
1. AE weight `pre`
2. `prepareBaseData` (`:98-130`), which calls `_prepareCharacterData` (`:394-757`) or `_prepareNPCData` (`:759-763`)
3. AE weight `default`
4. `prepareDerivedData` (`:342-383`), which applies AE weights `ed` and `std`
5. AE weight `post`

The custom AE weighting is at `:141-325`.

`getRollData(item)` (`:765-920`) builds the `@` shorthands and calls `prepareDerivedData()`
again (`:774`). It reads from the **controlled token's** actor when one matches (`:770-771`).

### 1a. Both PC and NPC (`standard` template)

| Path | Type | S/D | 2e effect | Sheet display |
|---|---|---|---|---|
| `system.attributes.level.value` | Number (0-10 declared; monsters go higher) | S, parsed to int `actor.js:108` | — | PC header input `CharHeader.vue:20-29`; NPC header line plus edit input `NpcHeader.vue:45,55` |
| `system.details.level` | alias object | D, `actor.js:110` (copy of level, "5e style") | — | not shown |
| `system.tierMult` | Number | D, `actor.js:116`, from `CONFIG.ARCHMAGE.tierMultPerLevel` | 2e table ×1/×2/×4/×8 swapped in at `archmage.js:269` (`config.js:503`); 2e "abilMultiplier" incremental uses the next level's value, `actor.js:683-685` | not shown |
| `system.tier` (PC) | 1/2/3 | D, `actor.js:680-682` | — | not shown |
| `system.attributes.hp.value` | Number | S | 2e: dropping to 0 adds a skull (audit, `actor.js:2222-2234`) | PC `CharAttributes.vue:21`; NPC `NpcAttributes.vue:11`; both have a `Progress` bar |
| `system.attributes.hp.max` | Number | PC: **D\*** when `hp.automatic` (`actor.js:692-700`): `(base + max(con.nonKey.mod,0)) × [1,3,4,5,6,8,10,12,16,20,24,28][level (+1 with hp incremental)] + item hp bonus + hp.extra`. NPC: S | — | PC shows text when automatic, input otherwise (`CharAttributes.vue:23-30`); NPC input |
| `system.attributes.hp.temp` | Number | S (temp HP rules in `actor.js:2180-2200`) | — | small input `CharAttributes.vue:32-35`; `NpcAttributes.vue:20-21` |
| `system.attributes.hp.{tempmax,min}` | Number | S, unused by the sheets | — | — |
| `system.attributes.hp.{base,extra,automatic}` | Number/Number/Bool | S | — | Settings tab `CharSettings.vue:22-56` |
| `system.attributes.ac/pd/md.value` | Number | PC: **D**, `actor.js:643-663` = `base` + middle of three `nonKey.lvlmod` (AC: dex/con/wis; PD: dex/con/str; MD: int/cha/wis) + item bonus. NPC: **S**, nothing derived | 2e: `+1` PD/MD from incrementals (`:665-668`); `dexToInt` / `dexToCha` flags (`:636-642`); Grim Determination `+min(skulls,2)` to all three (`:670-677`, stored in `system.grimDeterminationBonus`) | PC: plain text `CharAttributes.vue:41-52`; NPC: inputs `NpcAttributes.vue:30-38` |
| `system.attributes.ac/pd/md.base` | Number | S | 2e class base stats are written here from the class name (`archmage.js:279-283`, setting `automateBaseStatsFromClass`) | PC Settings tab `CharSettings.vue:9-17` |
| `system.attributes.init.value` | Number | S (misc bonus, PC; full initiative bonus, NPC) | — | PC Settings `CharSettings.vue:64`; NPC header line `NpcHeader.vue:40` |
| `system.attributes.init.mod` | Number | **D**. PC `actor.js:347-360` = dex nonKey mod (or int with `dexToInt`, 2e) + `init.value` + level (+1 for the 2e skill/init incremental, + item disengage bonus in 2e). NPC `actor.js:361-363` = `init.value` | yes, see left | PC sidebar `CharInitiative.vue:3` ("+N Initiative", rollable) |
| `system.attributes.escalation.value` | Number | **D**, `actor.js:126-129`, `:365-373` from `ArchmageUtility.getEscalation(game.combat)`; AE weight `ed` can change it (Fear = 0) | — | **not shown on either sheet**. Floating hotbar widget `templates/sidebar/ed-display.html`, `archmage.js:759-787` |
| `system.attributes.standardBonuses.value` | Number | **D**, `actor.js:378-380` = level + ED | — | not shown (roll data `@std`) |
| `system.attributes.attackMod.value` | Number | S (+ AEs, where condition penalties land) | — | PC Settings `CharSettings.vue:83`; roll data `@atk.mod`, added to every attack roll (`ArchmageRolls.mjs:91-109`) |
| `system.attributes.critMod.atk.value` / `.def.value` | Number | S (+AE) | — | PC Settings `CharSettings.vue:87-91` |
| `system.attributes.disengage` | Number, always 11 | S constant (`template.yaml:57`) | — | PC: the "11+ Disengage" link shows **only this value, without the bonus** (`CharAttributes.vue:56`, `:110-114`); NPC `NpcAttributes.vue:56` |
| `system.attributes.disengageBonus` | Number | S (sheet bonus) | — | PC Settings `CharSettings.vue:74`; NPC input `NpcAttributes.vue:59` |
| `system.attributes.saves.bonus` | Number | PC: **D** from equipment `save.bonus` (only when `hp.value <= save.threshold` if one is set), `actor.js:595-600`, `:614`. The stored value is overwritten | — | not shown; added to save rolls `actor.js:940` |
| `system.attributes.saves.disengageBonus` | Number | PC: **D** from equipment, `actor.js:601`, `:615` | 2e: also added to initiative `actor.js:358` | not shown |
| `system.attributes.saves.deathFails.value` | Number | S | — | PC checkboxes `CharAttributes.vue:93-101` (click handler `actor-sheet-v2.js:347`, `:995`) |
| `system.attributes.saves.deathFails.max` | Number | **D**, `actor.js:480-481` = `maxOverride` or 5 (2e) / 4 (1e) | **yes** | number of checkboxes |
| `system.attributes.saves.deathFails.steps[]` | Bool[] | **D**, `actor.js:483-487` | — | checkbox state |
| `system.attributes.saves.deathFails.maxOverride` | Number | S | — | PC Settings `CharSettings.vue:104` |
| `system.attributes.saves.lastGaspFails.{value,steps}` | Number / Bool[4] | value S, steps D `actor.js:489-494` | — | `CharAttributes.vue:103-111` |
| `system.attributes.saves.desperateTriggered` | Bool | S (set by `rechargeDesperate`, `actor.js:1768-1769`) | arc/desperate | not shown |
| `system.details.biography.value` | HTML | S (the template declares `biography` without `value`, `template.yaml:85-87`; the sheet writes `.value`) | — | PC and NPC "Details" tab, ProseMirror editor `CharDetails.vue:4-10` |
| `system.details.alignment` | — | declared, unused by any sheet | — | — |
| `system.resources.spendable.custom1..9.{label,current,max,enabled,rest}` | String/Number/Number/Bool/`none\|quick\|full\|quickreset`… | S | — | resource strip `CharResources.vue:101-109`; enable and rest options in Settings `CharSettings.vue:207-224` |
| `system.attributes.hp` as token bar | — | `primaryTokenAttribute: attributes.hp` (`system.yaml:287`) | — | custom token bar with temp HP `module/actor/token.js:21-80` |

### 1b. Character only

| Path | Type | S/D | 2e effect | Sheet display |
|---|---|---|---|---|
| `system.abilities.{str,dex,con,int,wis,cha}.value` | Number | S | — | sidebar inputs `CharAbilities.vue:15` |
| `…abilities.X.mod` | Number | **D**, `actor.js:498`; then **lowered by the key-modifier pair** (multiclass: both abilities take the lower of the two) `:503-521` | — | not shown directly |
| `…abilities.X.lvl` | Number | D (mod + level, then key-modded), `:499` | — | not shown |
| `…abilities.X.nonKey.{mod,lvlmod,dmg}` | Number | D, `:500`, `:688-690` | 2e tierMult | **this is what the sheet shows**: "Mod" = `nonKey.mod`, "Lvl" = `nonKey.lvlmod` (`CharAbilities.vue:17-18`); the title shows key-mod info |
| `…abilities.X.dmg` | Number | D = tierMult × mod, `:687-690` | 2e tierMult | not shown (roll data `@str.dmg`) |
| `…abilities.X.bonus` | Number | **D**, sum of equipment `attributes.X.bonus`, `:625-630`. **Not added to `value` or `mod`**; only background checks add it (`dice.js:509-510`; deprecated `actor.js:1898`) | — | not shown |
| `system.attributes.keyModifier.{mod1,mod2}` | ability key | S (set from detected classes, `actor.js:2585-2598`) | — | Settings `CharSettings.vue:95-98` |
| `system.attributes.recoveries.value` | Number | S | — | `CharAttributes.vue:64` |
| `system.attributes.recoveries.max` | Number | **D\*** when `recoveries.automatic` = `base` (+ item recoveries bonus in 1e only), `actor.js:703-706` | **yes**: in 2e the item bonus moves into the formula | text or input `CharAttributes.vue:66-73` |
| `system.attributes.recoveries.{base,dice,automatic}` | Number/"d8"/Bool | S | — | Settings `CharSettings.vue:31-49` |
| `system.attributes.recoveries.formula` | String, e.g. `5d8+6` | **D**, `actor.js:708-747` (level dice × die + con.nonKey.dmg; Strong Recovery flag; 2e: + item bonus × level, + `5×(level−7)` at epic) | **yes** | rollable text "formula (avg)" `CharAttributes.vue:75-77` |
| `system.attributes.recoveries.avg` | Number | **D**, `:746` | yes | same link |
| `system.attributes.weapon.{melee,ranged,jab,punch,kick}.dice` | "d8" etc. | S | — | **Settings tab only** `CharSettings.vue:116-170`; never on the main sheet |
| `system.attributes.weapon.melee.{shield,dualwield,twohanded}` | Bool | S (drive base stats, `actor.js:2307-2350`) | 2e bard/ranger shield rules | Settings `CharSettings.vue:125-133` |
| `@wpn.{m,r,j,p,k}.{dice,die,dieNum,diceSml,diceLrg}`, `@wpn.epicBonus` | String/Number | **RD**, `actor.js:801-841` (dice = `numDicePerLevel[level]` + die) | 2e: `+5×(level−7)` appended at epic (`:832-840`) | — |
| `system.attributes.attack.{melee,ranged,divine,arcane}.bonus` | Number | **D** from active equipment, `actor.js:539-542`, `:606-611`. Stored values are overwritten | — | **not shown anywhere on the PC sheet** (roll data `@atk.m.bonus` etc., `actor.js:845-852`) |
| `system.details.class.value` / `.race.value` | String | S; class text is parsed into `system.details.detectedClasses` (array, `actor.js:397-400` and `_preUpdate`), which drives base stats, resources and key modifiers | label "Kin" in 2e (`CharHeader.vue:11`) | header inputs |
| `system.details.out.value` | HTML | S (old `system.out.value` is migrated, `actor.js:418-422`) | — | sidebar editor `CharOut.vue`, hidden by flag `hideOneUniqueThing` |
| `system.backgrounds.bg1..bg8.{name.value,bonus.value,isActive.value}` | String/Number/Bool | S; bg1-3 active by default (`template.yaml:238-318`) | — | sidebar list of the active ones only (`CharBackgrounds.vue:41-47`); per-row roll button; the name is a growing textarea |
| `system.icons.i1..i5.{name.value,relationship.value,bonus.value,isActive.value,results[]}` | String / `Positive\|Negative\|Conflicted` / Number / Bool / Number[] | S; `results` is resized to `bonus.value` at prepare (`actor.js:404-415`); values 0/5/6 | 2e: 5 and 6 count the same; alternate method skips 5 (`actor-sheet-v2.js:1012-1046`) | sidebar `CharIconRelationships.vue`: symbol + "N Name"; click to roll (dialog: one or all); result pips cycle on click |
| `system.incrementals.*` | Bool | S. 1e keys `abilityScoreBonus, skills, extraMagicItem, feat, talent, hp, iconRelationshipPoint, powerSpell1..4`. 2e keys shown: `abilityScoreBonus, classFeature, feat, hp, extraMagicItem, md, pd, powerSpell1, skillInitiative, talent, abilMultiplier` (`CharIncrementals.vue:40-47`). `classFeature`, `md`, `pd` are **not in `template.yaml`** (`:429-444`) and appear only once ticked | **yes** (different list) | sidebar checkboxes; hidden by flag `hideIncrementals` |
| `system.coins.{platinum,gold,silver,copper}` | **template: plain Number** (`template.yaml:445-449`), but the sheet binds `system.coins.<type>.value` (`CharInventory.vue:8-10`) | S | — | top of the Inventory tab; hidden by flag `hideCurrency`. **Read both shapes** (`n` or `{value:n}`) |
| `system.resources.perCombat.momentum.{enabled,current}` | Bool/Bool | S; enabled automatically for rogue (1e) / fighter (2e) `actor.js:2601-2607` | **yes** (class moves) | checkbox `CharResources.vue:35-40` |
| `system.resources.perCombat.commandPoints.{enabled,current}` | Bool/Number | S | — | input + d4/d3 roll buttons `CharResources.vue:4-16` |
| `system.resources.perCombat.focus.{enabled,current}` | Bool/Bool | S (occultist) | — | checkbox `:28-33` |
| `system.resources.perCombat.bravado.{enabled,current}` | Bool/Number | S (rogue, 2e) | 2e only | input `:53-58` |
| `system.resources.perCombat.rhythm.{enabled,current,default}` | `none\|offense\|defense` | S, deprecated playtest | 2e only | select `:42-51` |
| `system.resources.spendable.ki.{enabled,current,max}` | Bool/Number/Number | S (monk) | — | `:18-26` |
| `system.resources.spendable.rerolls.{enabled,AC.{current,max},save.{current,max}}` | Bool/Number | **D** from equipment `rerollAc`/`rerollSave`, only the first item counts (`actor.js:554-567`, `:617-622`) | 2e shields/necklaces | `CharResources.vue:67-90`; the label rolls (`actor-sheet-v2.js:944-990`) |
| `system.lifecycleHooks.{startOfTurn,endOfTurn}` | JS text | S | — | Settings `CharSettings.vue:236-249` |

There is **no stored "staggered" field**. Staggered, dead and unconscious are Active Effects or
statuses, applied from HP in `actor.js:2202-2221` and `:1951-1976`.

### 1c. NPC only

| Path | Type | S/D | Sheet display |
|---|---|---|---|
| `system.details.flavor.value` | String | S | header flavor line `NpcHeader.vue:25-35` |
| `system.details.role.value`, `.roleB.value` | `archer\|blocker\|caster\|leader\|mook\|spoiler\|troop\|wrecker` (`config.js:629-638`) | S | header "Level N [Strength] Role [Size Type]" `NpcHeader.vue:45-48`, edit selects `:67-70` |
| `system.details.size.value`, `.sizeB.value` | `normal\|large\|huge\|gargantuan\|small\|tiny` (`config.js:612-619`) | S; sets the token size (audit `actor.js:2094-2137`) | `:61-62` (sizeB is declared but has no editor) |
| `system.details.strength.value` | `normal\|double\|triple\|weakling\|elite` (`config.js:621-627`) | S | `:64-65` |
| `system.details.type.value`, `.typeB.value` | creature type keys (`config.js:593-610`) | S; `typeB` is **not in the template** but has an editor (`NpcHeader.vue:75`) | |
| `system.details.resistance.value` | free text | S; **no code reads it** (audit) | `NpcHeader.vue:81-84` |
| `system.details.vulnerability.value` | comma list of free text | S; read by `HitEvaluation._getTargetVulnerabilities` (`HitEvaluation.mjs:170-193`) | `:86-89` |
| `system.publicationSource` | String | S | not on the sheet |
| `system.resources.spendable.stoke.{enabled,current,breathUsed}` | Bool/Number/Bool | S (2e dragons; `breathUsed` is not in the template) | `CharResources.vue:60-65`, shown on the NPC Actions tab only when 2e is on |
| ac/pd/md/hp.max/init.value | | **all stored for NPCs**, nothing derived (`actor.js:759-763`) | inputs |

NPCs have **no `abilities`**, **no `recoveries`**, and no icons or backgrounds. Mook status is
just `role.value == "mook"`; there is no mob HP (audit).

### 1d. Conditions and statuses

Conditions are Active Effects with `statuses` from `CONFIG.statusEffects`. The ids are listed in
the audit: dead, staggered, unconscious, charmed, confused, dazed, fear, grabbed, hampered,
hindered, helpless, shocked, stuck, stunned, vulnerable, weakened, plus extras (`config.js:4-487`).

Read `actor.statuses` (Set) or `actor.effects`. AE duration lives in
`effect.flags.archmage.duration` (enum `config.js:570-584`); ongoing damage in
`flags.archmage.{ongoingDamage,ongoingDamageType,ongoingDamageMultiplier}`.

The sheets show effects **only on the Effects tab** (`CharEffects.vue`, used by both sheets),
never next to HP or defenses.

### 1e. Actor flags (`flags.archmage.*`)

Definitions are in `config.js:1271-1386`; NPCs have only `portraitRound` and `portraitFrame`
(`:1387-1399`).

- **Rules flags:** `overridePowerLevel`, `strongRecovery`, `initiativeAdv`, `grimDetermination`,
  `implacable`, `dexToCha`, `dexToInt` (deleted in 1e, `archmage.js:300`), `averageRecoveries`.
- **Display flags:** `portraitRound`, `portraitFrame`, `hideCurrency`, `hideEmptyPowerGroups`,
  `showTriggersTab`, `hideImportPowers`, `hideIncrementals`, `hideOneUniqueThing`,
  `hideSettingsTab`, `diceFormulaMode` (`short|long|numeric`).
- **Sheet UI state:** `flags.archmage.sheetDisplay.{powers.groupBy.value, powers.sortBy.value,
  powers.groupOrder.<groupBy>[], inventory.sortBy.value, tabs.<group>.value,
  triggers.customGroups.value, header.collapsed}`. See `ArchmageCharacterSheet.vue:203-221`,
  `CharPowers.vue:511`, `Tabs.vue:56`, `:86`, and `NpcHeader.vue:133`.

A replacement sheet can keep using these keys, so the user's choices survive switching sheets.

---

## 2. Item data paths

Item types: `power, trait, action, nastierSpecial, tool, loot, equipment` (`template.yaml:484-491`).

There is **no class, talent or feat item type**. Class features, talents and feats are
`power` items whose `powerType` is `feature|talent|…`. A power's feats are sub-records inside
the power.

### 2a. Power (`template.yaml:549-748`; all fields are `{value}` unless noted)

- **Identity and grouping**
  - `system.powerType.value`: `power|feature|talent|flexible|spell|other` (`config.js:519-526`). The legacy value `maneuver` is shown as flexible (`CharPowers.vue:243`).
  - `system.powerSource.value`: `class|race|item|other` (`config.js:512-517`).
  - `system.powerSourceName.value`, `system.powerOriginName.value`: free text.
  - `system.group.value`: free-text custom group.
  - `system.powerLevel.value`: Number. Shown as `[N]` before the name (`PowerSummaryRow.vue:18`).
- **Usage**
  - `system.powerUsage.value`: `at-will|once-per-battle|recharge|daily|cyclic|recharge-desperate|daily-desperate|other` (`config.js:528-537`).
  - **2e has no "arc" value.** It relabels `daily` as "Arc" and `daily-desperate` as "Arc/desperate" (`archmage.js:284-289`). Read the label from `CONFIG.ARCHMAGE.powerUsages[value]`, never hard-code it.
  - The sheet group heading also swaps "daily" for "arc" (`CharPowers.vue:54`).
- **Uses**
  - `system.quantity.value`: Number or null. null = uses not tracked.
  - `system.maxQuantity.value`: **String**, may hold an inline roll such as `[[@cha.mod]]`. Resolve it with `await item.resolveMaxQuantity()` (`item.js:382-399`).
  - Secondary pool: `system.powerUsageSecondary.value`, `system.quantitySecondary.value`, `system.maxQuantitySecondary.value`. It is spent only after the primary pool runs out (`item.js:352-376`), and back-filled for old items (`item.js:82-95`). Helper `hasSecondaryUsage` is in `module/item/power-usage.mjs:49-52`.
- **Recharge:** `system.recharge.value` (Number, default 16 when 0) and `system.rechargeAttempts.value` (Number).
- **Action:** `system.actionType.value`: `standard|move|quick|free|interrupt` (`config.js:554-560`); short labels STD/MOV/QCK/FREE/INT (`:562-568`).
- **Text fields.** Each holds plain text with Foundry inline rolls `[[…]]`. Display order and grouping are fixed in **`module/item/power-fields.mjs:18-51`**, and every renderer uses this list:
  - property rows: `trigger, sustainOn, target, always, attack, hit, hitEven, hitOdd, crit, miss, missEven, missOdd, resources`
  - effect blocks: `castBroadEffect, castPower, sustainedEffect, finalVerse, special, effect, spellLevel2..11, spellChain, breathWeapon`
  - then `recharge`
  - Also `system.range.value` (shown in italics above the rows) and `system.description.value` (HTML).
  - Even spell levels and level 11 exist only in 2e (`is2eOnly`). Visibility follows `isPowerFieldVisible` (`:87-108`, using `spellLevelN.hide`).
- **Crit:** `system.critMod.value` is a String (number or inline roll) that widens the crit range (`item.js:701-718`).
- **Other:**
  - `system.rollTable.value`: UUID link or table name (`item.js:809-843`).
  - `system.embeddedMacro.value`: JS run on roll, `item.js:1136-1180`. Its scope is `speaker, actor, token, character, archmage` = `{item, itemUpdates, actorUpdates, chat, hitEval, seqAnim, suppressMessage, usageMode}`.
  - `system.sequencer.{self,ray,target,reversed}`.
  - `system.children[]`: UUIDs of items granted with this one (`template.yaml:544-548`, `module/item/item-relations.mjs`). The sheet marks a granted item with a link icon via `item.grantedBy` (`actor-sheet-v2.js:112-116`).
- **Feats:** `system.feats` is an object keyed `"0","1",…`, each entry `{description.value, isActive.value, tier.value, powerUsage.value, quantity.value, maxQuantity.value}` (`module/item/power-sheet-v2.js:251-276`).
  - tier: `adventurer|champion|epic|iconic` (`config.js:489-494`)
  - feat powerUsage: `daily|once-per-battle|other` (`config.js:548-552`)
  - Only feats with a description are listed (`vue/methods/Helpers.js:103-108`).
- **Effects:** embedded `item.effects` (AEs). They appear on the chat card as draggable `effect-link`s (`templates/chat/_chat-effect-part.html`).

**How the PC sheet groups powers** (`vue/components/actor/character/main/CharPowers.vue`):
- Group by (`:145-151`): `powerType` (default), `actionType`, `powerUsage`, `powerSource`, or `group` (custom). Groups come from the CONFIG enum keys plus a fallback `other` (`:174-210`).
- Sort (`:152-156`, `:343-384`): `custom` (item `sort`, the default), `name`, or `level`. There is a name search box, and group order can be dragged (saved per groupBy, `:443-512`).
- Empty groups are listed unless the flag `hideEmptyPowerGroups` is set (`:410-428`).
- **Row columns** (`:81-98`): image (rolls) | `[lvl] name` (expands) | feat pips | action short | recharge "16+" (rolls the recharge) | uses (left-click −1/+1, right-click the other way; `actor-sheet-v2.js:355-361`) | edit/delete.
- **Expanded content** comes from `vue/components/parts/Power.vue`: range, action, usage, type, then every non-empty field with enriched inline rolls, then the feats with use counters.

### 2b. Monster action / trait / nastier special (`template.yaml:749-800`)

- **`action`:** `system.attack.value`, `system.hit.value`, `system.hit1..hit5.{name,value}` (free-text label such as "Natural even hit", plus text), `system.miss.value`, `system.critMod.value`, `system.group.value`, `system.description.value`, `system.embeddedMacro.value`, `system.sequencer`.
  - **No uses field.** The uses UI is commented out with a todo (`vue/components/item/action/ActionDetails.vue:21-47`).
  - The template declares no `value` default for attack, hit or miss. Expect `undefined`.
- **`trait`, `nastierSpecial`:** `description.value`, `group.value`, `embeddedMacro`. Text only.
- **NPC sheet** (`vue/components/actor/npc/NpcActions.vue:103-133`):
  - Fixed groups: Actions / Traits / Nastier Specials / misc, by item type, in custom sort order.
  - Each row shows `name` + attack line (enriched, with a replacer) + "— hit" inline. Trait and nastier rows show the description inline. Expanding shows the rest.
  - The image rolls the item.

### 2c. Equipment, loot, tool

- **`equipment`** (`template.yaml:809-863`):
  - Usage: `system.powerUsage.value`, with enum `once-per-battle|recharge|daily|recharge-desperate|daily-desperate|other` (`config.js:539-546`, also relabelled for 2e). Also `system.recharge.value`, `system.quantity.value`, `system.maxQuantity.value`, `system.price.value`.
  - `system.isActive`: Bool, **not** `{value}`. Only active items add bonuses.
  - `system.attributes.{attack.{melee,ranged,divine,arcane},ac,pd,md,hp,recoveries,save,disengage,rerollAc,rerollSave,str..cha}.bonus`, plus `save.threshold`, `rerollAc.current` and `rerollSave.current`.
  - `system.chackra`: chakra slot, **misspelled** this way in data (`EquipmentDetails.vue:9`; enum `config.js:640-658`).
  - `system.tier` (`adventurer|champion|epic|iconic`), `system.icons`, `system.description.value`, `system.embeddedMacro`, `system.children`.
- **`loot`** and **`tool`:** `description`, `quantity.value`, `price.value`.
  - The Inventory tab shows two groups, Equipment and Loot; **tools are filed under Loot** (`CharInventory.vue:163-164`, `:215`).
  - Equipment rows show active pip, bonuses, chakra, recharge and uses (`CharInventory.vue:62-88`).

---

## 3. How the current sheets are built

### 3a. Registration and class chain

- **Character and NPC sheets are ApplicationV1.**
  - `ActorArchmageSheetV2 extends foundry.appv1.sheets.ActorSheet` (`module/actor/actor-sheet-v2.js:10`).
  - `ActorArchmageNpcSheetV2 extends ActorArchmageSheetV2` (`module/actor/actor-npc-sheet-v2.js:4`).
  - Both are registered with `foundry.documents.collections.Actors.registerSheet("archmage", …, {types:["npc"]|["character"], makeDefault:true})` after unregistering core (`archmage.js:328-341`).
  - The item sheets for power, equipment and action are AppV2 + Vue (`archmage.js:205-225`). The AE sheet is AppV2 (`:227`).
- **Exposed classes:** `game.archmage.ActorArchmageSheetV2`, `game.archmage.ActorArchmageNpcSheetV2` and `ActorHelpersV2` (`archmage.js:132-149`).
- **Default sizes** (`actor-sheet-v2.js:25-47`; `actor-npc-sheet-v2.js:17-26`):

  | Sheet | Normal | Compact |
  |---|---|---|
  | PC | 960×960 | 826×750 |
  | NPC | 640×800 | 550×688 |

- **Rendering** (`actor-sheet-v2.js:57-200`):
  - `getData()` sends `actor.toObject(false)` with prepared values, `rollData`, `config`, `overrides` and locked AE fields, with items sorted by `sort`.
  - The Handlebars template is a stub: `templates/actors/actor-character-sheet-vue.html` holds `<form class="… archmage-vue"><character-sheet :context :actor>`.
  - `render()` mounts a Vue 3 app (`scripts/lib/vue.esm-browser.js`) once. Later renders push the new context into it (`updateContext`).
  - Form inputs carry `name="system.…"` and are saved by AppV1 `submitOnChange`.
  - Clicks are **jQuery-delegated on classes**, not Vue events (`actor-sheet-v2.js:293-362`): `.rollable[data-roll-type][data-roll-opt][data-roll-opt2]`, `.item-create/.item-edit/.item-delete`, `.effect-control[data-action]`, `.rest[data-rest-type]`, `.icon-roll`, `.death-save-attempts input`, `.power-uses-primary/.power-uses-secondary/.feat-uses-rollable/.feat-pip`, `.item-import`.
  - Drag sources: `.item-list .item` and Vue rows (`_dragHandler` `:1203`, `_onDragStart` `:1222`). Sorting is at `:1271`. Effect drops at `:1336`.
  - Conditions, ongoing damage and AE links dropped on the sheet are handled by the hook `dropActorSheetData` (`archmage.js:1277-1286`), which opens the duration dialog. Because it is a hook, it works for **any** actor sheet.
- **`ActorTabFocusSheet`** (`module/actor/actor-tab-focus-sheet.js`) pops out one tab component in its own window (`CONFIG.ARCHMAGE.ActorTabFocusSheet`, `archmage.js:871`).

### 3b. Vue component tree

**PC sheet: `vue/ArchmageCharacterSheet.vue`**

- Root: `div.archmage-v2-vue.character` plus a `nightmode` class from the client setting (`:2`, `:200-202`).
- **Top group:**
  - `CharHeader` (`components/actor/character/top/CharHeader.vue`): name, race/kin, class and level inputs in a 4-column grid.
  - Mobile `Tabs` (hamburger; tabs attributes / abilities / combat).
  - `CharAttributes` (`top/CharAttributes.vue`): portrait (105 px) and a 5-column strip with HP (bar, value/max, temp), Defenses (AC/PD/MD values plus the "11+ Disengage" link), Recoveries (bar, value/max, formula link), Saves (6+/11+/16+ links), and Death/Last-gasp links with checkboxes.
- **Bottom group, left sidebar** (the `abilities` mobile tab), in this order:
  1. `CharInitiative`: "+N Initiative" link
  2. `CharAbilities`: score input, name (roll link), Mod, Lvl
  3. `CharBackgrounds`
  4. `CharIconRelationships`
  5. `CharOut`
  6. `CharIncrementals`
- **Bottom group, main column** (the `combat` mobile tab):
  - `CharResources` (`main/CharResources.vue`): command points, ki, focus, momentum, rhythm, bravado, stoke, rerolls, the **Rests box with Quick Rest / Full Heal-up buttons**, and custom resources.
  - Primary `Tabs`: `details` (biography only, `CharDetails.vue`), **`powers` (default)**, `triggers` (hidden unless flag `showTriggersTab`, `:148-156`), `inventory`, `effects`, `settings` (cog; hidden from players with `hideSettingsTab`).
- **Shared parts** (`vue/components/parts/`): `Tabs`, `Tab`, `Progress`, `Rollable` (`<a class="rollable" data-roll-type data-roll-opt>`), `Power`, `PowerSummaryRow`, `PowerFeatPips`, `Enriched` (inline-roll display through `wrapRolls`), `Editor` (ProseMirror), `TextareaGrow`, `ToggleInput`, `Input`, `Select`, `Equipment`, `Loot`, `Action`.
- **Formula display:** `module/item/_item-sheet-helpers.mjs:17+` (`wrapRolls`) rewrites `[[…]]` into readable text such as `STR+LVL`, `LVL+ED`, `WPN-2`, `CON×TIER`. The actor's `diceFormulaMode` flag chooses short, long or numeric. It is exported as `game.archmage.wrapRolls`.

**NPC sheet: `vue/ArchmageNpcSheet.vue`**

- Root: `div.archmage-v2-vue.npc` + `nightmode`.
- **Top:**
  - `NpcHeader`: name (click to edit), flavor, a line "Level N [Strength] Role [Size Type]", initiative link, portrait, resistance and vulnerability lines. It collapses, and the state is saved in `sheetDisplay.header.collapsed`.
  - `NpcAttributes`: 4-column strip with HP, Defenses (inputs), Saves, and Disengage + bonus.
  - `Tabs`: details, **actions (default)**, effects, modifyLevel (`NpcModifyLevel.vue`, auto-level ±N), settings.
- **Main:** `CharResources` is shown only on the Actions tab and only when a resource is enabled (`:20`). Then the tab content: `CharDetails`, `NpcActions`, `CharEffects`, `NpcModifyLevel`, `NpcSettings`.

### 3c. Theme and CSS

- **Stylesheets** (`system.yaml:33-37`):
  - `css/archmage.css`, from `scss/archmage.scss` and `scss/global/_archmage-global.scss` (2210 lines, includes the chat cards)
  - `css/v2/archmage-v2.css`, from `scss/v2/archmage-v2.scss` (sheets: `v2/components/_sheet.scss`, `v2/components/character/*.scss`, `v2/layout/_container-queries.scss`, `v2/theme/_nightmode.scss`, `v2/theme/_colormodes.scss`)
  - `vue/styles.vue.css` (scoped Vue styles)
  - `css/lib/introjs.css`
- **Colours** are CSS custom properties on `:root` (`scss/v2/utils/_colors.scss:11-80`): `--c-hit #023602`, `--c-miss #3c0000`, `--c-crit #7bff94`, `--c-power-will/battle/daily/recharge/other/equipment` (gradients), progress colours.
  - Colour-blind modes override them through a body class (`_colormodes.scss`; setting `colorBlindMode`, `archmage.js:605-624`).
  - **A module can retheme by overriding these variables.**
- **Dark/light handling:**
  - The actor sheets **do not follow Foundry's `.theme-dark` / `.theme-light`**. They have their own client setting `nightmode` (`archmage.js:543-550`), which adds a `nightmode` class to the window and the Vue root and repaints the background `#292929` with white text (`scss/v2/theme/_nightmode.scss:7-210`). Otherwise the sheet sits on a parchment image `paper-v2.webp` (`v2/components/_sheet.scss:3`).
  - Only the AppV2 item sheets and the hotbar use `.theme-light` / `.theme-dark` (`v2/components/items/_item-sheet-app-v2.scss:12`, `:29`, `:154`; `global/_archmage-global.scss:1651-1656`).
  - `CodemirrorWrapper.vue:25` reads `body.theme-dark`.
- **Compact mode** applies `zoom: 0.86` to the whole window content (`v2/archmage-v2.scss:27-31`). It needs a reload.

### 3d. Layout problems in the current sheets

1. **The combat numbers you need are not on the main view.**
   - Weapon dice appear only on the Settings tab (`CharSettings.vue:116-170`).
   - Melee/ranged/arcane/divine attack bonuses appear nowhere.
   - The escalation die is not on the sheet.
   - Item save and disengage bonuses are hidden, and the "11+ Disengage" label ignores them (`CharAttributes.vue:56`, `:110-114`).
2. **Power rows hide the attack.** A collapsed row shows only image, name, feat pips, action, recharge and uses (`CharPowers.vue:81-98`, grid `32px auto 36px 44px 60px 44px 64px` at `v2/components/character/_powers.scss:124`).
   - Attack, hit and miss need a click to expand (`CharPowers.vue:100-110`).
   - You can't scan "which power targets PD", or compare damage, at a glance.
   - Group headers repeat the column labels for every group (`:61-68`).
   - The default grouping is by `powerType`, not by usage (`ArchmageCharacterSheet.vue:208`), so at-will / per-battle / daily state isn't the first thing you see.
3. **The fixed 300 px sidebar** (`v2/components/_sheet.scss:64-65`, `.tab.abilities {flex: 0 0 300px}`) stacks initiative, abilities, backgrounds, icons, the One Unique Thing editor and **all incremental checkboxes**. It is a long scroll beside the powers. Incrementals are character-building data and take permanent space.
4. **Whole tabs for little content.**
   - "Details" is a single biography editor (`CharDetails.vue`).
   - Effects and conditions live on their own tab (`CharEffects.vue`), so status is never visible next to HP or defenses.
   - Triggers is a hidden tab.
   - Currency sits inside Inventory.
5. **Fixed widths and zoom hacks.**
   - Header columns `auto 22% 32% 8%` (`_header.scss:2`).
   - Portrait column and attributes at 185 px (`_attributes.scss:11-33`).
   - Container queries shrink things with `zoom: 80%/90%` below 820 px instead of reflowing (`v2/layout/_container-queries.scss:10-33`). Compact mode is another `zoom` (`archmage-v2.scss:27-31`).
   - The 960×960 default is larger than many screens.
6. **The resources strip** mixes class resources, custom resources and **rest buttons** as peer "units" (`CharResources.vue:92-98`). Rests read as a resource, and the strip wraps unpredictably (`data-resource-count`).
7. **The ability display shows `nonKey.mod`**, while rolls use the key-modded `mod` (`CharAbilities.vue:17-18`). Multiclass characters see a number that doesn't match their attacks. Inline `style="color:…"` comes from `modColor`.
8. **The death and last-gasp area** is a row of bare checkboxes under small links (`CharAttributes.vue:89-113`). There is no "skulls N/5" reading, and nothing marks 2e's fifth skull.
9. **The NPC sheet hides edits behind click-to-edit wrappers** (`ToggleInput`, `toggleEditWrappers`, `ArchmageNpcSheet.vue:2`, `:175`). Defenses are always inputs, which look like editable fields mid-combat. Resistance and vulnerability are free text, and the header's single line packs level, strength, role, size and type together.
10. **Theming:** a private `nightmode` setting rather than Foundry's theme. Hard-coded dark green and red for hit, miss and trigger rows are tuned for parchment (see §4).
11. **Mobile tabs** duplicate structure (`ArchmageCharacterSheet.vue:7-17`, `:179-195`) and add a hamburger even at desktop size, unless CSS hides it.

### 3e. How a module could register its own sheet and still reuse system logic

**Register the sheet.**

```js
foundry.documents.collections.Actors.registerSheet("lucd20", MySheet,
  { types: ["character"], label: "…", makeDefault: false });
// or foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, "lucd20", MySheet, {...})
```

Users pick it from the sheet-config menu. `makeDefault: true` would override the system's
default.

**Option A, subclass the system sheet.** Extend `game.archmage.ActorArchmageSheetV2` (AppV1).
You keep every listener and the drag/drop/sort code. Override `vueComponents` and `template`,
or override `render`/`_render` to use your own Handlebars template and skip Vue.

- What you keep for free: `activateListeners` binds to classes, so any markup that reuses the
  class contract gets the behaviour. The contract is `.rollable[data-roll-type=…][data-roll-opt=…]`,
  `.rest[data-rest-type]`, `.item-create[data-item-type][data-group-type][data-power-type]`,
  `.item-edit/.item-delete[data-item-id]`, `.effect-control[data-action]`, `.power-uses-primary[data-item-id]`,
  `.feat-pip[data-item-id][data-tier]`, `.icon-roll[data-key][data-roll-key][data-roll]`,
  `.death-save-attempts input[data-opt]`, `.item-import`, `img[data-edit]`.
- Catches:
  - `render()` is overridden to mount Vue (`actor-sheet-v2.js:136-200`) and expects `.archmage-vue` in the template.
  - AppV1 is deprecated in V14.

**Option B, write an AppV2 sheet** (`HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2)`)
and call the document methods in §5 directly. The sheet-only helpers that need `this.actor`
can be borrowed with `.call`, for example
`game.archmage.ActorArchmageSheetV2.prototype._onIconRoll.call(this, "i1")`. That works because
they only use `this.actor` and `this.rollAndDisplayIconDice`; copy both. The helpers are
`_onIconRoll` / `rollAndDisplayIconDice` (`:766-898`), `_onCommandRoll` (`:900-932`),
`_onRerollRoll` (`:944-990`), `_onInitRoll` (`:699-742`), `_updateQuantity` (`:1054`),
`_updateFeatQuantity` (`:1077`), `_updatePips` (`:1105`) and `_onRest` (`:1136-1201`, a confirm
dialog, then `restQuick` / `restFull`).

- **Power importer:**

  ```js
  import { ArchmagePrepopulate } from "/systems/archmage/module/setup/archmage-prepopulate.js";
  import { ArchmagePowerImporterApplication } from "/systems/archmage/module/applications/power-importer.js";
  // then exactly as _importPowers (actor-sheet-v2.js:1396-1405)
  ```

- **Formula display:** use `game.archmage.wrapRolls(text, [], mode, rollData, field, {rollData, relativeTo})`.
- **Field order:** import `powerFieldKeys` and `isPowerFieldVisible` from `/systems/archmage/module/item/power-fields.mjs`, and `powerUsageColor` from `…/power-usage.mjs`.
- **Drops:** dropped conditions work on any sheet (hook `dropActorSheetData`). Item drops need the normal `ActorSheetV2._onDropItem`.

---

## 4. The roll and chat card pipeline

### 4a. `ItemArchmage#roll()` (`module/item/item.js:98-242`) step by step

1. `_rollUsageMode()` (`:307-337`). Bard songs only: a dialog chooses opening, sustain or final verse.
2. `_rollTemporaryOverrides()` (`:440-543`). **Alt-click** opens a dialog for cast level, consume uses and consume resources. Otherwise `powerLevel` is set to the base level (or to the actor level with `overridePowerLevel`).
3. `_rollUsesCheck()` (`:401-438`). Decrements the first non-empty pool into `itemUpdateData`. Cyclic powers are free at an even ED. At 0 uses a confirm dialog appears, which **Shift** skips (it reads the global `event`).
4. `this.clone(tempOverrides)` produces `itemToRender`, an ephemeral copy that the next steps edit.
5. `_rollResourceCheck()` (`:545-699`) parses the Resources text and spends momentum, CP, ki and so on.
6. `_rollCritMod()` (`:701-718`).
7. Class hooks: deprecated `_handleFighterCombatRhythm`, then `_handleFighterMomentum` (2e: the attack becomes `2d20kh`, `:1033-1046`).
8. **`_rollMultiTargets()`** (`:787-807`) rewrites `itemToRender.system.attack.value` **as text**:
   - `ArchmageRolls.addAttackMod` appends `+ @atk.mod` to each attack inline roll (`rolls/ArchmageRolls.mjs:91-109`).
   - When the setting `multiTargetAttackRolls` is on, `rollItemTargets` reads the number of targets from the Target line, and `rollItemAdjustAttacks` repeats the first `[[d20…]]` once per target: `[[…]], [[…]] vs. AC` (`:111-151`). With `hideExtraRolls` the count is capped at the number of tokens targeted.
9. `getRollData(this)`, then `_rollHandleRollTable` (`:809-843`; the result text replaces `rollTable.value`).
10. **`_rollRender()`** (`:861-897`):
    - renders `templates/chat/${type}-card.html` (power → `power-card.html`, action → `action-card.html`, trait, nastierSpecial, equipment, tool, loot have their own) with `{actor, item: itemToRender, data: await itemToRender.getChatData({rollData}, true), usageClass, modifiedTooltip}`
    - then calls **`TextEditor.enrichHTML(content, {rolls: true, rollData})`**
    - `getChatData` → `_powerChatData()` (`:1300-1373`) builds `tags`, then `properties` (the property fields in `POWER_FIELDS` order), `feats`, `effects` (the effect fields, spell levels filtered by visibility) and `activeEffects`.
11. **`preCreateChatMessageHandler.handle(chatData, {targets, type, actor, item, token, powerLevel, sequencer, usageMode, critMod})`** (`hooks/preCreateChatMessageHandler.mjs:148-418`). This is a **plain function, not a Foundry hook**. It parses `data.content` with jQuery and rewrites it (details in 4c). It returns `[sequence, hitEvaluationResults]`.
12. Class post-hooks: monk form AC AE, song sustain AE, 1e breath reminder, occultist retain focus (`:970-1134`). 2e stoke `breathUsed` (`:184-198`).
13. `_rollExecuteMacro()` (`:1136-1180`). The embedded macro may change `archmage.chat.content`, the updates, or `suppressMessage`.
14. `_rollAnimate()` (Dice So Nice for the inline rolls, Sequencer). Then the item and actor updates. Then `chatData.flags.archmage = {actor: actorUuid, item: itemToRender.uuid, targets: [targeted token-document uuids], numTargets}` (`:231-237`). Then `ArchmageUtility.createChatMessage(chatData)` (`setup/utility-classes.js:23-62`), which applies the message mode, sets `flags.core.canPopout`, and waits for DSN.

**Why attack and damage arrive in one card.** Every text field holds ordinary Foundry inline
rolls (`[[d20+@str.mod+@lvl]] vs. AC`, `[[@lvl*@wpn.m.dice+@str.dmg]]`). Step 10's
`enrichHTML({rolls:true})` evaluates **every** `[[…]]` in the rendered card at once. That
includes the Hit, Miss, Crit, trigger rows and spell-level rows, whether or not they will apply.

- The message has **no `rolls` array**. All rolls live in the HTML as `a.inline-roll.inline-result[data-roll]`.
- There is **no setting** for separate or deferred damage. The settings list is at `archmage.js:102-627`. The roll-related ones are `multiTargetAttackRolls`, `hideExtraRolls`, `showDefensesInChat`, `showVulnsInChat`, `allowTargetDamageApplication`, `userTargetDamageApplicationType`, `allowRerolls`, `optionalBaseCritRange` and `showPrivateGMAttackRolls`.

### 4b. Final HTML structure of a power card

`templates/chat/power-card.html` after enrichment and the handler (`action-card.html` is the same
shape with `hit`, `hit1..5.name`, `miss` rows):

```
div.archmage.chat-card.item-card[data-actor-id][data-item-id][data-token-id?][data-actor-uuid]
  header.card-header.flexrow > img(36px) + h3.ability-usage.ability-usage--{at-will|once-per-battle|daily|recharge|other}
        (+ span.power-modified[data-tooltip] when changed via alt dialog)
  div.item-summary > div.card-content > div.card-row
     (em) "(Embedded macro)"   em range
     div.card-prop  <strong>Target:</strong> … " (TargetName, …)"        ← names appended as a text node
     div.card-prop  <strong>Attack:</strong>
          a.inline-roll--archmage.inline-result[data-roll=<escaped Roll JSON>][data-tooltip][data-uuid]
              .dc-crit | .dc-fail | .dc-reroll        (per d20 roll)
          span.natural-rolls[data-tooltip] <i.fas.fa-n> 17      (shown when #chat.show-natural-rolls)
          " vs. AC"  (+ span.dc-target "(AC 17, …)" if showDefensesInChat)
     div.card-prop  <strong>Hit:</strong><span class="dc-target"> (Orc, <b>Goblin</b>) </span> a.inline-result … damage
     div.card-prop.trigger-active|trigger-inactive|trigger-unknown(.trigger-miss) <strong>Natural even hit:</strong> …
     div.card-prop  <strong>Miss:</strong><span class="dc-target"> (…) </span> …
          a.effect-link[draggable][data-type=condition|ongoing-damage][data-id][data-source=actorUuid][data-ends=<duration>]
             [data-value][data-damage-type] > img.effects-icon + text
     div.card-prop  <strong>Crit range:</strong> …                (critMod)
     div.card-row > div.card-prop <strong class="card-label">Effect|Special|3rd Level Spell…:</strong> …
     div.card-prop  "<strong>Vulnerable (…):</strong> +N"          (2e, showVulnsInChat; appended after last row)
     div.tag.tag--feat.tag--active|tag--inactive.hide.tag--{tier} > strong + div.description
  div.card-effects > a.content-link.effect-link[data-type=ActiveEffect][data-uuid][data-id][data-source]   (_chat-effect-part.html)
  footer.card-footer > span × tags (Action, Usage, Source, Type, Level N)
```

Sources: classes on rolls `HitEvaluation.mjs:68-109`; the natural span `:52-62`; target names
`preCreateChatMessageHandler.mjs:226-265`; trigger classes `:267-284`; the highest spell level
gets `trigger-active` (`:286-302`); song rows `:304-309`; condition links `:7-50`; ongoing links
`replaceOngoingEffectReferences`; AE links `:52+`; vulnerability row `:110-146`.

**At render time** (`archmage.js:1530-1750`, hook `renderChatMessageHTML`) the system:
- swaps `a.inline-roll` for `inline-roll--archmage` and `.dice-roll` for `.dice-roll--archmage`
- gives each roll a `data-uuid`
- attaches a ContextMenu2 per roll: Apply Damage / Healing / Temp HP with ×½…×4 (targeted or selected), and Reroll
- binds click to expand the roll in place (`:1704-1745`)

A deferred `[[/r …]]` roll still works, but it is posted as a plain roll message whose roll data
comes from `ChatMessage.getSpeaker()`, i.e. the **currently selected token**, not the card's actor
(`:1731-1743`). The hook also wires the flexible-attack rows (`rolls/FlexibleAttacks.mjs`).

**Data on the message:** `flags.archmage.{actor,item,targets,numTargets}` and
`flags.core.canPopout`. **Hit, crit and target results are not stored.** They exist only as HTML
classes, plus `hitEvalRes` inside the embedded-macro scope. `HitEvaluation.processRowText()`
can be re-run (import it from `/systems/archmage/module/rolls/HitEvaluation.mjs`). Our
`scripts/systems/archmage/card.js` already re-derives hit/miss from `data-roll`, `dc-*` and
`flags.archmage.targets`.

### 4c. Ways a module could split it into "roll attack, then roll damage"

The system fires no hook between building and rolling (audit). Options, from least to most
invasive:

1. **Wrap `ItemArchmage.prototype._rollRender`** (`item.js:861`, an instance method on
   `CONFIG.Item.documentClass`). Before calling the original, rewrite `itemToRender.system.{hit,hitEven,hitOdd,crit,miss,missEven,missOdd,always}.value`
   (and `hit1..5.value` for actions), turning `[[formula]]` into a **placeholder** such as
   `<span class="lucd20-dmg" data-formula="formula">`. Then `enrichHTML` rolls only the attack.
   - The handler still marks hit/miss and triggers, because it reads only the attack row's rolls and the row labels.
   - A `renderChatMessageHTML` button later rolls the stored formulas with the card actor's `getRollData(item)` and either edits the message or posts a damage message.
   - Avoid `[[/r]]` because of the speaker problem above.
   - The formulas need the actor's roll data at click time; `@ed` may have changed by then. Keep the roll-time `rollData` in a flag if needed.
2. **`preCreateChatMessage` hook** (Foundry core). By then the content already holds the evaluated damage rolls. You could hide them (CSS class) and reveal them on click. Damage would be pre-rolled: fair, but Dice So Nice has already shown the dice (`_rollAnimate` runs before create).
3. **Wrap `ItemArchmage.prototype.roll`** whole. You must re-implement uses, resources and class hooks, or call the original with a pre-processed item. That is fragile.
4. **Embedded macro per power** (`archmage.chat`). Per item only, and it needs the MACRO_SCRIPT permission (`item.js:1160`).

Option 1 keeps every system behaviour: uses, resources, multi-target rolls, hit evaluation,
triggers, effect links, flags.

Caveats:
- The trigger rows ("Natural even hit:") carry their own damage rolls, so placeholders must cover them too.
- `replaceOngoingEffectReferences` matches `[[N]] ongoing X damage` **after** enrichment (the regex expects `<a …><i class="fas fa-dice-d20">`, `config.js:1189`). Leave ongoing-damage clauses unconverted, or re-run the link replacement yourself.

### 4d. Other chat cards

| Card | Producer | Template | Roll storage | Styling |
|---|---|---|---|---|
| Save (easy/normal/hard), death save, last gasp | `actor.rollSave(difficulty)` `actor.js:933-1010` | `templates/chat/save-card.html` | `rolls:[roll]`; hand-built dice tooltip | header `ability-usage--recharge`; result `<span style="color: green/red">` **inline colour** |
| Disengage | `actor.rollDisengage()` `actor.js:1012-1208` (dialog for a bonus) | `save-card.html` | `rolls:[roll]` | same |
| Recovery | `actor.rollRecoveryDialog(event)` `:1217-1311`, then `rollRecovery(data)` `:1313-1415` | `recovery-card.html` (`[[formula]]` enriched; the roll is read back from the message HTML `:1376-1381`) | inline only | `ability-usage--recharge`, actor image |
| Quick rest | `restQuick()` `:1417-1592` | `rest-short-card.html` (there is a stray `{{log}}`) | none; DSN shown separately | `ability-usage--once-per-battle` |
| Full heal-up | `restFull()` `:1594-1764` | `rest-full-card.html` | none | `ability-usage--daily` |
| Desperate recharge | `rechargeDesperate()` `:1766-1839` | `rest-desperate-card.html` | none | — |
| Recharge | `item.recharge({createMessage, secondary})` `item.js:1196-1267` | `recharge-card.html` | `roll` (legacy field), `type: ROLL` | inline colour; the template has an unclosed `</div>` |
| Icon roll | sheet `_onIconRoll` → `rollAndDisplayIconDice` `actor-sheet-v2.js:766-898` | `icon-relationship-card.html` | `rolls:[roll]` | `.icon-roll .result-5/-6` backgrounds `_archmage-global.scss:1964-1993`; inline colours |
| Background / ability check | `DiceArchmage.BackgroundRoll(actor, {defaultAbility, defaultBackground})` `module/actor/dice.js:352-555` | `skill-check-card.html` | `rolls` | **no DC, no pass/fail** |
| Command points | sheet `_onCommandRoll(dice)` `actor-sheet-v2.js:900-932` | `command-card.html` | `rolls` | — |
| Reroll (AC/save, 2e) | sheet `_onRerollRoll(kind)` `:944-990` | `reroll-card.html` | | |
| End of turn / ongoing effects | `hooks/combat.mjs:319-354` (setting `enableOngoingEffectsMessages`) | `ongoing-effects-card.html` (`div.archmage.chat-card.ongoing-effects`; rows `.grid.grid-7col.effect[data-effect-id][data-uuid][data-save]`, `a.effect-link`, buttons `.effect-control[data-action=apply\|save\|d20\|remove]`) | none; flags `effectApplied/Saved/Rolled/Removed.<id>` | `scss/v2/components/chat/_ongoing-effects.scss` |
| Initiative | Foundry core `Combat#rollInitiative`; formula `actor.getInitiativeFormula()` `actor.js:922-931`; from the sheet `_onInitRoll` asks for a bonus (DialogV2) | core card | core | none |
| Escalation die | **no chat card**; hotbar widget `templates/sidebar/ed-display.html` | | | `.archmage-hotbar` handles `.theme-light/.theme-dark` (`_archmage-global.scss:1651-1656`) |
| Trait / nastier special / equipment / tool / loot | `item.roll()` | `trait-card.html`, `nastierspecial-card.html`, `equipment-card.html`, `tool-card.html`, `loot-card.html` | inline | `ability-usage--{powerUsage}` |

**Chat styling and themes.**
- Chat cards are styled in `global/_archmage-global.scss`:
  - the `.chat-card` header at `:1024-1060`
  - `.ability-usage--*` gradients at `:202-236`: white text on dark gradients, readable on both themes
  - inline rolls on `$c-black--75` with white text and yellow dice (`:1911-1960`)
  - `.dc-crit/.dc-fail/.dc-reroll` coloured backgrounds (`:1995-2046`)
  - `.trigger-active` = `--c-hit #023602` on `#6bb16b38`, `.trigger-miss` = `#3c0000`, `.trigger-unknown` dashed, `.trigger-inactive` at opacity 0.4 (`:2049-2085`)
  - `scss/v2/components/_message.scss` holds a small amount of dice-total spacing
- **None of the chat-card rules key off `.theme-dark` / `.theme-light`** (grep of `src/scss`: only the hotbar and item-sheet partials do).
- In V14's dark chat, the dark-green and dark-red trigger text and the save cards' inline `color: green/red` will be low-contrast.
- Because the colours are CSS variables, a module can fix the trigger rows with `.theme-dark .chat-message { --c-hit: …; --c-miss: …; --c-hit-bg: … }`. The inline `style` colours on save and recharge cards need `!important` overrides or a template change.

---

## 5. Roll actions a new sheet can call

All on documents. `actor` is an `ActorArchmage` (`module/actor/actor.js`); `item` is an
`ItemArchmage` (`module/item/item.js`).

| Button | Call | Notes |
|---|---|---|
| Power / action / trait / item | `item.roll()` → `Promise<ChatMessage\|undefined>` `item.js:98` | Alt-click opens the level/consume dialog (it reads the **global `event.altKey`**). Shift skips the no-uses confirm (`event.shiftKey`, `:423`). |
| Feat use | `item.rollFeat(featId)` `:244` | featId = key in `system.feats` |
| Recharge | `item.recharge({createMessage=true, secondary=false})` → `{roll,total,target,success}` `:1196` | only for `powerUsage == "recharge"` |
| Max uses | `await item.resolveMaxQuantity("maxQuantity"\|"maxQuantitySecondary")` `:382` | |
| Usage colour | `powerUsageColor(item, actor)` from `module/item/power-usage.mjs` | gives `at-will\|once-per-battle\|daily\|recharge\|other`, cyclic resolved by ED |
| Save | `actor.rollSave(difficulty, target=11)` `actor.js:933` | difficulty `easy\|normal\|hard\|death\|lastGasp` (anything else = 11+). There is **no `rollDeathSave`**: use `rollSave("death")` (success at ≤0 HP rolls a recovery; failure adds a skull and calls `rechargeDesperate`). `"lastGasp"` adds Helpless on the first failure. |
| Disengage | `actor.rollDisengage()` `:1012` | opens a bonus dialog; 11+ |
| Recovery | `actor.rollRecoveryDialog(event)` `:1217` (Shift = no dialog) or `actor.rollRecovery({bonus:"", max:0, free:false, label, apply:true, average, createMessage:false})` → `{roll,total}` `:1313` | `createMessage` defaults to **false**, so pass `true` for a card. Spends a recovery unless `free`. |
| Quick rest / full heal-up | `actor.restQuick()` `:1417`, `actor.restFull()` `:1594` | no confirm; the sheet's `_onRest` adds one |
| Desperate recharge | `actor.rechargeDesperate()` `:1766` | once per full heal-up |
| Ability / background check | `actor.rollAbility(abilityId=null, background=null)` `:1841`, which is `DiceArchmage.BackgroundRoll(actor, {defaultAbility, defaultBackground})` (`dice.js:352`) | `rollAbilityTest` is deprecated (`:1860`) |
| Initiative | `actor.rollInitiative({createCombatants, rerollInitiative, initiativeOptions:{formula}})` `:37`; formula from `actor.getInitiativeFormula()` `:922` | the sheet wrapper `_onInitRoll` (`actor-sheet-v2.js:699`) refuses outside combat and prompts for a bonus |
| Icon roll | sheet `_onIconRoll(iconKey)` / `rollAndDisplayIconDice(iconKeys[])` `actor-sheet-v2.js:766`, `:798` | sheet methods, not actor methods: borrow them or copy |
| Icon result pip | sheet `_updateIconRoll(event)` `:1012` (cycles 0→5→6→0; alternate method skips 5) | writes `system.icons.<i>.results` |
| Command points | sheet `_onCommandRoll("d4"\|"d3")` `:900` | adds the roll to `perCombat.commandPoints.current` |
| AC / save reroll (2e) | sheet `_onRerollRoll("AC"\|"save")` `:944` | |
| Uses ± | sheet `_updateQuantity(event, increase, secondary)` `:1054`; feats `_updateFeatQuantity` `:1077`; feat active pip `_updatePips` `:1105` | or simply `item.update({"system.quantity.value": n})` |
| Plain formula | sheet `_onFormulaRoll(formula)` `:655` | `new Roll(f, actor.getRollData()).toMessage()` |
| Monster auto-level | `actor.autoLevelActor(delta)` `actor.js:2704` | creates a new actor |
| Escalation | `game.archmage.ArchmageUtility.getEscalation(combat?)`, `setEscalationOffset(combat, isIncrease)` (`setup/utility-classes.js:97-188`) | |
| Apply damage | `new DamageApplicator().asDamage(roll, mult, "targeted"\|"selected")`, `.asHealing`, `.asTempHealth` (`setup/damageApplicator.js:37-121`) | not on `game.archmage`; import it from `/systems/archmage/module/setup/damageApplicator.js` |

Most methods read the **global `event`** for modifier keys (`item.js:423`, `:467`;
`actor.rollRecoveryDialog(event)`). A sheet that calls them from its own handlers should call
synchronously inside the click handler, so that `window.event` is still the click.
