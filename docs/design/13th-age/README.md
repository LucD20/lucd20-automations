# 13th Age 2e: sheets, chat cards and the attack flow — brief for the mockups

Owner, 2026-12-16: the `archmage` system's look is the weakest part of 13th Age in Foundry.
- The character and NPC sheets are badly styled and waste space.
- The chat cards have no style and are light-mode only.
- Attacks roll the attack and the damage together and don't read well.

This folder feeds the mockups. Nothing is built yet. The automation is in PLAN §33 (v0.96.0; sheets and cards: §33.16–33.18).

| File | What it holds |
|---|---|
| `style-guide.md` | The 2e look (book, official sheet, icon trade dress), V14 theming, light and dark tokens with contrast ratios, ornament rules, 14 component specs, three PC sheet layouts, sources. |
| `archmage-data.md` | The system's data paths (actor, power, monster action), how its sheets are built, its layout problems, the roll and chat pipeline, the methods a new sheet can call. Cited to `src/` file:line at commit `ae40d8d` (1.42.1). |
| (private) `lucd20-personal`, branch `claude/lucid-lamport-wttnrx`, `notes/13th-age-2e/rules-for-sheet.md` | The rules research (what a 2e sheet must show, with book line references). It stays private because it cites the book closely. The summary below is in our own words. |

## 1. What the sheet must show (rules, summarized)

The 2e Hero's Handbook has its own two-page character sheet (Appendix E). It is the best guide:
- every power row starts with the action type (Std / Move / Qck / Free / Int);
- usage is a grid of boxes by refresh period: at-will & recharge / per battle / per arc;
- average damage is printed next to the dice;
- the staggered and dead (−½ max HP) values are printed by HP;
- Rally, Intercept, Disengage and Assist are pre-printed as power rows.

**Visible without scrolling, in order of need:**
1. HP / max, temp HP, staggered and dead thresholds
2. escalation die and its parity
3. AC / PD / MD with active penalties
4. recoveries left / max, recovery roll with average, Rally (free or needs 11+)
5. basic melee and ranged attacks: bonus vs AC, hit damage with average, miss damage
6. the class resource: rage, momentum, bravado, song, gathered power, smite, heals, cantrips
7. per-battle uses
8. per-arc and recharge uses
9. actions used this turn and whether the interrupt is free
10. conditions and ongoing damage with save targets
11. skulls (0–5) and the death save button at 0 HP
12. the powers' trigger rows (natural even/odd, 16+, escalation N+) as compact chips
13. the crit range in effect
14. icon connections this arc and the initiative bonus
15. engaged and which powers would provoke

**Below the fold:** abilities, backgrounds and the skill check, icon detail, talents and feats text, spell choice per arc, gear, gold and magic items, incremental advances (one per arc), notes. The One Unique Thing goes in the header, not a tab.

**Class trackers** (the nine classes in the 2e book):
- barbarian: rage toggle and d12 + escalation roll
- bard: active song card with sustain, and a tray for riffs and miss-effects
- cleric: heal 2/battle, once per round; one invocation per side per battle
- fighter: momentum toggle and the flexible-attack chooser
- paladin: smite and bastion pools (1/battle + N/arc), challenge chip
- ranger: companion panel with damage threshold, lethal hunter / skirmisher pools
- rogue: bravado counter, sneak attack once per turn
- sorcerer: gathered toggle, overspills
- wizard: cantrips per battle, cyclic "free now" badge, utility slots

Keep a generic resource slot for the 1e classes the system also has (ki, command points).

**NPC block, book order:** name; level, size, role, type; initiative; attacks with trigger rows; traits; nastier specials (GM only); AC/PD/MD and HP (mook HP per mook). The monster format is in the Gamemaster's Guide, which we don't have: the order is from the published format and unverified.

## 2. What the system gives us (data)

- **PC numbers are recomputed on every load.** Defenses, max HP and recoveries (when set to automatic), initiative, mods and attack bonuses are derived, so a sheet shows them and never writes them.
- **NPCs store their defenses, HP and initiative.** They have no abilities or recoveries.
- **Class features, talents and feats are all `power` items**, told apart by `powerType`. Feats are a numbered list inside each power. The order of a power's text fields comes from `module/item/power-fields.mjs`.
- **2e has no "arc" usage value.** It relabels `daily`; read labels from `CONFIG.ARCHMAGE.powerUsages`.
- **Monster actions have no uses field.**
- **The current sheets are AppV1 sheets with Vue mounted inside.** Problems:
  - weapon dice, attack bonuses and the escalation die are not on the main view;
  - power rows hide attack and hit text until clicked;
  - a fixed 300px sidebar holds abilities, backgrounds, icons, the One Unique Thing and all incremental checkboxes;
  - conditions sit on their own tab;
  - small windows are handled by zooming the content down instead of reflowing it;
  - the private "nightmode" setting ignores Foundry's theme.
