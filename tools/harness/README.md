# Browser test harness

Foundry can't run in the dev container. `index.html` is a small stand-in for
Foundry: `game`, settings, `Hooks`, an `ApplicationV2` / `DialogV2` mock,
PIXI 7, Handlebars, Font Awesome Free and the `<range-picker>` /
`<color-picker>` / `<file-picker>` elements. The module is loaded from
`/modules/lucd20-automations/` exactly as Foundry would load it.

It catches logic, rendering and layout mistakes. It does not replace testing in
Foundry, because it only mocks what the existing tests needed. When a new
feature touches more of Foundry's API, extend the mock in the test file (as the
existing tests do) or in `index.html`.

## Use

```bash
tools/harness/setup.sh
```

```bash
cd tools/harness && python3 -m http.server 8765
```

Run the server in the background, then run a test from another shell:

```bash
node tools/harness/tests/test12.js
```

Playwright is preinstalled in the cloud container (`require("playwright")`).
Each test prints `PHASE n CHECKS PASSED` or throws, and writes screenshots
next to itself (`tests/*.png`, ignored by git).

Query string: `?gm=1` signs in as the GM (else a player), and `?system=pf2e`
sets `game.system.id`.

## Tests

| File | Covers |
|---|---|
| `test.js` | Settings window with a demo feature (phase 1; written before the real features, may need updating) |
| `test2.js` | Force Client Settings (2) |
| `test3.js` | Clean Title Bars, Header Buttons (3) |
| `test4.js` | Chat Pins, Turn Announcer (4) |
| `test5.js` | Turn / Next-Turn Markers (5) |
| `test7.js` | Two-per-row option layout in the settings window |
| `test6.js` | Multi-Token Edit, Folder Drop (6) |
| `test8.js` | Damage Log (7) |
| `test9.js` | Dice Stats (8) |
| `test10.js` | GM Vision, Out-of-Sight Outlines (9) |
| `test11.js`, `visual.js` | Loot Pile windows (10) |
| `test12.js`, `card.js` | PF2e Search Automation, Hazard Detection (11) |
| `test13.js` | Planned catalog entries, Turn Announcer new rounds, Lock Combat Toggle (12) |
| `test14.js` | Hidden Until Started, Defeat at 0 HP (13) |
| `test15.js` | Combat Tracker Window (Foundry's pop-out style), free-spot placement (14) |
| `test16.js` | Combat Movement, Paused Movement Notice (15) |
| `test17.js` | Active Effect Highlight, Scene Navigation, Scene Palette (16) |
| `test18.js` | Hidden Track Names (17) |
| `test19.js` | Describe; round divider look (18) |
| `test20.js` | Door Icon Size, Secret Door Highlight, Locked Door Alert (19); secret door confirm |
| `test21.js` | PF2e door locks (20) |
| `test22.js` | Riding (21) |
| `test23.js` | Token Scatter (22) |
| `test24.js` | Flying Tokens (hover + shadow) |
| `test25.js` | Token Tooltip display, who sees what, expressions (23) |
| `test26.js` | Token Tooltip editor, data browser, helpers, TTA import (24) |
| `test27.js` | Pathfinding (25); v0.99.0: 4e diagonals (fewest turns), Ctrl from mouse events, the "no way around" note |
| `test28.js` | D&D 4e merge: loads in dnd4e, cards, settings map, API; nothing in PF2e (26) |
| `test29.js` | D&D 4e Skill Challenges: rules engine, list, runner, rolls sent to players, chat cards, nothing secret saved or sent (29) |
| `test30.js` | Skill Challenges: players' window and rolls, hidden skills, group checks, routes, stages, thresholds, editor (30) |
| `test31.js` | Scene Audit: marking squares, the list, the exported report (31) |
| `test32.js` | NPC Health Bars: bars Always for Owner on tokens no player owns (32) |
| `test34.js` | Setting Presets: save, the server folder, differences, apply, export, import (34) |
| `test35.js` | D&D 4e: coins of the fallen, the Party Stash window, ledgers, coin tracking (35) |
| `test36.js` | D&D 4e: opportunity attack warning while a move is planned (36) |
| `test37.js` | PF2e rules: Frightened, Sickened and retching, Shove squares, Trip (37) |
| `test38.js` | PF2e rules: Temporal Distortion (38) |
| `test40.js` | PF2e rules: reactions tracked, badge on tokens, Combat Tracker mark (41) |
| `test41.js` | PF2e rules: Reactive Strike cards, triggers, the Strike button, the drag warning (42) |
| `test42.js` | PF2e rules: Shield Block cards, Block with Target Helper, secret damage (43) |
| `test43.js` | PF2e rules: Demoralizing Charge, picking squadmates, their Strikes, Drilled Reactions, the save and Frightened (44) |
| `test44.js` | PF2e rules: Roaring Heart, counting Shoves, the end of the movement, temporary HP effects (45) |
| `test45.js` | PF2e rules: Punishing Shove, its damage by rank and degree, privacy, hidden names (46) |
| `test46.js` | PF2e rules: flat checks: when, DCs, feats and effects, privacy, settings (47) |
| `test47.js` | PF2e: Ctrl-click effects: links, recipients, the GM relay, cast rank, persistent damage (48) |
| `test48.js` | PF2e: sustained spells: effects per cast, reminder, the end-of-turn question, limits (49) |
| `test49.js` | PF2e: hand reminders: hands in use, Strikes, Restrained, rage, buckler (50) |
| `test50.js` | Roll Chances: PF2e degrees, fortune, adjustments, visibility, roll window; 4e hits, crit range, saves (51) |
| `test51.js` | Modifiers Matter: the core, PF2e tags and target line, 4e common bonuses (52) |
| `test52.js` | Damage Estimate: the estimator, PF2e instances / persistent / crit, 4e normal and crit with the Bonus field (53) |
| `test53.js` | PF2e cover: the owner's diagram, creatures, the DC per roll, the window's buttons, the card (54) |
| `test54.js` | PF2e effect areas: the 25% reach rule (the owner's two cases), targeting, hover cover (55) |
| `test55.js` | Instant Range: measuring, hover, Alt, targets, the cover preview's claim, combat only (57) |
| `test56.js` | 4e grab riders; New Player Tips: the ranger's prey reminder, ping, Portuguese (58) |
| `test57.js` | Shortcuts: default keys, hovered → selected → character, elevation, PF2e conditions and actions, 4e, the HUD wheel, copying the old modules' keys (59) |
| `test58.js` | Effects Halo: rings around the footprint, a second ring, under tokens, unseen tokens, overlay kept, options, primary layer, off (60) |
| `test59.js` | Quick Teleport: the stairs tool, two linked regions (the second end on another scene), one-way, cancel (61) |
| `test60.js` | Creature Scale: an NPC sheet's numbers by the creature-building tables, ties, broad IWR, Strike averages, spellcasting, tooltips, the switch, Elite, players (62) |
| `test61.js` | Token Reactions: what counts as a hit, the crit / kill / big-hit options, PF2e and 4e damage rolls (type, critical, attacker), the payload sent, hidden and unseen tokens, damage numbers, the animation and everything put back, Less motion, a token deleted or re-drawn, switched off mid-animation, a missing JB2A clip (63) |
| `test62.js` | Signature Spells: PF2e Chain Lightning read from its damage roll, a mock Dice So Nice (hooks, dice list, screen positions): arcs while rolling, the bolt through the dice, the chain in Target Helper's order, the electricity reaction per target, hidden and unseen targets skipped for a player, secret rolls, Token Reactions not playing twice, Less motion, no Dice So Nice, the switches, the GM's preview, overlay removed (64) |
| `test63.js` | Swashbuckler finisher (a signature on a Strike's damage roll): what starts it (the `finisher` roll option; not an ordinary Strike, not Chain Lightning), the order and timing with a mock Dice So Nice (dice flourish → strip → lunge → sigil → impact frame and screen slash → throw), Dual's two targets, the GM's parts / sigil / confetti options, Less motion, Token Reactions off, no second reaction when the damage is applied, hidden names and portraits, an attacker or target a player can't see, secret rolls, everything put back (overlay, containers, stage, token drawings), switched off or torn down mid-sequence, the GM's preview (65) |
| `test39.js` | D&D 4e HUD: data from the owner's sheets, columns and tabs, dock, clicks, dying, condition icons, party and selection cards, window sizes, players list and hotbar moved and put back (39); the monster HUD: role block, resistances, recharge roll, traits (40) |
| `test64.js` | Shared Picks: Shove squares and Demoralizing Charge shared, hidden tokens GM-only, the GM's Take over (66) |
| `test65.js` | Shared Picks: D&D 4e push / shift picker shared, Take over sends the path back (66) |
| `test66.js` | PF2e Combat Assessment (Recall Knowledge at once, the fallback card, the 1-day immunity), Recall Knowledge (the GM's card, attempts, lores, might-apply, no-target mode, DCs without PF2e's data) and Guardian's Deflection (+2 AC degrees, who gets a card, Deflect / Skip, panache) (67) |
| `test67.js` | SF2e runs the PF2e features (`?system=sf2e`), PF2e and 4e unchanged (v0.79.1) |
| `test68.js` | Multiple Checks: codes and journal HTML read, the card (GM-only DCs, "DC n lower" than the hardest), Shift-click on PF2e's send-to-chat icon collects instead of posting, the window, a Lore by hand, Send (v0.80.0) |
| `test69.js` | Battle Medicine (the Treat Wounds and Battle Medicine macro, the feat card by origin or title, the no-target warning, the same use twice, Medic Dedication, the 1-hour exceptions, the GM editor, the badges for everyone and for the selected healer) and the overlay (the timed window, flank squares, the shield over the target while dragging) (v0.81.4) |
| `test70.js` | Sell: the icon (not on treasure), half price, stacks, the chat line; Sell all equipment on loot sheets (treasure kept, out of sold containers, unpriced kept) (v0.82.0) |
| `test71.js` | Party Load: PF2e (members + stash + Bag of Holding, the bar under Total bulk, ticks, colours, hover) and D&D 4e (pounds, weightless bag) (v0.83.0) |
| `test72.js` | Encounter Report: the report from data (own damage, companions, % of enemy HP, on turn, friendly fire, taken, healed, missed), recording with hints before / after the HP change, the card at the end (v0.84.0) |
| `test79.js` | Signature Spells: Such a Disgrace! (the feat's card, the ally from the failed Will save, the pick with several, the target with none, what the other clients are told, the spotlight, Less motion, `useSignature`) (v0.90.0) |
| `test84.js` | Session Chronicle (JSON import, legacy flags, re-import replaces, validation text, preview, Journal button, `/chronicle`, off; v0.94.0: a made-up Markdown report: sections, table talk, refused while `[check]` notes remain, number from heading vs file name, merge with a similar spelling, aliases) and the Adventure Conversion DC converter; both Unfinished and off by default (v0.93.0) |
| `test85.js` | Session Chronicle card and window (v0.95.0): the stored report, the website file (no hidden portraits), the card on first join, Continue → the window, people / search / learned / leads views, GM resolves a lead, Journal sidebar buttons, `/chronicle open`, Esc, off; screenshots `test85-*.png` |
| `test86.js` | D&D 4e monster powers (PLAN §31): hit riders, conditional damage / attacks, splash, specials |
| `test87.js` | D&D 4e charge routes: fewest squares next to enemies left, then fewest turns; unavoidable cases (v0.99.0) |
| `test88.js` | D&D 4e Nimble Strike: the opportunity card waits for the shift before the attack; Click to roll waits too; Roll damage on a hit (v0.99.0) |
| `test89.js` | D&D 4e flanking (opposite sides / corners, dazed allies, the squares), Combat Advantage ticked, the cover / flanking timer (v0.99.0) |
| `test90.js` | D&D 4e Sustain reminder: detection (field, English and Portuguese text), the line at the end of later turns, End removes effects and areas by time and origin / user (v0.99.0) |
| `test91.js` | D&D 4e movement squares in the "Outline" look (one area, one outline, brackets and a ring) and the reach while dragging in combat (this move action, a second one dotted; unseen creatures don't block); screenshots `test91-*.png` (v0.100.0) |
| `test92.js` | D&D 4e mark badges as pennants (one per mark from a rod above the top edge, kind colour and symbol, the applier's face as the pin, off and on); screenshot `test92-pennants.png` (v0.100.0) |
| `test93.js` | 13th Age: Apply Attack Results (hit, crit, miss, natural 1, vulnerable, resistance, per-roll triggers, undo), Turn Automation (ongoing, saves, death saves, death) (93) |
| `test94.js` | 13th Age: Mooks (mob of a scene's visible mook tokens, overflow damage, mob staggered, tracker count) (94) |
| `test95.js` | 13th Age: Engagement (marks while dragging, opportunity cards for moving away and ranged attacks, once per turn, no-trigger attack, disengage) (95) |
| `test96.js` | 13th Age: Conditions (shocked, hindered, stunned, charmed, stuck, confused, invisible targets) and shooting into melee (96); Charmed ending when an enemy attacks (v1.5.6) |
| `test97.js` | 13th Age: Rally (free first, 11+ save after, one try a round), Combat Assist, Fight in Spirit (97) |
| `test98.js` | 13th Age: End of battle (harmful effects, dying PCs), battle count, quick rest, retreat, full heal-up with icon dice (98) |
| `test99.js` | 13th Age: Usage rules (monster N/battle, 2 per arc once a battle, per-battle resources at round 1) (99) |
| `test100.js` | 13th Age: Monster triggers (staggered, escalation N+, death, start of turn; GM whispers) (100) |
| `test101.js` | 13th Age: HP-threshold targeting (valid / not valid per target, no HP shown; Apply skips invalid targets) (101) |
| `test102.js` | 13th Age Chat Cards: the restyled power card (one title, stored fields with our labels, fade and open), attack first and Roll damage in the same message (the `_rollRender` wrap, ongoing and flat values left to the system), the per-target control (Apply / ½ / ×2 / Heal, ticked effects, Undo, Apply all, author-only), the player's view (hidden tokens left out, hidden names, no HP or defenses), saves / death save / recharge / icons / recovery / rest / end of turn, switched off gives the system's card back; screenshots `test102-attack.png`, `test102-targets.png`, `test102-other.png` ; with the sheet's CSS and the Foundry / system stand-ins on the page: run-in block text, no-target attack row, free-text labels, Retarget (`test102-foundry.png`) (102) |
| `test103.js` | 13th Age: Character Sheet (power rail): registration with the feature, wizard and fighter in light and dark, rows generated from power fields, cards, long text, use pips, system rolls, edit mode, tabs (`showTab`), row click opens the card, 0 HP, limited/observer, switching off; with the Foundry / system stand-ins (103) |
| `test104.js` | 13th Age, the audit's first batch (PLAN §33.22): document writes that land late, several mooks of a mob hit at once, two Apply requests at once, Undo by difference and with the overflow, hidden mooks, "N hp or fewer after the damage", turns stepped back and forward (v1.5.2) |
| `test105.js` | 13th Age, the audit's medium batch (PLAN §33.23): crit ×2, vulnerability and half damage on a miss, hit or miss kept as rolled, automatic mode waiting for the roller's client, hidden and deleted bodies of a mob, Encounter Report sources (v1.5.3; also in tests 72, 102, 103) |
| `test106.js` | 13th Age, the audit's last batch (PLAN §33.24): resistance lists, half-failed applies, hidden names and GM-only notes on our cards, opportunity attacks called off, no-trigger without Engagement, disengaging while grabbed, Retarget onto invisible targets, removed current combatant, several encounters, dice in power cards (v1.5.4; also in tests 102, 103) |
| `test107.js` | Combat Tracker Window, docked style: full / collapsed, GM / player (hidden combatants, HP only when observable), buttons, place by the sidebar and above the 4e HUD, drag and reset, PF2e HUD yield, 13th Age escalation die, 4e pips, pop-out style still works; screenshots `test107-*.png` (107) |
| `test108.js` | PF2e: the height of an effect area while placing (PF2e's coverage mocked as in its source, the map in PIXI): on its own level every shape is PF2e's squares, a raised burst, Q / E and the buttons, the fill, the flag and targets, a flyer's cone and line aimed at the ground, an emanation at its creature's height, a cylinder's height from its text, unseen creatures and hidden names for a player, switched off; screenshots `test108-burst.png`, `test108-line.png` (108) |
| `test109.js` | 13th Age 2e: the hero builder with made-up packs: every step, limits, Continue cards, the created actor and items, a player's hero made by the GM, opening a made hero again. `PACKS=<folder of pack dumps>` uses real entries (every class with every kin and talent), `SHOTS=<folder>` saves screenshots (109) |
| `test110.js` | 13th Age 2e: the monster sheet with made-up monsters: names and limits read from the text, uses per battle and round, recharge, nastier specials, random tables, the level preview and its copy, mobs, edit mode, limited and observer views. `ART`, `PACK`, `FEATS` open every monster of the owner's book, `SHOTS=<folder>` saves screenshots (110) |

`lint-13a-css.js` (plain `node`, no server): every selector of the 13th Age sheet / card stylesheets is scoped
to its own root, and no window uses an action name Foundry handles itself (`close`, `tab`, `toggleControls`).

`foundry-core-standin.css` and `archmage-system-standin.css` are hand-written stand-ins for Foundry's core CSS
(border-box everywhere, its buttons, inputs, checkboxes) and the 13th Age system's chat CSS (`#chat-log .message`,
inline rolls, effect links, trigger rows). Load them before the module's CSS in tests of UI that lives in
Foundry's windows or chat. The mock `ApplicationV2` handles `close`, `tab` and `toggleControls` as Foundry does.

For a new feature, copy the closest test, keep its mock setup and replace the
checks.