- **Our sheet: an AppV2 sheet** (`HandlebarsApplicationMixin(ActorSheetV2)`), registered with `registerSheet` for `character` and `npc`. Users pick it per actor; it is not the default. It calls the system's own methods:
  - `item.roll()`, `recharge()`
  - `actor.rollSave("death")`, `rollRecovery`, `restQuick` / `restFull`, `rollDisengage`
  - the icon, command-point and reroll helpers are sheet methods, borrowed with `.call`
  - the power importer is imported from the system.

## 3. Attack, then damage

Today one call (`ItemArchmage#_rollRender`) rolls every `[[…]]` in the card at once: attack, hit, miss, trigger rows. The system then marks hit, miss and triggers in the HTML.

**Proposal.** Wrap `_rollRender`. Before it runs, turn the damage formulas in the Hit / Miss / Crit / trigger rows into placeholders, so only the attack is rolled. The system still does everything else: uses, resources, several targets, hit evaluation, trigger marks, flags. A "Roll damage" button then rolls the stored formulas with the roll data saved at attack time.

**Caveats:**
- Leave "N ongoing X damage" clauses as they are, because the system links them after rolling.
- Don't use deferred `[[/r]]` rolls: they roll for whichever token is currently selected, not the card's actor.

This fits the book: the GM says hit or miss before players decide on rerolls.

**The card**, as one card that grows (preferred) or two messages:
- **Step 1, attack:**
  - a header band in the usage colour, with a mini escalation die
  - one row per target with the d20, its parity, the total and a HIT / MISS / CRIT / FUMBLE badge
  - the trigger rows listed once, each lit with the names of the targets that met it
  - a Roll damage button, and a Miss damage button when the power has a Miss line
- **Step 2, damage:**
  - the total, the damage type and the crit ×2
  - per target, the amount and Apply / ½ / ×2 / Heal, with conditions and ongoing damage as chips
  - Apply Attack Results (v0.96.0) does the writes

NPC HP numbers are shown to the GM only.

## 4. Look

The guide's detail is in `style-guide.md`.

**Light, "book page":**
- cream paper, warm near-black ink
- gold section titles on a thin rule with curled ends
- crimson for attack and damage numbers, navy for the sheet's shapes
- a thin plum band at the top

**Dark, "plum damask"** (owner's pick, 2026-12-16; the first try, "gilded night", came out like 2d12's dark mode):
- plum-black paper `#1C1219`, cream ink `#F4EADB`
- mauve shapes `#DDB8D2`, gold titles, a plum top band edged in gold
- from the plum damask band of the book preview and Pelgrane's Foundry module

Every text pair passes AA in both modes. The usage colours keep the system's meanings, so players still recognise them: green at-will, red per battle, slate arc, blue recharge.

**Fonts,** bundled as woff2 rather than loaded from Google:
- Almendra SC for headings
- Crimson Pro for prose
- Sofia Sans Condensed for labels and numbers (the official sheet's face)

**Shapes from the official sheet:**
- shields for defenses, AC the largest
- a circle for initiative
- an 8-point star for level
- notched medallions for abilities
- a square die face for the escalation die

**Theme:** components take it from the nearest themed ancestor. Sheets follow their own theme setting; chat cards follow the interface theme.

**Layout:** the recommended starting point is direction 3 of the guide, two columns with a power rail.
- A left column, about 232px, never scrolls away. It holds the portrait, level, HP bar with the staggered tick, recoveries, defenses, initiative, escalation die, conditions and abilities.
- The right side has tabs: Combat · Features · Icons & Backgrounds · Gear · Notes.
- Combat holds the basic attacks, pinned, then collapsible power groups with a usage filter.

The NPC sheet opens as a stat block in book order, with a GM toggle to edit.

## 5. Mockups to make

All are in `docs/mockups/13a-*.html`, light and dark side by side, with made-up content (no book text).

1. PC sheet, direction 3, Combat tab: a level 3 wizard and a level 5 fighter (momentum).
2. PC sheet, direction 2 "dashboard" for comparison; direction 1 only if the owner asks.
3. The power card collapsed and expanded: at-will, per battle, recharge 11+, arc, cyclic, spent, feats A/C/E.
4. NPC stat block: a normal monster, a mook group, a monster with nastier specials (GM view and player view).
5. Chat attack card, step 1 and step 2: one target, three targets with a crit and a miss, lit and unlit triggers.
6. The other chat cards in the same style: save, recovery, death save with skulls, recharge, icon roll, rests.

## 6. Open points

- Book checks against the PDF:
  - the ranger's recovery die: d6/d8 in the starting table, d6/d10 in the ranger's box
  - the forgeborn's resistance: 16+ in the feat text, 18+ in the table
  - the paladin's Undaunted: the example sheet's summary and the talent's text differ
- The monster block, magic items, skill DCs and potions are in the Gamemaster's Guide, which isn't in the private repo.
- The exact V14 setting key for a sheet's own colour scheme is unverified.
- Colours converted from the print versions are approximate (±5%).
