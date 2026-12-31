# LucD20 Automations — Plan

Personal Foundry VTT module that replaces many single-feature modules with one
package. Sole user: the repo owner (public repo, not published to Foundry's
package list).

**Targets**

| | Version |
|---|---|
| Foundry VTT | V14, build 368 |
| PF2e (primary) | 8.7 |
| D&D 4e (testing) | 0.9.3 |
| 13th Age 2e (`archmage`, planned, §33) | 1.42.1, "Use 2e Rules" on, with the premium `13th-age-core-2e` module |
| Shadow of the Demon Lord | planned |

---

## 1. Decisions made

| Topic | Decision |
|---|---|
| Packaging | **One module** (`lucd20-automations`). System-specific code lives in `scripts/systems/<id>/`; its features declare `systems: ["<id>"]` and are only registered and started in that system (the files are imported everywhere, which keeps loading simple and reliable). No per-system add-on modules. |
| Toggles | Every feature has an on/off switch. Options for a disabled feature are hidden. |
| Settings UI | A single "Open LucD20 Automations" button in Foundry's settings, which opens our own window with categories (see §2). |
| Language | Plain JavaScript (ES modules), no build step. English text kept in `lang/en.json`. |
| Dependencies | None. No libWrapper. |
| Updates | Installed in Foundry via the manifest URL. Every push that bumps `version` in `module.json` creates a GitHub release automatically; the owner clicks Update in Foundry. Disable the original module when its replacement lands. |
| Loot / Party Stash | PF2e uses its native `loot` and `party` actors. Other systems get a module-provided solution; whether that is a new actor sub-type or a flagged existing type is decided when we test on 4e. |

### Rules that apply to every feature

1. **Never leak hidden information** to players: hidden tokens, GM/blind/secret
   rolls, NPC names the system hides, HP of tokens they can't see.
2. **Toggle without reload** wherever possible. Settings that need a reload
   are marked as such in the UI.
3. **Generic first, system-specific on top.** A feature works in any system;
   a system adapter adds detail (e.g. PF2e damage types in the Damage Log).

---

## 2. Settings organization

Foundry's native settings tab shows one button. The window it opens has a
category sidebar; each category has one card per feature. Each card has an
on/off switch, its options underneath, and badges per setting:

- **World**: set by the GM for everyone.
- **Per player**: each user has their own value. Has a 🔒 button
  (Force Client Settings) to set a default or lock it.
- **Reload**: changing it reloads the world.

Inside a card, options sit **two per row**, and every option in a row lines
up (names, controls and hints share row heights). Image and text options take
the full width.

System-only features get their own category, shown only in that system.
System-specific extras of a generic feature appear inside that feature's card
under a labelled sub-section (e.g. "PF2e").

**v0.62.0: layout C** (owner, Q241–Q243; mockups `docs/mockups/settings-a/b/c`):
the sidebar is a tree: **General** (Combat, Chat & Rolls, Tokens, Vision &
Doors, Scenes & Windows), the active **system** (PF2e: Core Rules with
sections Conditions / Actions & Checks / Reactions / Battlefield & Spells /
Tools, Classes with a section and a tree entry per class, Exploration, Chat
helpers; 4e: Core Rules, Classes, Interface, Tools, Chat helpers) and
**Setup** (Players & Presets). The layout lives in `scripts/core/catalog.js`
(`NAV`, `PLACE`, `placeOf`); features keep their ids and `category`. Each
feature is one line (switch, name, its hint on one line, a caret); clicking
it opens the full text and options (three per row; tick boxes beside their
name; the reset button inside). Everything starts collapsed; opened lines
stay open while the window is open; the last page and closed tree groups are
remembered per browser. Search opens the lines whose options match.

```
⚔️ Combat               Turn Marker · Next-Turn Marker · Turn Announcer · Loot Pile
                          · Combat Tracker Window · Hidden Until Started · Defeat at 0 HP · Lock Combat Toggle
                          · Combat Movement
💬 Chat                 Chat Pins · Damage Log · Describe
🗺️ Tokens & Placement   Multi-Token Edit · Folder Drop · Paused Movement Notice
                          · Active Effect Highlight · Riding · Token Scatter · Flying Tokens
                          · Token Tooltip · Pathfinding
🚪 Doors                Door Icon Size · Secret Doors · Locked Door Alert (+ PF2e lock options)
🎬 Scenes & Sound       Scene Navigation · Scene Palette · Hidden Track Names
👁️ GM Vision            GM Vision Mode · Out-of-Sight Outlines
🗂️ Sheets & Windows     Clean Title Bars · Always Show Header Buttons
📊 Statistics           Dice Stats
🔒 Player Settings      Force / lock any module's per-player settings
🔍 Exploration (PF2e)   Search Automation · Hazard Detection
```

Every feature of the next pass (§6) is built (v0.14.0–v0.20.0). Doors and
Scenes & Sound sit before Player Settings. Every feature of the third pass
(§7) is built (v0.21.0–v0.28.0).

---

## 3. Feature specs

Each spec lists the agreed behavior and the first draft of its settings.
Settings lists will be refined while building each feature.

### ⚔️ Combat

#### Turn Marker
*Replaces part of Combat Booster.* ✅ v0.6.0
- A rotating image **under** the token of the active combatant (same canvas
  layer as token art, just below the token, at its elevation).
- Size follows the token's footprint: grid size × max(width, height) ×
  (1 + scale). Scale 0 = the token's size, 0.45 = 45 % larger; identical for
  every token of the same size (a 2×2 token gets a marker twice as big).
- "Follow token art scale" is **off** by default: art with padding (PF2e
  iconics at Scale 2) made markers bigger on some tokens and hidden under the
  art on others (fixed in v0.7.2).
- Only shown while combat runs and only on tokens this user can see.
- Images: Combat Booster's markers (MIT, credited) in `assets/markers/`;
  default `blueRunes.webp` (all systems).
- Defaults: rotation speed 0.1 rotations/second (0–3), size beyond the token
  0.2 (0–3, in 0.05 steps), follow art scale **on** (owner's choice, v0.11.1).
- Switching it on turns off Foundry's own turn marker; switching it off turns
  Foundry's back on (only if we turned it off).
- Settings: image · color (original/sepia/grayscale/tint) · tint · rotation
  speed · scale · opacity · follow art scale · draw above tokens (fallback).

#### Next-Turn Marker
*Replaces part of Combat Booster.* ✅ v0.6.0
- Same, on the combatant who acts next. Skips defeated combatants. Never shown
  to players on tokens they can't see.
- Default: the Turn Marker image, sepia, 50 % opacity (Combat Booster's look);
  can use its own image, color and opacity instead.
- **Same size and speed as the Turn Marker** (on by default): only image,
  color and opacity differ, so a token's marker doesn't change size when its
  turn comes. Turn it off to set size/speed separately.
- Empty image = use the Turn Marker's image.

#### Turn Announcer
*Replaces Turn Announcer.* ✅ v0.5.0
- On each turn change, the active GM's client posts a **compact chat card**:
  portrait | "Round X · player" / line / "Name's turn". No message header.
  The portrait is zoomed by the token's art scale (PF2e Scale 2 looks right);
  art above scale 1 spills out of the frame with faded edges.
- Card content: token image, name, owning player(s), **round number**.
- **New rounds** (v0.14.0, option, on by default): a thin "Round X" divider
  card (no header) when the round goes up, posted before that round's first
  turn card. A double line on each side and outlined text (v0.15.0).
  Only the divider shows: no message header, frame or background (v0.20.0;
  also matched with `:has(.lucd20-round-divider)` and `!important`, since
  PF2e's chat styles still showed the header). Only once per round: stepping back a round and forward again
  doesn't repeat it.
- **NPC turns are announced** too (option). Hidden and defeated combatants
  are **skipped**. NPC names follow PF2e's name-visibility rule
  ("Unknown creature" when players can't see the name).
- **"You're up next"**: the owner(s) of the next combatant (skipping hidden
  and defeated) get a simple on-screen notification.
- Settings: announce NPC turns · show player name · show round number ·
  announce new rounds · "You're up next" (per player).

#### Lock Combat Toggle — `hudCombatLock`
*Replaces part of Monk's Combat Details.* ✅ v0.14.0 · GM only, no options.
- The Token HUD's "Toggle combat state" button still **adds** tokens to
  combat, but on a token already in combat (which would remove it and every
  selected combatant, losing their initiative) it only shows a notification:
  "Remove combatants from the combat tracker".
- **GM: Shift+click** removes anyway (owner's decision). Players are always
  blocked.
- Only the HUD button is blocked (a capture-phase click listener on the
  document); `TokenDocument#toggleCombatant` and the tracker are untouched.

#### Combat Tracker Window — `combatTrackerWindow`
*Replaces part of Monk's Combat Details.* ✅ v0.16.0 · per player, **on by
default** (owner's decision, Q6); can be locked with Force Client Settings.
- When an encounter is created, the combat tracker pops out at the **bottom
  right, against the left edge of the sidebar**. It stays anchored to the
  bottom as rows are added, until moved by hand.
- Players: only once the combat has a combatant they can see (a combat of
  hidden combatants gives nothing away). Only for combats on the viewed
  scene. Once per combat: closing it by hand doesn't bring it back.
- **Close when the combat ends** (option, on): only if we opened it.
- No "follow the turn": Foundry V14 already keeps the current and next
  combatants visible (owner checked, Q5).
- V14 notes (v0.16.1): the tracker class is `EncounterTracker` (render hook
  `renderEncounterTracker`); `ui.combat.renderPopout()` / `ui.combat.popout`
  work. The pop-out waits ~150 ms after the encounter is created so Foundry
  finishes re-drawing the tracker first (that fixed v0.16.0 showing nothing;
  owner confirmed). The temporary console logging was removed in v0.20.1.
- **v1.6.0 — docked tracker (owner 2026-12-16: "the encounter detach needs
  some work … a normal version and a collapsed version (current and 1-2 next),
  more condensed buttons. The pf2e hud does a good job, make it work with
  other systems; a default version that can be adapted to any hud we make").**
  New option **Style**: *Docked tracker* (default) or *Foundry's pop-out* (the
  behaviour above, kept). The docked tracker (`features/combat-tracker-window/`
  `hud.js`) is modelled on PF2e HUD's tracker (reonZ/pf2e-hud,
  `src/hud/tracker.ts`: a panel in Foundry's right column, `#ui-right-column-1`,
  at the bottom, 17em wide, collapsed = current + next):
  - Not a window: a panel in `#interface` at the bottom right against the
    sidebar's left edge, above the 4e HUD band (or any `[data-lucd20-band]`).
    Shown while the viewed combat has combatants (players: one they can see),
    gone when it ends. Dragged by the round label; double-click puts it back
    (place and size remembered per browser, localStorage).
  - **Full**: every combatant, scrolls to keep the current one in view.
    **Collapsed**: the current combatant + the next 1–3 (option, default 2),
    defeated skipped, a dashed line where the next round starts; for a
    player whose current combatant is hidden, it starts from the next one
    they see.
  - Row: token image ringed in its disposition colour (party colour for PCs),
    name, initiative (or a d20 to roll your own), HP (+temp) coloured by
    health; other users' targets as dots. Second line: system extras; on hover
    the row's buttons replace it (GM: hide, defeated; all: target, ping).
    Click = select (own) and pan; double-click = sheet (observer).
  - GM header: previous round / turn, End, next turn / round (Begin before the
    start); footer: roll all, roll NPCs, reset, round, size. Collapsed: only
    previous / next turn. Players: roll their own initiative, End Turn on
    their turn. Combat Movement's icon sits in the footer.
  - Never leaks: players get no hidden combatants and HP only for actors they
    can observe.
  - **Adapters** (`core/tracker-adapters.js`): what only a system knows.
    PF2e: steps aside while PF2e HUD's tracker (`#pf2e-hud-tracker`) shows;
    "Unknown" for unrevealed names (system's name-visibility setting). 4e:
    the Action Tracker pips under each name (click to toggle). 13th Age: the
    escalation die beside the round (`game.archmage.ArchmageUtility.getEscalation`,
    else round − 1 + `edOffset`). A future system HUD registers its own.
  - (verify) in V14: the panel above the canvas and under windows (z-index 31),
    chat notifications pushed above it (`padding-bottom` on `#chat-notifications`),
    token hover from the rows (`_onHoverIn`), `canvas.ping`, defeated status
    toggle, the 13th Age escalation helper path. Harness: `test107.js`
    (was `test104.js` on its own branch).
  - Merged into the 13th Age audit line in v1.7.0 (owner 2026-12-22: "Merge tracker window").

#### Combat Movement — `combatMovement`
*Replaces part of Monk's TokenBar.* ✅ v0.17.0 · GM only, no options.
- While a combat has started, players can only move the token of the
  combatant whose turn it is. **Tokens not in the combat move freely** (Q8).
  The GM can always move. Free again when the combat ends.
- **GM button in the combat tracker header** (Q8) switches the combat between
  turn order (shoe prints, amber) and free movement (walking figure, green);
  players see the same icon without the button. Stored as a flag on the
  combat (`freeMovement`), so everyone sees the same mode.
- Blocked moves float **"Not your turn"** over the token for everyone who can
  see it (same as the paused text).
- The check runs in `preMoveToken` on the player's client (V14 fires it for
  moves; owner checked). No GM-side backstop: a player's own token update
  can only be undone after the fact, which isn't worth it.

#### Hidden Until Started — `encounterVisibility`
*Replaces part of Monk's Combat Details.* ✅ v0.15.0 · GM only, no options.
- A combatant **whose token is hidden** (Foundry's hidden flag) is added
  **hidden in the tracker** (owner's decision, Q7: not every NPC). Applies
  whenever it is added, before or during combat.
- **Auto-reveal**: when a token stops being hidden, its combatants in every
  combat on that scene are revealed.
- When the combat starts, combatants this feature hid whose token is visible
  by then are revealed (catches tokens revealed while the feature was off).
  A combatant the GM hid by hand (token visible) stays hidden.
- Never reveals a combatant whose token is still hidden. Not about the
  Invisible condition.

#### Defeat at 0 HP — `defeatAutomation`
*Replaces part of Monk's Combat Details.* ✅ v0.15.0 · GM only.
- When an **NPC combatant** (no player owner) drops to 0 HP, it is marked
  **defeated** and gets the system's defeated status
  (`CONFIG.specialStatusEffects.DEFEATED` via `actor.toggleStatusEffect`).
  NPCs not in a combat are left alone; PCs are never touched.
- **Hide the token** (option, on): hidden as soon as it goes down.
- **Undo when healed** (option, on): back above 0 → not defeated, status
  removed, token shown again. Only undoes what this feature did: a combatant
  the GM defeated by hand or a token the GM hid stays as it is (flags on the
  combatant and token).
- Acts when HP **crosses** 0 (compared with the last value seen), so the GM
  can un-defeat a 0 HP NPC by hand. Only the active GM acts. HP readers are
  shared with Damage Log (`scripts/core/hp.js`).
- Loot Pile gathers defeated combatants whether their token is hidden or
  not; the pile token is always created visible.
- PF2e has its own "dead at 0 HP" automation; both together are harmless
  (each step checks the current state first).

#### Loot Pile
*Replaces Combat Booster's "Body pile".* ✅ v0.11.0 · restyled v0.12.0
- When combat ends, the active GM gets the **"Loot the fallen"** window with
  the gear of every NPC **marked as defeated**: grouped by NPC (**highest
  level first**, then name; items alphabetical). Only real gear is listed
  (PF2e: physical items; NPC strikes, spells, actions, effects ignored).
- Confirming creates a loot pile at the **centre of the dead NPCs** (the
  nearest **free square**: never under or on top of a token, hidden bodies
  included, v0.16.0; shared with Folder Drop in `scripts/core/placement.js`)
  and moves
  the checked items into it (each remembers its NPC). **NPC tokens stay on the
  map.** Piles go in an Actors folder "Loot Piles".
- **Double-clicking the pile opens the Loot Pile window for everyone** (GM
  too): items grouped by NPC, each with **Take** and **Party Stash**; **Send
  all to Party Stash** for everyone; the GM also has **Open sheet** (the
  system's own loot sheet) and **Delete pile** (with confirmation).
- Transfers run on the GM's client (players don't own the pile); players can
  only take for characters they own. Same items stack (e.g. coins).
- Chat line "Alice took Dogslicer for Amiri." (option). Empty piles are
  removed (option).
- PF2e (`scripts/systems/pf2e/loot-pile.js`): native `loot` actor; Party
  Stash = the active party's inventory.
- Other systems: the pile and a module "Party Stash" are actors of an
  existing type (`loot`, else `npc`) flagged by the module; the stash is
  created on first use.
- Settings: pile name · pile image · include coins · remove when empty ·
  announce in chat.

**Look (v0.12.0)**, ported from the approved mockup on branch
`mockup/loot-window` (`docs/mockups/`, not merged). Class names
`lucd20-loot-*` / `ll-*` and the `--ll-*` color tokens come from it; all
three windows carry the token root class `lucd20-loot-app`. Styles are in the
"Loot Pile" section of `styles/lucd20.css`.
- **Loot Pile window** (420×560, resizable, works 360–600px wide, scrolls):
  "Taking for" bar · sticky NPC headers (round portrait, name, level) · item
  rows (icon, name, quantity pill, accent-outlined **Take**, neutral **Party
  Stash**) · footer (**Send all to Party Stash**; GM: **Open sheet**, **Delete
  pile** styled destructive) · empty state ("The pile is empty." /
  "Everything has been taken or stashed.", Send all disabled).
- Container queries: under 400px "Party Stash" reads "Stash" (full text in
  the tooltip and aria-label); from 540px the GM footer is one row.
- **"How many?"** for stacks: item icon and name, "N in the pile · taking for
  X", −/+ steppers around the number, "of N"; **defaults to the whole stack**;
  the primary button reads "Take {n}". **Shift+click** on Take or Party Stash
  moves the whole stack without asking (v0.12.1).
- **"Loot the fallen"**: hint bar, groups with item checkboxes, a **select
  all / none** checkbox in each NPC header (tri-state) with an "x of y" count,
  "n of total items selected", **Create loot pile** (primary) and **Skip**.
  Unchecked rows are struck through and dimmed; Create is disabled when
  nothing is selected.

Decisions:
- Player with **one character**: "Taking for" is a static chip with portrait.
  Several characters, or the GM: a dropdown (Foundry's own select).
- Player with **no character**: a hint replaces the "Taking for" bar, and
  Take is **disabled with a tooltip**, not hidden.
- An NPC whose name is hidden from players shows **"Unknown creature" and a
  neutral placeholder portrait** (`icons/svg/mystery-man.svg`). Decided on the
  GM side when the pile is made: those items store no NPC name or art, so they
  never reach a player's client; the GM's window looks the real name and
  portrait up from the token/actor.
- Checkboxes in "Loot the fallen" are drawn by the module (`ll-check`):
  Foundry's own checkbox has no confirmed "some selected" look for the
  select all / none toggle.
- Colors are the mockup's hex values. Foundry V14's CSS variable names could
  not be confirmed from its source in this environment, so none are used;
  swap tokens for theme variables once confirmed. Dark only.
- Icons are Font Awesome Free (the mockup's `fa-sack` / `fa-treasure-chest`
  suggestions are Pro-only): window `fa-sack-dollar`, Take `fa-download`,
  Party Stash `fa-box-archive`, Open sheet `fa-arrow-up-right-from-square`,
  Delete `fa-trash`, review `fa-skull`, hint `fa-circle-info`.

### 💬 Chat

#### Chat Pins
*Replaces DFreds Chat Pins.* ✅ v0.5.0
- **GM only.** Right-click a message → Pin Message / Unpin Message.
- Pinned messages get a **gold or blue outline** and a pin icon.
- A **pin button next to Export Chat Log** opens Pinned Messages (newest
  first, with "Show in chat" and Unpin). The button is kept next to Export
  wherever Foundry draws or moves the chat controls (fixed in v0.8.0: it was
  missing after a reload).
- "Clear Chat" deletes everything except pinned messages; those leave the
  main log and stay in Pinned Messages. Unpinning one of those deletes it.
- Clear Chat uses one shared dialog (`scripts/core/chat-flush.js`) that
  features add to: "N pinned messages will be kept", "Also clear the Damage
  Log".
- Settings: outline color (gold/blue) · players see pin outlines.

#### Damage Log
*Replaces Damage Log.* ✅ v0.8.0
- A **Damage Log button next to the pin button** opens/closes the Damage Log
  **window** (v0.9.0: was drawn inside the chat sidebar, which broke when the
  sidebar was collapsed). Window position is remembered per player.
- Our chat buttons are narrower than Foundry's so the row still fits.
- Logs **damage, healing, temporary HP and max HP** changes. The active GM's
  client compares each actor's HP with the last value it saw, so it catches
  every change, whoever made it (linked actors and unlinked tokens).
- Entry: portrait, name, "took 12 damage" / "healed 8" / "+5 temp HP" /
  "max HP 40 → 45", HP before → after, round, time, who; colored by type.
- GM: **Undo** per entry (restores HP and temp HP), **Clear** button.
- Kept in a world setting (newest 200 by default), **survives Clear Chat**;
  Clear Chat offers "Also clear the Damage Log".
- **Players only see entries for tokens whose HP bar they can see** (hidden
  tokens never), with PF2e's hidden names as "Unknown creature". The data is
  in a world setting that players' clients receive; filtering is in the UI.
- PF2e: the system's "damage applied" message (damage taken, resistances,
  weaknesses, immunities, shield block) is attached as the cause
  (`scripts/systems/pf2e/damage-log.js`). 4e: temp HP from `temphp`.
- Settings: players can open it · players see the cause · entries kept ·
  PF2e: show what caused it.

#### Describe — `describe`
*Replaces Narrator Tools (only its "describe").* ✅ v0.20.0 · GM only
(owner's decision, Q2), no options.
- Select text and right-click → **Describe**. On chat messages it's an entry
  in **Foundry's own message menu** (owner's choice); elsewhere (journals,
  item descriptions …) a small menu in Foundry's context-menu style appears,
  only while text is selected and not inside an editor.
- **`/describe Text`** in chat does the same; no chat message is posted
  (`chatMessage` hook; V14 sends the input as HTML, turned into plain text
  with line breaks).
- Everyone sees the text on a **dark band across the middle of the screen**
  (fading out at its top and bottom), bold white text with a dark outline,
  fading in and out (v0.20.1, owner's reference: Narrator Tools). The rest of
  the screen stays usable. Stays **3 s + 0.3 s per word, 4–30 s** (Q3).
- The GM gets **Pause** (keeps it up; becomes Resume) and **Close** under the
  band, both for everyone. A player's click on the band hides it for that
  player only.
- Sent with `broadcast` (`describe.show` / `describe.pause` /
  `describe.hide`); plain text only.

### 🗺️ Tokens & Placement

#### Multi-Token Edit
*Replaces the token part of Multi Token Edit.* ✅ v0.7.0
- **Tokens only.** With several tokens selected, the right-click menu (token
  HUD) shows a "multiple gears" button in its left column.
- It opens the normal token configuration for one token. On save, **only
  the fields that were changed** are applied to every selected token.
  Changed fields are highlighted.
- Settings: enable.

#### Folder Drop
*Replaces DFreds Droppables.* ✅ v0.7.0
- Dropping an actor folder on the map opens a window:
  - **Random**: scatter around the drop point. Never inside walls or on the
    other side of a wall from the drop point; no overlapping tokens.
  - **Select places**: a list of the actors (alphabetical). Click on the map
    to place the highlighted one (a see-through preview, at the token's real
    size including art scale, follows the cursor);
    the list moves to the next. Click another actor in the list to place it
    instead. "Random for the rest", right-click or Esc to stop.
  - Option: drop as hidden.
- Subfolders: not included unless the option is on.
- PF2e: dropping a Party places everyone in it. Hold **Alt** to drop the
  Party token itself.
- Settings: placement (ask / random / select) · drop as hidden · include
  subfolders.

#### Active Effect Highlight — `statusHighlight`
*Replaces part of Monk's Little Details.* ✅ v0.18.0 · per player, on by default.
- In the Token HUD's status effects palette, active effects
  (`.effect-control.active`) get a colored border, a tinted background and a
  glow. Pure CSS behind a `<body>` class; the color is a CSS variable.
- Settings: highlight color.

#### Riding — `riding`
*Replaces Rideable (only mounting).* ✅ v0.23.0 · no options.
- The GM marks a token **Rideable** with a horse button in its Token HUD
  (gold when on; turning it off makes its riders get off) (Q12).
  v0.23.1: the button is drawn by a DOM watcher on `canvas.hud.token`
  (v0.23.0 relied on the render hook only and didn't show in V14).
- **Mount**: select your token(s), target the Rideable token, press **M**
  (rebindable; owner checked M is free). Players: their own tokens, within 1
  square of the mount; the GM: any token, any distance (Q14). The rider's
  centre sits **30 % in from a corner** of the mount (top-left, then
  top-right, bottom-left, bottom-right) (Q13), with **0.5 taken off its art
  scale** (owner, v0.23.2: "reduce by 0.5, not set to 0.5": 2 → 1.5, 1 → 0.5,
  min 0.25; from the scale shown on the map, the stored value restored on
  dismount), at the mount's elevation, sorted just above it.
- While riding the rider is blocked from moving on its own (movement block:
  "Riding: press M to get off"), and its **vision comes from the mount's
  centre** (wraps `Token#_getVisionSourceData`; owner confirmed it exists in
  V14, Q15).
- When the mount moves, the active GM moves its riders along the same
  waypoints (`move` with ignoreWalls/ignoreCost), so they travel together
  (Q16). If the GM drags a rider away, it simply gets off there.
- **Dismount**: M with the rider selected → the closest free square it can
  reach from the mount (no token, not across a wall; `core/placement.js`),
  scale restored. Deleting the mount drops its riders the same way.
- PF2e: "link to actor size" and autoscale are switched off while riding
  and restored after (or removed, so PF2e's defaults apply).
- All changes run on the active GM's client (`riding.mount` /
  `riding.dismount` requests); our own moves carry an option flag.

#### Token Scatter — `tokenScatter`
*Replaces Z-Scatter.* ✅ v0.24.0 · per player, on by default (Q31).
- Tokens that overlap (any part) are drawn spread apart a little, so each can
  be seen, clicked and targeted, **whatever their elevation** (v0.25.0, owner:
  flyers over others spread too; the v0.24.0 stack badge, portrait strip and
  Z key were dropped as unnecessary). Only the drawing moves: the token
  container (border, bars, effects, name, hit area) and its art mesh;
  documents never change. Not while a token is moving. Defeated (dead,
  dying, unconscious) tokens are left alone (option).
- Layout as in Z-Scatter (MIT): push away from the group's centre (tokens on
  the exact same spot get evenly spaced directions), up to 8 passes pushing
  overlapping pairs apart (bigger tokens move less), offsets capped.
- Only tokens this user can see take part (`token.visible`).
- Recomputed only when tokens change (create/delete/update, after the move
  animation ends, sight refresh, actor updates); Foundry's own re-positioning
  (`refreshToken`) gets the offset re-applied.
- Settings: spread (0.1–1, 0.3) · leave defeated tokens alone.

#### Flying Tokens — `flyingTokens`
*Owner's request (from an old module).* ✅ v0.25.0 · per player, on by default.
- A token above elevation 0 **hovers**: its art drifts slowly up/down and a
  little sideways, each token on its own rhythm (through the art mesh's
  pivot, so position, border, bars and hit area don't move).
- It casts a **soft round shadow** on the ground: the higher it flies, the
  further the shadow falls (down-right), the larger, fainter and blurrier it
  is (capped at 12 squares of height). The shadow is a `PrimaryGraphics` in
  the token sort layer just below the flyer (v0.27.0: at elevation 0 with a
  very low sort it was hidden under the scene background in V14); only for
  tokens this user sees.
- One ticker callback for the flying tokens only; the list is rebuilt when
  tokens change.
- Settings: hover motion · ground shadow.

#### Token Tooltip — `tokenTooltip`
*Replaces Token Tooltip Alt.* ✅ v0.26.0 display + presets · v0.27.0 editor,
data browser, import. Code: `scripts/features/token-tooltip/`.
- **Hover** a token → a panel to its right (left if no room). v0.27.0: same
  look as TTA's dark theme (owner: v0.26.0 was too bold, spaced and opaque):
  Foundry's `ui/denim075.png` texture, black glow, 5px padding, 0.5rem gaps,
  normal weight, accent border; rows of **coloured icon + value**,
  in **two columns** (filled top to bottom) when there are more than five rows
  (owner's screenshots, Q22). Follows pan and zoom and Token Scatter offsets;
  refreshes when the actor or token changes. Hover only (Q23).
- **One list of rows** for the world (world setting `tokenTooltipConfig`;
  empty = the system's preset). Each row: icon, colour, value, **who sees it**
  (`gm` · `owner` = GM + owners · `friendly` = also everyone on friendly
  tokens · `others` = players who don't own it · `all`) and **actor types**
  (none = all). Replaces TTA's lists per GM/player × disposition × type.
- **Values** (Q25: expressions are fine if intuitive), three forms:
  1. a data path from the actor's system data: `attributes.ac.value`;
  2. text with `{…}` blocks: `<path>` or `@path` read values, the rest is
     JavaScript, several statements allowed, the last is the result
     (`P: {<stats.parry.value>}`, `{@saves.fortitude.value + 10}`). TTA's
     mathjs helpers exist (`concat`, `string`, `typeOf`, `compareText`,
     `floor`, `ceil`, `round`, `abs`, `min`, `max`), so **the owner's old
     expressions paste as they are** (tested);
  3. a script (contains `return`): function body with `token`, `actor`,
     `data`, `_token`, as TTA's functions (`Ray` provided).
  A row is **hidden when its value or any block is empty / null / undefined /
  NaN** (no more null-check boilerplate). `{value, max}` objects show as
  `value/max`. **Helpers** (v0.28.0, owner: "make the expression easier",
  so common rows are one short call; listed with live examples on the
  editor's **Helpers** tab, click to insert; v0.28.1: the tab button's action
  was named "tab", which ApplicationV2 handles itself, so it didn't click): `hp(@attributes.hp [, "nice"])`
  (value, "(temp)", Ø at 0, the owner's "Nice" at 69 %),
  `hpStatus(@attributes.hp [, "nice"])` (Healthy / Grazed / Bloodied /
  Critical / Ø), `dc(@saves.will.value)` (+10, hidden when missing),
  `speed("fly")` (PF2e, hidden when absent), `fraction(@x)`, `distance()`
  (from your controlled token, else your character's: PF2e
  `token.distanceTo`, else edge-to-edge with elevation and the scene's
  diagonal rule, adjacent = 1 square), `signed(n)`. The presets use them
  (`{hp(@attributes.hp, "nice")}` instead of the five-line expression). Assignments stay
  in a per-evaluation sandbox (no globals leak).
- **Presets** (Q24, from the owner's TTA exports): PF2e (HP with temp and the
  owner's "Nice" at 69 %, AC, hero points, save/Perception/Stealth/Athletics
  DCs for the GM, speeds, HP status words for players on NPCs, distance),
  SWADE (bennies, parry, toughness, pace, fly, distance with ⚔️ when
  adjacent, power points, size, scale), Wrath & Glory (wounds, shock, faith,
  defence, resilience, speed, passive awareness, corruption, wrath), and a
  generic one. Pro-only icons swapped for Free look-alikes.
- Hidden while a drag on the map is in progress (v0.28.0: it froze in place).
- Never leaks: only tokens this user can see; rows filtered per user.
  Values are written by the GM and run on every client (as TTA's functions).
- Settings: border colour · text size (per player).
- **Editor** (v0.27.0, GM; "Edit rows" in the feature's card): one line per
  row: drag handle, icon field with live icon, colour, value (monospace,
  grows with the text), who sees it, actor-type chips (all on = no filter),
  **live preview** of the value on the selected token (— = hidden), delete.
  **Data browser** (side panel): every value in the selected token's system
  data with live values, searchable by path or value; clicking one inserts
  `@path` at the cursor of the row being edited (inside a `{…}` block, else
  as a new `{@path}` block; a bare path into an empty value). **Import from
  Token Tooltip Alt** (Q26): paste its export; its lists are merged into rows
  (`tta-import.js`: GM-only → gm, owned → owner, owned + friendly →
  friendly, also neutral/hostile → all, players-only → others; types from
  where each appeared). **Reset to defaults**. Nothing is saved until Save.

#### Pathfinding — `pathfinding`
*Replaces Wayfinder.* ✅ v0.28.0 · square grids only (Q27).
- While dragging a token, Foundry's ruler shows the **cheapest route around
  walls and closed doors** (open doors are passable); your own waypoints are
  kept and each leg is routed. Wraps `CONFIG.Token.objectClass.prototype.
  findMovementPath` with V14's `{ result, promise, cancel }` contract
  (Wayfinder's, MIT, was the reference). Off on gridless/hex scenes and when
  Foundry asks to ignore walls; if no route is found, Foundry's own result is
  used. v0.28.1: when Foundry asks to ignore cost (likely what it does for the
  GM: v0.28.0 routed for players but not the GM), walls still count and
  only terrain is ignored; a skipped search logs its reason once.
  v0.28.3: the owner's debug log showed routes being found but V14 still
  moving straight, so the route is now computed right away and returned as
  `result` (plus a resolved `promise`), with every waypoint complete.
  `CONFIG.debug.lucd20Pathfinding = true` logs each call and result.
  v0.28.4: worked on new scenes but not older ones (owner). Likely cause: big
  older scenes ran past the 60 000-step limit and fell back to Foundry's
  straight path. The search now uses typed arrays with per-square wall /
  explored caches (limit 400 000); squares are mapped through Foundry's grid
  origin. 150 × 150 scene round a long wall ≈ 75 ms in the harness.
  v0.28.6: the owner's log showed straight routes on the old scene: the wall
  test missed walls running exactly through square centres (freehand walls).
  Now inclusive, and when a wall is near a move Foundry's own collision test
  (`CONFIG.Canvas.polygonBackends.move.testCollision`) decides too, so routes
  agree with what Foundry blocks (doors, levels, one-way walls). Wall results
  are kept for the whole drag (next mouse move on a big scene ≈ 85 ms).
- **Per-player toggle** in Token controls (route icon), on by default (Q26).
- **Cost** (owner, Q29): steps per the scene's diagonal rule (PF2e 5/10/5
  with the parity carried from the movement history); **difficult terrain**
  (regions with a movement-cost behaviour; system behaviours that mark
  difficult terrain) costs its multiplier (+0.25 so equal routes avoid it) —
  **hold T** while dragging to ignore terrain; squares **next to a visible
  enemy** (opposite disposition, not defeated; no reach/reaction logic, on
  purpose) cost +4 squares to pass through, except the destination —
  only while **Q is held** (v0.39.0: swapped at the owner's request; before,
  Q switched this off). Only tokens this user can see count, so nothing
  leaks. Note: T is also Foundry's target key.
- **Players only route through explored or visible areas** (Q28):
  `canvas.fog.isPointExplored` if V14 has it, else the explored fog texture is
  read once per drag (Wayfinder's approach), plus what's visible now. The GM
  routes anywhere.
- Plain-JS A* with a binary heap on grid cells (state = cell + diagonal
  parity), token footprint, walls in a bucket grid (a wall end on the move
  blocks too, so diagonals can't slip through corners), collinear points
  dropped. Cached per drag; rebuilt on wall/region/token changes. 60 × 60
  maze ≈ 25 ms in the harness (v0.28.4).
- Settings: avoid difficult terrain · avoid squares next to enemies ·
  players: explored areas only (all on).

#### Paused Movement Notice — `pauseNotifier`
*Replaces Pause Notifier.* ✅ v0.17.0 · GM only, no options.
- V14 already stops a player's move while paused and shows "You cannot take
  this action while the game is currently paused." (owner checked). That
  notification is replaced by **"Game's Paused"** floating up from the
  token(s) the player tried to move (their controlled tokens), **seen by
  everyone** who can see the token (Q9). Other paused warnings (nothing
  controlled) are left alone. The GM is never blocked.
- Shared movement block (`scripts/core/movement-block.js`): move rules run once
  in `preMoveToken`; the floating text is broadcast and drawn only on clients
  that can see the token; repeated attempts don't stack texts.

### 👁️ GM Vision

*Replaces GM Vision and works with PF2e's built-in GM vision.* ✅ v0.10.0
- **On when the GM joins** (option). While on, selected tokens are not vision
  sources for the GM, so the **whole map** stays visible, and darkness is
  drawn with a much lighter color.
- **Ctrl+G** toggles real vision. The **Lighting controls icon** becomes a lit
  bulb while GM Vision is on (like PF2e). Outside PF2e there is also a
  **GM Vision toggle tool** in the Lighting controls (v0.11.1).
- **Darkness brightness** slider: 1 = PF2e's look (`#d1ccff`), lower keeps
  scenes darker, up to 1.5 for almost no darkness.
- PF2e (`scripts/systems/pf2e/gm-vision.js`): drives the system's own GM
  vision (its setting, Ctrl+G, icon and tool); we only switch it on at
  startup and replace its darkness color with the slider's.
- Other systems: the same, implemented by the module (same approach as PF2e:
  `_isVisionSource` returns false for the GM, `CONFIG.Canvas.darknessColor`).
- **Out-of-Sight Outlines** (GM): while the GM looks through tokens (GM
  Vision off), tokens the GM **can't currently see** (behind walls, in
  darkness, out of range) are drawn as a **dashed outline colored by
  disposition**, above fog and darkness. With GM Vision on everything is
  visible, so nothing is outlined. Circle or square. (v0.10.1: was "tokens no
  player can see", which outlined everything while the whole map was visible.)
- Both are GM-only and hidden from players' settings window.

### 🚪 Doors

Shared helper: `scripts/core/doors.js` (V14 `foundry.canvas.containers.DoorControl`,
the door icons on the canvas). Smart Doors has no license, so this is our own
code.

#### Door Icon Size — `doorIconSize`
*Replaces Smart Doors (icon size).* ✅ v0.21.0 · per player, on by default.
- Door icons are scaled to grid size × factor × 0.4 (Foundry draws them 40 px
  whatever the grid), centred on the door. Default factor **1.5**, range 1–3
  (Q19). The whole icon container is scaled (art, background, border, hit
  area). Wraps `DoorControl#draw` and `#reposition`; changes apply at once.

#### Secret Doors — `secretDoorHighlight`
*Replaces Smart Doors (secret door tint).* ✅ v0.21.0 · GM only.
- Secret door icons get a **thin purple ring** and a **small eye-slash badge**
  in the bottom-right corner. Icon only, the wall isn't marked (Q18).
  v0.22.0: toned down (no glow, no tint); v0.21.0 was too distracting.
- **Ask before opening** (option, on, v0.22.0): a GM click that would open a
  closed secret door asks for confirmation first, so a misclick doesn't spoil
  the surprise (owner's request). Closing, locking etc. aren't asked.

#### Locked Door Alert — `lockedDoorAlert`
*Replaces Smart Doors (locked door alert).* ✅ v0.21.0 · no options.
- A player left-clicking a locked door posts a **public** message
  "**Valeros** tries the door: it's locked." (their controlled token's actor,
  else their character, as speaker). **10 s cooldown per player per door**
  (Q17). Not while paused. Foundry's own handling (lock sound) still runs.
- GM: hovering the message highlights the door icon.
- Wraps `DoorControl#_onMouseDown`.
- **PF2e: lock options** ✅ v0.22.0 (`scripts/systems/pf2e/door-locks.js`,
  options "Lock options" and "Unlock on success", both on):
  - The wall's settings get a **Lock** section after the door type: a
    description and the ways to open it, each with a DC: **Force Open**
    (Athletics), **Pick a Lock** (Thievery, thieves' toolkit needed,
    successes needed), **Other check** (any skill + label). Saved with the
    wall's own form in `flags.lucd20-automations.lock`.
  - A player clicking such a locked door posts a **card** instead of the
    plain line: description, one row per way with the **best active party
    member on the scene** ("Best: Amiri +12"; Pick a Lock only counts those
    with a toolkit), progress ("1 / 2 successes"), "Jammed (−2)", and a
    **Try** button. Rows are drawn on each client from the live wall data;
    DCs only for the GM unless PF2e's "show DCs" is on.
  - **Try** rolls for the player's own character (controlled token, else
    their character, else a choice); the GM picks anyone (best preselected)
    (Q21). Force Open and Pick a Lock use PF2e's own actions
    (`game.pf2e.actions.forceOpen/pickALock`), so crowbars and feats apply;
    other checks roll the statistic.
  - The outcome goes to the active GM's client, which updates the door and
    posts one line: Force Open success → **opened and turned secret** ("the
    players broke it": it can't be closed; owner's call), critical success →
    opened intact, critical failure → **jammed** (−2 circumstance to later
    Force Open tries); Pick a Lock → counts successes, unlocks at the
    target; Other check → unlocks (Q20).

### 🎬 Scenes & Sound

#### Scene Navigation — `sceneNavigation`
*Replaces part of Monk's Scene Navigation.* ✅ v0.18.0 · GM only.
- **Left-click views** the scene in the Scenes sidebar (V14 opens its
  settings; owner checked). Modified clicks (Shift/Ctrl/Alt) and right-click
  stay Foundry's; Configure is in the right-click menu.
- **Navigation toggle**: a compass icon on each scene, bright when it shows in
  the navigation bar, dim when not; click toggles `navigation`.
- **Collapse during combat**: on combat start the navigation bar collapses on
  every client; it re-opens when the last combat ends, only if we collapsed
  it (`ui.nav.collapse()` / `expand()`).
- Settings: left-click views · navigation toggle · collapse during combat
  (all on).
- v0.20.0: the compass is a direct child of the scene row, placed over its
  right edge with CSS (V14's rows are thumbnails; it didn't show and
  flickered in v0.19.0).
- v0.28.6: the compass sits on the **top-left corner of the scene's
  thumbnail** (owner's request).
- v0.28.7: the compass switches at once on click (no fade; the server update
  follows).
- v0.19.0: V14's scene name is an action link and Foundry handles the
  click first, so the left-click and the compass are now handled by a
  capture-phase listener on the document (before Foundry); pointer events on
  the compass are swallowed too.

#### Scene Palette — `scenePalette`
*Replaces part of Monk's Little Details.* ✅ v0.18.0 · GM only, no options.
- Scene settings → Basics → Current Level → **Background color** (V14, owner
  checked): five swatches from that level's background image under Foundry's
  color picker (the custom pick, Q10). Click sets the color.
- The fields are found by name (`…background…color`, `…background…src` with
  the same prefix, else the scene's own background image).
- Colors: image drawn at 64 px on a canvas, k-means (farthest-point start, 10
  passes), most common first. Cached per image.
- Look (v0.19.0): 22 px rounded squares in the picker's row, after it.

#### Hidden Track Names — `hiddenTrackNames`
*Replaces part of Monk's Sound Enhancements.* ✅ v0.19.0 · GM only, no options.
- Players see **"Unknown track"** instead of a track's name in the Playlists
  sidebar and its "Currently playing" list (owner: the only places).
  **Playlist names stay visible** (Q11). Tooltips and labels are scrubbed too.
- The GM gets an **eye icon** on each track (both lists), placed beside
  Foundry's own track icons so rows keep their height (v0.20.0): slashed =
  hidden, green eye = revealed. Saved as a flag on the PlaylistSound (`revealed`);
  tracks are hidden by default.
- Display only: the real name is still in the player's client data. Masking
  runs on every sidebar change (dom-watch), so Foundry's re-draws don't show
  the name.

### 🗂️ Sheets & Windows

#### Clean Title Bars
*Replaces Cleaner Sheet Title Bar.* ✅ v0.4.0 (v0.10.0: cleans every title bar
as soon as it appears, so it survives reloads)
- **Every window**: title-bar buttons keep only their icon; the label becomes
  a tooltip. The window title stays. The ⋮ menu is left alone.
- Supports both window styles. Per player (lockable).

#### Always Show Header Buttons
✅ v0.4.0 (was "Always Show Prototype Token")
- Moves chosen ⋮ menu items into the title bar as icons:
  **Prototype Token** and **Configure Ownership** (on by default) plus any
  other items named in "Other ⋮ items" (e.g. `3D Dice Settings`).
- Older-style sheets (PF2e) already show their buttons; there Configure
  Ownership is added for the GM if missing.
- The icon is a separate element inside the button, so styling modules that
  set a font on title-bar buttons (fox-4e-styling) don't break it (v0.11.1).
- Promoted items are only hidden inside the ⋮ menu; Foundry's own list is not
  changed, so the ⋮ button stays for the remaining items (fixed in v0.5.0).
- Settings: Prototype Token · Configure Ownership · Other ⋮ items. Per player.

### 📊 Statistics

#### Dice Stats
*Replaces Dice Stats.* ✅ v0.9.0
- Opened from a **Dice Stats button at the bottom of the Actors tab** (kept
  there whenever the tab is drawn or re-drawn, v0.10.0).
- The active GM's client records **every die of every roll message**, per
  user (the GM appears as a player).
- **Session** and **All time** counts. When the GM joins, "Start a new
  session?" (Yes clears Session only). GM also has a New session button.
- **Everyone can see everyone's stats.** Blind rolls and the GM's whispered
  rolls go to a **GM-only pool** (GM can include/exclude them); players never
  see them in any count.
- Window: summary table (rolls, d20 average, nat 20s, nat 1s), then a card
  per player: d20 distribution chart, other dice chips (count, average).
- PF2e (`scripts/systems/pf2e/dice-stats.js`): d20 checks split by type
  (attack, saving throw, skill, Perception, initiative, flat) with rolls,
  average, nat 20/1 and a degree-of-success bar (crit success → crit failure).
- Charts follow the dataviz rules; colors validated (see the CSS comment).
- Stored in a world setting (players' clients receive it; filtering is in the
  UI, like the Damage Log).
- Settings: ask to start a new session when the GM joins.

### 🔒 Player Settings

*Replaces Force Client Settings.* ✅ v0.3.0
- A lock button sits next to every per-player setting, both in our window and
  in Foundry's Configure Settings (where other modules' settings live).
  Clicking it lets the GM choose, using the GM's own current value:
  - **Default**: applied once to each player; they can change it afterwards.
    Changing the default re-applies it once.
  - **Locked**: always the GM's value; players see the input **greyed out**
    with a 🔒 and can't change it.
- **Only players are affected.** GMs (and Assistant GMs) keep their own values.
- Shortcuts on the lock button: **Shift+click = Default**, **Ctrl+click =
  Locked** (no dialog). Using the shortcut of the current mode again sets it
  back to Not forced.
- The Player Settings card lists every forced setting: switch mode, update to
  the GM's current value, or remove.
- Locks take effect before other modules read their settings, so a reload
  isn't needed for modules that only read settings at startup.

### 🔍 Exploration (PF2e only)

*Replaces the Monk's Active Tiles search setup.* ✅ v0.13.0
Code: `scripts/systems/pf2e/search*.js` (engine, spots, windows, features).

**Shared rules (both features)**
- **Who is Searching**: the exploration activity chosen in PF2e's party sheet
  (`character.system.exploration` holds the chosen action ids; the Search
  action has slug `search`). No "Search-Trained" effects.
- **Who rolls**: the party's characters (or every player character).
  Characters below the spot's **minimum proficiency** (Perception rank) don't
  roll.
- **The roll**: PF2e's own Perception check, **secret**, as the **Search**
  action (`action: "search"`, roll option `action:search`), so feats and items
  that change Search apply. The rolls make **no chat messages of their own**
  (v0.13.1): everything goes into **one private card** for the GM.
- **Any part of the token counts** (v0.13.1): a token is inside a spot or area
  as soon as part of it touches it (corners, edge midpoints and centre are
  checked, all along the move).
- **One failed roll per character per spot.** Reset per spot or for the whole
  scene in the Search Spots manager. Each spot remembers **who already rolled**
  (total, found or missed); the spot's window lists them with a **remove**
  button so that character can search again (removing the last finder marks
  the spot not found).
- **On a find**: pause (option), pan **everyone's** camera to the finder(s)
  and the spot (option), **"Found something..."** floats over the finder's
  token for everyone (text is an option), a **private chat card** for the GM
  (who found it, the rolls vs DC, who couldn't roll, the GM note). The spot
  stops detecting. The **private card** lists every roll (formula, natural
  d20, total, degree of success and margin), who couldn't roll (rank), the
  outcome and the GM note.

**Search Automation (search spots)**
- **Place search spot** (Token controls tool button): drag a rectangle on the
  map (or click for one square, snapped to the grid). The form opens right
  away (name, DC, minimum proficiency, GM note) and a GM-only Region is
  created with those settings in its flags.
- Trigger: a Searching character's token **enters or passes through** the
  spot. Then every Searching character rolls.
- **Search Spots manager** (Token controls): every hazard and spot on the
  scene with status (Hidden / Found / Off, who failed). Per row: **Roll Search
  now** (Theater of Mind: every Searching character rolls immediately; with no
  token on the scene, "Found something..." goes in the chat card), show on the
  map, edit, reset, delete (spots). Footer: Place search spot, **Reset all**.
- Settings: pause on a find · pan everyone's camera · private GM card · text
  over the finder.

**Hazard Detection**
- **On automatically for every hazard token** (option) with a **default range
  of 50 ft** (option; **0 = unlimited**), **measured from the token's edge**.
  **Walls block it**; opening a door extends it automatically.
- Per hazard (token right-click menu → magnifying glass, GM): detection on/off,
  range, DC (pre-filled from the hazard's Stealth DC), minimum proficiency
  (pre-filled from "(trained/expert/master/legendary)" in its Stealth
  details), GM note. Stored on the token.
- Trigger: a Searching character's token enters the area (by moving, by a door
  opening, or by switching to Search while inside). Then **every** Searching
  character rolls, **even outside the area**.
- On a find the hazard token is **revealed** (unhidden).
- The GM sees each active hazard's area as a faint outline (option);
  **Ctrl+H** hides/shows them on the GM's screen (remembered per client).
- **Non-Searching characters also roll** (option, **off by default**): only
  for hazards with no minimum proficiency. The older Core Rulebook (p. 520)
  has non-Searching characters roll for those; GM Core's wording couldn't be
  checked here.
- Settings: on for every hazard token · default range · non-Searching
  characters also roll · show hazard areas to the GM.

---

## 4. Build order

For each phase: agree on details → build → owner tests in Foundry → next.

| # | Phase | Notes |
|---|---|---|
| 0 | Manifest, auto-release workflow, plan | ✅ done |
| 1 | Core: feature registry, settings window, socket | ✅ v0.2.0 |
| 2 | Player Settings (force/lock) | ✅ v0.3.0 |
| 3 | Clean Title Bars, Always Show Header Buttons | ✅ v0.4.0 |
| 4 | Chat Pins, Turn Announcer | ✅ v0.5.0 |
| 5 | Turn Marker, Next-Turn Marker | ✅ v0.6.0 |
| 6 | Multi-Token Edit, Folder Drop | ✅ v0.7.0 |
| 7 | Damage Log (generic → PF2e) | ✅ v0.8.0 |
| 8 | Dice Stats (generic → PF2e) | ✅ v0.9.0 |
| 9 | GM Vision | ✅ v0.10.0 |
| 10 | Loot Pile + Party Stash | ✅ v0.11.0 |
| 11 | PF2e Search + Hazard Detection | ✅ v0.13.0 |
| 12 | Next-pass prep: catalog entries + Scenes & Sound category, Turn Announcer rounds, Lock Combat Toggle | ✅ v0.14.0 |
| 13 | Defeat at 0 HP, Hidden Until Started | ✅ v0.15.0 |
| 14 | Combat Tracker Window | ✅ v0.16.0; docked tracker v1.6.0 |
| 15 | Combat Movement, Paused Movement Notice (shared movement block) | ✅ v0.17.0 |
| 16 | Active Effect Highlight, Scene Navigation, Scene Palette | ✅ v0.18.0 |
| 17 | Hidden Track Names | ✅ v0.19.0 |
| 18 | Describe | ✅ v0.20.0 |
| 19 | Doors: Door Icon Size, Secret Door Highlight, Locked Door Alert | ✅ v0.21.0 |
| 20 | PF2e door locks; secret doors toned down + ask before opening | ✅ v0.22.0 |
| 21 | Riding | ✅ v0.23.0 |
| 22 | Token Scatter | ✅ v0.24.0; badge dropped, flyers spread + Flying Tokens v0.25.0 |
| 23 | Token Tooltip: display + presets | ✅ v0.26.0 |
| 24 | Token Tooltip editor, data browser, TTA import | ✅ v0.27.0 |
| 25 | Pathfinding; tooltip helpers + hide while dragging | ✅ v0.28.0 |
| 26–28 | Merge D&D 4e Combat Automation | §8 |
| 29–30 | D&D 4e Skill Challenges | ✅ v0.31.0, v0.32.0 (§9) |
| 31 | Scene Audit | ✅ v0.33.0 (§10) |

---

## 5. Open questions

- Next pass: see §6.3 (all answered).
- Third pass: see §7.3 (all answered).
- D&D 4e merge: see §8.3.
- Skill Challenges: see §9.4.

**Parked** (owner, 2026-11-18: "Dont remove those", back to PF2e first):
1. 4e monster HUD: roll used recharge powers by itself at the start of the
   monster's turn (§17.1, Q156).
2. 4e HUD: a Skills tab, after seeing the HUD in play (§17, Q149).
3. 4e New Player Tips: more classes and monster powers, as sheets come in
   (§17.3–17.6).
4. 4e tips: track Majestic Word's once-per-round limit (§17.5).
5. Shadow of the Demon Lord support (targets table).
6. The open (verify) items for the owner to check in Foundry.
7. Creature Scale for 4e, from the DMG's monster-building numbers (§18).

---

## 6. Next pass

Features taken from more of the owner's current modules. Each one replaces
only the parts the owner uses: Monk's modules have far more options than
needed ("prime example of too many settings"), so keep each card to a switch
and a few options with good defaults.

Behavior marked **(verify)** is from memory of Foundry V12–V13 and must be
checked against V14. Foundry's API docs are not reachable from the dev
container, so when unsure, ask the owner to check in Foundry's console
(F12) instead of guessing.

### 6.1 Features

#### ⚔️ Combat

##### Combat Tracker Window
✅ Built in v0.16.0; spec moved to §3 (Combat).

##### Hidden Until Started, Defeat at 0 HP
✅ Built in v0.15.0; specs moved to §3 (Combat).

##### Lock Combat Toggle, Turn Announcer new rounds
✅ Built in v0.14.0; specs moved to §3 (Combat).

##### Combat Movement
✅ Built in v0.17.0; spec moved to §3 (Combat).

#### 💬 Chat

##### Describe
✅ Built in v0.20.0; spec moved to §3 (Chat).

#### 🗺️ Tokens & Placement

##### Paused Movement Notice
✅ Built in v0.17.0; spec moved to §3 (Tokens & Placement).

##### Active Effect Highlight
✅ Built in v0.18.0; spec moved to §3 (Tokens & Placement).

#### 🎬 Scenes & Sound (new category)

##### Scene Navigation, Scene Palette
✅ Built in v0.18.0; specs moved to §3 (Scenes & Sound).

##### Hidden Track Names
✅ Built in v0.19.0; spec moved to §3 (Scenes & Sound).

### 6.2 Notes for building

- Add every new feature to `scripts/core/catalog.js` `FEATURE_ORDER` (and
  the `scenes` category to `CATEGORIES`) first, with lang names, so the
  layout shows greyed out from phase 12.
- Combat Movement and Paused Movement Notice share one movement block
  (a small core helper, e.g. `scripts/core/movement-block.js`), so a move is
  checked once and gets one message.
- UI inside Foundry's own windows (Token HUD, sidebars, Scene settings,
  combat tracker) goes through `core/dom-watch.js`.
- Test with `tools/harness/` (see its README) before each release.

### 6.3 Questions for the owner

Ask these before building the feature they belong to. Each has a
recommended default.

| # | Feature | Question | Recommended |
|---|---|---|---|
| Q1 | Defeat at 0 HP | Hide dead NPC tokens when? | ✅ Decided: as soon as they go down. Loot Pile must work with hidden NPCs. |
| Q2 | Describe | GM only, or players too? | ✅ Decided: GM only. |
| Q3 | Describe | How long does the text stay? | ✅ Decided: 3 s + 0.3 s per word, between 4 and 30 s. Click to dismiss (the GM's click dismisses it for everyone). Right-click entry goes in Foundry's chat menu. |
| Q4 | Turn Announcer | New-round message as a separate divider card, or as a line on the first turn card of the round? | ✅ Decided: separate thin divider card, on by default. |
| Q4b | Lock Combat Toggle | Can the GM get past the lock from the HUD? | ✅ Decided: Shift+click removes (GM only). Owner confirmed V14's HUD button removes all selected combatants and `TokenDocument#toggleCombatant` exists. |
| Q5 | Combat Tracker Window | Owner checks in V14: does the tracker already follow the current turn and keep the next combatant visible? | ✅ Yes: "follow the turn" not built. |
| Q6 | Combat Tracker Window | Pop out for players too, or only the GM? | ✅ Decided: everyone, per-player setting, on by default. |
| Q7 | Hidden Until Started | Which combatants are hidden before the start? | ✅ Decided: only combatants whose token is hidden. |
| Q7b | Defeat at 0 HP | Undo when healed above 0? | ✅ Decided: yes (option, on). |
| Q8 | Combat Movement | Where is the manual toggle? Do tokens not in the combat move freely? | ✅ Decided: button in the combat tracker header (GM); tokens not in the combat move freely. |
| Q9 | Paused Movement Notice | Who sees "Game's Paused": only the player who tried to move, or everyone? | ✅ Decided: everyone (who can see the token). |
| Q10 | Scene Palette | Are the 5 swatches taken from the level's background image (like Monk's)? Or are they fixed palettes? | ✅ Decided: from the image, plus Foundry's color picker. |
| Q11 | Hidden Track Names | What do players see instead of the name? Also hide the playlist name? | ✅ Decided: "Unknown track"; playlist names stay visible. |

---

## 7. Third pass

Five more modules, taken from the owner's list. Same rules as §6: replace
only what the owner uses, a switch and a few options per card, good
defaults. Behavior marked **(verify)** must be checked in Foundry V14 by the
owner before it is built.

Source notes (from reading each module's code, Nov 2026):

| Module | License | What matters for us |
|---|---|---|
| Rideable (Saibot393) | MIT | Flags on the mount (rider ids) and rider (offset). Only the GM moves riders, on `updateToken` of the mount, with `move(..., {constrainOptions: {ignoreWalls, ignoreCost}})` and an option flag to avoid loops. Blocks rider moves in `preUpdateToken`. No vision handling; unmount doesn't look for free space. Draw order: `rider.sort = mount.sort + 10` set locally on every client. |
| Smart Doors (farling42) | **none** (all rights reserved): write our own | Overrides `DoorControl#reposition`, wraps `#draw` and `#_onMouseDown` (V14: `foundry.canvas.containers.DoorControl`). Icon size = grid × factor × 0.4. Secret doors only get a grey tint. Locked-door message is public, with no cooldown. |
| Token Tooltip Alt | MIT | Hover overlay (HTML), rows of icon + value. Values by typed data path / mathjs / raw JS; separate lists per GM/player × disposition × actor type; no path browser, no system presets; tooltip is destroyed on pan. |
| Wayfinder | MIT | Wraps one method: `CONFIG.Token.objectClass.prototype.findMovementPath` (V14, async `{result, promise, cancel}`). Plain A* on grid cells (+ elevation layers), own wall geometry, all diagonal rules, square + hex, no terrain costs, optional "explored fog only". WASM isn't needed: maps are 1k–10k cells. |
| Z-Scatter | MIT | Hooks only, no overrides. Moves only the drawing (mesh, border, bars, effects, nameplate) and the hit area, never the document. Overlap = rectangles intersect, **same elevation only**. Push-apart relaxation, no shrinking. |

### 7.1 Features

#### 🗺️ Tokens & Placement

##### Riding — `riding`
*Replaces Rideable (only mounting).*
- A GM marks a token **Rideable** (Q12).
- **Mount**: select your token, **target** the rideable token, press **M**
  (verify that M is free in V14 + PF2e). Your token moves onto the mount,
  **a little inside one of its corners** (Q13), drawn above it, at
  **50 % of its art scale**, at the mount's elevation.
- While riding, the rider can't be moved on its own (shared movement block,
  "Riding: press M to dismount"). When the mount moves, its riders move with
  it (the active GM moves them, `ignoreWalls`/`ignoreCost`, a module option
  so the rule doesn't block it).
- **Dismount**: press M again with the rider selected. It goes to the
  **closest free square it can reach** from the mount (no token there, not
  across a wall: `core/placement.js`), and gets its scale back.
- **Vision from the mount's centre** if V14 lets us move a token's vision
  origin cleanly (verify, Q15); otherwise the rider's own (it sits on the
  mount, so the difference is under a square).
- PF2e: keep "link to actor size" from undoing the scale (Rideable had to
  switch it off while riding).
- Riders are kept on the mount (flag) across reloads; deleting either token
  cleans up.

##### Token Scatter — `tokenScatter`
*Replaces Z-Scatter.* Per player.
- Tokens that overlap **at the same elevation** spread apart a little on
  screen so each can be seen, clicked and targeted. Only the drawing moves
  (art, border, bars, effects, name, hit area); positions are not changed.
  Not while a token is moving. Dead tokens (defeated) don't spread (option).
- **Flying tokens over others** (different elevations, Z-Scatter leaves them
  stacked). Idea, Q30:
  - A small **stack badge** (layers icon + count) on the top token of a
    stack. Hovering it fans out the stack for a moment; clicking it opens a
    small strip of portraits under the token: click one to select it
    (if yours) or target it.
  - Holding a key fans out **every** stack on screen while held.
  - No parallax or per-frame work: the badge is only recomputed when tokens
    move.
- Players only ever see (and count) tokens they can see.
- Settings: spread amount · include different elevations in the badge ·
  hold-to-fan key.

##### Token Tooltip — `tokenTooltip`
*Replaces Token Tooltip Alt, with a much simpler setup.*
- Hovering a token shows a small panel next to it: rows of **icon + value**
  (Font Awesome icons). Holding a key shows it on every visible token. It
  follows pan and zoom.
- **One list of rows** (not per disposition × role × actor type). Each row:
  icon, value, color, **who sees it** (GM / owner / everyone) and **on what**
  (PCs / NPCs / all) (Q22).
- **No paths to type.** "Add row" opens a picker:
  - **Presets** for the system (PF2e: HP, temp HP, AC, Fort/Ref/Will,
    Perception, Speed, Level, Hero Points, Focus, Class DC, Spell DC,
    conditions, shield HP…), with a sensible icon and color.
  - **Browse data**: a searchable tree of the selected (or a chosen) token's
    actor data with **live values** ("AC 18", "hp.value 31"); click a value
    to use it. The path is filled in for you.
  - Simple formats instead of expressions: number, `value / max (+temp)`,
    modifier (`+7`), list (conditions), yes/no.
- Never leaks: no tooltip on tokens the player can't see; NPC rows are GM-only
  unless marked "everyone"; PF2e hidden names respected.
- Editor in the lucd20-loot-app style: drag to reorder, preview on the
  selected token.

##### Pathfinding — `pathfinding`
*Replaces Wayfinder.*
- While dragging a token, Foundry's own ruler shows the **shortest path around
  walls** (and closed/locked doors) instead of a straight line. Your own
  waypoints are kept; each leg is routed.
- One wrap: `findMovementPath` on the token class (verify its V14 signature
  in the console before building). Plain-JS A* with a binary heap on grid
  cells, the token's footprint, the scene's diagonal rule; walls from a
  simple segment index rebuilt on wall changes. Searches can be cancelled.
- **Players only route through explored or currently visible areas**, or the
  path would reveal unexplored corridors (Q28, verify how to read V14's fog).
- Off on gridless scenes and when Foundry asks to ignore walls.
- Toggle in Token controls (per player, Q26). Square grids first (Q27).
- Difficult terrain: not in the search at first; Foundry's ruler still shows
  the real cost of the path (Q29).

#### 🚪 Doors (new category)

##### Door Icon Size — `doorIconSize`
*Replaces Smart Doors (icon size).* Per player.
- Door icons scale with the grid, so they don't get tiny when zoomed out.
  Default 1.5 × Foundry's size (range 1–3). Wraps `DoorControl#draw` and
  `#reposition`; switching it off redraws the doors.

##### Secret Door Highlight — `secretDoorHighlight`
*Replaces Smart Doors (secret doors), but more visible.* GM only.
- Secret door icons get a **purple ring and glow** (PF2e's "secret" color)
  and a small **eye-slash badge**, so they can't be mistaken for normal doors
  (Q18). Only the GM sees secret door icons anyway.

##### Locked Door Alert — `lockedDoorAlert`
*Replaces Smart Doors (locked door alert).*
- A player clicking a locked door posts **"Valeros tries the door: it's
  locked."** (their character as speaker, the door's lock sound). Hovering
  the message highlights the door (GM).
- **Cooldown**: one message per player per door every 10 s (Q17).
- **PF2e: lock options** (`doorLocks`, PF2e only). In the wall's settings
  (door section), the GM adds a **description** and **ways to open it** (Q20):
  - **Force Open** (Athletics; PF2e's own action, so the crowbar −2 rule
    applies), DC.
  - **Pick a Lock** (Thievery; needs thieves' toolkit), DC, successes needed.
  - **Other check**: any skill, DC, label (e.g. "Dispel the seal", Arcana).
  Then the locked-door message becomes a **card**: description, one button
  per way, and on top the **party member best at each** ("Best: Amiri,
  Athletics +12") (Q21). Rolls use PF2e's actions / checks with the DC (shown
  or hidden per PF2e's own "show DCs" setting). On a success the GM's client
  unlocks the door (Force Open also opens it) and the card says so.

### 7.2 Build order

| # | Phase | Notes |
|---|---|---|
| 19 | Doors: Door Icon Size, Secret Door Highlight, Locked Door Alert | ✅ v0.21.0 (specs in §3) |
| 20 | PF2e door locks (wall settings, card, best party member, unlock) | ✅ v0.22.0 (spec in §3) |
| 21 | Riding | ✅ v0.23.0 (spec in §3) |
| 22 | Token Scatter + stack badge | ✅ v0.24.0 (spec in §3) |
| 23 | Token Tooltip: display + PF2e presets | ✅ v0.26.0 (spec in §3) |
| 24 | Token Tooltip: editor + data browser | ✅ v0.27.0 (spec in §3) |
| 25 | Pathfinding | ✅ v0.28.0 (spec in §3) |

Each phase: ask its questions → build → harness test → minor version → owner
tests.

### 7.3 Questions for the owner

| # | Feature | Question | Recommended |
|---|---|---|---|
| Q12 | Riding | Which tokens can be ridden, and where is the switch? | ✅ Decided: as recommended. |
| Q13 | Riding | Where does the rider sit? Several riders? | ✅ Decided: as recommended. |
| Q14 | Riding | Who can mount, from how far? | ✅ Decided: as recommended. |
| Q15 | Riding | Vision from the mount's centre (verify in V14 at build time). | ✅ V14 has `Token#_getVisionSourceData`: built. |
| Q16 | Riding | Do riders move together with the mount (same animation) or jump at the end? | ✅ Decided: as recommended. |
| Q17 | Locked Door Alert | Public message or whisper to the GM? Cooldown? | ✅ Decided: public; 10 s per player per door. |
| Q18 | Secret Door Highlight | Purple ring + glow + eye-slash badge OK? Also mark the wall itself? | ✅ Decided: icon only, to try. |
| Q19 | Door Icon Size | Default factor? | ✅ Decided: 1.5, per player, range 1–3. |
| Q20 | Door locks (PF2e) | Ways to open: Force Open, Pick a Lock, Other check. Anything else? Auto-unlock on success? | ✅ Decided: those three; auto-unlock (option). Force Open also turns the door secret ("players broke it"). |
| Q21 | Door locks (PF2e) | Who rolls from the card? Who counts for "best"? | ✅ Decided: as recommended. |
| Q22 | Token Tooltip | One list with per-row "who sees it / on what" OK? | ✅ Owner sent screenshots of the look; one list with who/types built. |
| Q23 | Token Tooltip | When does it show? Which key shows all? | ✅ Hover (Alt optional, not built). |
| Q24 | Token Tooltip | PF2e default rows and who sees them? | ✅ Ported from the owner's TTA exports (PF2e, SWADE, Wrath & Glory). |
| Q25 | Token Tooltip | No expressions at all? | ✅ Owner is fine with expressions if intuitive: TTA-compatible expressions + data browser (phase 24). |
| Q26b | Token Tooltip | Import from Token Tooltip Alt? | ✅ Yes (built v0.27.0). |
| Q26 | Pathfinding | Always on, or a per-player toggle in Token controls? | ✅ Decided: toggle. |
| Q27 | Pathfinding | Do you use hex maps? | ✅ No: square grids only. |
| Q28 | Pathfinding | Players route only through explored/visible areas? | ✅ Decided: explored only. |
| Q29 | Pathfinding | Avoid difficult terrain when searching? | ✅ Decided: yes when there's a better path; also avoid squares next to enemies; hold Q to ignore enemies, T to ignore terrain. |
| Q30 | Token Scatter | Flyers: stack badge + strip of portraits + hold-to-fan key OK? | ✅ Built with key Z (v0.24.0), then dropped by the owner (v0.25.0): flyers just spread too, plus Flying Tokens. |
| Q31 | Token Scatter | Per player, on by default? | ✅ Decided: yes. |

---

## 8. Merge: D&D 4e Combat Automation

The owner's separate module `LucD20/dnd4e-combat-automation` (v0.13.0, ~6 900
lines, EN + pt-BR) moves into this one, so there is one module to install.
The old repo stays as it is; the owner disables the old module once the
merged one works.

What it has (from its code and README):
- **Class features**: Hunter's Quarry, Warlock's Curse (+ Star Pact's Fate
  of the Void), Barbarian rages (Bloodhunt Rage, Pressing Strike), marks
  (Misdirected Mark, `api.applyMark`), Furious Assault, Prime Shot,
  Bloodhunt, Defensive Mobility, Shadow Walk, Rampage, Half-Orc Resilience,
  Words of Friendship, on-hit effects (Vicious Mockery, Dread Word, Curse of
  the Dark Dream, Inspiring Shout, Great Cleave), temp-HP features,
  conditional damage (Hellish Rebuke, Dire Radiance, Elven Accuracy, Fox's
  Cunning), prone/shift riders read from power text.
- **Combat**: cover (corner to corner, walls / enemy creatures) + a
  per-player line preview; action tracker (standard, move, minor, immediate,
  opportunity; pips in the combat tracker, Combat Tracker Dock, a floating
  panel with the basic actions); automatic move-action spending; opportunity
  attack cards; triggered-power cards; damage application from damage cards;
  click-to-move squares for shifts and push / pull / slide; charge.
- **Display**: readable roll breakdowns in chat, skill-check parts, modified
  defences highlighted on sheets (system + Fox's sheets), automation /
  translation symbols on powers (GM sets them world-wide), token badges for
  quarry / curse / mark.
- **GM tools**: monster text overrides (import / export a .json; macro
  `api.translateExisting`).
- **Language**: pt-BR translation; per-user "4e game language" (system +
  module strings in another language than Foundry's UI; wraps
  `i18n.setLanguage` at init).
- Its own socket (`module.dnd4e-combat-automation`), settings, keybindings
  (action panel, cover preview), API on `game.modules.get(...).api`, styles.

### 8.1 Plan

- **Code**: `scripts/systems/dnd4e/` keeps its folder structure (actions,
  movement, reactions, features …) so the owner's mental map stays; only
  the plumbing changes:
  - `MODULE_ID` → this module; its socket → `core/socket.js`
    (`executeAsGM`, `broadcast`); its `setting(key)` helper reads our
    feature switches, so everything can be switched off without a reload
    (its code already checks the setting each time it acts).
  - Hooks it registers stay registered but gated by those switches.
  - Styles → `styles/dnd4e.css` (its own look kept for the action panel,
    cards and pickers; only new windows use the lucd20-loot-app look).
  - API → `game.modules.get("lucd20-automations").api.dnd4e` (`applyMark`,
    `computeCover`, `drawCoverPreview`, `openActionPanel`,
    `translateExisting`); README macros updated.
- **Settings**: a new **⚔️ D&D 4e** category (only in dnd4e), few cards
  with the old switches as options (Q33).
- **Language**: its strings go into `lang/en.json` under their own root
  `DND4EAUTO.*` (kept as is, so ~400 strings and their code stay untouched;
  the cards' names are under `LUCD20.Feature.dnd4e*`) and a new
  `lang/pt-BR.json` with the Portuguese (Q34).
- **Data**: a one-time GM migration copies the old module's world data
  (monster texts, power-level marks) and live flags (quarry / curse / mark
  effects, combatant action state) to this module's scope (Q35).
- **Overlaps with existing features**: none conflict. Its 0-HP handling only
  ends quarry / curse (our Defeat at 0 HP marks defeated); its move-action
  spending works with Combat Movement; its opportunity cards complement
  Pathfinding's "avoid squares next to enemies" (Q36).
- **Tests**: the harness can't run the dnd4e system; a smoke test checks
  everything registers in `?system=dnd4e` and the switches turn hooks off.
  The owner tests in a 4e world.

### 8.1b Done in phase 26 (v0.29.0)

- Code in `scripts/systems/dnd4e/` (same layout, `.mjs` kept); icons in
  `assets/dnd4e/`; styles `styles/dnd4e.css`; docs `docs/dnd4e.md` (its
  README, macros updated).
- `MODULE_ID` is ours, so flags, the power-level data setting and the socket
  channel are this module's. The old socket messages (`op: …`) share our
  channel with ours (`type: …`); each side ignores the other's.
- Startup: our `main.js` calls `Hooks.callAll("lucd20-automations.init")`
  after the feature cards' settings are registered; the 4e code starts from
  there, only in dnd4e (its hooks on `updateActor`, chat messages … would
  otherwise run in other systems too). `api.dnd4e` is added after ours.
- Settings → 13 cards (`cards.mjs`, `SETTING_MAP`): the old `setting(key)`
  helper reads them, so everything switches off without a reload. Debug
  logging: `CONFIG.debug.lucd20dnd4e = true`. Keybindings kept (action panel,
  cover preview), unbound by default. Monster texts: the import / export
  window opens from its card (no extra button in Foundry's settings).
- Smoke test `test28.js`: loads in dnd4e (13 cards, map, API, hooks) and
  nothing of it in PF2e.

### 8.1c Done in phases 27–28 (v0.30.0)

- `lang/pt-BR.json` (registered in `module.json`): the old module's
  Portuguese (`DND4EAUTO`, plus its translations of the dnd4e system and
  Fox's sheet: `DND4E`, `EFFECT`, `Fox4e`), the 4e cards and messages in
  Portuguese. Everything else falls back to English. The "4e game language"
  card (per player, off by default, reload) merges the system's and this
  module's files for the chosen language, as before.
- `migration.mjs`, once (world setting `dnd4eMigrated`), on the active GM:
  old world data (monster texts, power marks) merged in; old world switches
  onto the cards; flags under `dnd4e-combat-automation` copied to ours on
  actors, their effects, tokens, unlinked tokens' effects, combatants and
  chat messages (marked `migratedFrom4e`; old flags left in place). Each
  player's old client options (localStorage) migrate on their own client,
  once. A permanent notification says what moved. On failure it tries again
  next load.

### 8.2 Build order

| # | Phase | Notes |
|---|---|---|
| 26 | Move the code in, plumbing (module id, socket, settings → feature cards, API), styles, EN strings | ✅ v0.29.0 |
| 27 | pt-BR translation + 4e game language | ✅ v0.30.0 |
| 28 | Migration of the old module's data | ✅ v0.30.0 (with 27: both modules can't run together, so the data had to move before the owner switches) |

### 8.3 Questions for the owner

| # | Question | Recommended |
|---|---|---|
| Q32 | Move it in mostly as it is (folder structure, look, behaviour), changing only the plumbing; refactor later only where needed? | ✅ Yes (all of Q32–Q36 as recommended). |
| Q33 | Settings cards in the D&D 4e category (old switches become options): **Class features** (quarry, curse, rage, marks, Prime Shot, class/race/feat rules, temp HP, conditional riders, power riders) · **Cover** (+ per-player line preview) · **Action tracker** (+ auto move actions, panel, warnings, dock pips) · **Opportunity attacks** · **Triggered powers** · **Damage application** · **Click-to-move & charge** · **Readable rolls & skill checks** · **Sheet highlights** · **Power symbols** (automation / translation) · **Token badges** · **Monster texts** (GM) · **4e game language** (per player). OK? | Yes. |
| Q34 | Keep the Portuguese translation (a pt-BR file for the merged module; the rest of the module stays English until translated) and the "4e game language" option? | Yes. |
| Q35 | Migrate the old module's data automatically the first time the GM loads the world (monster texts, power-level marks, current quarry / curse / mark effects, action state)? | Yes, then tell the GM it's done. |
| Q36 | Any overlap you want merged rather than kept side by side (e.g. its opportunity-attack cards and Pathfinding's enemy avoidance, its 0-HP quarry end and Defeat at 0 HP)? | Keep side by side. |

---

## 9. D&D 4e Skill Challenges

A tool to run a 4e skill challenge at the table. The tool is generic and lives
here; the challenges themselves are data on journal pages (the owner's
adventures are in the private `LucD20/lucd20-personal` module: never copy
adventure text into this repo).

### 9.1 Decisions (Q37–Q46, all as recommended)

- **Data**: a normal journal text page with
  `flags["lucd20-automations"].skillChallenge` (format:
  `docs/skill-challenge.md`). The page text is what the GM reads; the flag is
  what the tool runs. Works from the world and from any journal compendium.
- **Running state**: world setting `skillChallenge_runs`, one record per
  started challenge (several at once, survive reloads). A record is only the
  page's uuid, its name, open/secret and a **log**; the tally, uses per skill,
  current DCs and waiting bonuses are replayed from the log, so Undo drops the
  last entry. **No DC and no GM text is stored**: players' clients receive
  world settings. The compendium is never written to.
- **Opening**: "Skill Challenges" button at the bottom of the Journal tab
  (GM): every challenge found, with Start / Continue, open the page, Reset.
- **Rolling**: the GM picks a character and a skill in the runner. The roll
  goes to that character's player if online (else the GM rolls) through the
  system's own `actor.rollSkill`, so readable-roll parts and bonuses apply.
  Only the skill is sent, never the DC. The GM's client judges and counts;
  only the asked player's answer is accepted. Undo, manual + Success /
  + Failure, and an "Other skill" row (any skill, typed DC).
- **Players see**: per challenge. Open = a public card per check ("Stealth:
  Success", what it did, the tally), never a DC. Secret = the card is
  whispered to the GM with the numbers; the player only sees the roll.
- **Rules automated (29)**: DC per skill, primary / secondary, maximum
  successes per skill, DC +N per use, secondary effects (bonus to the next
  check, penalty on a failed check, cancel a failure, nothing). A waiting
  bonus is added by the GM's client when judging (it is not put in the roll).
- **End**: result card to the GM (tally, who contributed, outcome text, XP)
  with **Show players**, which posts the public card (no XP). XP is not
  awarded automatically.
- **Settings**: one card "Skill Challenges" in D&D 4e, `gmOnly`, on by
  default; option "Players see progress by default".
- Code: `scripts/systems/dnd4e/skill-challenge-engine.mjs` (rules, no Foundry
  calls) and `skill-challenge.mjs` (feature, windows, chat). Windows use the
  `lucd20-loot-app` look; styles at the end of `styles/dnd4e.css`. EN + pt-BR.

### 9.2 Build order

| # | Phase | Notes |
|---|---|---|
| 29 | Core: format, list, runner, counting, chat cards, saved state | ✅ v0.31.0; portraits, dice wait, Run button v0.31.1 |
| 30 | Players' window + rolls, hidden skills, group checks, routes, stages, thresholds, editor | ✅ v0.32.0 |

### 9.3 After the owner's first test (v0.31.1)

- **Character picker**: the PCs' portraits in a row (alphabetical); click one
  to choose who rolls. Replaces the dropdown.
- **Dice So Nice**: the GM's client waits for the 3D dice of that roll
  (`game.dice3d.waitFor3DAnimationByMessageID`, at most 12 s) before judging
  and posting the card **(verify)** in Foundry.
- **Run button**: a journal entry with a challenge page gets a title-bar
  button (before ⋮, header structure confirmed by the owner in V14). One
  challenge in the entry: runs it. Several: opens the list.
- "Open the journal page" in the list calls `entry.sheet.render(true,
  { pageId })` **(verify)** that it opens on the right page in V14.
- **Asked for phase 30**: a window for players with the skills and their
  descriptions (never DCs).

### 9.4 Phase 30 (v0.32.0): Q47–Q56, as recommended except Q48

- **Players' window** (Q47–Q49): opens by itself when an open challenge
  starts; a button at the bottom of their Journal tab reopens it while one
  runs (a player who joins later only gets the button). Shows the name, the
  tally and each visible skill with its `description` and a **difficulty
  word** (owner's change to Q48: Easier / Easy / Medium / Hard / Harder, from
  the DC and the challenge's level, or set per skill; can be switched off per
  challenge with `hints`). No DCs, limits, GM notes, stages or thresholds.
- **How players get it**: a second world setting `skillChallenge_public`,
  written by the GM's client with `publicView()` (engine) for open, running
  challenges only. Secret challenges are never in it.
- **Player rolls** (Q50): Roll per skill for their own character; the GM's
  client checks the request (owner, skill visible and not used up, nothing
  else being rolled) and then sends the normal roll request. Per-run switch
  in the runner (hand icon).
- **Hidden skills** (Q51): `hidden: true`; eye button on the runner row.
- **Group checks** (Q52): runner button; a preset from the data or up to
  three typed skills with a DC. Every PC's player picks one of the skills
  and rolls (the GM for absent players). Panel with each result, Skip, Count
  now, Cancel. At least half succeed = 1 success, else 1 failure; or, with
  rule "everyone succeeds" (v0.32.1), one failed check = 1 failure.
- **Routes** (Q53): picked in the runner until the first roll; a route
  overrides fields of listed skills, adds or removes skills.
- **Stages** (Q54): shown in the runner; "Wrong stage −N" sets the modifier
  for the next check, or the penalty is automatic when the stage lists its
  skills. Players don't see stages.
- **Other rules** (Q55): failure thresholds (text whispered to the GM when
  reached), "successes needed" − / + in the runner, and a **modifier for the
  next check** (covers bribes and similar).
- **Editor** (Q56): pencil in the list and the runner, world pages only;
  a form for everything except routes, which are edited as JSON in the same
  window. "New challenge" in the list creates a journal entry and opens it.
- Files: `skill-challenge-shared.mjs`, `-player.mjs`, `-editor.mjs` next to
  the two from phase 29. Tests: `test29.js`, `test30.js`.

---

## 10. Scene Audit — `sceneAudit`

*New, generic (any system).* GM only, off by default, in Scenes & Sound.
Made so the owner can report what is wrong on an imported map without
describing positions in words (Q81–Q87, all as recommended).

- **Mark a problem** (flag tool in the Token controls): each click picks a
  square (click again to take it out), dragging paints, so a mark can have
  any shape (v0.33.1; it was one rectangle). A bar at the top has Done and
  Cancel (Enter / Esc). Then a small dialog asks the kind (missing wall, wrong wall, door,
  token, grid / alignment, other) and a note.
- **Scene Audit** (clipboard tool): the list for the open scene, with show on
  map, edit, remove; Export scenes, Clear all.
- Marks are kept on the scene (flag `audit`) and drawn for the GM only:
  numbered magenta boxes on `canvas.interface`.
- **Export scenes** (v0.33.2, the owner's choice): a window lists every scene
  with a tick box (scenes with marks and the open scene start ticked); Export
  shows the report as text with Copy and Download file. Text on purpose: the
  owner pastes it into a message. `format: "lucd20-scene-audit"`, version 2,
  one line per scene. Per scene: name, image, grid, the marks, and the
  scene's walls, doors, tokens, notes and lights as they are now, so
  hand-made corrections in Foundry can be copied back into a scene's source.
  Walls and tokens are short arrays (the `about` field names the columns).
  Positions are in squares from the top-left corner of the map image
  (padding is taken out).
- Code: `scripts/features/scene-audit.js`. Test: `test31.js`.

---

## 11. NPC Health Bars — `npcHealthBars`

*New, generic (any system).* GM only, **on by default** (the owner wants this
as the standing default), in Tokens.

- A token placed for an actor no player owns gets `displayBars` "Always for
  Owner" (`preCreateToken`), whatever its prototype token says. The GM always
  sees enemy hit points; players never do, since they do not own the token.
- Tokens already on a scene (including those that arrive inside an imported
  scene) and tokens of player-owned actors are not touched. Content the owner
  ships (lucd20-personal) sets the same mode in its own data.
- Code: `scripts/features/npc-health-bars.js`. Test: `test32.js`.

---

## 12. Loot Pile: claims and coins (phase 33) — `lootPile`

*Changes the Loot Pile window (§ Loot Pile above stays true for "Loot the
fallen" and how a pile is made).* PF2e first; D&D 4e coins and its Party
Stash come in a later pass (Q89, Q90: 4e coins are numbers on the actor, the
owner wants them as items there). Mockup: `docs/mockups/loot-claims.html`
(third version approved). Decisions Q88–Q103.

- **Players ask, the GM hands out.** A player's row has **Claim** (for the
  character in "Claiming for"; a stack asks how many, Shift = all) and
  **Party Stash**. Their own request shows on the button ("Claimed,
  waiting…", "Stash, waiting…"); clicking it again takes it back. Nothing
  moves and nothing is said in chat until the GM confirms.
- **Everyone sees who asked**, on the one row: the claimers' tokens (name on
  hover, your own ringed) and a stash icon with the number of stash requests
  (names on hover). Row colour: plain = nobody, orange = goes to the
  claimer(s), red = contested, blue = only stash requests.
- **Rule (owner):** one claim wins over any number of stash requests. Two or
  more claims are a contest, unless a stack has enough for all of them (one
  potion each of two).
- **GM's row:** nobody asked → **Give to…** (pick a character) and **Party
  Stash**, at once. Asked → one wide button (**Give to Ezren**, **Send to
  Stash**, or **Who gets it?**) and ✗ to refuse (clears the requests).
  **Approve all (n)** does every row that is not contested.
- **Who gets it?** opens when the GM clicks it, for the GM and the claimers
  only: the item (its description, never for a player while it is
  unidentified; a button opens the item), the claimers, and for the GM
  "Give to: A | B | Party Stash". The GM closing it leaves the claims.
- **A player's "Send all to Party Stash"** only adds stash requests; the GM's
  does it.
- **Coins** are one row at the top (totals), not item rows. GM only:
  **Split evenly** (tick the characters; *Normal split* = each kind of coin
  as it is, *Convert coins* = same value for everyone in the fewest coins;
  the preview shows each character's coins and what is left) and **Custom
  split** (a number per character and coin, "Left to give" on top, *Convert
  coins* counts by value). Whatever is left goes to the Party Stash.
  Setting **Highest coin when converting** (system's highest / pp / gp).
  Characters: PF2e = the active party's members; otherwise every
  player-owned character.
- Chat (if "announce"): "Ezren took Dogslicer.", "Ring went to The Party.",
  "Coins split: Amiri and Ezren each get 1 gp 5 sp. 2 cp went to the Party
  Stash."
- Data: requests are an array on the pile (flag `claims`: itemId, userId,
  kind, actorUuid, quantity), written by the GM's client on a player's
  request (`lootPile.request`, `lootPile.requestAll`); flag `deciding` names
  the item "Who gets it?" is open for. Every transfer is the GM's own click.
- Coin arithmetic: `scripts/core/coins.js`. A system's adapter gives
  `denominations`, `coinsOf`, `addCoins`, `removeCoins`, `characters`
  (`scripts/systems/pf2e/loot-pile.js` uses `actor.inventory.addCoins` /
  `removeCoins(…, { byValue: false })`). No denominations = no coins row.
- Test: `test11.js` (phases 10 and 33).
- (verify) in Foundry: PF2e 8.7 adds/removes coins as expected on
  characters, the party and the pile; the item description in "Who gets it?";
  a player's window updating when another player claims.

**v0.36.0 (owner's feedback after testing 0.35.0):**

- **Combat ends:** the game is paused while the GM reviews "Loot the fallen"
  (only if it was running; resumed after), and every other client shows
  "Looting the fallen…" (`lootPile.looting` broadcast). When the pile is made
  its window opens for everyone (`lootPile.open`); the pile stays on the map.
- **Approve all** is one batch (`handOut`: one write per kind and actor) and
  one chat message ("Loot handed out:" and a line per character). With
  nothing asked the button reads **Open to everyone**.
- **Open pile:** approving (or opening) sets flag `open`. From then on a
  player's row has **Take** and **Party Stash** that act at once
  (`lootPile.take`), no GM step. Rows that still have requests (a contest)
  keep waiting for the GM. Coins are still the GM's to split.
- **Claimer tokens** use the token's picture as the token shows it: the
  ring's subject texture if there is one, at the token's scale (texture scale
  × ring subject scale, capped), standing out of the circle.
- Riding: the Rideable button is in the Token HUD's left column.

**v0.36.1:** "Who gets it?" has the names above the pictures, and a scaled-up
token keeps the room it needs. The GM's footer button is **Approve (Party
Stash)**: what was claimed goes to the claimers, everything nobody claimed to
the Party Stash, contested rows wait (it replaces the GM's "Send all to Party
Stash"; a player's still only asks). The Coins row has **Party Stash** (all
coins there). Take's tooltip is just "Shift+click: the whole stack".

---

## 13. Setting Presets — `settingPresets` (phase 34)

*New, generic (any system).* GM only, on by default, in a new category
**World Setup**. Asked for in the spirit of Forien's Copy Environment and
BBMM: no setting things up by hand in every new world. Q104–Q114, all as
recommended.

- **Button** "Setting Presets" in the Settings sidebar, after Configure
  Settings (DOM watcher).
- **A preset holds** every stored world setting (core, system, every module,
  registered here or not), the GM's own client settings (this browser's
  storage, keybindings included; only keys of core, the system or an
  installed module), the GM's per-user settings, and the active modules
  (id, title, version). `format: "lucd20-setting-preset"`.
- **Kept as a file** `lucd20-presets/<id>.json` in the Foundry user data, so
  every world on the server lists it. If the server refuses the upload it is
  kept in this world (setting `settingPresets_local`) and says so. Foundry
  cannot delete files: a deleted preset's file is overwritten with a
  `deleted` marker. **Export** (a download; by default without settings whose
  name looks like a secret: key, token, secret, password…) and **Import**
  (always as a new preset).
- **View / Apply**: grouped by module (core, the system, then by title); a
  loaded module's setting shows its real name with the raw key beside it;
  value; "different" (with the value here on hover) / "same"; search; "only
  differences"; tick boxes per setting and per module, starting with every
  difference ticked.
- **Never applied** (shown greyed): things that belong to their world
  (`core.time`, `core.compendiumConfiguration`, stored ids and logs of this
  module, `pf2e.activeParty`, anything named like a migration or schema
  version), another game system's own settings, and per-user settings of a
  module that is not running.
- **Applying**: registered world and per-user settings go through
  `game.settings.set`; world settings of modules that are not running are
  written as Setting documents, ready for when the module starts; client
  settings are written to this browser only. **Modules**: the preset's are
  switched on; others are left on unless "also switch off modules that are
  not in the preset" (never this module). Missing modules are listed. Ends
  with "Reload now for everyone?".
- Code: `scripts/features/setting-presets.js`. Test: `test34.js`.
- (verify) in Foundry V14: that the GM can upload into `lucd20-presets/` on
  the owner's server (Molten); how per-user settings are stored (read here as
  Setting documents carrying a `user`); the button's place in the sidebar;
  writing a Setting document for a module that is off.

---

## 14. D&D 4e: loot, Party Stash, coin tracking (phase 35)

Q115–Q124. Mockup: `docs/mockups/party-stash-4e.html` (style C chosen).
Code: `scripts/systems/dnd4e/party-stash.mjs`; test `test35.js`.

- **Loot adapter.** 4e has no loot or party actor and keeps coins as five
  numbers on the actor (ad, pp, gp, sp, cp), on characters and NPCs alike. So
  a pile and the stash are **NPC-type** actors flagged by the module (a pile
  used to come out as a "Player Character"), loot is weapons, equipment,
  consumables, tools, loot items and backpacks (never powers, features,
  rituals), and coins are **not items** (Q115: an item would not count on the
  sheet). "Loot the fallen" offers each NPC's coins as a line of its own
  (follows "Include coins"); they move to the pile's own coin numbers and
  show as the usual Coins row. A split adds to each character's coin numbers.
  10 cp = 1 sp, 10 sp = 1 gp, 100 gp = 1 pp, 100 pp = 1 ad. Characters of a
  split: every player-owned Player Character. Ritual components are left out.
- **Party Stash** — `dnd4ePartyStash`, on by default. One module-made stash
  actor (made the first time the GM opens the window or something is sent to
  it). Button "Party Stash" at the bottom of the Actors tab, for everyone.
  The window is laid out like a character sheet in the colours and type of
  the 4e books and Fox's 4e Styling (his fonts when his module is active;
  none are shipped), with a **dark variant** under Foundry's dark theme:
  coins in boxes, the GM's Split evenly / Custom split / Open sheet and the
  ledger on the left; tabs (All, Weapons & Armor, Magic Items, Consumables,
  Gear) and item rows on the right (amber edge = has a level, i.e. magic).
  Players **Take** at once for their character; the GM **Gives**. Splitting
  the stash's own coins leaves the rest in it. Putting items in from a
  character sheet is not part of this pass (the GM drops them on the stash's
  own sheet; the Loot Pile sends items and leftover coins here).
- **Coin Log** — `dnd4eCoinLog`, on by default. Every change to a player
  character's coins or the stash's, however made (sheet, split, macro), is
  added to that actor's ledger and posted to chat: a character's whispered
  to the GM and its owners, the stash's to everyone, with who did it and, for
  the module's own changes, why (coin split, loot). A coins button in each
  owned character sheet's title bar opens the log. NPCs and piles are not
  tracked. Detection: the active GM's client keeps the last known purse of
  each tracked actor and compares on `updateActor`.
- **Ledgers**: flag `ledger` on the actor, last 200 entries (`coins`, `take`,
  `add`), written by the active GM's client. The stash's also records items
  put in by a pile and taken by characters.
- Shared loot code gained: `coinsOnActor`, `setCoins`, `onHandOut` in the
  adapter; a pile is only removed when its coins are gone too; the stash is
  never removed.
- (verify) in Foundry: the coins button in the 4e sheet's title bar; the
  stash's NPC sheet accepting dropped items; that the pile and stash, as NPC
  actors, are not picked up by anything that lists NPCs; the look with and
  without Fox's module, light and dark.

**v0.39.0 (owner's feedback on 0.38.0):**

- **Party Stash:** the item's name or picture opens its sheet; the GM types
  new coin amounts straight into the coin boxes; items **dropped on the
  window** go into the stash (`partyStash.put`: from a character the sender
  owns the item moves, a stack asks how many; from the Items sidebar or a
  compendium the GM gets a copy; only loot item types); the stash actor is
  **hidden from the Actors list** (DOM), and **P** opens or closes the window
  (keybinding `dnd4ePartyStash`, changeable), besides the sidebar button.
- **Pathfinding:** keeping away from squares next to enemies now happens only
  **while Q is held** (it was the default, with Q switching it off).

## 15. Opportunity Attack Warning — `dnd4eOpportunityWarning` (phase 36)

*New, D&D 4e.* On by default, for everyone. Asked for "like Draw Steel's".

- While a token is dragged in combat, each enemy the planned move would
  provoke an opportunity attack from gets a "!" badge and an arrow to the
  square the mover would leave. Same rules as the opportunity cards
  (`provokedAlong` in `reactions/opportunity.mjs`): leaving a square next to
  an enemy that still has its opportunity action, can act and is not on its
  own turn; shifting and teleporting never provoke. Players only get marks
  for enemies they can see.
- The planned path: Pathfinding announces every search it answers (hook
  `lucd20MovementPath`); the feature also wraps `Token#findMovementPath` for
  when Pathfinding is off. Marks are local, drawn on `canvas.interface`, and
  cleared on pointer up, right click, Escape, `moveToken` and turn change.
- Code: `scripts/systems/dnd4e/reactions/opportunity-warning.mjs`. Test:
  `test36.js`.
- (verify) in Foundry: that the marks follow the ruler while dragging and go
  when the token is dropped or the drag is cancelled.

**v0.40.0 (owner's feedback on 0.39.0):**

- **Opportunity Attack Warning:** the marks are drawn above the tokens (on
  the controls layer, high z-index); a short metallic "shing" (made with Web
  Audio, no sound file) plays when another enemy becomes a threat; per-player
  setting **Sound**, follows Foundry's interface volume.
- **Pathfinding:** a hint "Hold Q to go around enemies" sits just above the
  macro bar while a token is dragged (per-player setting, on by default; lit
  while Q is held). Squares a visible **enemy stands on are closed** to
  routes (setting **Go around enemy tokens**, on: PF2e and D&D 4e do not let
  you walk through enemies); a diagonal step between two enemies is still
  allowed; the destination itself is never closed.

**v0.40.1:** a coin split in D&D 4e is one chat line ("Coins split: …" or
"Coins handed out: …"); the Coin Log no longer whispers a line per character
for it (the ledgers still record each change). If the Loot Pile's "Announce in
chat" is off there is no split line, so the per-character whispers stay.

---

## 16. PF2e rules (phase 37 on)

The owner is replacing PF2e automation modules with this one, rule by rule.
**`docs/pf2e-rules.md` is the ledger**: every rule as given, its status and
how it was built. New category **Pathfinder 2e** (`pf2e`), one feature per
rule. v0.41.0: Frightened, Sickened, Shove, Trip (`scripts/systems/pf2e/
rules.js`, `test37.js`), plus `core/dice.js` (wait for Dice So Nice by
message) and `core/square-picker.js` (pick one of a few highlighted squares).

**v0.42.0 (phase 38): rule 5, Temporal Distortion** (`pf2eTemporalDistortion`,
`test38.js`). Q134–Q136 answered by the owner (the spell's text, item slug,
Will; durations 1 / 4 / 2 rounds); Q140 single target, nothing before the save
is rolled; Q137–Q139 and Q141–Q143 as recommended. Details in the ledger.

---

## 17. D&D 4e HUD (phase 39, mockups)

*New, D&D 4e.* A HUD in the spirit of PF2e HUD (reonZ/pf2e-hud): HP, healing
surges, defences, speed, Action Points and an action dock (the new Action
Tracker), with powers in tabs. Asked for mockups first.

Decisions (Q144–Q147, all as recommended):
- **Q144** A bottom bar, always on: the player's own character; the GM's
  shows the selected token.
- **Q145** Tabs by action type: Standard, Move, Minor, Free, Triggered
  (immediate + opportunity). Powers are coloured by usage (at-will,
  encounter, daily, basic) and greyed when used.
- **Q146** The HUD's dock replaces the floating basic-actions panel. The pips
  in the combat tracker and Combat Tracker Dock stay, as options.
- **Q147** Action Points: the count, and a click spends 1 for an extra
  standard action (with a warning if one was already spent this encounter).

Mockup: `docs/mockups/hud-4e.html` (+ `.png`), three layouts: A one strip
with a drawer, B portrait with side tab buttons, C power-card hotbar.

Owner's choice: **B's layout in C's style**, close to the 4e books, with a
**dark and a light** theme. The HUD sits at the **bottom right** (against the
sidebar); Foundry's **players list moves up** and the **hotbar moves**
somewhere else (as PF2e HUD and the owner's 2d12 system do).
Second mockup: `docs/mockups/hud-4e-right.html` (+ `.png`), three layouts,
each dark and light: 1 block with side tabs, hotbar where the players list
was; 2 tabs on top and cards opening upward, hotbar inside the HUD; 3 wide,
cards in two columns, hotbar as a column by the scene controls.

Notes for building (learned from the owner's 2d12 HUD, to avoid trial and
error): place the HUD on the screen itself (`#interface`), not inside
Foundry's middle column, whose width Foundry sets; measure the right edge from
what is really drawn in the bottom band (`#sidebar`, `#sidebar-tabs`,
`#sidebar-content`, the chat input when it floats), not `#ui-right` or
`#chat-notifications` (a wide empty area); re-measure on resize and with a
ResizeObserver on the sidebar and controls; move `#players` and `#hotbar` by
re-parenting the elements (a reload puts them back exactly when switched
off). (verify) the V14 build 368 DOM with the owner's HTML before building.

**Third mockup** (`docs/mockups/hud-4e-bottom.html` + `.png`): the owner's
screenshot set the place: the HUD fills the **bottom band from the left edge to
past the hotbar** (the hotbar lives inside it), and the **players list moves up**
into the free corner above its left end. Built from the owner's four level-1
sheets (ranger, warlock, bard, barbarian): power names drop the compendium
prefix ("Ranger 01-Twin Strike" -> Twin Strike), encounter powers with several
uses show pips (Majestic Word 2), the sheets' action types include `reaction`
(Fox's Cunning), Second Wind is `details.secondWind`. Three layouts, each dark
(ranger) and light (bard): 1 everything in view, power cards in a row;
2 a low band with the tab opening upward; 3 the sheet's header, powers in
At-Will / Encounter / Daily / Basic columns.

**Layout 3 chosen** (Q148, "needs a few improvements"). Q149: conditions and
effects line under HP, death saves in place of surges at 0 HP; a Skills tab
maybe later, after seeing it in play. Q150: a monster HUD after the PCs' one.
Owner: powers were cut off; give the powers area more room (the HUD may take
more height, not more width), no taller cards; long names fit some other way.
Fourth mockup (`docs/mockups/hud-4e-sheet.html` + `.png`), three takes on 3:
A four usage columns, taller band, names shrink to fit (down to 9 px, then
"..."), range as 4e power icons (melee / ranged / close, W = weapon) with the
attack on the right; B tabs in a column, powers as one-line book entries in two
columns (Dying + death saves shown); C usage rows of up to three cards.

**Owner's choice: take C** (usage rows). Q151–Q154 as recommended: a click
uses the power exactly as the sheet does (`actor.usePower`), right click opens
it, hover shows its name, keywords and trigger; the HUD is the one selected PC
the user owns, else (players) their assigned character, nothing for a GM with
nothing selected (only the hotbar stays); on by default, per player, with a
dark / light theme, hotbar inside and players list above as options; the
floating action panel no longer opens by itself while the HUD is on; the
module's basic actions appear in the Basic row of their tab while in combat.

**Built v0.43.0 (phase 39)** — `dnd4eHud`, `scripts/systems/dnd4e/hud/`
(`hud-data.mjs` reads the actor, `hud.mjs` draws), `test39.js`.
- Stat block: name plate, HP (temp, bloodied / dying), conditions and
  temporary effects (harmful ones red), surges + Second Wind, or Dying + death
  saves (`deathsavefail` of `deathsaves`) with Roll (`actor.rollDeathSave`);
  AP + Spend (warns if `actionpoints.encounteruse`), speed, initiative, the
  four defences (green / red when temporary effects change them, the Sheet
  Highlights reading).
- Powers: tabs Standard / Move / Minor / Free / Triggered (reaction,
  interrupt, opportunity; "none" goes to Free); rows At-Will (also `other`),
  Encounter (also `recharge`), Daily (also `item`), Basic (`powerType`
  inherent); unprepared powers hidden; uses as pips when more than one; no uses
  left = greyed. Attack line from `item.getAttackBonus()` (the sheet's number)
  + defence; range as icons (melee, ranged, close, area, personal; W = weapon).
  Names lose the compendium prefix; long ones shrink to fit (9 px) then "…".
- Dock: the Action Tracker's state for the combatant, click a tile to toggle
  it (owner / GM); "Actions are tracked in combat." outside combat.
- Placement: fixed at the bottom left, inside `#interface` under windows
  (z-index 30), width up to the sidebar's left edge (max 1240 px), re-measured
  on resize and sidebar changes; `#hotbar` and `#players` are moved in by
  re-parenting and put back exactly when the HUD or the option is off. Bars
  that sit above the hotbar (movement picker, square picker, Pathfinding's Q
  hint) now sit above the HUD.
- (verify) in V14 build 368 / dnd4e 0.9.3, with the owner's HTML snippet:
  the hotbar's markup inside the HUD (5 × 2, page / lock controls), the
  players list in its corner, the HUD under windows and above the canvas, the
  right edge against the collapsed and the open sidebar, `getAttackBonus()`
  numbers matching the sheet, `rollDeathSave` and `actionPoint` from the HUD.

**v0.43.1:** in the owner's world the HUD did not draw: a power's `keyWords`
was not a list (`.filter(...).join is not a function`), which stopped the
whole HUD, leaving only the hotbar and players list in the corner. Keywords
are now read from a list, Set, string or object of flags (plus
`keywordsCustom`), and a power whose data cannot be read is skipped (warning in
the console) instead of stopping the HUD.

**v0.43.2:** the owner's layout (V14, 1920 × 1009): `#interface` holds
`#ui-left` (absolute, 960 wide, scene controls in `#ui-left-column-1`),
`#ui-middle` (`#ui-top`, `#ui-bottom`) and `#ui-right` (absolute; `#sidebar`
at x 1572 with `#sidebar-tabs` 48 wide and `#sidebar-content` 312 wide).
The HUD drew at [0, 819, 1240 × 190]; `#players` sat in its corner at
[4, 668, 200 × 145]; `#hotbar` (an `aside.flexrow`) is 210 × 62 inside it, wider
than the 182 px column, so the column is now 224 px.

**v0.43.3 (owner's first look in V14):**
- The band keeps its size and place with nobody shown (a line says to select
  a token), so the hotbar and players list no longer jump ("make elements be
  fixed").
- Usage in **columns** again (At-Will, Encounter, Daily, Basic; always all
  four, "—" when empty), each growing downward and scrolling: "it will likely
  increase".
- No hover tooltips in the HUD for now.
- Hotbar: slots 40 px with a small corner number (owner: the icons could not
  be seen); the right controls (page + lock / clear) side by side; the HUD's
  button style no longer reaches Foundry's hotbar buttons (it replaced their
  icon font: the mute, menu, page and lock buttons showed empty boxes).
  V14 hotbar (owner's check): `#hotbar-controls-left` (mute, menu, 24 px),
  `menu#action-bar` of `li.slot`, `#hotbar-controls-right` (`nav#hotbar-page-controls`
  + a column with lock / clear). Right column 300 px; HUD up to 1480 px wide.
- (verify) the slot number element is `.slot .key` (styled small in a corner).

**v0.43.4 (owner, comparing with PF2e HUD):**
- Nothing selected: the band is see-through and shows the **party**, as PF2e
  HUD does: a 4e card per player character this user may observe (portrait,
  name, class and level, the four defences, surges, AP, speed, HP); a click
  selects that character's token (the HUD then shows it), a right click opens
  the sheet. A player sees only characters they can observe.
- The macro area no longer moves between selected and not: the dock row's
  height is always reserved.
- Height 190 -> 168 px; conditions on one line. The band's background is
  slightly see-through.

**v0.43.5 (owner: the macro area "is just a block" with nothing selected):**
the hotbar is anchored to the bottom of its column with 44 px slots (column
322 px); the dock above it is taller (58 px, bigger icons). With nothing
selected the column has no background and the dock's place stays empty, so
only the hotbar itself shows, in the same place as when a character is shown.

**v0.43.6 (owner: small windows; Foundry's minimum is 1024 × 768):** a fixed
layout per width the HUD gets (`data-size`), tested at 1920, 1366, 1280, 1024
(sidebar collapsed and open) and 958 px:
- **full** (1250 px and up): as before.
- **compact** (1000–1249): portrait 64 px, stat block 232, macro slots 38.
- **narrow** (780–999): no portrait (the name plate stays), stat block 214,
  slots 32, tabs show icon and count, the four usage groups two per row
  (At-Will | Encounter, Daily | Basic) under one scroll, so a group stays at
  least 150 px wide.
- **tiny** (under 780; 1024 with the sidebar open gives 668): as narrow, the
  hotbar sits just above the HUD's right end and the dock is a slim column of
  five rows (icon + name).

### 17.1 Monster HUD (mockup)

The owner: "Now for NPCs. Mockup again, using the PC as the base." GM only.
Decisions Q155–Q158, all as recommended:
- **Q155** Several NPCs selected: one card per NPC (role colour on its edge,
  level and role, defences, saves, speed, initiative, HP; minions say MINION);
  clicking one shows that monster's full HUD. One NPC selected: its HUD.
- **Q156** Recharge: the card shows its recharge (dice 5–6, or the condition,
  "when first bloodied"); once used it gets a Roll button: a d6 in chat (GM
  only), waits for Dice So Nice, available again on a success. Rolling by
  itself at the start of the turn can come later.
- **Q157** Tabs Standard, Move, Minor, Triggered, **Traits** (auras and
  passive abilities, with their text); columns At-Will, **Recharge** (with
  encounter powers), **Basic** (the basic-attack flag: every monster power is
  `powerType: inherent`, so "inherent" cannot mean basic here).
- **Q158** The monster block: name plate in the role's colour (brute,
  soldier, artillery, lurker, skirmisher, controller; gold edge for elite,
  double for solo), a line "Level 3 Elite Brute (Leader) · 300 XP"
  (`details.role.{primary,secondary,leader}`, `details.level`, `details.exp`),
  HP with bloodied (minions: MINION, no bar), conditions plus resist /
  vulnerable / immune, Saves (`details.saves.value`) and AP with Spend, Speed,
  Init, Perception, the defences.

Mockup: `docs/mockups/hud-4e-npc.html` (+ `.png`), drawn with the released
HUD's stylesheet: A one monster, Standard tab (dark); B bloodied, Traits tab
(light); C several monsters selected.

**Q159 (owner: five conditions did not fit the text line):** conditions and
effects become **icons on the portrait** (the effect's image, 4 per row,
harmful ones framed red); clicking one lists every condition with its duration
(dnd4e's `durationType` label, else Foundry's) just above the HUD. Narrow and
tiny keep a slim portrait strip for the icons. The freed line splits AP from
Speed / Init, and PCs get passive Perception / Insight.

**Built v0.44.0 (phase 40): the monster HUD** (owner: "the NPC is good"),
`hud-data.mjs` / `hud.mjs`, `test39.js` extended:
- GM only. One selected PC or NPC: its HUD; several selected: a card each
  (role colour on the edge, "L3 Elite Brute", defences, saves, speed, init,
  HP, MINION for minions); a card shows that one, "‹ 3" goes back; a new
  selection starts from the cards. Players never get an NPC's HUD.
- The monster block, the tabs and columns as in §17.1. Free actions go in
  Triggered; powers with no action are Traits (their text from the effect,
  else the description, about 220 characters).
- Recharge: dice for "Recharge N" (a recharge power with neither roll nor
  condition recharges on a 6, as the sheet does); the condition text
  otherwise. Used: a Roll button, a d6 whispered to the GMs, after Dice So
  Nice; on N or more `system.uses.value` goes back to `preparedMaxUses`.
- (verify) in the owner's world: `details.role`, `details.saves`,
  `skills.prc.total`, `resistances.<type>.value` (resist > 0, vulnerable < 0)
  and `.immune` on real monsters; `durationType` labels on conditions.

**v0.45.0 (phase 41): PF2e rule 6, reactions** (`pf2eReactions`,
`scripts/systems/pf2e/reactions.js`, `test40.js`). The owner wants the
reaction part automated before the Commander's Demoralizing Charge. Q160–Q163:
reactions only (no PF2e action tracker); a badge on the token everyone who sees
the token sees, and a mark in the Combat Tracker; spent by reaction cards,
off-turn Strikes and (with the tactics) tactic responses; trigger prompts
later. Details in the ledger, `docs/pf2e-rules.md` §6.

**v0.45.1:** no reaction before a creature's first turn, guardians excepted
(owner). **v0.46.0 (phase 42): PF2e rule 7, Reactive Strike** prompts and the
drag warning (`pf2eReactiveStrike`, `scripts/systems/pf2e/reactive-strike.js`,
`test41.js`); Q164–Q168 in the ledger §7. Shove's push is now marked as forced
movement. Next: rule 8, Shield Block; then the Commander's Demoralizing Charge.

**v0.47.0 (phase 43): PF2e rule 8, Shield Block** (`pf2eShieldBlock`,
`scripts/systems/pf2e/shield-block.js`, `test42.js`), working with PF2e
Toolbelt's Target Helper (Q169–Q172 in the ledger §8). Next: the Commander's
Demoralizing Charge.

**v0.47.3 (owner):** Pathfinding, with Q off too, does "the least amount of
reaction dodging": leaving a square next to a visible enemy costs 0.01 of a
square, so of two routes of the same length it takes the one leaving fewer
such squares, never a longer one (Q still adds +4 to go around). The PF2e
reaction cards no longer show the action symbol after the title (the image is
enough).

**v0.48.0 (phase 44): PF2e rule 9, the Commander's Demoralizing Charge**
(`pf2eDemoralizingCharge`, `scripts/systems/pf2e/commander.js`, `test43.js`;
`core/square-picker.js` gains `pickSeveral`; the reaction tracker honours
Drilled Reactions). Details in the ledger §9.

**v0.49.0 (phase 45): PF2e rule 10, the Animist's Roaring Heart**
(`pf2eRoaringHeart`, `scripts/systems/pf2e/roaring-heart.js`, `test44.js`);
details in the ledger §10.
v0.49.1: the card's Shove / Confirm / Cancel buttons replace ending on the
second move (owner). v0.49.2: the card is reprinted after each Shove, is one
row of buttons, and ends as one message (owner: least vertical clutter).

**v0.50.0 (phase 46): PF2e rule 11, the Guardian's Punishing Shove**
(`pf2ePunishingShove`, `scripts/systems/pf2e/punishing-shove.js`, `test45.js`);
details in the ledger §11. v0.50.1: compact cards for all the PF2e rules
(no message header, one line, skipped cards deleted; ledger "Compact cards").

**v0.51.0 (phase 47): PF2e rule 12, flat checks** (`pf2eFlatCheck`,
`scripts/systems/pf2e/flat-check.js`, `test46.js`), replacing PF2e Flat
Check; the merge order of the owner's other modules is in the ledger
("Module merges").

**v0.52.0 (phase 48): Ctrl-click effects** (`pf2eCtrlClick`,
`scripts/systems/pf2e/ctrl-click.js`, `test47.js`); ledger §13.

**v0.53.0 (phase 49): sustained spells** (`pf2eSustain`,
`scripts/systems/pf2e/sustain.js`, `test48.js`); ledger §14. The Ctrl-click
hand became a split button.

**v0.54.0 (phase 50): hand reminders** (`pf2eHands`,
`scripts/systems/pf2e/hands.js`, `test49.js`); ledger §15. Sustain card lines
smaller.

**v0.55.0 (phase 51): Roll Chances, PF2e and 4e** (`rollChances`,
`scripts/features/roll-chances.js`, adapters `systems/pf2e/chances.js` and
`systems/dnd4e/chances.mjs`, `test50.js`); ledger §16.

**v0.56.0 (phase 52): Modifiers Matter, PF2e and 4e** (`modifiersMatter`,
`scripts/features/modifiers-matter.js`, adapters `systems/pf2e/modifiers-matter.js`
and `systems/dnd4e/modifiers-matter.mjs`, `test51.js`); ledger §17. 4e chances
made robust (owner: not working).

**v0.57.0 (phase 53): Damage Estimate, PF2e and 4e** (`damageEstimate`,
`scripts/features/damage-estimate.js`, adapters `systems/pf2e/damage-estimate.js`
and `systems/dnd4e/damage-estimate.mjs`, `test52.js`); ledger §18. Damage
Log: its PF2e-only setting no longer read in other systems.

**v0.58.0 (phase 54): PF2e cover for attack rolls** (`pf2eCover`,
`scripts/systems/pf2e/cover.js`, `test53.js`); ledger §19. v0.59–0.60: areas
(Reflex saves), areas reaching past wall ends.

**v0.61.0 (phase 55): PF2e effect areas** (`pf2eAreas`,
`scripts/systems/pf2e/area.js`, `test54.js`): the 25% reach rule, a targeting
window replacing Toolbelt's, cover on hover, the exact reach; ledger §20.

### 17.2 The HUD in Portuguese (v0.64.0)

Owner: "lets do the translation of the 4e HUD"; terms from the owner's
Livro do Jogador (Devir) index; Q249: the book's term wins over the dnd4e
system's pt-BR file. `LUCD20.Dnd4eHud` in `lang/pt-BR.json` (shown when
Foundry, or the "4e game language" card, is Portuguese). The defence labels
and "vs" became translatable (`Def.*`, `Vs`, `LevelShort`). Choices: PV, Pulsos
(de cura), Retomar o Fôlego, PA, Gastar, Desloc., Inic., Gatilho; tabs Padrão /
Movimento / Mínima / Livre / Com gatilho / Traços; rows Sem limite / Por
encontro / Diário / Básico / Recarga; CA / Fort / Ref / Von; "contra"; TR;
Percepção / Passiva; Moribundo, sangrando, Testes contra a morte; Nível,
N{n}; PX. Monster roles are not in the Livro do Jogador: Bruto, Soldado,
Artilharia, Espreitador, Escaramuçador, Controlador, Elite, Solo, Lacaio,
(Líder), Resistência / Vulnerabilidade / Imunidade: to check against the
Manual dos Monstros. The harness takes `?lang=pt-BR` (test39 with
`HUD_LANG=pt-BR` saves a screenshot).

### 17.3 Grab riders and New Player Tips (v0.65.0)

- Owner: "Ravenous Wolf (and most wolves): After hitting with Bite, apply grab
  to the target." Q250 (general): any power whose Hit text says the target is
  grabbed ("the target is grabbed", "grabs the target", "o alvo fica
  agarrado"; not "against a grabbed target") puts Grabbed on each target hit
  (`grabRiderFor` in movement/parse.mjs, `applyGrabRider` in on-hit.mjs, with
  the power riders' switch). Q251: prone riders already existed.
- Owner: "A module to help new players, we will do class by class, slowly."
  `dnd4eTips` (Interface page, per player; one switch per class). Q253: on
  the HUD: a strip above the band with the suggestion during the character's
  own turn in combat (× hides it for the turn), the power it points to and
  its tab blinking (`hud/tips.mjs`, `showTip` in hud.mjs). Ranger: no prey →
  "You don't have a prey. You can use Hunter's Quarry, as a minor action, to
  assign one." (Hunter's Quarry blinks); a prey → "[Name] is your prey.";
  Q254: at the start of the ranger's turn the prey is pinged for its players
  and the GM, each on their own screen (`canvas.controls.drawPing`, (verify));
  Q255: no ping when the prey is on another scene. Not at 0 HP. Portuguese
  uses the book's "ação mínima" (the owner wrote "Ação Menor").

### 17.4 More tips, NPC symbols (v0.66.0)

Owner: "Do the same for Warlock and its prey" plus Ranger attack suggestions,
Barbarian suggestions, Furious Assault, Swift Charge, Elven Accuracy, Fox's
Cunning, and "Add automation symbols to NPCs too"; Q256–Q261 as recommended.
- `hud/tips.mjs` gives up to 3 tips (after-a-roll first, then the turn's),
  each with its power (and tab, or the Charge basic action) blinking; ×
  hides the shown ones for the turn. Tips follow the powers a character has
  (a half-orc's Furious Assault, an elf's Elven Accuracy), with one switch
  each: Ranger, Warlock, Barbarian, Elf.
- Turn: Ranger: prey; Nimble Strike with an enemy adjacent, else Twin Strike.
  Warlock: nobody cursed → Warlock's Curse reminder, else "[Name] is
  cursed." (pinged with the prey). Barbarian: ≥2 adjacent → Great Cleave; an
  enemy within 3 squares, none adjacent → Pressing Strike; else Charge (its
  button blinks) or Pressing Strike.
- After a roll, with a use left and not against a weak enemy (a minion, or
  more than 2 levels below): a hit → Furious Assault (until the damage roll
  or the next attack); a miss → Elven Accuracy (until the next attack); an
  enemy at 0 HP during a barbarian's turn → Swift Charge (until the turn's
  end); an attack message against a ranger → Fox's Cunning, on its players'
  and the GM's screens, until a damage roll (any attack: the message doesn't
  say melee). Power names matched in English and Portuguese guesses (verify
  against the owner's sheets).
- Q261: the ◆ automation symbol on the HUD's power buttons (PCs and NPCs);
  the symbols on sheets were already meant for NPC sheets too (the owner's
  NPC sheet to confirm). Grab riders count as automated in the guess.

### 17.5 Bard tips (v0.67.0)

Owner: "Now this bard" (an uploaded Elf Bard 1, Virtue of Valor); Q262–Q265
as recommended. Virtue of Valor, Misdirected Mark and Blunder's slide were
already automated. Turn tips: Majestic Word when you or an ally within 5
squares is bloodied or dying (the dying first; a use left); the attack:
Blunder (a foe within 5 squares with an ally within 2 squares of it), else
Misdirected Mark (a foe next to an ally within 5 squares of you), else
Vicious Mockery; Stirring Shout against an elite, a solo, or a creature 2+
levels above. No tip for Words of Friendship. Fix found on the sheet: a
"feature" and a "power" can share a name (Elven Accuracy / Precisão
Élfica): tips point to the power. (Majestic Word's once-per-round limit is
not tracked.)

### 17.6 Tips follow the action left; Howling Strike; a shorter cover label (v0.68.0)

- Owner: "In Melee with an adjacent enemy, Barbarian should suggest Howling
  Strike above Pressing Strike": two or more adjacent → Great Cleave; one →
  Howling Strike; within 3, none adjacent → Pressing Strike; else Charge or
  Pressing Strike.
- Owner: "If a PC doesn't have that action type available, change or stop
  suggesting": with the action tracker on, a tip for a standard / move /
  minor action shows only while that action (or a bigger one to trade down)
  is left this turn (`canStill`); free actions and reactions are not
  filtered.
- Owner: "The text to calculate cover is too big in portuguese": the 4e
  cover preview shows one line when melee and ranged agree ("Cobertura:
  nenhuma"), "Corpo a corpo" instead of "Corpo a corpo/contíguo", and a
  smaller font (about a fifth of a square).

---

## 18. Five more modules (owner, 2026-11-18)

Owner: "To all systems": PF2e Effects Halo ("the effects appear around the
token and not covering it. It should show beneath tokens"), F is for
Flatfooted ("so we can make shortcuts for different systems"), PF2e See
Simple Scale Statistics ("for now, just for 2e"), Stairways ("much simpler.
Just a button in the regions area that creates teleports right away"), Token
Elevator ("part of the keybinds, a keybind to increase or decrease height").

Read from their source (licences: Halo MIT, F is for Flatfooted GPL-3 so
ideas only and no code copied, Scale Statistics MIT, Stairways MIT, Token
Elevator MIT-0):
- **Halo** wraps `Token#_drawEffect` / `_refreshEffects` / `_refreshSize`:
  round icons (background + border colour), placed on rings around the
  token's footprint (icon radius = grid / 10; ring 1 just outside the
  token; more rings when full; ellipse for non-square tokens; follows
  autoscale and dynamic rings); the death overlay stays as it is.
- **F is for Flatfooted**: O toggles Off-Guard on the hovered token; unbound
  keys for every condition (toggle, + / − for valued ones), every
  `game.pf2e.actions` entry and its variants, Raise a Shield, Take Cover,
  compendium browser and its search, cycle alliance, toggle visibility, end
  turn, mark defeated, show token / actor art. Targets: selected tokens,
  else the assigned character.
- **Scale Statistics**: GM Core's Building Creatures tables (plus its own
  "Terrible" row) colour an NPC sheet's AC, HP, Perception, saves, attribute
  modifiers, skills, strike attack and average damage, spell DC / attack,
  resistances and weaknesses (cyan / green / yellow / orange / red); hover
  shows the table row; a sheet header button toggles it; Elite / Weak
  switch it off; a ⚠️ list of creature-building warnings.
- **Stairways**: its own placeable layer (door-like icons, click to use).
  V14 Regions already have a Teleport Token behaviour, so ours only creates
  regions.
- **Token Elevator**: one key (+ Ctrl lower, + Shift large step), hovered
  token first, else the selected ones; mouse wheel on the Token HUD's
  elevation box.

Q266–Q275: owner, "All yes" (as recommended):

| # | Question | Recommendation |
|---|---|---|
| Q266 | Effects Halo — `effectsHalo`, all systems, Tokens page, per player: icons on rings just outside the token, **drawn under every token** (like the Turn Marker, at the token's elevation), so token art covers them and never the reverse; the overlay (death) icon stays on the token; only the icons Foundry already draws for that user, on tokens they can see. | Yes |
| Q267 | Halo options: icon size (0.2 of a square), distance from the token, background and border colour, all per player. The original's per-actor radius is dropped. | Yes |
| Q268 | Shortcuts — `shortcuts`, all systems, Tokens page: keys are set in Foundry's Configure Controls (a button in the card opens it); most come unbound so nothing clashes. They act on the hovered token, else the selected ones, else your character. Players only affect what they own. | Yes |
| Q269 | Elevation: PageUp / PageDown raise / lower by one square's distance (5 ft), Shift for 2 squares; mouse wheel on the HUD's elevation box; below 0 allowed (burrow, swim); "reset to 0" unbound. | Yes, (verify) PageUp / PageDown are free in V14 |
| Q270 | PF2e: Off-Guard on the hovered token on **O** (the current module's key); everything else F is for Flatfooted has, unbound. | All of it |
| Q271 | 4e: the same hovered-token key toggles "grants combat advantage" (if dnd4e has that status, verify); unbound keys for each 4e condition, Second Wind, Spend Action Point. | Yes |
| Q272 | Quick Teleport — `quickTeleport`, all systems, GM only: a tool in the Regions controls; click (one square) or drag (a rectangle) for each end, the second end on any scene; two regions with Foundry's Teleport Token behaviour pointing at each other, named "Stairs N". Two-way; a one-way switch on the tool's bar. | Yes |
| Q273 | Teleports ask the player first (Foundry's "choice"), so a drag or route across the stairs doesn't teleport by surprise; regions seen by the GM only (the map art shows the stairs). | Yes |
| Q274 | Creature Scale — `pf2eCreatureScale`, PF2e Tools, GM only: colours and hover on the NPC sheet, header toggle remembered per GM. The ⚠️ creature-building warnings later, if wanted. | Colours first |
| Q275 | Order: Shortcuts (with elevation) → Effects Halo → Quick Teleport → Creature Scale, one release each. | Yes |

Switch off the originals as each lands (F is for Flatfooted, Token Elevator,
PF2e Effects Halo, PF2e See Simple Scale Statistics). Existing Stairways stay
on their own layer: they aren't converted.

**Built v0.69.0 (phase 59): Shortcuts** (`shortcuts`, Tokens page, world switch,
on by default; `scripts/features/shortcuts.js`, adapters `systems/pf2e/shortcuts.js`
and `systems/dnd4e/shortcuts.mjs`, `test57.js`):
- Keys in Foundry's Configure Controls under the module, as `sc-<id>`. Generic
  ones are registered at `init`, the system's and the status toggles at
  `setup` (they need the system's data and our texts; still before Foundry
  fixes the keybindings). While the feature is off a key does nothing here.
- Who: the hovered token (a hovered token you don't own stops it, with a
  warning, instead of falling through to your own); else the selected tokens
  you own; else your character's token (conditions: your character, even off
  the scene). Actions (PF2e actions, 4e basic actions, alliance, death save):
  your one selected token, else your character; two selected warns.
- Generic: elevation raise / lower (PageUp / PageDown, Shift = large step;
  step and large step in squares of the scene, options 1 and 2), back to 0
  (unbound); the mouse wheel over the Token HUD's elevation (option, on: the
  HUD's token and the other selected ones); hide / reveal (GM only), end turn,
  mark defeated, show token / actor art (shared; a name hidden from players
  is shared as "Unknown creature", without the actor link); outside PF2e a
  toggle for each `CONFIG.statusEffects` entry.
- PF2e: O = Off-Guard; each condition (no attitudes) toggle, + / − for
  valued ones; every `game.pf2e.actions` entry (the Collection's Actions with
  one key per variant, plus the legacy macros), Cover effect, Compendium
  Browser, compendium search, cycle alliance.
- 4e: O = grants combat advantage (`grantingCA`, else a status whose id or
  name says combat advantage; none → no key); each basic action (in combat
  through the Action Tracker, as the HUD; out of combat only Second Wind and
  Action Point, the others warn); death saving throw.
- Moving over: each shortcut names the original action it replaces. Once per
  browser (and with "Copy keys from the old modules" in the card) the keys
  that browser set in F is for Flatfooted / Token Elevator are copied in (Foundry
  keeps them stored even with the module off), or Token Elevator's defaults
  (the key left of Z, IntlBackslash) while it is still on; ours that browser
  already changed are left alone. While an original module is on, the
  shortcuts copied from it stand down (its key answers) and the GM is told
  to switch it off.
- Owner's keybinding export: `tools/export-keybindings.js` (console or macro)
  writes every bound action with its current and default key.
- (verify) in V14 / PF2e 8.7: registering in `setup`;
  `canvas.tokens.hover`; the Token HUD's `#token-hud [name=elevation]`;
  `foundry.applications.apps.ImagePopout` options and `shareImage`;
  `ControlsConfig` path; `game.pf2e.actions` entries and `variants`; the Cover
  effect's UUID; dnd4e's `grantingCA` status.

**v0.69.1 (the owner's keybinding exports, PF2e and 4e):**
- PageUp is Foundry's Zoom In, so elevation now defaults to the owner's
  Token Elevator keys: Shift+= raise, Shift+− lower, − back to 0; the large
  steps are unbound (as the owner had them).
- O is the owner's Focus Chat; their Off-Guard is F. The 4e "grants combat
  advantage" shortcut now takes the key the browser gave Off-Guard in F is
  for Flatfooted (O stays the default for anyone without one).
- Foundry keeps keybindings per browser, shared by every world (the two
  exports had the same stored keys), so "copied already" is kept per
  shortcut (`shortcuts_copiedIds`): a PF2e world opened after a 4e one still
  gets its PF2e keys. Tested with the owner's real keys: Off-Guard F,
  Frightened +1 S, Blinded B, Trip Shift+A, Cover Shift+C, art Shift+Z /
  Shift+X; 4e combat advantage F.
- LucD20 Automations was not on in the owner's PF2e world at the export;
  its F is for Flatfooted keys are copied when it is switched on there.

**Built v0.70.0 (phase 60): Effects Halo** (`effectsHalo`, Tokens page, per
player, on by default; `scripts/features/effects-halo.js`, `test58.js`):
- The icons Foundry drew in `token.effects` (not `bg`, not `overlay`) are
  hidden there (`renderable = false`, the background too) and copied as round
  badges (background + border colour, the icon clipped to a circle; rendered
  once per icon and colours into a texture) on the primary canvas: at the
  token art's elevation and sort layer, sort −1 000 000, so every token at
  that elevation draws over them (a Turn Marker, sorted just under its token,
  also draws over them). The overlay (dead) icon stays on the token.
- Rings as the original: icon radius = square × size / 2 (0.2), ring 1 at
  the footprint's half size × distance (1) + r + 10 %, more rings when full,
  ellipse for non-square tokens, from the top round anticlockwise.
- Kept in step on every `refreshToken` (the icon set) and every frame
  (position, so moves, animation and Token Scatter's offsets are followed;
  visibility: nothing for a token this user can't see; hidden tokens at half
  opacity for the GM). Off: Foundry redraws its own icons (`redrawEffects`).
- Options (per player): icon size, distance from the token, background and
  border colour (the original's PF2e colours).
- Switch off PF2e Effects Halo.
- (verify) in V14: `token.effects.bg` / `.overlay`; the `redrawEffects`
  render flag; primary sorting by elevation → sort layer → sort; PF2e 8.7
  drawing its effects into `token.effects`.

**v0.71.0:**
- Owner: "Put turn marker below it" (the halo): with Effects Halo on, the
  Turn / Next-Turn Markers sort at −1 000 001, under the halo's badges (and so
  under every token at that elevation); with the halo off, as before (just
  under their token).
- **Built (phase 61): Quick Teleport** (`quickTeleport`, Scenes & Windows
  page, GM only, on by default; `scripts/features/quick-teleport.js`,
  `test59.js`): a "Place stairs" tool (fa-stairs) in the Regions controls.
  Click (one square) or drag (a rectangle, snapped to the grid) for the first
  end: a GM-only region "Stairs N · A" is made at once (flag
  `quickTeleport: { pair, end }`, one colour per pair, N counted over every
  scene). A bar says to place the other end, on this scene or after switching
  scenes (the tool keeps listening; the preview is redrawn on the new canvas),
  with a One-way box and Cancel. The second end "Stairs N · B" gets Foundry's
  Teleport Token behaviour to A (`destination` = A's UUID, `choice: true`, so
  the player is asked), and A gets one to B; One-way: only A → B. Cancel, Esc
  or right-click after the first end deletes it.
- Switch off Stairways when its old stairs aren't needed (they aren't
  converted).
- (verify) in V14: the `teleportToken` behaviour's `destination` / `choice`
  fields; a token arriving in B not being sent straight back by B's own
  teleport; `controls.regions.tools`; the `fa-stairs` icon.

**v0.71.1 (owner: "the distance when teleporting gets all messed up", a ruler
label of "85.1 + 4.900000000000006 ft"):** the owner's movement record showed
a walk of one square, then a step to y 2351 (half a square, off the grid: where
the token's centre crossed the stairs region's edge), then the teleport
(`action: "displace"`, cost 0). That half step was charged 5 but measured as a
part of a square, so every later number had a fraction. Fix (Quick Teleport,
on every client): V14's `TokenDocument#segmentizeRegionMovementPath` (meant to
be overridden; its rules are kept) is wrapped so that, for any region with an
enabled Teleport Token behaviour on a square grid, the ENTER point moves
forward along the same path to the first grid square that is inside the
region; what follows starts there and anything skipped over is dropped. If
the token would leave before that square (grazing a corner), Foundry's own
segments are kept. The walk now records whole squares and the teleport 0.
Docs read at foundryvtt.com/api/v14 (reachable from the container now).

**Built v0.72.0 (phase 62): Creature Scale** (`pf2eCreatureScale`, PF2e Core
Rules → Tools, GM only, on by default; `scripts/systems/pf2e/creature-scale.js`,
tables `creature-scale-tables.js` copied unchanged from pF2e See Simple Scale
Statistics with its MIT notice, credited in the README; `test60.js`):
- On `renderActorSheetPF2e` for an NPC (not the simple sheet), for the GM:
  AC, HP, Perception, saves, attribute modifiers (inputs: a coloured glow),
  skills, weaknesses and resistances, each Strike's first attack button and
  damage button, each spellcasting entry's attack and DC (coloured text), by
  the original's selectors. Terrible red, Low orange, Moderate yellow, High
  green, Extreme blue (the original's colours).
- As the original: ties go to the middle; physical / all-damage IWR count
  double; persistent ×1.5, splash ×2; levels clamp to −1…24; Elite / Weak
  sheets are left alone (the switch says why). Average damage is worked out
  by a small arithmetic parser (dice → their average), not `eval`; anything
  else in a formula skips that Strike.
- Hover: "+17 Perception is Extreme." and the table rows for the level
  below, the level and above (HP and Strike damage as the book's ranges).
- A "Scale" switch with a colour legend before the Elite button turns it on
  and off for this GM (client setting `show`), re-drawing open NPC sheets.
- Not included (Q274): the ⚠️ creature-building warnings, the PF2e HUD
  integration, borders for colour-blindness.
- Switch off pF2e See Simple Scale Statistics.
- (verify) in PF2e 8.7: the NPC sheet still fires `renderActorSheetPF2e` with
  the original's selectors; `data-tooltip-html` on inputs and buttons.

---

## 19. Token Reactions (owner, 2026-11-18)

Owner: instead of (only) animations flying from token to token, the hit token
*reacts*, as in Hearthstone / MTG Arena: a lightning bolt hits the card and it
jumps, particles fly, the ground cracks and fades. Not for every attack.
"A simple 3D token" may be needed. The owner has JB2A (Patreon, a few GB);
Sequencer and Automated Animations are on in the PF2e world.

Idea: only the drawing reacts (as Token Scatter / Flying Tokens): the token's
art is lifted like a card (bigger, a shadow under it), tilted in fake 3D (the
art drawn on a subdivided mesh so it can lean in perspective), shaken and
knocked back away from the attacker, then settles. Under it, a ground decal
(cracks, scorch, frost) that fades; around it, particles and a flash in the
damage type's colours. The token document never moves.

| # | Question | Recommendation |
|---|---|---|
| Q276 | When: critical hits, kills (to 0 HP), and big hits (≥ ¼ of max HP); each a world option. | Yes |
| Q277 | Who sees it: everyone who can see the target (never hidden tokens); per player on/off and "less motion". | Yes |
| Q278 | Looks by damage type (PF2e types, 4e keywords): bludgeoning cracks + dust, slashing streak, piercing burst, fire embers + scorch, cold shards + frost, electricity bolt from above + jitter, acid splash, sonic ring, force/mental/spirit/vitality/void glows; strength scales with the hit. | Yes |
| Q279 | JB2A: our own drawn effects always work; if JB2A is installed, a matching JB2A impact clip is played on top (files read directly, no Sequencer needed). | Yes |
| Q280 | Systems: PF2e first (type and crit from the damage message), then 4e; elsewhere, HP drops only. | Yes |
| Q281 | First a mockup: a page with a token and a button per damage type, to tune the feel before building it into Foundry. | Yes |

Q276–Q281: owner, "All yes, start the mockup". Mockup:
`docs/mockups/token-reactions.html` (PIXI 7, also published as a private
artifact): two draggable tokens on a stone floor; a button per damage type;
Critical (hit-stop, camera shake, bigger), Drops it to 0 HP (the card falls
flat in perspective, cracks, greys and fades, then returns), share of max HP
(strength), damage number (optional), Less motion (flash + decal only). The
card is the token art on a 12 × 12 plane mesh tilted with a perspective
projection, on springs (knockback away from the attacker, lift with a
growing shadow, lean, spin, shake); the attacker lunges for weapon types.
Waiting for the owner's tuning notes.
Mockup v2 (owner: "the movement is too similar ... the cards go up, fly to the
sides, move around, like it took a real impact and moved almost like a coin"):
the springs are replaced by a small rigid-body simulation: a push along the
floor with friction, a hop with gravity, a tumble about the axis across the
push while airborne, a spin, bounces on landing (with a little dust), then a
coin-like wobble whose tilt circles faster as it dies down, and a glide back
to the square. Each damage type has its own throw (bludgeoning high hop,
slashing sideways spin-out, piercing flat and fast, electricity straight up,
force far, void pulled toward the attacker, mental twist ...), every throw is
randomised, and a critical hit adds one or two whole flips (the card's back
shows dark while it is upside down).

Owner (2026-11-18): chose the second mockup, `docs/mockups/token-reactions-fable.html`
("coin on the table"), as the look and feel. `token-reactions.html` is the
rejected one.

**Built v0.73.0 (phase 63): Token Reactions** (`tokenReactions`, Tokens page,
every system, on by default; `scripts/features/token-reactions/`
(`token-reactions.js` feature, detection, who sees it; `engine.js` layers,
particles, marks, the coin mesh, the motion model; `reactions.js` the twelve
looks, ported from the mockup with its numbers; `textures.js`; `jb2a.js`),
adapters `scripts/systems/pf2e/token-reactions.js` and
`scripts/systems/dnd4e/token-reactions.mjs`; `test61.js`):
- **When** (world options, Q276): critical hits, hits that drop it to 0 HP,
  hits for ≥ a share of max HP (default 25%).
- **Detection**, on the active GM's client only: an actor's HP (+ temporary HP)
  went down, compared with the last value seen (as the Damage Log does, so it
  works whoever applied it, also unlinked tokens; healing and a falling max HP
  are no hit). The type, the critical and the attacker come from the system's
  last damage roll: adapters turn a chat message into { type, crit, attacker,
  scene, targets, actors } (PF2e: `flags.pf2e.context.type "damage-roll"`,
  `outcome "criticalSuccess"`, the instance that deals the most, the speaker's
  token, the context / Target Helper targets; healing rolls ignored. 4e:
  `roll.options.hitTypeDamage`, `hitType "crit"`, the biggest typed term, our
  damage cards' stored targets). A drop takes the newest roll of the last
  3 minutes, not yet used for that creature, that was aimed at it or at nobody
  (areas); failing that a roll of the last minute nobody took yet (aimed at A,
  applied to B). No roll (any other system, HP typed in by hand): the default
  look, no critical, no attacker.
- **Sent**: `{ scene, token, type, crit, kill, share, amount, attacker }` by
  `broadcast`; nothing is sent for a token hidden from players (the GM's own
  client still plays it). Decision: the damage amount travels with it (as the
  Damage Log's entries do) and each client shows the number only where its
  user can see that token's HP bar (GM; owners; bars set to Always / Hover).
- **Who sees it** (Q277): a client plays it only when the token is on the
  viewed scene and `token.visible` (Foundry's own answer: hidden, out of sight,
  fog) and not hidden for a non-GM; the attacker lunges only if that user sees
  it too. Per player: Show them to me, Less motion (a flash and the ground
  mark only; also with the browser's `prefers-reduced-motion`), Damage number,
  Screen shake, Strength (0.5–1.5), JB2A impact on top.
- **Drawing**: the simulation runs in the mockup's units (a square = 90) and
  the layers are scaled by grid size / 90, so the mockup's tuning carries
  over. A reacting token gets a "coin": its own texture on an 8 × 8 mesh
  (tilt, flips, squash, bend, ripple, jelly, in fake perspective) at the
  size, rotation, mirroring, tint and opacity of its mesh. While it exists
  the token's mesh is `renderable = false` (bars, effects, nameplate and
  elevation text too, unless Less motion), re-applied every frame and on
  `refreshToken`; what was changed is put back exactly when the coin ends.
  The document, the token and its mesh never move; the art returns to the
  mesh's current position (so Token Scatter's offset and Flying Tokens' hover
  are respected; their state isn't touched; the Effects Halo's badges stay
  round the square). Differences from the mockup, because token art isn't a
  round disc: the rim, the flash, the back and the shadow use the art's own
  outline (a white copy of the texture rendered once per reaction); a token
  at 0 HP lands face down with a skull on its back, then fades back onto its
  square; no zoom "punch" on criticals (the stage's scale is Foundry's);
  the art rebounds off the scene's edge and off walls that block movement.
- **Layers**, in the primary group at the token's elevation and the tokens'
  sort layer: ground (marks, ground particles, shadows) at sort
  `HALO_SORT − 0.5` (over the Turn Markers, under the halo and every token),
  each coin at its mesh's sort, or above the other tokens (1e6 + y) while
  airborne, effects at 2e6; damage numbers on the interface group.
- One ticker callback, only while something animates; at most 600 particles;
  layers and outline textures destroyed when idle, effect textures when the
  feature is switched off. Canvas teardown, the feature (or Show them to me /
  Less motion) switched mid-animation, a token deleted or re-drawn: the
  reaction ends and everything is restored.
- Types → looks (Q278): the twelve of the mockup (bludgeoning, slashing,
  piercing, fire, cold, electricity, acid, sonic, force, mental, void,
  vitality); bleed → slashing (red), poison → acid, spirit / holy / radiant /
  positive → vitality, unholy / necrotic / negative → void, lightning →
  electricity, thunder → sonic, psychic → mental, precision → piercing;
  untyped, 4e "physical" and anything unknown → bludgeoning (the default).
- **JB2A** (Q279): with `jb2a_patreon` or `JB2A_DnD5e` active (and the
  player's option on, not Less motion), a .webm from its `Library/` is played
  over the token through a plain video texture (no Sequencer); a file that
  fails to load is remembered and skipped, the next candidate of that look is
  tried on the next hit.
- GM, in the settings window: a preview row (damage type; Preview / Critical /
  To 0 HP) that plays a reaction on the GM's targets (the selected token
  attacks) or on the selected tokens, for everyone, without damage.
- Not done: wall-aware flight is only a rebound (no sliding along walls); a
  critical from a failed save (PF2e basic saves) isn't recognised as critical;
  tokens with Foundry's dynamic ring lose the ring while they react (the coin
  shows the subject texture only).
- **(verify) in Foundry** (it couldn't be run here):
  - Plain `PIXI.Container`s with `elevation` / `sortLayer` / `sort` among
    `canvas.primary`'s children sort with the tokens (as Sequencer does), and
    render there (lighting applies to them like to tokens).
  - `token.mesh.renderable = false` hides the art and Foundry doesn't undo it
    visibly; `token.bars` / `effects` / `nameplate` / `tooltip` likewise.
  - `PIXI.SimpleMesh` and `PIXI.ColorMatrixFilter` exist in Foundry's PIXI;
    `mesh.texture` / `width` / `height` / `rotation` / `tint` / `alpha` /
    `anchor` / `sort` / `sortLayer` / `elevation` read as expected on a
    `PrimarySpriteMesh`.
  - Shaking `canvas.stage.position` (put back exactly) doesn't fight panning.
  - `CONFIG.Canvas.polygonBackends.move.testCollision(a, b, { type: "move",
    mode: "any" })` for the wall rebound (switched off by itself if it throws).
  - Unlinked tokens: `updateActor` / `updateToken` / `updateActorDelta` reach
    the HP check in V14 (the same hooks the Damage Log uses).
  - PF2e 8.7: `DamageRoll#instances[].type` / `.total`, `DamageRoll#kinds`,
    `context.outcome`, `context.target`, `message.speaker.token` on damage
    rolls (also persistent damage and spells).
  - dnd4e 0.9.3: `roll.options.hitType === "crit"`, typed terms' `flavor`.
  - JB2A file paths (all guessed, in `jb2a.js` `CLIPS`, under
    `modules/<jb2a>/Library/`): `Generic/Impact/GroundCrackImpact_01_Regular_Orange_600x600.webm`,
    `Generic/Impact/Impact_NN_Regular_<Colour>_400x400.webm` for NN = 01–08,
    10–12 (Blue as the free module's fallback; Orange, Red, Yellow, Green,
    PinkPurple, Dark_Purple on Patreon),
    `Generic/Impact/FrostImpact_01_Regular_White_600x600.webm`,
    `Generic/Lightning/StaticElectricity_03_Regular_Blue_400x400.webm`.

## 20. Signature Spells (owner, 2026-11-18)

Owner, after Token Reactions ("works pretty much exactly like I wanted"): "Now
we add effects to 'signature' spells, and I would like to merge with Dice So
Nice. One example first, then we go from there: Chain Lightning — the damage
dice have some lightning darting around while rolling; then when the result is
clear, lightning darts around all the dice; then from the last die, it hits
the first target, then the second target, etc., playing the lightning effect
on each token."

**Built v0.74.0 (phase 64): Signature Spells** (`signatureSpells`, Tokens
page, after Token Reactions, on by default; `scripts/features/signature-spells/`;
PF2e reader `scripts/systems/pf2e/signature-spells.js`; test `test62.js`).

- **A spell = one small file** in `signature-spells/spells/`, imported from
  `spells/index.js`, calling `defineSignature({ id, match, look, preview,
  rolling, result, toTargets })` (doc comment in `registry.js`), plus its
  switch's texts under `LUCD20.Feature.signatureSpells.Setting.<id>`:
  - `match`: per system, the item's slug and which roll starts it
    (`{ pf2e: { slug: "chain-lightning", roll: "damage" } }`), or a function.
  - `rolling(fx, dice, dt)`: every frame while the 3D dice roll.
  - `result(fx, dice)`: the dice have landed.
  - `toTargets(fx, ctx)`: from the dice to the tokens; `chain(fx, ctx, { look })`
    in `effects.js` is the ready-made "jump from target to target".
  - `fx` (in `effects.js`): `screenBolt` / `screenGlow` (on the screen, over the
    dice), `worldBolt` / `worldGlow` (on the scene), `strike(from, token)` (a
    bolt that arrives, then the token plays a Token Reactions look), `wait`,
    `less`, `memo`.
- **Systems**: a reader per system (`registerSignatureReader`) says what a chat
  message is: `{ slug, name, roll, caster, scene, targets, ordered }`. PF2e: a
  damage roll (`flags.pf2e.context.type === "damage-roll"`) of an item with
  that slug (`message.item.slug`, else the roll option `item:slug:<slug>`);
  targets = Target Helper's rows in their order, else the roll's own target,
  else the tokens the message's author has targeted (then ordered nearest-next
  from the caster). D&D 4e: no reader yet (no spell asked for).
- **Everything is local**: each client reads the same chat message and plays
  for its own user; nothing is sent (only the GM's preview is).
- **Dice So Nice** (v6.4.5 read from its source; nothing of it is changed,
  wrapped or delayed; `dsn.js`):
  - Hooks: `diceSoNiceMessageProcessed(id, { willTrigger3DRoll })`,
    `diceSoNiceRollStart(id, context)`, `diceSoNiceRollComplete(id)`. A message
    gets the dice part when, after every `createChatMessage` handler has run,
    DSN has started a roll for it (`diceSoNiceRollStart`) or marked it
    (`message._dice3danimating`), and has not said it won't animate it.
  - Dice on the screen: `game.dice3d.getScreenPosition(mesh)` (public) for
    each mesh in `game.dice3d.box.throwEngine.diceList` (the throw in play;
    `box.diceList` in older versions). Meshes not in the scene yet and
    persistent dice are left out. The dice seen while rolling are remembered,
    so the result plays on this throw's dice and not on older ones left on the
    table. Size on screen from the mesh's bounding sphere (else a guess).
  - Our drawing: a transparent full-window `<canvas id="lucd20-signature-overlay">`,
    `pointer-events: none`, z-index one above DSN's `#dice-box-canvas`; made
    with the first bolt on the dice, removed when the spell has ended.
  - No dice points (DSN's canvas hidden, fields renamed …): no dice part, the
    chain still plays.
- **Sequence** (Chain Lightning; times are the design, in ms):
  1. Rolling: every 45 ms a small arc leaps off a die (lives 130), 40% of the
     time also one from die to die (140). Nothing on the scene yet.
  2. Landed (`diceSoNiceRollComplete`): 700 — one bolt through all the dice in
     their order (the i-th link grows in 60·i), a glow on each, small arcs
     around each every 60.
  3. From the last die to the first target: a bolt on the screen overlay that
     grows in 120 and stays 260 more; when it arrives the token plays the
     electricity reaction, hit from the bolt's direction.
  4. 240 later the next bolt, on the scene, from that token to the next
     (120 to arrive): about 360 per target.
- **Who sees what**:
  - A roll this user may not see (`message.isContentVisible` / `visible`
    false: secret, blind, a whisper to others): nothing at all, also when DSN
    shows ghost dice.
  - Targets: only tokens this user sees on the canvas (Token Reactions'
    `canSee`: visible, not hidden unless GM), checked again as each bolt
    leaves. A hidden or unseen target is skipped without a pause; the chain
    jumps to the next.
  - The caster's token is the start only when this user sees it; else the
    first bolt comes from above the top of the view.
- **Without the dice** (decision): DSN not active, off for this user, not
  animating this roll (its own rules: hidden NPC rolls, "only my dice" …), or
  the dice never land (15 s): the reduced version — the chain alone, at once
  (or at the timeout), from the caster's token.
- **Token Reactions**: the reaction on each target is its engine
  (`playOn(token, { type, origin })`, new: a hit from a canvas point, nobody
  lunges), with this user's Token Reactions options (Less motion, strength,
  screen shake, JB2A). With Token Reactions off for the user: the bolts and a
  small burst of arcs on the token, nothing is thrown.
  - **No double reaction** (decision): the chain plays at the damage *roll*;
    the damage is applied later (saves first), which is when Token Reactions
    normally reacts. Each token the chain threw is claimed on that client
    (`claimReaction`, 3 minutes, used once): its next reaction of the same
    look is the quiet one (flash, ground mark, damage number — nothing thrown
    twice). A hit that drops it to 0 HP always plays in full. A preview claims
    nothing.
- **Less motion** (the Token Reactions option, or the system's reduced
  motion): nothing while the dice roll; on landing one still bolt through the
  dice for 320; a plain chain (no forks, no flicker), 160 between targets; the
  tokens only flash.
- **Options**: the feature (world, on); "Show them to me" (per player); one
  GM switch per spell (`chainLightning`). Switching any off ends what plays.
- **GM preview** (settings window): pick the spell, Preview — on the GM's
  targets (cast by the selected token) or on the selected tokens. The GM gets
  a throw of the spell's dice (`game.dice3d.showForRoll(roll, user, false)`,
  8d12) with the dice part; everyone else gets the chain alone
  (`signaturePreview` over the module socket; hidden tokens are never in it).
  Decision: the dice are not synchronised, because other clients couldn't tie
  an un-messaged throw to the effect.
- Not done: sound; a 4e reader; the dice part for other clients in the
  preview; when DSN queues two rolls one after the other, the rolling arcs may
  also play on the roll that is ahead in the queue.
- **(verify) in Foundry** (it couldn't be run here):
  - DSN 6.4.5: `game.dice3d.box.throwEngine.diceList` holds the meshes of the
    throw in play from spawn until the next throw; `mesh.parent.parent` is set
    once the die is in the scene; `getScreenPosition` gives viewport pixels
    that match what is seen; `mesh.geometry.boundingSphere` gives a sensible
    size (arcs start at the die's centre and reach 1.3–2.8 radii).
  - `diceSoNiceRollComplete` fires when the dice have *stopped* (before DSN's
    "time before hide"), so the 700 ms on the dice fit before they fade
    (default 2 s). With DSN's "show chat message immediately" the hook still
    comes at the end of the animation.
  - `message._dice3danimating` / `diceSoNiceRollStart` are set before a
    `setTimeout(0)` after `createChatMessage` (PF2e damage rolls go through
    DSN's normal chat hook).
  - The overlay's z-index (DSN's + 1) is above the dice in DSN's "over" and
    "auto" modes; in "under the interface" mode the bolts are above the
    sidebar while the dice are under it.
  - PF2e 8.7: `message.item` is the spell on its damage roll and
    `item.slug === "chain-lightning"` (remaster and legacy); `item:slug:…` in
    `flags.pf2e.context.options`; `message.speaker.token` is the caster.
  - PF2e Toolbelt: `flags["pf2e-toolbelt"].targetHelper.targets` is on the
    damage message when `createChatMessage` fires, as token uuids in the order
    targeted.
  - `message.author.targets` holds Token objects for another user's targets.
  - `canvas.interface` accepts a plain `PIXI.Graphics` (ADD blend) and draws
    it above tokens; `canvas.stage.worldTransform` ↔ viewport pixels (with
    the board's `getBoundingClientRect`) matches DSN's viewport pixels.
  - A token's reaction reads right when it starts as the bolt arrives while
    the dice are still on screen.

**v0.74.2 (owner):** "The dice going up is way too laggy and didn't look good,
revert back": v0.74.1 (dice jump and vanish) reverted; Chain Lightning is as in
v0.74.0. "When the token is just Subject Texture, it doesn't have a token
border": a dynamic-ring token's texture is only the subject (the ring is drawn
by the mesh's shader), so the coin now takes a snapshot of the token's mesh as
Foundry draws it (unrotated, unmirrored, then the coin's own rotation and
mirroring apply as before) and frees it with the coin; any trouble falls back
to the plain texture. (verify) the ring shader renders through
`renderer.render(mesh, { renderTexture, transform })`.

## 21. Swashbuckler finisher — a signature animation (owner, 2026-11-18)

Owner, after choosing from the mockup (`docs/mockups/swashbuckler-finisher.html`,
the reference for the look, the timing and every part): every part on — **E**
dice flourish, **A** cut-in strip, **D** signature mark with the **S** sigil,
**B** impact frame, **C** screen slash, **F** confetti with the **twirling
hat**; the per-finisher accents as in the mockup. "Damage is rolled, finisher
animation plays": it starts **only** on the damage roll of a Strike made with a
finisher — not on attack rolls, not on gaining panache. Signature animations
are rare and must be flashy.

**Built v0.75.0 (phase 65)**: the second signature of Signature Spells (§20),
`finisher`; `scripts/features/signature-spells/spells/finisher.js` (what starts
it, the options, the screen parts E and A) and `spells/finisher-canvas.js` (the
lunge, D, B, C, F and the throw, on Token Reactions' engine, §19); fonts in
`assets/fonts/`; test `test63.js`.

- **Detection** (the main session's reader, `systems/pf2e/signature-spells.js`,
  contract unchanged): any PF2e damage roll is read as `{ slug, name, options,
  outcome, finisher, roll: "damage", caster, scene, targets, ordered }`;
  `finisher` is `null` unless the roll options include `finisher`, else
  `{ slug }` (`unbalancing`, `confident` … or `null`). The signature matches
  with a function, `match: { pf2e: info => !!info.finisher && info.roll ===
  "damage" }` (and never a spell's damage roll: `item:type:spell` among the
  options).
  - `signatureFor` now looks for a slug match first, then for function matches:
    a spell with its own signature (Chain Lightning) is never taken by the
    finisher, whatever the order of the files.
  - The look: `confident`, `unbalancing`, `bleeding`, `dual`, `lethal`,
    `impaling` (a `-finisher` suffix is dropped). Anything else, or no slug:
    Confident's look and the strip says only "FINISHER!".
  - A critical (`outcome === "criticalSuccess"`): bigger everything, as the
    mockup's Critical option (a "CRITICAL" tag on the strip, a longer freeze,
    the frame starts inverted, the target flips).
- **The parts**, mockup → module:
  - **E dice flourish**, on Dice So Nice's own dice (`rolling` / `result`, as
    Chain Lightning): while they roll, a gold glow and a whirl that spins up
    around each die, throwing off sparks; when they have landed, a ring and
    sparks off each die, a blade glint across them (through the two dice
    furthest apart, left to right; each die flashes as it is cut), then the
    total pops above them with turning rays ("CRITICAL" under it on a
    critical). The total is the message's roll total. No Dice So Nice (or it
    doesn't animate the roll): no E, the strip comes at once.
  - **A cut-in strip**, on the screen overlay (2D canvas): the slanted band in
    the finisher's colour with rushing stripes, dots, streaks, gold edges; the
    portrait; the finisher's name, "FINISHER!" and the name line; a white edge
    wipes it in and out; the window dims under it, flashes and shakes as it
    lands. Sizes are the mockup's at 1280×720, scaled to the window.
  - **D signature mark**, on the canvas (a container of ours on the interface
    group): three blade-shaped strokes (S, X or star), each with sparks off its
    end; the target's art stands in, pinned and trembling; the mark shatters
    into shards as the target flies and stays scorched on the floor for 6 s.
  - **B impact frame**, on the canvas, above everything else on it: a white
    sheet over the view, black speed lines from the target (redrawn every
    0.05 s), one long blade line, and the tokens involved as stark two-tone
    cut-outs with a black outline; the sigil in white; a small zoom punch.
    Because the sheet covers the scene, nothing under it is hidden or changed
    and there is nothing to put back.
  - **C screen slash**: the stage is rendered into a render texture every frame
    for the freeze; two masked halves of it slide apart along the cut over a
    dark gap with a gold line, a glint runs along it, and they rejoin with a
    flash. Meanwhile the stage's other children are not rendered.
  - **F confetti**: the hat goes up from the swashbuckler, twirls and comes
    back (or 46 rose petals / 26 playing cards from the target).
  - **The throw**: Token Reactions' coin. Confident, Bleeding, Dual, Lethal:
    the slashing throw; Impaling: the piercing one and a thrust line out the
    far side; Unbalancing: a hop, then the art teeters on its rim; Bleeding:
    drips and a red trail for 2.6 s; Lethal: a crater, red rays, a red flash.
    Gold bursts on every hit.
  - **Dual**: the hits on `ctx.targets` in order, the first two: a quick first
    hit (0.05 s pause, thrown), the attacker's art spins on, the big hit (B, C,
    F) on the second. Any other finisher: the first target only.
- **Timing** (the mockup's, in seconds): dice land → 0.47 → strip (0.82 long;
  0.9 on a critical) → 0.7 (0.78) → lunge: wind-up 0.09, dash 0.1 → three
  strokes of 0.075 (0.062 for Dual) → the hit: frozen 0.15 with B, 0.2 with C,
  +0.07 on a critical, 0.05 with neither → the throw; the attacker goes home
  in 0.32; the hat takes 1.15.
- **What changed for Foundry** (decisions):
  - The dice are Dice So Nice's (the mockup drew its own); their number,
    kind and place are whatever was rolled.
  - No damage number: the damage is applied later, which is when Token
    Reactions shows it. Each thrown target is claimed (`claimReaction(id,
    null)`: any damage type, since the weapon decides it), so that later
    reaction is the quiet one (flash, mark, number), no second lunge or throw.
    A hit to 0 HP still plays in full. A preview claims nothing.
  - The ink cut-outs: there is no painted canvas to threshold. Each token's
    art (its coin's texture, a snapshot for a dynamic-ring token, else the
    mesh's texture) is rendered once, at most 256 px, through a small
    threshold filter (a fragment shader: luminance ≥ threshold → white, else
    black, alpha kept; a pushed colour matrix where a custom filter can't be
    made). The threshold is the art's own average brightness (read from a
    16×16 copy), so dark and light art both read. The textures are freed with
    the frame.
  - The screen slash only with WebGL 2; any error while preparing it or while
    it plays ends it and the hit goes on without. The stage's children get
    their own `renderable` back exactly, on every path (end, error, stop).
    The halves are re-placed at `prerender`, so a screen shake after our frame
    doesn't show an edge.
  - The freeze: `freezeFor(seconds)` in Token Reactions' engine holds its
    whole simulation still (coins, particles, marks) and lets go by itself.
  - The fonts are the mockup's (Anton, Kaushan Script; SIL OFL, licences
    beside them in `assets/fonts/`), loaded with `FontFace` when a finisher
    first plays; until then, and if they fail, Impact / a script fallback.
  - Engine additions for it: `useLayersAt(elevation)` (particles and marks
    without a coin), `freezeFor`, a particle's `flut` (petals and cards turn
    edge-on), `walls`, `snapshot`, `MARK` and `context` exported;
    `reactionOptions()` also gives `shake` and `intensity`.
  - Signature toolkit additions (`effects.js`, doc comment there):
    `fx.screenPaint` (painters on the overlay), `fx.flash`, `fx.shake`,
    `fx.tween`, `fx.later`, `fx.cleanup`, `fx.worldLayer`, `fx.get`, `fx.info`,
    `fx.total`, `fx.note`; a signature may declare `settings`, `solo`,
    `start`, `previewOptions`, `previewInfo`, `dispose` (`registry.js`).
- **Who sees what** (nothing is sent; every client reads the same message):
  - A roll this user may not see: nothing at all (as §20).
  - The strip and the impact frame only if this user sees the attacker's token
    or owns it (they name and show the attacker). Not seen: no strip, no B,
    nobody lunges, no hat, and the blow comes from a random direction, so the
    attacker's place is not given away; D, C and the throw still play on a
    target they see.
  - The name line: the actor's name for the GM and the actor's owners; for
    everyone else the token's name, and **none** when players can't see that
    name (`token.document.playersCanSeeName === false`).
  - The portrait: the actor's image for the GM and the actor's owners; for
    everyone else the token's art (what they see on the canvas anyway). An
    image that is a video or fails to load is skipped (then the token's art,
    then no portrait).
  - Targets this user doesn't see are skipped; with none left, only the strip
    plays. The frame inks only tokens this user sees.
- **Less motion** (Token Reactions' per-player option, or the system's
  reduced motion; exactly as the mockup): no B, C, F; the dice only glow and
  the total fades in and out; a short still strip (0.54 s, fades); nobody
  lunges; the sigil is drawn without sparks (0.1 s a stroke) and fades; the
  target flashes instead of being thrown; no flash of the window, no shake.
- **Token Reactions off for this user**: no art is moved (no lunge, no
  throw, no claim); the strip, the mark with its sparks, B, C and the confetti
  still play.
- **Options** (GM, world, under the feature; all default to the owner's
  choice): the finisher's switch `finisher`; `finisherDice` (E),
  `finisherStrip` (A), `finisherMark` (D) with `finisherSigil` (S / X / Star),
  `finisherFrame` (B), `finisherSlash` (C), `finisherConfetti` (F) with
  `finisherConfettiKind` (Twirling hat / Rose petals / Playing cards).
- **Cleanup**: the overlays take no pointer events. A run registers what it
  made (`fx.cleanup`); the feature switched off, a part's switch turned off,
  the canvas torn down or another finisher starting (`solo`) ends it at once:
  overlay and containers removed, the stage rendered again, the freeze let
  go, the tokens' own drawings back. Switching the feature off (and a canvas
  teardown) also ends what the Token Reactions engine is drawing.
- **GM preview** (settings window): pick "Swashbuckler finisher", a finisher
  (or "Any other finisher") and Hit / Critical hit; it plays on the selected
  token → the targets, with a throw of `2d8+1d6` when Dice So Nice is active
  (only for the GM, as §20); the others get it without dice.
- Not done: sound; the mockup's own token art and floor (Foundry's are used);
  a number on the hit; the dice part for the other clients in a preview.
- **(verify) in Foundry** (it couldn't be run here):
  - PF2e 8.7: a finisher's damage roll carries the roll option `finisher`, and
    names the finisher as `finisher:<slug>` or `item:slug:<slug>-finisher`
    (the reader's note); if it names none, every finisher gets the general
    look. `context.outcome` is `criticalSuccess` on the damage roll of a
    critical hit. A Strike's damage message has its target
    (`context.target.token`), and for Dual both targets (Target Helper's rows,
    else only the first is animated).
  - `token.document.playersCanSeeName` (PF2e) is false for an NPC whose name
    is hidden from players; `actor.isOwner` / `token.isOwner` for a player's
    own character.
  - The overlay (z-index one above Dice So Nice's canvas) puts the strip above
    the sidebar and the windows, which is meant; the dim under it covers the
    whole window.
  - The fonts load from `modules/lucd20-automations/assets/fonts/` (also with
    a route prefix) and the strip's text reads well; Impact until they are in.
  - `canvas.interface` draws our containers above tokens, lighting and fog
    (the sigil glows in the dark; the impact frame covers the whole view also
    when zoomed or panned); the frame's `zIndex` puts it above everything else
    there.
  - The ink cut-outs look right on real token art (the threshold from the
    average brightness; `renderer.extract.pixels` of a 16×16 render texture),
    also for dynamic-ring tokens and mirrored or rotated tokens.
  - The screen slash: `renderer.render(canvas.stage, { renderTexture })` from
    outside Foundry's own render gives the scene as seen (lighting, fog,
    weather), does no harm to the frame that follows, and is fast enough on
    the owner's machines (two renders of the scene per frame for 0.2 s);
    `renderer.context.webGLVersion === 2`; setting `renderable = false` on
    `canvas.stage`'s children for those frames has no side effect; the
    `prerender` event is emitted.
  - The lunge and the throw read right at real map scale; the hat's size; the
    Unbalancing teeter stays inside walls.
  - The dice flourish on real 3D dice: the whirl and the glint sit on the dice
    (`getScreenPosition`), and the 0.47 s on the dice fits before Dice So Nice
    hides them.
  - After the finisher, applying the damage gives only the quiet Token
    Reaction on the target (and the full one if it drops to 0 HP).

---

## 22. Bug fixes and new requests (owner, 2026-11-19)

The owner's list, checked against the code, then answered (Q282–Q296). No code
yet; build in the order of §22.2. PF2e rules get their rows in
`docs/pf2e-rules.md` (rules 21–24).

### 22.1 Decisions

| # | Item | What was found / decided |
|---|---|---|
| Q282 | Turn marker doesn't fit a scale-2 token | Size is `grid × max(w,h) × (1 + scale) × artScale` (`turn-markers.js:223`). Owner's screenshots: dynamic-ring tokens at Scale 2 (ring subject correction 2) and at 1.2 are both drawn about one square across, but the marker follows the 2 and is ~2.4 squares. Fix: with the dynamic ring enabled, the art scale is ignored (the marker fits the ring = the footprint); without a ring, footprint × art scale, the margin added on top instead of multiplied. (verify) in Foundry that the ring's drawn size is the footprint for any Scale; if not, measure the ring mesh instead. |
| Q283 | "Didn't trigger on Large PCs" | Owner: **Reactive Strike of a PC under Enlarge**. The footprint maths handles 2×2 tokens; suspect the reach: `reachOf` (`reactive-strike.js:61`) may not see Enlarge's +5 ft (the CreatureSize rule element). Fix: reach = the largest of `getReach({action:"attack"})`, `attributes.reach.base` and the melee strikes' reach; a debug log of the reach used; harness test with an enlarged 2×2 PC with 10 ft reach. (verify) what PF2e 8.7 reports for an enlarged PC. |
| — | Right-click drag shows "Describe" | `describe.js:188` only checks that *some* text is selected; an old selection stays, so a right-drag on the map opens the menu. Fix: only when the click is on the selection (its range rects contain the point), never on the canvas board, never after the pointer moved (a drag); the chat-menu entry the same. |
| Q284 | Everyone sees the pick ("All actions show to all"), GM takes over | One core layer for `pickSquare` / `pickSeveral` (and 4e's `movement/picker.mjs`, **pushes, pulls and Shift included**): the chooser's highlights, hover arrow and choice are broadcast; other clients draw **only the indicator** (no bar, no warning, nothing else), read-only; squares / tokens a player can't see are never sent to them. Only the chooser and the GM can act; the GM gets **Take over** (the chooser's picker closes, the GM's opens with the same state). Users: Shove, Demoralizing Charge (and its Drilled Reactions pick), Punishing Shove, 4e forced movement and Shift. |
| Q285 | Shove can't go through creatures | `rules.js:302` tests walls along the push but creatures only on the last square. Fix: every square of the push (the target's whole footprint at each 5 ft step) must be free; **any** creature blocks (allies, the shover). |
| Q286 | Frightened chat | Keep the message; "just write it in a single line" (the note wraps today): one line, smaller text / ellipsis like the compact cards. |
| Q287 | Describe → chat | Right-click → Describe **also posts the text to chat** (public, as narration, speaker the narrator). `/describe` unchanged (no chat message) unless the owner says otherwise. |
| Q288 | Sustain: second cast of a spell already sustained | Keep the new effect, and post one line "Duplicate effect? Yes \| No" (caster's players + GM, privacy as the other sustain lines). Yes deletes the new effect; No keeps both. |
| Q289 | Sustain re-posts the spell | Only **Earth's Bile** for now: on Sustain (card button or the Sustain action), its spell card is posted again at the cast rank, without `casting` flags (so no new effect, no Q288 line). A built-in list in `sustain.js`. |
| Q290 | New automations | Combat Assessment (Commander/Fighter feat 1) and Guardian's Deflection (Swashbuckler feat 4); **not** Slip and Sizzle. Specs in the ledger (rules 21, 22). |
| Q291 | Battle Medicine | A **Token HUD button** (under Riding's), hover shows: on the target, who already used Battle Medicine on it and how long until each can again; on a healer with Battle Medicine, whom they used it on (and time left); both if both. **No PF2e effect** is added; tracked in our flags from the Battle Medicine roll messages, by world time (1 day). Ledger rule 23. |
| Q292 | Flanking overlay | When your token is selected and you have a creature targeted that you flank: a "broken shield" icon on the target and a line from you to the flanking ally. While dragging your token, the same is drawn for where it would end (so you see where you will flank). Only tokens this user sees. Ledger rule 24. |
| Q293 | Damage per turn | A new tab in **Dice Stats**: per encounter, per creature, damage dealt and taken per turn / round. |
| Q294 | Dice per creature in combat | Both: a "This encounter" view per creature in Dice Stats, and a summary card when the encounter ends. Hidden NPC names and GM / blind rolls stay GM-only (as Dice Stats now). |
| Q295 | Sell | Item right-click → **Sell (½ price)**; anyone, no GM approval. The coins go to the seller, the item is removed. One chat line: "Item (compendium link): Sold, price". |
| Q296 | Hero start area | Creating an encounter asks the GM "Click on the map to create the start area \| Cancel". Click or click-and-drag marks squares; the drag is **wall-aware** (only squares reachable from where the drag started without crossing a wall). On the first area, **all PC tokens are teleported into it**, one per free square; with no room left they stack. The GM can keep adding squares. Starting the encounter deletes the area. |

Still to settle while building (proposals):
- Q284: which clients see the indicator: everyone who sees the tokens involved.
- Q295: a stack sells one item, or asks how many (proposal: a number field
  when quantity > 1); "price" is the item's price ÷ 2 (treasure too, as
  asked); PF2e only at first (4e: the same, from its price field).
- Q296: PCs = tokens in the scene whose actor is a player character with a
  player owner; the area is visible to everyone (players can see where they
  start), drawn as our own overlay, not a Region; Cancel / Escape stops
  adding squares; also for 4e (generic feature).

### 22.2 Build order

**Step 1 built v0.75.1** (harness tests 5, 19, 27, 37, 41, 48 updated):
- Describe: the menu only on a right click *on* the selected text (not on
  `#board` / a canvas, not after a right-drag of more than 4 px); Describe
  from the menu (ours or Foundry's chat menu) also posts the text to chat as
  a narration line (speaker "Narrator", public), option `postToChat`
  (default on).
- Shove: every square of the push is checked for creatures; for 10 ft, one of
  the half-way squares (the half of the offset rounded either way) must be
  free and no wall on either leg.
- Reactive Strike: reach = max(`getReach({ action: "attack" })`, base reach).
  PF2e's source: Enlarge sets the base reach (CreatureSize rule element,
  `reach.override` 10 / 15) and `getReach` returns it, and the 2×2 footprint
  maths was already right (new harness checks), so the cause is still
  unknown. `CONFIG.debug.lucd20Rules = true` now logs, for each move, every
  creature with Reactive Strike: footprint, reach, `getReach`, base reach,
  enemy, down, in combat, reaction left, square left. **Owner**: run that
  with the Enlarged PC and send the console line.
- Sustain: the duplicate line ("X: duplicate effect?" Yes / No; card kind
  `dup`).
- Pathfinding: hold **Ctrl** (or Cmd) instead of Q to keep away from
  enemies; the hint says Ctrl. (verify) Ctrl held during a V14 token drag
  does nothing else.
- Rule notes (Frightened, sustain endings, Reactive Strike disruption,
  Demoralizing Charge result, reactions): no message header, one line
  (ellipsis if the chat is too narrow); Frightened's text shortened
  ("Amiri: Frightened 2 → 1", "Amiri: no longer Frightened").
- Turn marker: size = footprint × (art + margin); art = 1 for a token with
  a dynamic ring (`doc.ring.enabled`).

Harness: tests 4, 11 and 13 fail before and after this change (their mocks
no longer match the module); not touched.

1. **Fix release**: Describe right-click (and → chat, Q287), Shove through
   creatures (Q285), Reactive Strike reach under Enlarge (Q283), Sustain
   duplicate line (Q288), the avoid-AoO key Q → **Ctrl** (`pathfinding.js`
   lines 70, 331, 343; (verify) Ctrl during a V14 token drag does nothing
   else), Frightened on one line (Q286), turn marker on ring tokens (Q282).
2. **Shared picks + GM Take over** (Q284): core, before anything else picks.
   **Built v0.76.0** (`core/shared-pick.js`, feature `sharedPicks` under
   Combat, default on; tests 64, 65):
   - The pickers (`pickSquare`, `pickSeveral`, 4e's movement picker) send
     what they draw as plain shapes (rects, the hover arrow, the path) with
     `User#query` to each other active user, throttled to 80 ms; only to the
     GMs when a token involved is hidden. The hint (it may name a creature)
     and the take over data go to the GMs only.
   - Watchers draw them (a little fainter) only on the same scene and while
     they see every token involved; players get nothing else. The GM gets a
     bar "Kyra: <hint> · Take over".
   - Take over: the chooser's picker closes (a notice "GM took over the
     choice"), the GM's opens with the same choices (shared with everyone,
     no second take over); the GM's choice goes back to the chooser's client
     (a square's index, the chosen values, or the 4e path) and the flow goes
     on there exactly as if clicked (Shove asks the GM to move, the 4e
     picker moves, Demoralizing Charge signals). Only the GM who took over
     can answer. The GM cancelling = the chooser cancels.
   - Users: Shove (shover + target), Demoralizing Charge and its Drilled
     Reactions pick (the commander), every 4e `pickMovement` (the moved
     token and the source): push, pull, slide, shift, free shifts, charge.
   - (verify) in Foundry: `User#query` to players (V13+ queries are not
     GM-only), and that the throttle is smooth enough over the network.
3. **Sustain re-post**: Earth's Bile (Q289). **Built v0.76.1**: the Sustain
   button and the Sustain action post the spell's card again
   (`spell.toMessage(null, { create: false, data: { castRank } })`, our flag
   `sustainRepost` so it isn't read as a new cast; GM-only when the caster's
   token is hidden); the end-of-turn "Yes" posts nothing. Matched by slug
   `earths-bile` or the name. (verify) the slug in PF2e 8.7.
4. **Combat Assessment**, **Guardian's Deflection** (Q290); Combat Assessment's
   1-day immunity shares the tracker of step 5. **Built v0.77.0**: rules 21,
   22 in the ledger; `systems/pf2e/immunity.js` is the shared tracker
   (flags on the target actor, world time); a Swashbuckler section under
   Classes.
**Parked (owner, 2026-11-19): steps 5–7 wait until after §23's drafting.**

5. **Battle Medicine HUD** (Q291), **Flanking overlay** (Q292). **Built v0.81.0** (rules 23, 24 in the ledger; test 69).
6. **Dice Stats**: damage per turn tab, dice per creature and the end card
   (Q293–Q294), one per-encounter record for both.
7. **Sell** (Q295; **built v0.82.0**, `systems/pf2e/sell.js`, test 70), **Hero start area** (Q296; **built v0.87.0**, `features/hero-start.js`, test 75).

**Hero Start Area as built (v0.87.0, `heroStart`, every system; owner, 2026-11-25:
"Start with Hero Start area", then Dice Stats, then test it all):**
- The GM who creates an encounter on the viewed scene gets the bar "Click on
  the map to create the start area" | Cancel. Click = a square; drag = the
  rectangle's squares reachable from the drag's first square without
  crossing a movement wall (8 neighbours); Shift + click / drag removes.
  Live preview (blue; red when removing).
- The first area teleports every player character's token (player-owned,
  type character / Player Character) into it, by name, reading order, each
  where its whole footprint is in the area and free (other tokens count);
  no room: stacked on the first square. Update options `animate: false,
  teleport: true` ((verify) in V14 that it's a teleport, no walk).
- Then the bar reads "Click or drag to add squares" | Done; Escape / Done
  stop; reopen from a chat button (flag icon) while an unstarted encounter
  is on the scene.
- Everyone sees the area (gold squares, outer outline, "Start" label) on our
  canvas overlay; stored on the combat (`flags.lucd20-automations.heroStart`
  = { scene, cells: ["col,row"] }). Starting the encounter unsets it;
  deleting the encounter removes it with the combat.
- Square grids only (gridless / hex: no bar).
- v0.87.1 (owner: "didn't do anything when I created the encounter"): a new
  encounter isn't linked to a scene since V12, and the code required a
  match. Now an unlinked encounter uses the viewed scene (the area keeps
  its scene id). Debug: `CONFIG.debug.lucd20Rules = true` logs the creation.

**Chat buttons → one "Automations" menu (v0.87.2; owner, 2026-11-25: "so many
buttons on the chat that the delete chat button is gone ... a button called
'Automations', you click and it shows all this module's options"):**
`core/chat-controls.js` keeps the same `addChatControl` API, but draws a
single button (magic wand) before Export; it opens a menu of every visible
tool (icon, name, a dot when on), and "LucD20 Automations settings" at the
bottom. Escape / a click outside close it; no tools visible → no button.
Test 76.

**v0.87.3 (owner: "The right-click pin message option isn't showing up"):**
V14's ContextMenuEntry is { label, icon, visible(target), onClick(event,
target) } (V13: name, condition(li), callback(li)). `core/context-entry.js`
`contextEntry({ label, icon, when, run, group })` gives both sets; Chat Pins
(Pin / Unpin) and Describe's chat entry use it. Hook still
`getChatMessageContextOptions` (+ `getChatLogEntryContext` for Pins)
((verify) in V14 that this is the hook; the API docs don't name it).
Test 4 updated for the Automations menu (passes again).

**v0.87.4 (owner's console check: a listener on `getChatMessageContextOptions`
printed nothing on right-click):** V14 calls no hook for the chat menu.
`registerChatEntries(build, active)` (core/context-entry.js), called at a
feature's `init`, extends `ChatLog.prototype._getEntryContextOptions` once
(the entries are read when the chat is first drawn, before features start),
and keeps the old hooks as a fallback (only features that are on; no
duplicates). Entries' `when` checks the feature is on. Chat Pins and
Describe use it. The deprecated `renderChatMessage` hook is no longer
listened to on V13+ (Chat Pins, Turn Announcer, Chat Log Trim): the owner's
console showed its deprecation warning. Harness: a stand-in V14 ChatLog
class; test 76 checks the entries.

**v0.87.5 (owner: "the chat isn't scrolling down when a new message is
sent"):** Chat Log Trim (0.86.0, on by default, per player) removes the
oldest rendered messages while Foundry adds the new one; Foundry's own
"at the bottom" scroll could then be skipped. Now each chat log's "at the
bottom" is noted when a message is created (pre/create hooks, before it's
added); after the draw and the trim it is scrolled to the bottom (next frame
and again after 250 ms, for pictures). Scrolled up to read: untouched.
Test 77 (fails without the fix). (verify) in Foundry; if it persists with
Chat Log Trim off, the cause is elsewhere.

**v0.87.6 (owner: still not scrolling; "clicking on the options in the
Automations menu does nothing"):**
- Menu: the page-wide DOM watcher re-applied the chat controls on every
  change, and each pass redrew the open menu (which itself changed the
  page): the item under the pointer was replaced between press and release,
  so the click was lost. The menu now redraws only when its items or their
  on/off state change (test 76 checks the items survive page changes).
- Chat scroll: instead of timed re-scrolls after the create hooks (too short
  for slow PF2e cards; no pre-create hook on other clients), each chat log is
  watched: "at the bottom" kept on scroll; a message added at the end while
  at the bottom scrolls it down, and again when its pictures load. Test 77:
  the card appears 600 ms later, a picture loads later; scrolled up stays.

**v0.87.7 (owner: "when I click to roll, the window goes down, but when it
actually shows (after Dice So Nice shows the results) the chat doesn't move
down"):** Dice So Nice adds the message hidden and shows it when the dice
stop: no new element, it just grows. Each new message's size is watched
(ResizeObserver, 60 s); growing while at the bottom scrolls down; also on
Dice So Nice's `diceSoNiceRollComplete` hook. Test 77 covers it.

**Default card style (v0.88.2; owner on docs/mockups/reaction-cards*.html:
"A is the best but still isn't great. Remember, condensed. But yes, show
the 'blocks x takes y'" → A3):** `systems/pf2e/card.js` (`pf2eCard`,
`compactCard`, `answered`) draws every reaction / prompt card (Shield Block,
Reactive Strike, Guardian's Deflection, Combat Assessment, Roaring Heart,
Commander): a coloured left edge by kind (reaction orange, action blue, free
green; from the glyph or `kind`), a title line (20 px picture, name, glyph
badge, who, `aside` on the right), the facts in one short line, a row of
small full-width buttons (the first filled = the main choice; with three,
it is a bit wider). Answered: one slim line with `result` on the right
("Blocked 5 · took 6", "Struck", "Deflected", "Rolled"). Shield Block shows
"N physical (source) · blocks X → takes Y" (secret damage: "blocks up to
X"), the shield's HP on the right. Same class names as before (tests and
PF2e's chat-card handling keep working); the styles are scoped under
`.chat-message .lucd20-pf2e-card`. Tests 41, 42, 66 updated.

---

## 23. Adventure conversion tools (owner, 2026-11-19, drafting)

The owner converts Paizo adventures (Starfinder 1e → 2e, Pathfinder 1e → 2e)
into Foundry by hand: copy each check from the book, have an AI shorten it and
write the inline codes, convert the DC from a table, then build the folders,
journals, pages, NPCs and token art one at a time, and log fixes found in play
in Discord. Goal: cut the manual steps. **Ideas only, nothing agreed yet.**
The owner will send: the 1e → 2e DC sheets, a world with finished
conversions, and the Discord fix log (sample in the chat of 2026-11-19).
The old GPT conversion instructions are examples of the output wanted, not
rules to copy.

### 23.1 Ideas

**A. Converter (paste → converted HTML).** A GM window: paste a passage,
pick the source (SF1e / PF1e) and the party level, get the `<ul><li><p>`
list with the codes, and a live preview with the buttons working.
- Done by code, no AI, the same every time: `DC N Skill` → `@Check[skill|dc:M]`
  through the owner's skill map and DC table (cap at the table's max);
  the special actions (climb, swim, force open, pick a lock, hack, seek,
  sense motive, gather information, recall knowledge, identify magic) by
  keywords; `N%` → flat check; `XdY type damage` → `@Damage`; `1d4+1 days` →
  `[[/gmr]]`; bonuses / penalties halved (rounded up) as sub-bullets;
  "by 5 or more" / "failed by X" → **Critical Success** / **Critical Failure**;
  break stats → the door presets.
- What code can't decide (Mysticism → arcana / occultism / religion, "search"
  vs plain Perception) is highlighted in the preview with a picker; the
  choice is remembered for the next passage.
- Shortening the prose is the one part that needs an AI. Options: (a) keep
  it outside, the window copies a ready prompt; (b) call the Claude API from
  the browser with the owner's own key (GM-only client setting), the
  converter's codes kept, the AI only shortens the sentences. Proposal: (a)
  first, (b) if the owner wants it.
- An **Audit** button: runs the converter over an existing page and lists
  DCs that don't match the table and leftovers (`DC 26 Computers]`, "intimidate",
  "gp" in a credits book), which covers many of the Discord fixes.

**B. Adventure skeleton.** Paste a chapter's outline (headings as they come
out of the PDF: `Part 1: …`, `A1. Room (Moderate 3)`, `Event 2: …`) or pick
the PDF's bookmarks; preview the tree, then one click creates: a folder per
book / chapter with its colour, a journal per part with an Introduction page
and one page per entry, in the book's order, names cleaned. Each page body
can run through the converter (A). Later: map notes on the scene for each
A1/B2 page.

**C. NPC help.** Paste a 1e stat block → a PF2e NPC draft: level, traits,
senses, languages, AC / HP / saves / skills / Strikes / DCs set from
Building Creatures (the tables of Creature Scale) at the right band, the
1e abilities as action items with the text converted by (A) and a
pick of action cost and traits. Plus a **Quick adjust** on a sheet ("nerf
Lorkin", "reduce HP", "reduce DCs"): shift a creature's HP / AC / attack /
damage / DCs one band down or up in one click.

**D. Token Art Studio** (replaces the Photoshop step). Drop many images at
once; for each: the owner's frame drawn on top, drag / scroll to place and
zoom, the mask applied (circle of the frame, the subject allowed past the
frame's top if wanted), Enter → next. Saved in the browser as WebP
`name-like-this-token.webp` (named from the actor) into a chosen folder via
Foundry's upload, and assigned to the actor's prototype token and its placed
tokens (the old macro's job). Optional automatic background removal (an
in-browser model) if the subject has to be cut out, not just masked.

**E. Fix Log** (replaces Discord). A GM key / button "Log fix": a one-line
box, the context filled in by itself (book, scene, the selected token /
actor, the open journal page, the item clicked, date). A list window:
filter by book / chapter, done tick, click jumps to the thing. In the
adventure template world, sheets, journal pages and scenes with an open fix
show a badge. Both worlds share the log through one JSON file in the user
data folder (same Foundry server), matched by UUID (an Adventure import keeps
ids) or by name. Import of the old Discord text (dates and "Book N"
headings parsed).

### 23.2 Questions for the owner (Q297–)

- Q297: SF2e in Foundry: the PF2e system with the SF2e modules, or the
  separate SF2e system? Which version?
- Q298: The DC sheets: by level (1e DC → 2e DC per level) or one table?
- Q299: The source text: copied from the PDF (and which reader), or can the
  tool read the PDF itself? Are the books' bookmarks usable for (B)?
- Q300: AI for shortening: copy a prompt (no key) or call Claude with your
  own key from Foundry?
- Q301: Tokens: what does the frame look like, is it the dynamic ring or a
  frame painted into the image, and does "cut the mask" mean a circle or
  cutting the subject out of its background? Send one source image and the
  finished token. WebP or WebM (animated)?
- Q302: Fix log: are the play world and the template world on the same
  Foundry server? Is the template world the source of the Adventure you
  import (so ids match)?
- Q303: Which of A–E first? → see §23.4 (files reviewed first).

Answers (2026-11-19): Q297 the separate **SF2e system 1.7.0** (with the
`sf2e-anachronism` compendiums; PF2e for Pathfinder). Q298 by level (§23.3).
Q299 read the **PDF directly**; A / B should also *find* every passage with
a roll (skill, save, attack, flat) and list it per heading for review. Q300
Foundry + Claude is fine if Foundry alone can't. Q301 **dynamic ring**, PSD
template sent. Q302 same server, worlds built with the Adventure importer
(ids match).

### 23.3 What the owner's files show (2026-11-19)

- **DC table** (`DC_Sheets.csv`): perfectly regular. 2e DC = level DC (GM
  Core: 1→15 … 20→40) + an offset that depends only on (1e DC − level):
  ≤−3→−10, −2→−9, −1→−8, 0→−7, 1→−6, 2→−5, 3/4→−4, 5/6→−3, 7/8→−2, 9/10→−1,
  11–13→0, 14/15→+1, 16/17→+2, 18/19→+3, 20/21→+4, 22→+5, 23→+6, 24→+7,
  25→+8, 26→+9, ≥27→+10 (cap). Rows also give the minimum proficiency
  (Untrained … Legendary) and difficulty band. A small function, no AI. The
  second table in the sheet (rows 67–97, "1=9, 2=10 …") is not understood
  yet (Q305).
- **Finished conversions** (`sf2e-adv`: 9 books, 296 pages, 265 actors;
  `2e-cov`: Rise of the Runelords ch. 1–2): one folder per book (one colour
  per AP), sub-folders per Part for Actors / Items / Scenes, one journal per
  Part, one page per heading (`A. Main Floor`, `Event 2: … (Severe 7)`), plus
  a Treasure journal (level pages). Page body: a `<ul>` of checks, then
  `<h2>` Hazard / Creatures (`<h3>@UUID[Actor…]` + During Combat / Morale) /
  Treasure (item links). Codes used: `@Check` (skills, saves, lores,
  `piloting`, `computers`), 21 `[[/act]]` actions (recall-knowledge 105,
  hack 50, identify-magic 37 …), `@Damage`, `[[/gmr]]`, `[[/r]]`.
- **An audit of the finished pages already finds Discord-type bugs**:
  `@Check[intimidate…]` ×7, `@Check[mysticism]`, `[engineering]`,
  `[computer]`, `@Check[computers|dc:26]]` (the "remove ]" log entry),
  ~20 (SF) + 9 (PF) unconverted "DC N Skill" left in text,
  `@Check[crafting] DC 28` (DC outside the code).
- **Token template** (`Dynamic_token.psd`): 1024×1024; portrait group masked
  by a circle Ø 682 px, centred (⅔ of the image, the dynamic ring's subject
  area); a green guide circle layer (Círculo); a 50 % inner shadow arc at the
  lower right (Sombra, drop shadow). Files: `Starfinder/Adventures/<ap-slug>/
  actors/<name>.webp` art, `<name>-token.webp` token = ring subject texture,
  scale 1.

### 23.4 Proposed architecture (owner to confirm, Q304)

One converter (plain ES module; runs in Foundry and in Node, so the numbers
are the same everywhere): DC table, skill maps (SF1e / PF1e), the action
rules, damage / duration / bonus / critical formatting, and the audit.

1. **Reading the PDF: a Claude Code session** (the owner's Claude plan, no
   API key). The owner uploads the book PDF; Claude keeps the heading tree
   (Part → area / event), finds every passage with a roll (skills, saves,
   attacks, flat %, damage, durations, break stats, stat blocks), writes the
   short mechanical sentence and picks skill / action / recall-knowledge
   statistic; **the converter script**, not the AI, turns 1e DCs into 2e at
   that heading's level. Output `book.json` (tree, entries, original quote,
   page number), sent to the owner as a file. **Never committed** (Paizo
   text; the repo is public).
   - All in Foundry instead: pdf.js for the text + the Claude API from the
     browser with the owner's key (GM-only setting; Haiku 5.5 $0.10 / $0.50
     per M tokens, a book well under $1; Sonnet 5.5 $2 / $10 for better
     wording). Possible later; API credits are billed apart from the plan,
     and Paizo's two-column layout is the hard part either way.
2. **Foundry: Conversion Review + Build** (GM window). Load `book.json`: the
   tree on the left, entries on the right with the book quote, the converted
   line (editable, live buttons), the DC maths (1e DC 20 @ L6 → 23, Expert)
   and flags on uncertain picks; tick to accept. **Build** creates the
   book / part folders with the colour, a journal per Part, a page per
   heading in the owner's layout (checks, Hazard, Creatures with During
   Combat / Morale, Treasure), or merges into an existing page. **Audit** on
   any journal (the §23.3 findings).
3. Then on the same rails: NPC drafts from the stat blocks found (C), Token
   Art Studio (D, the PSD's numbers), Fix Log (E).

### 23.5 Questions for the owner (Q304–)

- Q304: OK with the split (a Claude session reads the PDF and writes
  `book.json`; Foundry reviews and builds)? Or all in Foundry (API key and
  credits)?
- Q305: The second table in the sheet (rows 67–97, "1=9, 2=10 …"): what is
  it?
- Q306: Which level converts a heading's DCs: the level in its title
  ("(Moderate 8)"), else the Part's level from the book? Is the party level
  the same as the 1e book's level?
- Q307: Tokens: is the green guide circle hidden on export? Do subjects
  ever go past the circle (head over the ring) or always clipped? Shadow arc
  on every token? `name-token.webp` next to the art, art untouched?
- Q308: First test book: one not converted yet, or one already done so we
  compare with your version?

### 23.6 Owner's answers (Q304–Q308) and what was built (2026-11-19)

- Q304: **split OK**: Claude session first, then Foundry. Owner: turn the PDF
  into Markdown with a script first (agreed: repeatable, strips the
  personalised watermark, Claude then reads clean text with headings).
- Q305: the small "1=9, 2=10" table was a paste helper for the old AI
  prompt; not needed.
- Q306: always the same level (the party level = the book's level).
- Q307 tokens: the green guide circle is hidden on export. Subjects often go
  past the circle; bigger tokens use a **150–200 % canvas** (the worlds show
  ring subject scale 1 / 1.5 / 2 with texture scale to match, so the canvas
  is 1024 × scale and the circle stays 682 px). The shadow arc is on every
  token but **under the parts that stick out** (today masked by hand), so
  the layers are: portrait clipped to the circle → shadow arc → the
  sticking-out part on top. Names: `<name>.webp` art and `<name>-token.webp`
  token, folders as in the worlds (`Starfinder/Adventures/<ap-slug>/actors/`
  or `/art/`). (Owner wrote "webm"; the worlds use **.webp**, Q310.)
- Q308: first test book: **Attack of the Swarm 6, The God Host Ascends**
  (in `sf2e-adv`: 3 parts, 13 pages, 18 actors under
  `ap24-the-god-host-ascends/art/`, tokens not made yet: token = art file).

**The DC workbook** (`DC_Sheets.xlsx`, more than the CSV):
- `DC` (PF1e) and `SF DC` (SF1e): same table; SF1e 1e DCs are **4 higher**
  for the same 2e DC, except at levels 14, 17, 19 where the sheet has a hand
  edit `+4-1` (shift 3; Q309). Proficiency: colour bands end at the label
  row (1e DC − level ≤ 6 untrained, ≤ 11 trained, ≤ 16 expert, ≤ 21 master,
  else legendary; the sheet's example L6 DC 20 → 23 Expert); difficulty
  bands start at the label rows (L+2 very easy … L+27 incredibly hard).
- `CR`: 1e CR → XP and the encounter mapping (APL −1 Easy → Trivial … APL +3
  Epic → Extreme; 40 / 60 / 80 / 120 / 160 XP). `GP`: 1e → 2e treasure by
  level (Paizo's conversion guide; median ratio, 19 % at 17+). For NPC (C)
  and loot conversion later.

**Built** (no Foundry code, no version bump):
- `tools/pdf-to-md/pdf_to_md.py` (PyMuPDF): two-column reading order,
  headings by font size (#–###, bold body lines ####), drops lines repeated
  in the page margins (running headers, page numbers, the buyer watermark),
  `<!-- p. N -->` per page. Tested on a made-up PDF only; tune on Book 6.
- `scripts/conversion/dc.js` (plain ES module, runs in Foundry and Node):
  `convertDc(dc1e, level, "pf1e"|"sf1e")` → `{ dc, proficiency, difficulty,
  capped }`; checked against every cell of both sheets (620 + 620, 0
  mismatches). CLI: `node tools/convert/dc.mjs sf1e 6 24`.

**Found on the way**: the module's PF2e features declare `systems:
["pf2e"]` and `isAvailable` compares with `game.system.id`, so **none of them
run in the SF2e world** (system id `sf2e`) (Q311).

### 23.7 Questions (Q309–)

- Q309: SF DC sheet, levels 14 / 17 / 19 use shift 3 instead of 4: meant,
  or a leftover edit? (The code follows the sheet for now.)
- Q310: tokens are `.webp` (still image) as in the worlds, not `.webm`
  (video)?
- Q311: should the PF2e features also run in SF2e (same engine, a fork)?
  Each would need a check in Foundry; a separate pass.

### 23.8 Owner's answers (Q309–Q311) and SF2e support (v0.79.0)

- Q309: the SF sheet's shift 3 at levels 14 / 17 / 19 is meant (kept).
- Q310: tokens are `.webp`.
- Q311: **everything for PF2e also runs in SF2e.** Built in v0.79.0:
  - `core/constants.js`: `SYSTEM_FAMILY = { sf2e: "pf2e" }`,
    `systemMatches(id)`, `systemFamily()`. Catalog entries, feature
    settings (`system:`), every system adapter (Dice Stats, Damage Log,
    Damage Estimate, Roll Chances, Modifiers Matter, GM Vision, Shortcuts,
    Token Reactions, Locked Door Alert, Loot Pile, Signature Spells) and
    the Token Tooltip preset use them, so a `"pf2e"` declaration applies in
    an `sf2e` world.
  - `systems/pf2e/sys.js`: `sysId()` (settings / flags namespace = the
    active system's id; SF2e worlds store `sf2e.*` settings and
    `flags.sf2e` on messages, checked in the owner's world), `sysApi()`
    (`game.pf2e` / `game.sf2e`), `sysConfig()` (`CONFIG.PF2E` /
    `CONFIG.SF2E`), `sysPack(name)` (the system's pack, else PF2e's),
    `sysSetting()`. Every `flags.pf2e`, `game.pf2e`, `CONFIG.PF2E`,
    `"pf2e.<pack>"` and `pf2e` setting in `systems/pf2e/` goes through them;
    Riding's size-link flags too. Creature Scale also listens to
    `renderActorSheetSF2e`.
  - v0.79.1: 0.79.0 failed to load (two wrong import paths, in Signature
    Spells' registry and Token Tooltip's presets); fixed. Harness test 67
    loads the module as `sf2e`, `pf2e` and `dnd4e` and checks which features
    register, `flags.sf2e`, `CONFIG.SF2E` and `sf2e.gmVision`; the harness
    page mocks SF2e like PF2e under its own id.
  - (verify) in SF2e 1.7: the API / config object names, the sheet class
    name, and each feature in play. If one does nothing in SF2e, check
    `sysApi()` / `sysConfig()` in the console first.

### 23.9 First test: Book 6, The God-Host Ascends (2026-11-19)

Pipeline run end to end on the PDF (book text and conversions kept out of
the repository):
1. `tools/pdf-to-md/pdf_to_md.py` now has style profiles. `paizo-1e` is
   picked by its fonts (Xirod + GoodOT): Xirod 12+ = `#` part, TradeGothic
   14 = `##` event / area group, TradeGothic SC 13 = `###` room (small caps
   rebuilt: "A1. L"+"anding" → "A1. Landing Pads"), Xirod 11 = `###`
   sidebar, GoodOT-CondBold 12 / AxionSSF 14 = `#### Stat:` (name and CR
   merged), map labels and the contents page dropped, bold / italic kept.
   Other books fall back to font sizes.
2. `tools/convert/find_rolls.py`: every sentence with a DC, save, skill
   check, %, attack or damage dice, by heading; stat blocks apart (a run-in
   label such as **Treasure:** ends a stat block); sentences cut by page /
   column breaks are joined. Book 6: 81 passages outside stat blocks in 32
   headings, every "DC N" in the adventure caught.
3. Claude wrote the 2e lines (owner's style and skill choices; 1e DCs as
   placeholders), `scripts/conversion/dc.js` filled the DCs at the party
   level.
4. Compared with the owner's finished Book 6 pages: of 84 lines, 38 have
   the same DCs, 24 are not on the owner's pages (mostly extra checks the
   book has: wreckage fields, the avalanche, acid water, the
   monk beetle…), 18 "differ" (many are wrong pairings by the word
   matcher or extra skill options; real ones: Storm the Spaceport 27 vs
   29, B7 recordings 29 vs 25), 4 skipped (starship placement, rule notes).
   Review page sent to the owner.

Learned:
- **Level changes inside a book.** The owner used 11 through area B and 12
  from C1 (the book: "reach 12th level during the missions"). The review
  needs a "level from this heading" control, defaulting to the book's
  milestones.
- The owner's journals give the condition UUIDs (`pf2e.conditionitems`
  ids), to turn "stunned for 1 round" into links automatically.
- Attack bonuses and SF1e damage dice are not DCs: flagged for the owner
  (attack bonus by hand; damage left as written, as on the owner's pages).

### 23.10 Owner's feedback on Book 6, round 1 (2026-11-19)

Recorded as rules in **`docs/conversion-guide.md`** (the instructions,
built book by book). In short: the misses the owner wants caught (travel
dice, rule consequences, Treasure / Development checks, hazards, sidebars);
skip 1e starship combat, chases, 1-round conditions outside combat; lines
say what the check does with context ("… to determine that …"); review rows
numbered. Round 2 of the Book 6 review sent.

Next (owner): tune on more books before the Foundry side. The owner's books
in conversion order: Attack of the Swarm 1–4, Rise of the Runelords 1–2,
Signal of Screams 1–2, AotS 5, SoS 3, AotS 6 (all in the worlds sent).
Proposed: AotS 5 (recent SF1e, the owner's current style) and RotR 2 (PF1e,
a different layout for the PDF profile).

### 23.11 Owner's answers (2026-11-19)

Doors: convert the Break DC as in Book 6 (no presets). 1e conditions and
ability damage: as proposed. Book 5's Mental Mirage is a **hazard actor**
(level 10, Psychic Lure / Psychic Invitation): events that work like hazards
become hazard actors, skipped in the journal. **Lores are good** (skipped by
hand only for the time): list a matching Lore next to the skill. All in
`docs/conversion-guide.md`.

## 24. Multiple Checks — `pf2eMultiCheck` (owner, 2026-11-19; built v0.80.0)

Owner: "Many times something can use more than one check with different
DCs and it is hard to put it all on the chat. … drag and drop (or create)
the @Check buttons into a Multiple Check window, then send to the chat. In
the chat it doesn't show the DC but the DC differences: DC 20 Athletics or
DC 18 Stealth shows: Athletics; Stealth (DC is 2 lower)."

Proposal (Q312–Q316 for the owner):
- **Window** (GM): a list of checks, each a skill / save / Lore / action
  (Recall Knowledge, Seek, Hack…) and a DC; add by dropping an inline
  check (from a journal, a chat card, an item), by pasting `@Check[...]` /
  `[[/act ...]]` text, or with a "+" row (skill picker + DC). Order by drag.
  An optional title line ("The cracked wall").
- **Journal shortcut**: hovering a journal list item with two or more
  checks shows a small "send as one" icon that fills the window (or posts
  directly, Q313).
- **Chat card**: one button per check, in the order given; the DC hidden
  from players; the first check is the reference and each other one says
  how it compares: "Athletics · Stealth (DC 2 lower)". Equal DCs say
  nothing. The GM sees the DCs. A player clicks a button to roll it with
  their selected token's actor (PF2e's own inline check with
  `showDC:gm`, so the system rolls against the real DC and shows the
  outcome per its "show DCs" setting).
- PF2e and SF2e (systems: pf2e); 4e later if wanted.

Questions:
- Q312: the reference: the first check (the example) or the lowest DC?
- Q313: the journal shortcut: open the window prefilled, or post at once?
- Q314: who can make a card: GM only, or players too (without seeing DCs)?
- Q315: save groups for reuse (a list in the window), or one-off cards?
- Q316: "or" / "and": show the book's word between checks (either check vs
  both needed), or just the list?

Owner's answers: Q312 the reference is the **highest DC** ("Stealth (DC 2
lower)"; the hardest check says nothing). Q313 **edit first**: the window,
opened by **Shift-clicking an inline check's "send to chat" icon** (owner's
idea). Q314 everyone sees the card, only the GM the DCs; the window is GM
only. Q315 one-off cards (the window keeps its list until Clear). Q316 just
a list.

**Built (v0.80.0)**, `systems/pf2e/multi-check.js`, Core Rules → Tools,
GM only, on by default (PF2e and SF2e):
- Shift + PF2e's repost icon (`i[data-pf2-repost]`, caught in the capture
  phase before PF2e's own document listener) adds that check, or every
  check of a check group, to the window; a plain click still reposts.
- The window: title, rows (label, editable DC, "DC n lower", move up,
  remove), a "+" row (Perception, saves, the system's skills, or a Lore by
  name), a paste box (selected journal text: its inline links are read;
  or `@Check[…]` / `[[/act …]]` codes, multi-type checks with adjustments
  included), drop selected text anywhere on the window; Clear, Send. Also a
  chat-controls button.
- The card: a list of PF2e's own links (`data-pf2-check` /
  `data-pf2-action`, `data-pf2-show-dc="gm"`), the DC inside
  `<span data-visibility="gm">`, "(DC n lower)" for players; clicking rolls
  with PF2e's handler against the real DC.
- Harness test 68. (verify) in Foundry: the repost icon and the action
  link's dataset in PF2e 8.7 / SF2e 1.7, that `data-visibility="gm"` hides
  the DC from players in chat, and the click on a posted action link.

v0.80.1 (owner's test: Shift-click, hidden DCs and action buttons work in
Foundry): a GM-only **Reveal DCs** button on the card; it edits the message
so everyone sees the DCs (`data-visibility` and `data-pf2-show-dc` → all)
and removes itself. Harness test 68 covers it.

## 25. Adventure conversion: where we stopped (2026-11-19)

Everything needed to continue the conversion work (§23) in a new session.
Rules for writing lines: **`docs/conversion-guide.md`** (read it first).

### 25.1 The pipeline (all in the repository)

| Step | Tool | Notes |
|---|---|---|
| World zip → JSON | `tools/convert/dump_world.mjs <world> <out>` | needs `npm install classic-level` in a scratch folder (run node from there); for comparing with the owner's finished books |
| PDF → Markdown | `tools/pdf-to-md/pdf_to_md.py book.pdf -o book.md` | PyMuPDF (`pip install pymupdf`); profiles `paizo-1e` (Starfinder 1e APs: Xirod / GoodOT fonts) and `paizo-pf1e` (RotR Anniversary: CartaMarina / NexusSerif; room keys run-in "A1 VERANDA:" or 13.5 pt headings; stat blocks quoted `> `), picked by fonts; else font sizes. A book split over PDFs: join the chapter's pages first (bookmarks via `get_toc()`) |
| Find the rolls | `tools/convert/find_rolls.py book.md --from "PART 1" --to "<first back-matter heading>" -o rolls.json` | stat blocks apart; sentences joined across page / column breaks |
| Party level | `grep` for the book's milestones; `tools/convert/infer_level.py <dump> "<folder>" rolls.json sf1e` | infers the level the owner used from finished DCs |
| Write the lines | Claude (or an agent) → `conv.py` | `C = {index: line or None}`, `"12a"` sub-lines, `NOTES = {index: reason}`; 1e DCs as `{N}` |
| DCs | `scripts/conversion/dc.js` `convertDc(dc, level, "sf1e"\|"pf1e")` | the owner's sheets, exact (620 + 620 cells); SF1e = PF1e + 4, shift 3 at levels 14 / 17 / 19 (owner: intended); CLI `node tools/convert/dc.mjs sf1e 6 24` |
| Review page | `tools/convert/build_review.py <dir> --source sf1e --title "…" --level "PART 1=9" --level "PART 2=10" [--world <dump> --folder "…"] [--round N]` | numbered rows (#1 …), the owner refers to them; compares with the owner's list items, table rows and paragraphs |

Book text, dumps, `rolls.json`, `conv.py` and review pages **never go into
the repository** (public). The working set of 2026-11-19 was given to the
owner as `conversion-work-2026-11-19.zip` (book6 / book5 / rotr: rolls.json,
conv.py, review.html, a README with the levels and compare folders); to
continue, the owner uploads it with the PDFs and world zips. **Since
2026-12-02 all of it (PDFs, world zips, DC sheets, each book's Markdown,
rolls.json, conv.py, review pages) is in the private `LucD20/lucd20-personal`
repository, folder `conversion/` (its README lists the files); attach that
repository instead of uploading, and write new work back there.** `conv.py` is
keyed by `rolls.json` indexes: keep that exact file (re-running
`find_rolls.py` after a pattern change renumbers).

### 25.2 State of each book

| Book | Lines by | Round | Levels | vs the owner's pages |
|---|---|---|---|---|
| Attack of the Swarm 6, The God-Host Ascends (sf1e) | Claude | 2 (owner's round-1 feedback applied) | 11 from Part 1, 12 from C1 | 84 rows: 38 same DCs, 18 differ, 17 not on the owner's pages, 11 skipped |
| Attack of the Swarm 5, Hive of Minds (sf1e) | agent, guide only | 2 (Mental Mirage = hazard actor) | 9 from Part 1, 10 from Part 2 | 106 rows: 18 same, 33 differ, 46 new, 9 skipped; the owner built the chases as 2e chase tables |
| Rise of the Runelords Ch. 2, The Skinsaw Murders (pf1e) | agent + 16 by Claude | 1 | 4 Parts 1–3, 6 Part 4, 7 Parts 5–7 (owner's DCs; the book says 5th "early") | 125 rows: 50 same, 30 differ, 40 new, 5 skipped; an early conversion (old style) |

Waiting on the owner: corrections by row number on the three review pages
(Book 6 round 2, Book 5 round 2, RotR round 1).

The owner's books (in the worlds sent, conversion order): Attack of the
Swarm 1–4, Rise of the Runelords 1–2, Signal of Screams 1–2 (Diaspora
Strain, Penumbra Protocol), AotS 5, SoS 3 (Heart of Night, partly done),
AotS 6. Worlds: `sf2e-adv` (SF2e 1.7.0: AotS + SoS) and `2e-cov` (PF2e 8.7:
RotR ch. 1–2). Folder layout, journal / page layout and art paths: §23.3.

### 25.3 What the owner decided (all in the guide)

- Convert everything mechanical, especially what is easy to miss (travel
  dice, consequences, Treasure / Development checks, hazards, sidebars).
- Skip: 1e starship combat, chases (built by hand as 2e chase tables),
  1-round conditions outside combat, GM advice, stat blocks; events that
  work like hazards become hazard actors.
- Lines: the check first, then "to …" with enough context to read without
  the book.
- Level: the book's level at that point, set per heading.
- Break DCs converted (no door presets); 1e conditions and ability damage
  mapped as in the guide; Lores are welcome next to the skill.

### 25.4 What the agent test showed

Two agents converted Book 5 and RotR ch. 2 from the guide alone. Output
usable; every gap they reported was turned into a rule (condition ids,
percentages, bonus types, Seek vs Perception, Recall Knowledge vs a check,
basic saves, action costs, 1e conditions, chases, haunts). So a new
session (or agent per book) can do the writing step from the guide.

### 25.5 Left to build, in order (proposal)

1. **Finder: bonus / penalty lines** with no dice or DC ("−2 to attack and
   damage until …", "maximum Stamina −15"): add a pattern at the start of
   the next book. Better: give passages **stable ids** (page + hash of the
   text) so new patterns don't renumber `conv.py`.
2. **Foundry: Conversion Review + Build** (§23.4 step 2): a GM window that
   loads the book's JSON (rows, levels, lines), lets the owner edit and tick
   each line, set "level from here", then builds folders (book / part, the
   AP colour), a journal per Part, a page per heading in the owner's layout
   (`<ul>` of checks, then Hazard / Creatures / Treasure) or merges into an
   existing page. Needs: an export step from `conv.py` + `rolls.json` to that
   JSON (book text: the owner keeps the file), the owner's journal layout
   (§23.3).
3. **Audit** on any journal: codes with 1e skill names (`intimidate`,
   `mysticism`, `engineering`, `computer`), `]]` typos, "DC N" left in text,
   DCs outside the code; listed in §23.3 from the owner's worlds.
4. **NPC drafts** from the stat blocks (`find_rolls` keeps them apart; the
   CR sheet for encounter levels, Creature Scale's tables for numbers).
5. **Token Art Studio** (§23.6 Q307): 1024 × scale canvas, circle Ø 682 px
   centred, shadow arc at the lower right under any part that sticks out
   past the circle, `<name>-token.webp`, ring subject scale = canvas scale,
   assign to the actor and its tokens.
6. **Fix Log** in Foundry (replaces the Discord log; §23.1 E): quick "log
   fix" with context, a list per book, badges in the template world, shared
   between the two worlds through one JSON file (same server; Adventure
   imports keep ids).
7. The GP sheet (treasure by level) and CR sheet (encounter XP) are in
   `DC_Sheets.xlsx`, not yet in code.

Also parked from §22.2: Dice Stats per turn / per creature, Sell, Hero
start area (Battle Medicine HUD and Flanking overlay: built v0.81.0).

### 25.6 After v0.81.0 (owner, 2026-11-20)

Owner's ideas before testing 0.81.0 (built v0.81.1, rules 23–24 in the
ledger): Battle Medicine from the Treat Wounds and Battle Medicine macro and
the feat's action; Medic Dedication; a GM editor; the flanking overlay as
flankable squares, shown with the cover line for 5 s (editable) instead of
the always-on cover preview.

v0.81.2 (owner's test of 0.81.1): feat card known by its title too and a
warning without a target; the editor adds "<this token> treated …"; Battle
Medicine lines in the Token Tooltip for everyone (option under Token
Tooltip); the flanking shield always over the target. Also fixed: since
v0.81.0 the flanking overlay threw when `game.user.targets` was missing
(harness tests 25–26).

v0.81.3: the flanking overlay also threw on token moves when `canvas.tokens.controlled` was missing (harness tests 12, 23); full suite: all pass but the three old failures (4, 11, 13).

Battle Medicine tooltip design (owner: the 0.81.3 line "doesn't look great"): mockups A–E in
`docs/mockups/bm-tooltip.html` / `.png` (compact cell, footer line, token badge, chips, "can I treat
it?" for the selected healer, E + B). Waiting on the owner's pick.
Round 2 (owner: "C is the right direction, not there yet"): `docs/mockups/bm-badge.html` / `.png`:
C1 icon only + time on hover, C2 cooldown arc on the ring, C3 cooldown pie badge, C4 dots only while a
healer is selected (green = can treat, red = immune to you), C5 in the Effects Halo, C3 + C4.

v0.81.4: the owner picked C3 + C4: pie badges on immune creatures for
everyone, green / red badges on allies for the selected healer; the Token
Tooltip lines removed (its extension point stays, unused).
v0.81.5: the badge sits higher, clear of the HP bar (owner).

## 26. Encounter report — damage per creature (owner, 2026-11-20; built v0.84.0 as `encounterReport`)

Owner: "Has to kinda be per system. Damage dealt on turn, if dealt by
allies, counts to your total combat damage, so a commander sees how the
damage happened after he used Demoralizing Charge. Reports at the end of the
encounter: Total damage (dealt only by yourself) | Percentage of damage dealt
to the enemies (all enemies' HP vs the damage dealt by this creature). Some
damage will be placed wrong: a faded 'Missed damage' at the bottom. Later: a
'DPS / tanked the most / healed the most' end screen." (Replaces Q293–Q294.)

### 26.1 Proposal

**Recording (generic core, `features/encounter-report.js`):** per combat, on
the active GM's client, from the Damage Log's HP watcher (it already sees every
HP change, any source): each change → { round, turn (the combatant whose turn
it is), target, amount actually lost (capped at the HP it had: no overkill),
healing, temp HP, **source** (who dealt it, from the system adapter, or
null) }. Stored on the combat document's flags (deleted with it), copied
into a history when the encounter ends.

**Attribution (system adapters):**
- PF2e / SF2e: the "damage applied" message (`flags.pf2e.appliedDamage`)
  is linked to the damage roll it came from; the roll's actor = the source.
  (verify) how PF2e 8.7 links them (the applied message's origin / the
  damage roll message id) and persistent damage (source: the effect's
  origin, else "missed").
- D&D 4e: our own damage application (`dnd4e/damage-apply.mjs`) knows the
  attacker; ongoing damage from the effect's origin.
- No source found → "missed damage".

**Two numbers per creature:**
- **Damage**: dealt by itself, to enemies.
- **On its turn**: dealt to enemies by anyone on its side during its turn
  (the commander case: a Strike granted by a tactic, a reaction).

**End of encounter (a chat card when the combat is deleted / ended):** one
row per PC (and NPC allies): Damage | % of enemy HP (its damage ÷ the sum of
all enemies' max HP) | On its turn. A faded line "Missed damage: 34" at the
bottom. Enemy HP itself is never shown (only percentages). GM-only rows for
hidden NPCs.

**Dice Stats:** a new "Encounters" tab listing past encounters, each opening
the same table; per creature also the dice it rolled in that encounter.

**Later:** awards (most damage, damage taken, healing done) on the same data.

### 26.2 Owner's answers

Q317 damage to allies: counted separately. Q318 "% of enemy HP": of the
HP they had when the combat started. Q319 the end card: everyone by
default. Q320 healing and damage taken: in the card now. Q321 minions /
summons / companions: both (own rows, and added to their master's total).

### 26.3 Questions as asked (Q317–Q321)

- Q317: Damage to allies (friendly fire, splash): not counted, or counted
  separately?
- Q318: "% of enemy HP": of all enemies' max HP (proposal), or of the HP
  they had when the encounter started?
- Q319: Who sees the end card: everyone (proposal), or GM only with a
  "show to players" button?
- Q320: Healing and damage taken in the card now (two more columns), or only
  in the later awards screen?
- Q321: Minions / summons / companions: their damage counts to their
  master's total, or own rows?


### 26.8 Combat Cards (owner, 2026-11-20: "the 'Cards' at the end of the fight ... this is more about 'look how cool!' instead of functional")

Every player always gets one card at the end of a fight (owner). Positive
framing only: no ranking, no "worst" cards (owner on the report: "this will
cause feels bad"). Owner named Draw Steel's version as the reference ("does
it but not very well"); ours is our own design.

Plan: (1) pick a look from the mockups, (2) agree the card list and how a
card is chosen, (3) build. Mockup: `docs/mockups/combat-cards.html/.png`
(silhouettes stand in for token art):
- A. Tarot: dealt one by one, gilded frame, arched art, title banner,
  numeral, big stat, a one-line flavour quote.
- B. Foil: trading cards flipping over, holographic shine, rarity edge.
  (Rarity can read as a ranking; e.g. "Common" could feel bad.)
- C. Spotlight: full-width lineup of slanted panels sliding in, light rays,
  big numbers; then shrinks into the report.

Owner's pick: "A with B, I like the rarity and the card look, but the
titles and stuff from A": the foil card (rarity edge, glow, badge, shine
on the art) with A's ribbon title, numeral, name, big stat and flavour
quote. Two variants in the mockup (top of the page,
`docs/mockups/combat-cards-ab.png`): the ribbon tinted by rarity, or gold
on every card. Rarity tiers drafted: Legendary, Epic, Rare, Common (from
how far the number stands out from the party).

Decided (owner, 2026-11-20):
- The gold ribbon on every card (rarity only on the edge, glow and badge).
- Art: the actor's portrait (`actor.img`), not the token. Portraits are
  transparent cut-outs, so the art stands out past the top of the card
  (fitted by height, wide group pictures by width; anchored to the ribbon),
  with a drop shadow; the shine stays behind the art; numeral and rarity
  badge above it. Tested with the owner's art (kept out of the repository).
- Timing: the cards first; after 5 seconds the report window fades in too.
- Two art modes, chosen per picture (owner's PC portraits are full
  paintings, opaque, some on white; NPC art is transparent cut-outs):
  - transparent (alpha at the edges) → the cut-out stands out past the
    top of the card;
  - opaque → fills the art window (cover, focused near the top: faces),
    a soft vignette and a fade into the card below;
  - opaque with a light background (bright corners) → blended (multiply)
    onto a parchment tone, so a white square never shows.
  Detected in the browser by sampling the picture's corners on a canvas
  (same origin in Foundry). Mockup checked with the owner's portraits.

Owner (2026-11-20): "Full portraits that fit is the way to go." (Only the
fill mode for PC portraits; the cut-out mode stays for transparent art.)
"10 common, 10 epic, 5 rare, 5 legendary" — read as 10 Common, 10 Rare,
5 Epic, 5 Legendary (the usual order is Common < Rare < Epic < Legendary).
(verify) with the owner.

Rarity is now fixed per card (not from how far a number stands out).
Foil (owner): the first time a character earns a card it is foil (the
holographic shine and a rainbow glow); earned again later: the rarity
colours only, no foil. Kept per actor (a flag: card id → times earned).

Catalog (owner: "how big can you make the deck with reliable triggers?";
55 cards: 18 Common, 18 Rare, 10 Epic, 9 Legendary; #1–30 kept their numbers;
35 work in every system, the rest need PF2e/SF2e roll data). Review page
`docs/mockups/combat-cards-catalog.html/.png`, numbered; 2 quotes each,
rotating. Reliable signals only: HP changes, attack-roll outcomes (with a
target), saving-throw outcomes, natural 20s, PF2e skill actions (the roll's
`action:` option), spells cast and their rank, token movement, Hero Points,
dying value, the fight's shape (rounds, enemy levels). Left out: anything
that guesses who caused something (conditions without a source, damage
types, reactions, Shield Block), and negative or joke cards. D&D 4e has no
outcome on its cards yet (would need its attack cards read).

| # | Card | Rarity | Systems | Earned by |
|---|---|---|---|---|
| 1 | The Hammer | Common | all | Most damage dealt to enemies. |
| 2 | The Wall | Common | all | Most damage taken. |
| 3 | Lifeline | Common | all | Most healing given. |
| 4 | First Blood | Common | all | Dealt the first damage of the fight. |
| 5 | Finisher | Common | all | Most final blows. |
| 6 | Sharpshooter | Common | PF2e/SF2e | Best hit rate (2 or more attacks). |
| 7 | Commander | Common | all | Most damage dealt by allies during your turn. |
| 8 | Pack Leader | Common | all | Most damage by your companion, familiar or summons. |
| 9 | Steadfast | Common | all | Fought the whole fight without going down (anyone can get it). |
| 10 | Shoulder to Shoulder | Common | all | Fought beside the party (the last resort: everyone can get it). |
| 11 | One Punch | Rare | all | The biggest single hit of the fight, at least twice the party's average hit. |
| 12 | Lucky Star | Rare | PF2e/SF2e | 2 critical hits. |
| 13 | Close Call | Rare | all | Fell below a quarter of your HP and never went down. |
| 14 | Untouchable | Rare | all | Took no damage in a fight of 3 rounds or more. |
| 15 | Back from the Brink | Rare | all | Went down and got back up. |
| 16 | Field Medic | Rare | all | Healed 2 or more different allies. |
| 17 | Whirlwind | Rare | all | Damaged 3 or more different enemies. |
| 18 | Opening Salvo | Rare | all | Dealt a quarter or more of the enemies' HP in round 1. |
| 19 | Iron Hide | Rare | all | Took a third or more of all the party's damage and never went down. |
| 20 | Clutch | Rare | all | Dealt the blow that ended the fight. |
| 21 | Executioner | Epic | all | Took an enemy from full HP to down in a single hit. |
| 22 | Crit Storm | Epic | PF2e/SF2e | 3 or more critical hits. |
| 23 | Guardian Angel | Epic | all | Brought a downed ally back up. |
| 24 | Juggernaut | Epic | all | Took half or more of all the party's damage and never went down. |
| 25 | Triple Threat | Epic | all | 3 or more final blows. |
| 26 | One-Hero Army | Legendary | all | Dealt half or more of all the party's damage (parties of 3 or more). |
| 27 | Flawless | Legendary | all | Most damage dealt, and nobody in the party took any damage. |
| 28 | Giant Slayer | Legendary | all | Final blow on an enemy 3 or more levels above the party. |
| 29 | Ghost | Legendary | PF2e/SF2e | Attacked 5 or more times and never hit. |
| 30 | Last Stand | Legendary | all | Everyone else in the party went down; you didn't, and the party won. |
| 31 | Spellslinger | Common | PF2e/SF2e | Cast the most spells (2 or more). |
| 32 | Marathon | Common | all | Moved the most squares. |
| 33 | Immovable | Common | all | Moved 1 square or less in a fight of 3 rounds or more. |
| 34 | Scholar | Common | PF2e/SF2e | Succeeded at Recall Knowledge. |
| 35 | Iron Will | Common | PF2e/SF2e | Succeeded at 3 or more saving throws. |
| 36 | Terror | Common | PF2e/SF2e | Demoralized an enemy successfully. |
| 37 | Wrestler | Common | PF2e/SF2e | Tripped, Shoved or Grappled an enemy successfully. |
| 38 | Acrobat | Common | PF2e/SF2e | Tumbled Through an enemy's space successfully. |
| 39 | Trickster | Rare | PF2e/SF2e | Feinted successfully 2 or more times. |
| 40 | Natural | Rare | all | Rolled 2 natural 20s. |
| 41 | Unshakable | Rare | PF2e/SF2e | Critical success on a saving throw. |
| 42 | Combat Medic | Rare | PF2e/SF2e | Used Battle Medicine on 2 or more allies. |
| 43 | Fate's Favourite | Rare | PF2e/SF2e | Spent a Hero Point, and the party won. |
| 44 | Big Guns | Rare | PF2e/SF2e | Cast a spell of the highest rank you can cast. |
| 45 | Shrugged It Off | Rare | PF2e/SF2e | Succeeded at every saving throw (3 or more). |
| 46 | Blitz | Rare | all | Most damage in a fight won in a single round. |
| 47 | Death's Door | Epic | PF2e/SF2e | Reached dying 2 or more and lived. |
| 48 | Endurance | Epic | all | Never went down in a fight of 6 rounds or more. |
| 49 | Boss Fight | Epic | all | Most damage to an enemy 2 or more levels above the party. |
| 50 | Lockdown | Epic | PF2e/SF2e | 3 or more successful Trips, Shoves or Grapples. |
| 51 | Natural Disaster | Epic | all | Rolled 3 natural 20s. |
| 52 | Perfect Aim | Legendary | PF2e/SF2e | Hit with every attack (4 or more), at least one a critical hit. |
| 53 | Saviour | Legendary | all | Brought 2 or more downed allies back up. |
| 54 | Unstoppable Force | Legendary | all | Dealt three quarters or more of all the enemies' HP. |
| 55 | Iron Mind | Legendary | PF2e/SF2e | Critical success on 3 or more saving throws. |

Party Deck (owner: "a 'Party Deck' tab (likely in the Party Sheet), where
they can see all cards gained, stacked by same type"): mockup
`docs/mockups/party-deck.html/.png`. A "Deck" tab on PF2e's party sheet (D&D
4e: a tab in our Party Stash window). Header: "15 / 55 discovered" with a
meter, counts per rarity, filter by character, sort (rarity, most earned,
newest), show/hide undiscovered. Stacks by card: count ×N, the owners'
portraits with their counts, the top copy foil when it was a first. Not yet
earned: face down, rarity only ("???"). Clicking a stack: the big card, its
rule, and its history (who, which fight, when, the number, foil marks); GM:
Grant… / Remove… (corrections). Kept per actor (flag: card id → list of
{ at, scene, value, foil }), so it follows a character between parties.

Choosing (draft): every party member gets exactly one card; candidates
from all cards they qualify for, best rarity first, then how strongly they
qualify; each card once per fight; "Steadfast" / "Shoulder to Shoulder"
guarantee one for everyone.

New data the recording needs for some cards: HP after each change and max
HP (Close Call, Back from the Brink, Guardian Angel, Executioner), attack
targets (Ghost: PF2e `context.target`), participant levels (Giant Slayer),
the order of events (First Blood, Clutch).


### 26.9 Combat Cards built (v0.85.0, `combatCards`)

Owner: "1. Good for now. 2. No, mystery is good. 3. It's good how you did it."
- Files: `scripts/features/combat-cards/catalog.js` (the 55 cards: rarity,
  `pf2` flag, a test over the recording; `computeStats`, `dealCards`),
  `combat-cards.js` (dealing, the overlay, the collection, the Party Deck);
  text under `LUCD20.CombatCards.Card.<id>` (Name, Rule, Stat, Q1, Q2).
- Recording (Encounter Report): HP after / max / from full / back up from 0
  on each HP event; participants' portrait, level, `pc`, highest spell
  rank; `noteEvent()` for adapters: attack target, saves, skill actions
  (`action:` roll option), spells (the spell card), Hero Points, dying
  (PF2e), natural 20s and squares moved (every system; secret rolls never
  count). Battle Medicine uses count for Combat Medic.
- Secrets: Scholar counts Recall Knowledge attempts, never results (a
  secret roll); blind/whispered rolls give no outcome and no natural 20.
- End of a fight (active GM): one card per player character, rarest first;
  saved on the actor (`flags.lucd20-automations.cards.<id>` = [{ at, scene,
  value, foil }]); foil when it is that actor's first. The cards are
  broadcast and fill the screen for everyone (z-index above windows);
  "Victory" when every visible enemy went down, else "Battle's end"; Close
  / Esc / a click outside; after `reportDelay` seconds (5) the report fades
  in above them. `onEncounterEnd(fn)` in the report lets the cards take
  over its opening.
- Party Deck: a "Deck" tab added to PF2e's party sheet (its nav and panes;
  (verify) the markup in PF2e 8.7), and a window from the chat buttons
  (every system; D&D 4e uses this). Party = PF2e's active party, else the
  player-owned characters. Undiscovered cards: face down, rarity only.
  GM: Grant… (pick a character) and a remove button per copy.
- Titles shrink to fit their ribbon (fonts: Modesto Condensed, Eczar).
- Test 73.

## 27. Party bulk (owner, 2026-11-20; built v0.83.0 as `partyLoad`)

Owner: "Total party bulk: the maximum bulk of each creature in the party,
how much they have together, and how much bulk is in the party stash, like a
party encumbrance. Bag of holding / spacious pouch increase this as well.
Also in the 4e party sheet."

Proposal:
- **PF2e / SF2e** (the Party actor sheet, inventory tab, next to PF2e's own
  bulk line): "Party bulk: 23 / 41", where 23 = everything the members carry
  plus the stash's bulk, and 41 = the sum of the members' limits plus the
  capacity of extradimensional containers (Bag of Holding, Spacious Pouch:
  items whose bulk is ignored inside, `system.bulk.capacity`). Hover: per
  member "Amiri 6 / 9 (encumbered at 9, max 14)", the stash, each bag. Over
  the limit: the number turns orange (encumbered) / red (past max).
- **D&D 4e** (our Party Stash window): the same with 4e's encumbrance
  (normal load, heavy load, max drag; the stash's weight); bags of holding
  (4e: 200 lb capacity) add to it.

Questions (Q322–Q324):
- Q322: The members' limit: PF2e's encumbered threshold (5 + Str: carrying
  more slows you) or the maximum (10 + Str)? Proposal: show encumbered as the
  limit, max in the hover.
- Q323: A bag of holding carried by a member: its contents count toward
  that member already (PF2e does it); add only its capacity to the party
  limit? (proposal: yes, every bag in the party, carried or stashed).
- Q324: 4e: weight in pounds as the sheet shows it, or 4e's "bulk" isn't a
  thing so pounds only (proposal: pounds)?

### 22.3 Sell (built v0.82.0)

Owner: "Sell in 2e is half price, no need for anything else. Add a Sell
everything in the Loot sheet, so it sells all equipment (not treasure) for
half price." Built (`pf2eSell`, Core Rules → Tools, PF2e / SF2e, on):
- A Sell icon in each non-treasure, non-coin physical item's row controls
  (before Edit) on character, NPC, familiar, loot and party sheets, for
  owners; tooltip "Sell for 5 sp (half price)". Half price with PF2e's own
  maths (`Coins.fromPrice(price, qty).scale(0.5)`: per-batch prices, coin
  spillover, SF2e credits); coins to the same actor (`addCurrency`); a stack
  asks how many; a container's contents are moved out first. Chat:
  "Longsword: sold for 5 sp" (the compendium link when there is one). No
  confirmation (as PF2e's own sell-treasure). (Q295 said right-click; PF2e's
  item rows have no context menu, so it is an icon.)
- Loot sheets: "Sell all equipment" next to PF2e's "Sell all treasure":
  every priced item but treasure and coins, half price, after a
  confirmation with the count and total; treasure inside a sold container
  is moved out; unpriced items stay. One chat card with the list.

### 27.1 Answers and what was built (v0.83.0)

Q322: "like PF2e does it, with a bar and the two ticks". Q323: only the
containers in the party stash. Q324: pounds (4e).

Built: feature `partyLoad` (Sheets & Windows, PF2e / SF2e and D&D 4e, on),
`features/party-load.js` (the bar: fill = load, ticks at the summed
encumbered and maximum limits, scale to 112 % of max; orange past the first
tick, red past max; hover lists members, stash, bags) with adapters:
- PF2e (`systems/pf2e/party-load.js`): `game.actors.party` members with a
  bulk limit (PF2e's `inventory.bulk`), the stash = the party actor's
  inventory; top-level stash containers with `system.bulk.ignored` > 0 add
  that to both limits, and what they ignore (min(contents, ignored)) is
  added back to the load. Under the party sheet's "Total bulk" line;
  redrawn when a member's or the party's items change.
- 4e (`dnd4e/party-stash.mjs`): player characters' `system.encumbrance`
  (value, normal load = "encumbered", heavy load = "max"), the stash's items
  by weight (contents of containers counted), weightless containers in the
  stash add their capacity; in the Party Stash window under the coins.
Test 71.

### 26.4 Built (v0.84.0)

`features/encounter-report.js` (Combat, GM, on; option "Everyone sees the
card", on) with adapters (`systems/pf2e/encounter-report.js`; 4e in
`dnd4e/damage-apply.mjs`):
- Recording on the active GM's client from combat start (`combatStart`, or
  the first update of a started combat): participants (name, side from the
  token's disposition: friendly 1, hostile −1 / secret −2, HP + temp at the
  start, master), then every HP change (value + temp, the Damage Log's
  reading; linked and unlinked tokens) → { round, turn (the combatant whose
  turn), target, amount, kind, source } on the combat's flags.
- Sources: "hints" `noteSource(target, source, kind)` (from any client; to
  the GM by socket), matched to the change within 4 s before or after:
  PF2e's damage-taken message (`appliedDamage.uuid`; source =
  `origin.actor`; persistent damage: the condition's
  `system.context.origin.actor`), 4e's damage buttons (the damage card's
  speaker, before applying). Settled 2 s after the change.
- The card on `deleteCombat`: rows for the friendly side (not hidden
  combatants), best first: Damage (+ companions', master from PF2e's
  `actor.master`) | % enemy HP (of the enemies' HP at the start) | On turn
  (damage to enemies by its side or by an unknown source during its turns)
  | Allies (friendly fire) | Taken | Healed; "Missed damage: N" faded. A
  world history (`encounterReport_history`, newest 20) for a later tab.
- Test 72. (verify) in Foundry: the damage-taken message's origin in PF2e
  8.7, persistent damage, eidolons / animal companions as masters.

v0.84.1: Battle Medicine "Roll on use" (the owner's console log showed the
action is read and recorded since 0.81.2; what was missing was the roll):
using the feat opens the Workbench macro with Battle Medicine chosen, else
PF2e's Treat Wounds roll; the roll records the use.
v0.84.2: the Battle Medicine badge mirrors the reaction badge (same size, bottom-left corner of the token).

### 26.5 v0.84.3 (owner's test: "should be a window; it didn't track anything")

- The report is a window (`ReportWindow`), opened for everyone at the end
  of the encounter (broadcast; option "Everyone sees the report"), with a
  dropdown of the past encounters (history, newest 20) and a chat-controls
  button to reopen it. No chat card.
- Recording also starts lazily on the first HP change of a started combat
  without a record (a combat already running, or a missed start; Foundry
  fires `combatStart` while still at round 0, so the start comes from the
  `updateCombat` to round 1).
- Debug: `CONFIG.debug.lucd20Report = true` (or `lucd20Rules`) logs the
  start, every HP change seen (with whether it is recorded), hints, events
  and the end.

### 26.6 v0.84.4 (the owner's debug log: why nothing was recorded)

- The log showed recording, HP changes, events and their sources all
  working. The bug was in the saved data: the participants were keyed by
  actor UUID (`Actor.x`, `Scene.y.Token.z.Actor.x`), and Foundry expands
  dotted keys in an update into nested objects, so the report looked up
  nobody (no rows; all damage "missed"). Participants are now an array of
  `{ uuid, … }`; `buildReport` also accepts the old keyed form.
- Lesson for the harness: test 72's mock `setFlag` now expands dotted keys
  like Foundry does (the old code fails it). Never use UUIDs as keys in
  flags or other document data.

### 26.7 v0.84.5 (owner: "Encounter now works. Now the refining, with a better looking window")

- The window uses the Loot Pile look (`lucd20-loot-app` tokens): the
  encounter picker in the header bar; totals tiles (Dealt, Taken, Healing,
  Rounds); one card per creature, best first, with its portrait
  (participants now store `img`, the actor's portrait), name, damage
  (+companions), % of enemy HP, a bar (its share of the best; companions
  in a darker segment), and small stats (On turn, Friendly fire, Taken,
  Healed; zeros faded). The best gets a crown and an accent border.
  "Missed damage" faded at the bottom. Screenshot:
  `docs/mockups/report-sell-0.84.5.png`.
- v0.84.6 (owner: "dont do a crown for most damage nor a 'progress bar'.
  This will cause feels bad. Show just stats"): no crown, no top highlight,
  no bars; cards sorted by name, not by damage.
- v0.84.7 (owner, from the first real report):
  - Pictures were broken (stretched past the circle). The report now uses
    the Loot Pile's portrait helpers (`tokenArt` + `portraitHTML`, exported
    from `loot-pile.js`): the ring subject's art, the token's scale (art
    stands out of its circle as on the map), no videos (webm → the actor's
    picture). Owner: "this has been happening with almost anything that
    uses pictures": the same helpers should be used everywhere (to do:
    list the other places with the owner).
  - The error "Cannot read properties of undefined (reading '_id')" from
    `flushSaves`: a save reached the server after the combat was deleted.
    The recording now lives on the GM's client (`state.local`; the flag is
    only a copy for reloads); the end reads that copy; no saves after the
    end; failed saves are ignored.
  - Scene name: from the combat, else the viewed scene ("No scene" if
    none); "1 round" / "N rounds".
  - Enemies section (owner: "NPCs also need to show there, but
    differently ... more for the 'Oh wow, that NPC barely did anything!'
    or 'We killed that one in a round!'"): per enemy, biggest hit dealt,
    best turn (most damage in one turn), biggest hit taken (and by whom),
    attacks hit / made (+ crits; PF2e `context.type "attack-roll"` +
    `outcome`), "Down in round N" / "Still standing" (an HP change to 0).
    Hidden combatants get no card. A name players can't see
    (`playersCanSeeName === false`) is never stored (the history is a world
    setting all clients read): "Unknown creature" + the placeholder picture.
  - Not yet: D&D 4e attack hits (no outcome on its cards yet).
- Next (owner): stats first, then "Hallmark cards" (name to decide): every
  player always gets one. Was "Title / Combat Role": picture, then the role this combat
  (e.g. "DPS: you dealt X damage", "Meat shield: you took X damage", …).
  To plan with the owner after the window is approved.

### 22.4 Sell (v0.84.3)

Owner: "Ask for confirmation when selling. Add the same icon on PCs' sheet,
next to 'sell all treasure', 'add coin' etc. like 'Sell items', and from
there they can sell in bulk." Every single sale is confirmed (a stack: how
many, in the same dialog, with the price each). Characters / NPCs /
familiars get "Sell items" after "Sell all treasure": a window listing
sellable priced items (checkbox, how many for stacks, half price each),
Select all / none, the total, "Sell selected" (confirmed; one chat card).
v0.84.4: a Cancel button closes the window (owner). v0.84.5 (owner: "I
meant the individual sell window needs a cancel button. The bulk sell
window needs stylizing too"): selling one item uses the Loot Pile's "How
many?" dialog (`LootQuantityWindow.wait(item, null, "Sell", opts)`, now
with title / icon / sub lines / a label function; the number is hidden for
a single item), with Sell N for {price} and Cancel. The Sell items window
has the Loot Pile look: select-all box (some/all), item rows with icons,
how many (changing it picks the row), the price and price each, Total,
Cancel and "Sell N". Test 70.

## 28. Such a Disgrace! — a signature animation (owner, 2026-11-25; built for v0.90.0)

Owner: "I want Such a Disgrace Feat from the Dandy archetype to have a cool
funny animation. Give me a few simple different mockups of the animation after
using it." The feat (Dandy archetype, level 4, reaction): an ally within 30
feet fails a Will save against a mental effect; the ally rerolls with +1 and
keeps the higher result.

Mockups: `docs/mockups/such-a-disgrace.html` (plain 2D canvas, each frame a
function of the time), five variants: A glove slap, B monocle pop, **C
spotlight of shame**, D cut-in strip, E stamp.

Owner: "C is good, though the finger coming from the top looks... a bit nsfw,
but I like it. The reaction already has to proc when someone fails a save, so
you can likely get the target from it; if more than one, then a selection
should appear for the player."

**Built** (branch `claude/nifty-bohr-24hfbn`, no version of its own: it is
released with the branch that has rule 28, v0.89.0 → 0.90.0): the third
signature of Signature Spells (§20), `suchADisgrace`;
`scripts/features/signature-spells/spells/such-a-disgrace.js`; test
`test79.js`.

- **The look** (variant C): the window dims (0.74) with a hole of light on the
  ally and a beam from above; the ally blushes and sweats; a gloved hand comes
  in and wags its finger three times ("tut" left, right, left); the dandy's
  speech bubble "Such a disgrace!"; at 2.2 s the light turns gold, a gold ring,
  sparkles and "+1"; 3.6 s in all.
  - The hand was redrawn (owner: the first one looked NSFW): a coat sleeve with
    gold buttons, a lace cuff, a fist with the thumb across and three curled
    fingers, the index out with two creases; it comes in from the upper right
    along its own arm (tilted 0.42 rad) instead of straight down.
  - All of it is painted on the screen overlay (`fx.screenPaint`), placed from
    the tokens every frame, sized by the ally's token on screen (80 px = the
    mockup; kept between 0.5 and 2.6). No token is moved or changed, and Token
    Reactions is not involved.
  - Not in the module: the mockup's save chip, the purple swirl and thread
    (they only set the scene there).
- **What starts it**: the feat's card posted to chat (an item's card without a
  roll, or a self-effect's card), slug `such-a-disgrace` (a card without a slug
  goes by its name). The PF2e reader now reads such cards as `roll: "card"`.
- **On whom** (the new `choose` of a signature, `registry.js`): asked on the
  client of the one who posted the card, only there.
  - The reader's `candidates`: among the last 40 chat messages of the last 3
    minutes that this user may see, the tokens whose **latest** Will save is a
    failure or critical failure and not a reroll, that are not the dandy, have
    the dandy's disposition and are within 30 feet. When any of those saves is
    known to be against a mental effect (`item:trait:mental` among its
    options), only those.
  - One: that ally. Several: a small window, one button per ally, the latest
    save first (a name the player may not read is "Ally n"); closing it plays
    nothing. None: the token that user targets; no target: a note, nothing
    plays.
  - Then that client tells the others (`signatureUse` over the module socket:
    the dandy's and the ally's token ids, never a hidden token's; for a
    whispered card, only its recipients play it). With "Show them to me" off
    for the one who used it, the others still get it.
- **From the rule's own card** (rule 28, `systems/pf2e/such-a-disgrace.js`, on
  the other branch: the GM's client offers React to the dandy's players when
  an ally fails a mental Will save, so it knows who failed):
  `useSignature("suchADisgrace", { caster, targets, to })`, exported by
  `signature-spells.js`, plays it on that client and tells the others (tokens,
  token documents, ids or uuids; `to`: user ids when not everyone may know).
  To be called when React is answered:
  `useSignature("suchADisgrace", { caster: doc, targets: [saver], to: reveal ? null : m.whisper })`.
  **Done (v0.90.0, merged into the rule's branch):** `such-a-disgrace.js`
  `answer()` calls it in the React branch after the card is updated; test 78
  checks the broadcast (caster "dandy", targets ["ally"]).
  The card-in-chat way above stays for a feat posted by hand. The same
  signature on the same token is not started twice while it plays.
- **Who sees what**: only users who see the ally's token; the bubble only when
  they also see the dandy's. An ally the user can't see is never offered.
- **Less motion**: no dark, no hand; the bubble, the blush, a still ring and
  the "+1" fade in and out, 1.7 s.
- **Options**: the GM's switch `suchADisgrace` (on). In the GM's preview:
  select the dandy, target the ally.
- Not done: the reroll itself (the ally rerolls as usual), the 10-minute
  immunity, sound.
- **(verify) in Foundry**: the feat's slug is `such-a-disgrace` and its card
  has `message.item` and no `flags.pf2e.context`; a save's message has
  `context.type === "saving-throw"`, `context.domains` with `will` (or the
  option `check:statistic:will`), `context.outcome`, `context.isReroll` on a
  reroll; `message.isAuthor`; the dim over the whole window (sidebar included)
  reads well.

## 29. Playtest feedback (owner, 2026-11-26) — sorted, not started

The owner's list, organised before any change ("organize it before any
changes"). Code locations checked; open questions per item.

### 29.1 Urgent
| # | Item | Where | Finding / question |
|---|---|---|---|
| P1 | Screen went black for everyone (Sequencer 4.3.1: `AnimatedSpriteMesh.updateUvs`, `uvsFloat32` of null, under `PersistentCanvasEffect`) | not ours so far | The module never uses Sequencer and makes no persistent effects; its own videos (JB2A clips) use their own texture per play. The error is a Sequencer persistent effect whose texture was destroyed; two traces are during scene changes (Foundry's texture cache is cleared then). Once it throws inside the render loop the canvas stops drawing. **Ask:** which module makes persistent Sequencer effects (PF2e Graphics, Automated Animations, auras…), what was playing / happening when it went black, does it happen with LucD20 Automations off. |

### 29.2 Bugs
| # | Item | Where | Finding / question |
|---|---|---|---|
| B1 | Ranged attack didn't trigger Reactive Strike | `reactive-strike.js` (rule 7) | Ranged attacks in reach are handled (test 41). **Ask:** what attacked (a Strike, a spell attack, a thrown weapon?), was the reactor's reaction left, the attack targeted? Debug: `CONFIG.debug.lucd20Rules = true`. |
| B2 | Players can't cancel a Shove (only the GM sees the button) | Shove picker (`rules.js` + `core/square-picker.js` / shared picks) | Cancel must show for the player who shoves too. |
| B3 | Right-click skips the card after combat | **Ask:** which card (the Combat Cards overlay, the "Loot the fallen" window, a reaction card)? The Combat Cards overlay closes on left-click only. |
| B4 | Persistent damage wrong in Damage Estimate's chat line | `damage-estimate` (rule 18) | **Ask:** an example (the damage formula and what it showed). |

### 29.3 Changes to what exists
| # | Item | Where | Finding / question |
|---|---|---|---|
| C1 | Status icons above the token (large tokens cover them) | `effects-halo.js` | Drawn under every token by design (v0.70.1, so tokens cover the icons); change the sort to above the tokens (the Turn Markers' order follows it). |
| C2 | Areas light up too much on hover | `area.js` (rule 20) | Lower the hover highlight's opacity. |
| C3 | Concealment attached to the message that triggered it | `flat-check.js` | The flat check is its own message now; put it into the attack's card. |
| C4 | Automation concealment-aware: wait for the flat check | the hit-triggered rules (Shield Block, Guardian's Deflection, Combat Assessment, Cringe, Set-Up Strike, Damage Estimate…) | Wait for the flat check; a failed one = no hit → nothing triggers. |
| C5 | Area effects window: how many rounds it lasts; conditions (one or more) while inside | `area.js` targeting window | **Ask:** conditions applied on entering / at the start of a turn inside, removed on leaving? The area removed after its rounds. |
| C6 | Demoralizing Charge: "a party sometimes has 'default' selections, so it…" | `commander.js` | **The sentence was cut off.** |

### 29.4 New automations
| # | Item | Question |
|---|---|---|
| N1 | Shoving Sweep | Rules to read from PF2e's data (as rules 26–30). |
| N2 | Aid | Remaster Aid: prepare (1 action), reaction check DC 15, +1 / +2 (master +3, legendary +4) on a crit, −1 on a crit fail, to the ally's next check. Card + a button for the ally. |
| N3 | Albatross curse | **Ask:** where it is from (an adventure's curse? a link or the text). |
| N4 | Battle Medicine: notification when it wears off | `battle-medicine.js` (immunity tracker, world time). **Ask:** who is told (the healer, the patient, the GM) and how (chat line or a pop-up). |

Proposed order: P1 (with the owner's answers), B1–B4, C1–C4 (quick), C5–C6, then N1–N4.

### 29.5 Owner's answers (2026-11-27)
- P1: "I had PF2e Graphics, Automated Animations, FXMaster and JB2A … if it's
  other modules', no need to change anything." → no change.
- B1: "pretty sure, but can't recall 100%. Leave as is if nothing wrong in the
  code." → left; the code handles ranged attacks in reach.
- B3: "The Card screen: it shouldn't close on a left click. And the Loot the
  fallen window should only show up after the card screen is closed (if it is
  enabled)."
- B4: "It shows as maximum damage, like 2d6 piercing + 2d6 bleed shows 4–24.
  It should just be 2–12 since bleed isn't damage rolled at the moment." →
  persistent damage left out of the estimate's range.
- C6: "in a group the player is always doing it to the same characters …
  Do the first time, keep the default; future uses by that PC always target
  the same PCs; gives the choice normally but automatically selects after
  3 seconds."
Still open: C5 (area conditions: on entering / start of turn; removed on
leaving?), N3 (Albatross curse: source), N4 (Battle Medicine wear-off: who is
told, chat or pop-up).

### 29.6 Built v0.90.1
- B2 (Shove cancel for players): shared picks gained a "cancel" op. The player
  who owns the acting creature (the first token shared) gets a watching bar
  with Cancel; the GM's watching bar has Take over and Cancel; the chooser's
  client checks the sender (GM or owner) and closes the pick with nothing.
  Test 64 §7.
- B3 (the Cards screen): closes only with Close or Escape (not a click on the
  background); "Loot the fallen" waits for it: `core/overlay-gate.js`
  (holdGate / waitForGate); Combat Cards holds the gate at the combat's end
  when the report recorded damage (`willReport`), releases it when no cards
  are dealt (or after 8 s), and the overlay holds it until Close. Test 73.
- B4 (persistent damage in Damage Estimate): `isPersistent(span)` (an
  hourglass among its icons, a persistent / bleed class, a tooltip or label
  saying so); persistent parts nested inside a normal instance are split out
  ("2d6 + 2d6 bleed" → 2–12, persistent 2–12). Debug: with
  `CONFIG.debug.lucd20Rules` the Roll button's HTML is logged. Test 52.
- C1 (status icons): Effects Halo sorts above the tokens at their elevation
  (`HALO_SORT = 1e6`); Turn Markers / Token Reactions' ground effects use
  `UNDER_TOKENS_SORT`. Test 58.
- C2 (areas on hover): the fill 0.22 → 0.07, the outline thinner and fainter.
- C3 (concealment in the triggering card): when everyone may see it, the flat
  check's lines are stored on the triggering message (flag `flatCheckLines`)
  and drawn inside its card on every client; the flat check's own message (for
  the 3D dice) is hidden from the log. Secret checks: GM-only, as before.
  Option "In the attack's card" (default on). Test 46.
- C4 (wait for the flat check): `flatCheckFailed(message, targetUuid)` waits
  for the flat check (registered before its dice) and says if it failed for
  that target; Guardian's Deflection, Combat Assessment, Cringe and Set-Up
  Strike do nothing after a failed one (a miss). Test 46.
- C6 (Demoralizing Charge defaults): `pickSeveral` `autoConfirmMs` +
  `countdown`: with the remembered squadmates preselected, "confirms in 3 s
  (click to change)" then confirms; any click or key stops it. The Drilled
  Reactions pick remembers its last choice too (`dcDrilledLast`). Test 43.
- Found while testing: the countdown's clean-up had also been pasted into
  `pickSquare`, which then never closed (test 64 hung). Fixed.

### 29.7 Built v0.91.0
- N1 Shoving Sweep: rule 31 (`docs/pf2e-rules.md`), page Classes, section
  "Mauler (archetype)". The reaction interrupts the move: the mover is put
  back on the square it was leaving before the Shove; on a failure it goes
  back to where its move ended; on a success the player moves it on.
- N2 Aid: rule 32, page Core rules, section Reactions. Uses PF2e's own
  Effect: Aid (removed after the ally's next check).
- Still waiting on the owner: C5 (area window), N3 (Albatross curse source),
  N4 (Battle Medicine wear-off: who is told, chat or pop-up).

### 29.8 Owner's answers and v0.92.0
- C5: "Area effects window: all should be possible options. Some will do
  some, others will do others. The functionality needs to be there because
  then we will automate spells." Built: rule 20b (rounds, conditions, placed /
  entering / start / end of turn, removed on leaving; `setAreaEffect` for
  spells).
- N3: Albatross Curse (AoN spell 1946). Built: rule 33.
- N4: "Battle Medicine wear-off: Chat message, everyone." Built: rule 23b.
- §29 is now done except what the owner tests.

## 30. Session Chronicle and Adventure Conversion as features (owner, 2026-12-02; v0.93.0)

The owner's local `session-chronicle` module (1.0.0, never in a repository,
not yet tested live in Foundry) was brought into this module as the feature
`sessionChronicle` (category chat, GM-only card). The owner asked that it and
the conversion be **marked unfinished and off by default**.

- **Unfinished** is a feature flag (`unfinished: true` in `defineFeature`):
  an orange "Unfinished" tag on the card, with a tooltip. Both features keep
  `defaultEnabled: false`.
- **Session Chronicle** (`scripts/features/session-chronicle/`): imports
  player-facing session reports (JSON, the format in the owner's README for
  the Player Project), a journal per session and per character / NPC / place
  / faction / other with a page per session, the newest recap opened once for
  each player (world setting `sessionChronicle_latest`, user flag
  `chronicleSeen`, broadcast `chronicleShow`). GM entry points: "Import
  session" in the Journal sidebar header (dom-watch), the chat's Automations
  menu, `/chronicle` (`/chronicle show` re-sends), `api.sessionChronicle`.
  Changes from the local module: text in `lang/en.json`, flags under this
  module's id (journals flagged by the old module, `session-chronicle`, are
  still found and get the new flag on their next import), the old module's
  `latest` setting is not carried over. Options: journal folder, link names
  in recaps, show recaps to the GM too. Its campaign sample data
  (`sessions-1-4.json`) is private and stays out of this repository.
- **Adventure Conversion** (`scripts/systems/pf2e/adventure-conversion.js`,
  PF2e / SF2e, Core rules → Tools): so far the DC converter window (1e DC,
  level, PF1e / SF1e → 2e DC, proficiency, difficulty, the maths) on
  `scripts/conversion/dc.js`, opened from its card; `api.conversion`. The
  rest is §25.5 (review + build window, audit, NPC drafts).
- Test 84. The harness's `Hooks` gained `call` (stops at a `false`).

Not yet verified in Foundry (from the local module's notes): journal
creation, the Journal sidebar button, `/chronicle`, the socket and the
show-once pop-up.

### 30.1 Markdown session reports (owner, 2026-12-02; v0.94.0)

The owner's session reports are Markdown files (examples: Rise of the
Runelords 2e session 10, Until We Are Free session 4, Triumph of the Tusk 16
and 17; private, not in the repository). Shared shape: `# Title` (sometimes
"Session N — Title", or a subtitle line "*Session 10 — …*"), Recap (or the
story straight under the title), What we learned, Cliffhangers / Loose ends,
New NPCs / People we met (`**Name** — note`, `**Name:** note`, "Mortwell,
Hask and Tabe"), Returning (a list, or "Returning: **A**, who …, and **B**,
who …"), table talk as blockquotes (some "Notes: …"), `[check]` notes for
the GM (inline and in a closing section after `---`).

Owner's decisions:
- **[check] notes: block the import.** Every note is listed (with the text
  before an inline one); the report's text stays in the importer's box to fix.
  Also applies to the JSON format.
- **Table talk: a separate "At the table" section** at the end of the
  session page (blockquotes, "Notes:" dropped).
- **One campaign per world** (the Journal folder setting, as before).
- **Preview edits: session number and title, and merge with existing.** Per
  name: New journal / Same as <existing> / Don't import. Preselected on the
  same key, name or alias, or a similar spelling (edit distance 1 from 4
  letters, 2 from 8; "Dr. Erin Habe" ~ "Erin Habe"), marked "(similar
  spelling)". A merged spelling is kept as an alias (flag `aliases`) and
  linked in later recaps; the journal keeps its name.

Parser (`data.js`): `parseMarkdown(text, fileName)`; the importer's file
picker fills the box with each file behind `<!-- file: NAME -->`. Session
number: the heading's, else the file name's last number, else the next one;
a heading / file disagreement is shown (Until_We_Are_Free_5.md is session 4).
People get guessed aliases (without a title, "Title Lastname", a nickname in
quotes). PCs are not extracted. Checked on the four reports: everything found,
three of them refused for their [check] notes, Yungdarga (17) offered as
Yundarge (16), no false "similar" among the ~30 names of the stored Othax
sessions and the Tusk reports. Test 84.

### 30.2 The report pop-up (owner, 2026-12-02; planning, mockups next)

"When a new report is in, play a report … for everyone when they first join
(and an option to replay a session's report). A quick recap, plus the long
recap, with the NPCs, what we found out, open leads."

Owner's answers:
- **Quick recap:** a new section in the reports, `## In brief` (2–3 short
  sentences, the recap's voice: what happened, where it left the party). The
  importer reads it; the preview lets the GM edit it. Line for the report
  instructions: "Start with `## In brief`: two or three short sentences in
  the recap's voice saying what happened and where it left the party."
- **Flow:** a "Previously on…" card (campaign, "Session N · Title", the In
  brief) over the screen, Continue / Skip; then the report window: the long
  recap (NPC names linked) on the left, cards on the right: People, What we
  learned, Open leads.
- **Playback:** on first join (each player once, own pace; as now) and
  replay any session (from its journal, the chat's Automations menu "Last
  session", a session list). No GM-synced playback, no "seen by".
- **NPC cards:** the portrait of an actor with the same name when the player
  may see that actor, else a monogram; an image can be set per NPC journal.
- **Table talk:** one or two as playful quote bubbles along the side, the
  rest folded.
- **Mockups:** three styles, Cinematic dark, Parchment chronicle, Clean
  Foundry-native (`docs/mockups/session-report.*`, made-up content: the
  campaigns' text stays private).
- **Owner's pick (2026-12-02): style A (Cinematic dark).**

### 30.3 A Session Chronicle window (owner, 2026-12-02; mockup in progress)

"Should we have a session chronicle menu, so you don't have to switch
journals?" Proposal: one window in style A that reads the chronicle's
journals (they stay the source; nothing is lost if the feature is off).
Left rail: Sessions (timeline; a session opens A's report view, the same
view the pop-up continues to), People (every NPC, their per-session notes
in order, other spellings), Leads (open across sessions; the GM may mark one
resolved), Learned (grouped by session), and Search over all of it. Opened
from the chat's Automations menu, a Journal sidebar button (players too) and
the pop-up's Continue. Mockup: `docs/mockups/session-chronicle.*`.

### 30.4 The chronicle as a website (owner, 2026-12-02; planned)

Owner: public, no login; one site per campaign (or one page to pick from);
read-only; phones matter. The Molten server is not always up, and its
WebDAV answers HTTP 500 while it is down; the start-up URL (owner's, kept
out of this public repository) starts it. Tested 2026-12-02 from GitHub
Actions: start URL → WebDAV answers 207 after ~80 s and lists Data/. (The
lucd20-personal "Deploy to Molten" runs since 2026-11-27 failed for this
reason: the server was down.)

Plan:
1. **One shared chronicle view** (plain HTML/JS/CSS, style A): the Foundry
   window and the website use the same code; on a phone the rail becomes a
   top menu.
2. **Foundry writes the data:** after an import (and when the GM resolves a
   lead) the module saves `lucd20-chronicle/<world-id>.json` in the Data
   folder: the player-facing chronicle only (sessions, In brief, recap,
   people with notes and portraits, learned, leads, table talk), with the
   GM's merges and edits applied. Portraits are copied next to it.
3. **A GitHub Action builds the site:** daily and by hand; it opens the
   start-up URL, waits for WebDAV, downloads the JSON files and portraits,
   adds the viewer, and deploys to GitHub Pages (Actions deployment: the
   campaign text is never committed to a repository). One page per campaign
   plus an index listing them.

### 30.5 Built v0.95.0: the card, the window, the website (owner: style A, Cloudflare Pages)

- **Import** stores each session's report as data on its journal (flag
  `report`: number, title, subtitle, brief, recap, learned, looseEnds,
  tableNotes, people, notes per person, the spellings used, date). Sessions
  imported before 0.95.0 have none: re-import them (their journal still opens
  on first join).
- **Viewer** (`scripts/features/session-chronicle/viewer.js` +
  `styles/chronicle.css`, plain DOM, no Foundry calls): the "Previously on…"
  card (letterbox, In brief line by line, → / Esc) and the chronicle (rail:
  Sessions / People / Leads / Learned + timeline; session view; people with
  their session-by-session notes; leads open / resolved; learned by session;
  search with `/`). Responsive: on a phone the rail is a top menu.
- **Foundry** (`chronicle-data.js`): the window as an overlay. First join
  plays the card; Continue opens the window on that session. Opened from the
  Journal sidebar ("Session Chronicle", everyone; "Import session", GM), the
  chat's Automations menu, `/chronicle open` (players: `/chronicle`). GM:
  resolve a lead (world setting `sessionChronicle_leads`: id → the newest
  session's number), click a person's portrait to set one (journal flag
  `img`). Portraits: the journal's image, else an actor with the same name
  that every player may see (default ownership ≥ Limited); never others.
  Options: campaign name (default: the world's title), save for the website.
- **Website file**: after an import, a resolved lead or a portrait, the GM's
  client saves `Data/lucd20-chronicle/<world id>.json` (FilePicker upload);
  also "Save for the website" on the card and `/chronicle publish`.
- **Website** (`tools/chronicle-site/build.mjs`, `site.js`, `site.css`): one
  page per campaign (`<slug>/`, data.json + portraits) and an index; a visitor
  gets the card once per new session (this browser), the address follows the
  view (`#view=people&person=…`); `noindex`. Workflow in lucd20-personal:
  `.github/workflows/chronicle-site.yml` (daily 06:17 UTC and by hand): opens
  the start-up URL, waits for WebDAV, downloads the JSON files and portraits,
  builds with the latest lucd20-automations release, deploys to Cloudflare
  Pages (`lucd20-chronicle.pages.dev`). Secrets it needs: listed in the file.
- Test 85; checked with the four real reports (not committed) on desktop
  and phone widths.

- v0.95.1 (owner): "At the table" did nothing but scroll the window up. Cause: the view area carried `data-view`, so a click anywhere without its own button counted as "show this view" (a redraw). The marker is now `data-current`, and only buttons and links act on clicks. Test 85 checks the fold and a click on plain text.
- v0.95.2 (owner): the chronicle could not be moved and sat above every window (the file picker opened under it). It is now an ordinary Foundry window (ApplicationV2 `lucd20-chronicle`: move, resize, minimise, normal stacking; the card stays full screen). Its shortcuts (/, Esc, arrows) act only while the pointer or focus is in it, so the canvas keeps its arrow keys; the website uses `keys: "always"`. Portrait rings were clipped at the column edge: padding, no sideways scroll. Test 85.

## 31. 4e tips: marks only; Slaying Stone creatures (owner, 2026-12-07)

Owner: "Lets disable the combat tips for the 4e automation except marks. Lets
also automate all creatures from Slaying Stone adventure, one by one."

### 31.1 New Player Tips: marks only (v0.96.0)
- The card's switches are now **Marks** (on by default: the prey from Hunter's
  Quarry, the cursed enemies from Warlock's Curse, the "nobody marked"
  reminders, the ping at the turn's start, and Misdirected Mark when a foe is
  next to an ally) and **Ranger / Barbarian / Elf / Bard powers** (off by
  default: Nimble / Twin Strike, Fox's Cunning; Great Cleave, Howling /
  Pressing Strike, charge, Furious Assault, Swift Charge; Elven Accuracy;
  Majestic Word, Blunder, Vicious Mockery, Stirring Shout). New setting keys
  (`marks`, `rangerPowers`, …), so a value saved under the old class keys does
  not turn the suggestions back on. Test 56.

### 31.2 Monster powers: how (v0.97.0)
The creatures are in `LucD20/lucd20-personal` (pack `slaying-stone-creatures`,
built by hand, powers as text, no system effects). The automation reads the
power's text, so the same wording in any monster (the 4e compendium's too)
works; book text stays out of this repository (tests use made-up wording).
New card **Monster powers** (`dnd4eMonsterPowers`, GM, Classes page), NPCs
only, four switches:
- **Hit riders** (`monsters/parse.mjs` `hitRidersFor`, `monsters/powers.mjs`):
  dazed / stunned / slowed / immobilized / weakened / blinded / deafened /
  restrained / dominated, ongoing N [type] damage (system `dots`, so the
  system's own ongoing damage and save reminders run them), "−N penalty to
  Fortitude" (a change on the defence; cumulative effects stack), with the
  duration the sentence gives (save ends [both] → one effect; until the end
  of the attacker's / target's next turn; until the grab ends: removed with
  the Grabbed status). "The target is marked …" → the module's mark; "the
  target marks the ankheg" → the nearest creature of that name marks it.
  "If the target is in the origin square of the burst" → the newest area
  (Region) placed in the last 2 minutes gives the square; none found → a GM
  note. Skipped when the power carries its own hit effects. Prone and grabbed
  stay with the existing riders.
- **Conditional damage and attacks**: "X damage, or Y against a prone target /
  if it has combat advantage against the target / while bloodied / if it
  moved at least N squares this turn" → a box with Y − X in the damage
  window, ticked when it holds for every target (prone and combat advantage
  as they were when the attack was rolled: `onPreAttackRoll` snapshot;
  squares moved this turn from `moveToken`). "+10 vs. AC, or +12 while
  bloodied" → +2 in the attack window. "One creature within N squares of the
  target takes N damage" → pick it, damage card.
- **Traits, auras and special powers** (`monsters/specials.mjs`, patterns in
  `parse.mjs` `SPECIAL_PATTERNS`): powers with their own code.
- **More triggered powers** (`monsters/triggers.mjs`, kinds in `parse.mjs`
  `monsterTriggersOf`): reaction cards for monster triggers the general cards
  don't know; movement ones on `moveToken` (active GM): an adjacent enemy
  shifts away, an enemy moves adjacent, an enemy within N squares moves.
- **Traits** (`monsters/traits.mjs`, patterns in `parse.mjs` `TRAIT_PATTERNS`).
- Power symbols (◆) count these as automated.

### 31.3 Creature by creature
Encounter order. ✅ done · ◐ partly (what is left) · ☐ to do.

| Enc. | Creature | Status |
|---|---|---|
| 1 | Ravenous Wolf | ✅ Bite grabs (v0.65.0); Drag Away: pick the wolf's squares (a shift), the grabbed creature follows into the square it left |
| 1 | Gray Wolf | ✅ Bite: +1d6 vs a prone target (prone before the attack), prone with combat advantage (existing), shift 4 after (existing) |
| 1 | Treona | ✅ Flash Powder: blinded until the end of her next turn |
| 4 | Kobold Dragonshield | ✅ Short Sword marks (riders); Mob Attack: +1 per kobold ally adjacent to the target (attack window); Dragonshield Tactics: a reaction card when an adjacent enemy shifts away or an enemy moves next to it (its shift then picked as usual); Shifty: free shift (existing); Trap Sense: no traps automated |
| 4 | Kobold Guttersnipe | ✅ Sack of Junk: ongoing 5 only for a target in the burst's origin square; Ramshackle Armor: −4 AC until the end of the encounter on the first hit, with a chat line |
| 5 | Scurrying Rat Swarm | ✅ Swarm of Teeth: +5 after moving 2 squares this turn, shift 1 (existing); Swarm Attack: an enemy starting its turn in the aura (the power's aura size, else 1) gets a damage card and its slide picked; Swarm: melee / ranged forced movement skips it (a notice), close and area still move it. Sharing squares / difficult terrain: by hand |
| 5 | Stirge | ✅ Bite grabs (existing) with ongoing 5 until the grab ends (removed with Grabbed); Bloodsucker: −5 to attacks vs its AC / Reflex while it grabs, a warning if it attacks while grabbing |
| 6 | Iron Defender | ✅ Pursue and Attack: a shift picked when its opportunity attack is used and another after the roll; Guard Creature: a reaction card when an enemy next to it attacks one of its allies (every ally counts as guarded: the GM decides) |
| 6 | Speelock | ✅ Icy Wand slowed, Splash of Ankheg Oil (the nearest ankheg marks the target, save ends), Animus Rays dazed + a card with a free melee basic attack for each ally in the burst (the newest area, else the targets); Shifty (existing) |
| 6 | Ankheg | ✅ Mandible Grab grabs (existing) + a warning if it is already grabbing; Acid Spray slowed + ongoing 5 acid (save ends both); Gnaw and Scuttle: a warning if the target isn't grabbed by it, ongoing 5 acid, then its 2-square shift picked and the target pulled behind it. Mandible Carry: nothing to do (speed while grabbing isn't limited by the module) |
| 7 | Gray Ooze | ✅ Bone Melt: −2 Fortitude (save ends), each hit its own effect so they stack; Slimy: free shift (existing). Ooze (squeezing): by hand |
| 7 | Rort | ✅ Chaotic Tome: rolls the d6 and offers the power whose requirement names the result (used as a free action: the tome took the action); Black Bolt dazed (save ends), Violent Crescendo push 3 (existing); Page of Summoning: a gray ooze (world actor, else a compendium's) in the nearest free square, in the combat with its initiative, counted against "no more than three per encounter" (combat flag); Goblin Tactics card. Explosion of Gore's automatic hit on the minion: by hand |
| 7 | Goblin Cutter | ✅ Short Sword +1 with combat advantage; Goblin Tactics: a reaction card when missed (all goblins), its shift then picked |
| 8 | Goblin Beast Marshal | ✅ Last Instinct (aura 3): an allied beast in it dropping to 0 HP gets a card with its free melee basic attack; Command the Predator: an allied beast within 10 (chosen) shifts half its speed, then its attack card; Block the Escape: a card when an enemy within 5 moves, then the goblin's shift and one beast's shift near that enemy; Goblin Tactics card |
| 8 | Bloodmonger Wolf | ✅ Jagged Spikes: an adjacent enemy attacking it gets a 3-damage card; Bite marks until the end of its next turn; Subduing Jaws: a card when an adjacent enemy it marked attacks someone else (prone on its hit: existing) |
| 8 | Wolf Packmate | ✅ Bite +3 vs a prone target; Predator's Strafe: its basic-attack card and its half-speed shift picked |
| 9 | Krayd the Butcher | ✅ Gratuitous Violence dazed; crits and Axe Whirl's miss damage from the data; Path of Blood: a card when an enemy hits him with an opportunity attack (known from the attack's start: the opportunity mark is cleared early in the roll); Brutal Kick push (existing). Recharge: by hand |
| 11 | Kiris Hoyt | ✅ Regeneration: +10 HP at his turn's start when he has at least 1 HP, with the power's exception (silvered weapons) in the GM's note (undo by hand if it applies); Skirmish: a +1d8 box on melee attacks, ticked when he is 4+ squares from where he started this turn; Bite ongoing 2; Wererat Waltz: a card with two basic attacks and his half-speed shift picked. Change Shape, filth fever, the form requirements: by hand |
| 11 | Goblin Grunt | ✅ Goblin Tactics card |
| 11 | Triflik | ✅ Blade +1d6 with combat advantage; Power of the Blade: Fortitude or Reflex asked, the Blade used against it (its defence goes back to AC after the roll, or after 10 minutes); Goblin Tactics card. Sneaky (swapping with an ally): by hand |
| 12 | Hu-Jat | ✅ Goblin Phalanx Leader: −2 to attacks vs his AC with a goblin/hobgoblin ally adjacent, −1 vs an adjacent goblin ally's AC; Commander's Call: enemies in burst 3 marked until the end of his next turn; Mount's Sacrifice: a card when he is hit while his token sits on an ally's (the mount); Raging Mount bonuses while mounted. Redirecting the hit, Rider's Clout: by hand |
| 12 | Goblin Warrior | ✅ Great Position: a +1d6 box on ranged attacks, ticked after ending 4+ squares from the start; Mobile Ranged Attack (E8 pattern); Goblin Tactics card |
| 12 | Rage Drake | ✅ Bite / Raking Charge bloodied bonuses; Raging Mount: +2 attack and damage to the melee attacks of the rider (an ally whose token overlaps the drake's) while it is bloodied. Raking Charge's two attacks: rolled twice by hand |
| 13 | Orc Bludgeoner | ✅ Heedless Blood: +2 to attacks vs its AC while bloodied; Morningstar +6 while bloodied; Shield Push: the adjacent enemy pushed 1 (picked), the orc shifts into the square it left; Savage Demise: a melee basic attack card when it drops to 0 HP |
| 13 | Orc Slasher | ✅ Two-Scar Step: a card with two basic attacks (−2 noted, entered by hand) and the half-speed shift picked; Bloodied Swing: on first bloodied, a basic attack card and its full-speed shift picked; Savage Demise |
| 13 | Orc Wolf Shaman | ✅ Lightning Strike splash; Skull of the Wolf: on first bloodied, Vengeful Wolf Spirit regained and a card to use it; Savage Demise. The wolf spirit's path and attacks, the no-provoke part: by hand |
| 13 | Vohx | ✅ Entangling Chain immobilized + ongoing 5 (save ends both); Strike Fear slowed, then a melee basic attack card after a hit; Eye of Leadership: +2 attack rolls and saving throws on the ally (targeted, else chosen) until he uses it again or drops to 0 HP; Bloodied Defense: +5 all defences until the end of his next turn, on first bloodied; Mercenary's Trap (aura): an enemy in it that was flanked by his allies where it started and moves willingly gives a card with the flankers' melee basic attacks; Savage Demise |

"First bloodied" fires once per combat per token (combat flag `bloodied.<tokenId>`); "drops to 0 hit points" once each time it goes down. Test 86.

### 31.4 Translation repair (v0.98.1)
The dnd4e 0.9.3 pt-BR file defines `DND4E.CreatureType` as a string and keeps the old flat keys
(`DND4E.CreatureTypeBeast`), hiding the English group that `CONFIG.DND4E.creatureType` labels point to:
sheets showed `DND4E.CreatureType.Beast`. Also when the "4e game language" card merges pt-BR over English.
At `i18nInit` (after the system's pre-localisation) `language.mjs` `repairTranslations` gives any config
label still showing a raw `DND4E.…` key the flat key's text, else English, else a readable name. Always on
(a fix, not a feature).

## 32. 4e playtest feedback (owner, 2026-12-09) — sorted, not started

The owner's list after a 4e session, checked against the code before any
change. Same layout as §29.

### 32.1 Bugs
| # | Item | Where | Finding / question |
|---|---|---|---|
| D1 | Chat not scrolling down (today; "disabled pretty much all of it and it still kept happening; I think it's related to DSN still") | `features/chat-trim.js` | The keep-at-the-bottom watcher (0.87.5–0.87.7: new message at the end, growth of a message while Dice So Nice hides it, `diceSoNiceRollComplete`) lives **inside Chat Log Trim**: with that feature off nothing of ours keeps the chat down, so turning things off could not have helped. **Plan:** split it into its own small feature, **Chat Follows New Messages** (chat, per player, on by default), independent of trimming; then find what V14 + Dice So Nice do (DSN adds the message hidden and shows it when the dice stop; the scroll Foundry makes on creation happens while it has no height). Harness test with a DSN-like hide/show. **Ask:** Dice So Nice version; does it happen with DSN off, or with DSN's "show chat messages immediately" on; every roll or some (own / other players' / GM's); chat in the sidebar, popped out, or V14's notifications with the sidebar closed. |
| D2 | Ctrl to go around enemies doesn't work | `features/pathfinding.js` (`AVOID_KEYS`, `context()`) | Ctrl was never checked in Foundry (v0.75.1 note). Possible causes: (a) the route is only searched again when the pointer moves, so pressing Ctrl while holding still changes nothing until the mouse moves; (b) Ctrl may not reach `game.keyboard.downKeys` during a V14 token drag, or V14 uses it during a drag; (c) on a Mac, Ctrl+click is a right-click. **Plan:** read the modifier from the pointer event (`ctrlKey` / `metaKey`) as well as `downKeys`; search again when Ctrl is pressed or released mid-drag; log the key state with `CONFIG.debug.lucd20Pathfinding`. **Ask:** does the "Hold Ctrl" hint appear while dragging; does the path change after moving the mouse with Ctrl held; Windows or Mac. |
| D3 | Golpe Lépido (Nimble Strike) triggers the opportunity attack before the attack is rolled | `reactions/opportunity.mjs` `onUsePower`; `movement/forced.mjs` `onUsePower`; `actions/free-shift.mjs` | Nimble Strike is a **ranged** attack, so the opportunity card is posted on `dnd4e.usePower`, at once, from every adjacent enemy, while the shift picker ("before or after") is still open. Shifting away first means no provocation. **Plan:** for a power whose free shift can come before the attack, wait for the shift (picked or skipped) and check adjacency from where the token ends; the card then follows. Other ranged / area powers: unchanged (the card before the roll is the rule). |
| D4 | Charge path zigzags ("because it avoids reactions, or bugged?") | `movement/reach.mjs` `reachable` (mode `pull`) via `chargeDestinations` | Not reaction avoidance: a bug in how the route is chosen. The charge path is a breadth-first search where each step must be closer to the target; many squares qualify, and the **first one found in a fixed direction order** is kept, so the route alternates diagonals and straights. Ordinary drags use Pathfinding (`pathfinding.js`), whose zigzag rules were settled in v0.47.3; charge doesn't use it. **Plan:** among routes of equal length, keep the one closest to the straight line to the end square (then fewest turns). **Ask:** should a charge also prefer routes that don't leave squares next to enemies (it does provoke), or always the straightest? |

### 32.2 Changes to what exists
| # | Item | Where | Finding / question |
|---|---|---|---|
| D5 | Remove combat aid, keep only reminders like "No prey" / "No cursed creature" | `hud/tips.mjs` | **Already done** in v0.96.0 (§31.1, released in v0.97.0): only **Marks** is on by default; the class power tips are off. **Ask:** on v0.98.1, is something still showing that you'd call combat aid (what does it say)? |
| D6 | Click on an action rolls the attack | `hud/hud.mjs:544` (`actor.usePower(item, { configureDialog: true, fastForward: false })`) | Today a click posts the power card; the attack needs the card's button. **Plan:** after the card, roll its attack at once (the system's attack roll for that card, our cover / combat advantage modifiers filled in as now). **Ask:** skip the attack window (Shift+click opens it), or keep the window and just open it straight away? Damage too on a hit, or keep damage as a button? HUD only, or the sheet's power list too? |
| D7 | Cover lines fade after 5 seconds, like PF2e | `cover-preview.mjs` | PF2e: `previewSeconds` (default 5, 0 = always) in `pf2e/tactical-overlay.js`. **Plan:** the same option on the 4e Cover card, on the same triggers (select your token, target, your token moves). Move the timing part of `tactical-overlay.js` to `scripts/core/` so both systems share it. |
| D8 | Flanking overlay for 4e | new, with D7 | 4e flanking: you and an ally on opposite sides of the enemy, both adjacent to it (combat advantage, +2). **Plan:** as PF2e's rule 24 (a line to the flanking ally, a broken shield over the target, the squares you could flank it from; while dragging, for where you'd end), shown with the cover lines for the same seconds. Only tokens you see. **Ask:** also tick combat advantage in the attack window when you flank (the system may already do it; to check), or only show it? |
| D9 | Redo the skill challenge window | `skill-challenge*.mjs` (§9) | **Ask:** which window (the GM's runner, the players' view, the editor) and what's wrong with it (looks, layout, too many clicks, missing info)? Proposal: mockups first, as for the Session Chronicle. |
| D10 | UI: movement squares; the prey / cursed icon on the token | `movement/picker.mjs` (squares, colours by mode); `badges.mjs` (portrait in a ring, top-right of the token) | **Ask:** what bothers you about each (too strong / too faint, size, position, hard to read)? Proposal: a few mockups of each, then pick. |

### 32.3 New
| # | Item | Question |
|---|---|---|
| D11 | Show where you can move while dragging, and what is / isn't difficult terrain | Nothing draws this today: Pathfinding steers around difficult terrain but doesn't show it, and the 4e movement code (picker, move-action counting) ignores difficult terrain altogether (it costs 1 extra square in 4e; shifting into it isn't possible). **Proposal:** while dragging your token in combat, a tint on the squares reachable with this move action (and a fainter one with the next), difficult terrain squares hatched; the action counting and the click-to-move squares made to charge difficult terrain. **Ask:** in combat only, or always? Where does your difficult terrain come from (Regions with a terrain behaviour, drawings, Enhanced Terrain Layer, something else)? |
| D12 | Sustain automation for 4e | dnd4e powers carry a sustain (`system.sustain`: action and text). **Proposal:** using such a power puts "Sustaining X" on the caster; on their turn a card / HUD line "Sustain X (minor)" spends that action through the action tracker; at the end of their turn, if not sustained, its effects and zone end (with a chat line). **Ask:** which powers in your group (so we test with them), and should not sustaining end the effects automatically or only remind? |

Proposed order: D1–D4 (bugs; D1 first), D6, D7 + D8 together, D11, D12,
then D9 and D10 after their mockups. D5: nothing unless the owner says
something still shows.

### 32.4 Owner's answers (2026-12-12) — organise only, nothing built yet
- **D1 chat:** Dice So Nice 6.4.5; "it stopped now and it is working as
  intended". No fix needed now. Still worth doing later (small): move the
  keep-at-the-bottom watcher out of Chat Log Trim, so turning trimming off
  doesn't also turn it off.
- **D2 Ctrl:** the hint shows and turns on while Ctrl is held (so the key is
  read: `showHint` uses the same `avoidDown()` as the search); the path
  doesn't change, even after moving the mouse; Windows. Causes left: (a) with
  Ctrl the search gives up (`MAX_NODES`, or no route) and `announce` falls
  back to Foundry's own path without a word; (b) `THREAT_COST` (4) loses
  against the detour on that map; (c) the drag keeps a path found earlier.
  Next step: reproduce in the harness (a corridor past an enemy, Ctrl on /
  off, both paths compared); log "fell back to Foundry's path" and the key
  state with `CONFIG.debug.lucd20Pathfinding`. If the harness can't
  reproduce it, ask the owner for that log and a screenshot.
- **D4 charge — what the rules say:** neither version asks for a straight
  line. PHB (2008, the Livro do Jogador): "move at least 2 squares ... and
  you must move **directly** to the nearest square from which you can attack
  the enemy". The later wording (PHB update / Rules Compendium, as read when
  the charge was built): "**each square of movement must bring you closer**
  to the enemy", ending on the nearest square to attack from; occupied →
  no charge. (verify) against the owner's book. So a zigzag that keeps
  getting closer is legal under the later wording, and "directly" reads as
  the plain approach. Proposal (owner to confirm): the straightest route by
  default; of routes the same length, the one leaving fewer squares next to
  enemies (as Pathfinding's v0.47.3 tie-break); hold Ctrl to prefer fewer
  provoking squares over straightness.
- **D5 combat aid:** done in v0.96.0 (no change).
- **D6 click to roll:** a click posts the power card **and opens the attack
  roll window** (not a silent roll). New option **Roll damage on a hit** (off
  by default): after a hit, damage is rolled for the targets that were hit.
  From the 4e HUD **and** the character sheet's power list.
- **D7 + D8:** cover fades after N seconds (default 5, as PF2e), with a 4e
  flanking overlay shown with it; **flanking also ticks combat advantage** in
  the attack window. (verify) whether dnd4e 0.9.3 already reads flanking, so
  it isn't counted twice.
- **D11 movement while dragging:** difficult terrain marking dropped
  ("Regions, I think this can be skipped; regions are enough"). The
  reachable-squares display while dragging stays, drawn in the new movement
  square style from the mockups (D10). Separate note, not asked: the 4e
  action counting and click-to-move squares don't charge difficult terrain
  (1 extra square); to raise with the owner when D11 is built.
- **D12 sustain:** for monsters too (the goblin shaman has one). At the end
  of the creature's turn, a chat reminder "Goblin Shaman: sustain X?" with
  an **End** button (GM, and the owner for a PC). Clicking it ends what the
  power made (its effects, its zone / Region); doing nothing keeps it. No
  automatic ending.
- **D9 skill challenge window, D10 movement squares and mark badges:** "make
  it look better"; the movement squares look too "gamey", the prey / curse
  icons too plain. **Mockups first, made by a Fable subagent at medium
  effort** (owner's choice): skill challenge window (GM and player views),
  movement squares (shift, push / pull / slide, charge, reachable while
  dragging), mark badges on tokens (prey, curse, mark). Made-up content, in
  `docs/mockups/`.

Order now: D2, D3, D4 (bugs); D6; D7 + D8; D12; the mockups (D9, D10, D11's
look) and, after the owner picks, D9, D10, D11; D1's split when convenient.

### 32.5 Built v0.99.0 (owner: "put an agent to do the mockups and build what you can")
- **D2 Ctrl / Pathfinding zigzag** (`features/pathfinding.js`): the cause found in the harness with 4e's
  diagonals (each costs 1): many routes tie, and the v0.47.3 tie-break already keeps away from enemies when
  it costs nothing, so Ctrl rarely changed anything; among the ties the search kept whichever it met first
  (the zigzag). Now a state remembers the direction it came from and each turn costs `TURN_COST` (1e-4, far
  below `LEAVE_COST`): of equal routes, the fewest turns (open floor: one or two straight legs). A state
  more than one turn dearer than the best for its square is dropped (the 150×150 test: 122 ms a mouse move,
  was 68). Ctrl is also read from every key / pointer event (`ctrlKey` / `metaKey`), not only
  `game.keyboard.downKeys`. While Ctrl is held and the route still leaves squares next to an enemy, the hint
  turns red and says "no way around: leaves N squares next to enemies" (`state.provokes`); a search that
  fails logs "no route found, Foundry's own path used". Test 27. (verify) in Foundry: if Ctrl still does
  nothing, the hint's note now tells whether no route exists.
- **D3 Golpe Lépido** (`reactions/opportunity.mjs`, `movement/forced.mjs`, `actions/free-shift.mjs`
  `shiftPicks`, `main.mjs`): the opportunity check of a ranged / area power runs after the module's other
  usePower handlers and waits for the power's own shift picker (Nimble Strike "before or after"); the token's
  square after the shift is used. Shifting away first → no card; skipping → the card. Test 88.
- **D4 charge** (`movement/reach.mjs` `chargeRoutes`): for each end square, the route (every step closer, all
  the same length) leaving the fewest squares next to an enemy (the target counts), then the fewest turns.
  Owner to confirm against §32.4's proposal (Ctrl not used for the charge: fewest provoking squares always
  wins, as the later rules allow any route that keeps getting closer). Test 87.
- **D6 Click to roll** (`click-roll.mjs`, card `dnd4eClickRoll`, per player, on): after `dnd4e.usePower` of an
  attack power (HUD, sheet, macro, the charge's attack), `item.rollAttack({})` opens the attack window; after
  a shift before the attack is chosen when the power has one. Option **Roll damage on a hit** (off): on
  `dnd4e.rollAttack` with a target hit, `item.rollDamage({})` opens the damage window (extras included).
  (verify) in dnd4e 0.9.3: `rollDamage({})` opens the window; the system doesn't already roll on use. Test 88.
- **D7 cover for N seconds** (`cover-preview.mjs`; `core/tactical-overlay.js`, moved from `systems/pf2e/`):
  the 4e Cover card's **Show for (seconds)** (default 5, 0 = always); shown after selecting your token,
  targeting, or your token moving.
- **D8 4e flanking** (`flanking.mjs`, card `dnd4eFlanking`, per player, on): both adjacent to the enemy, on
  opposite sides or corners (the centres' line crosses two opposite edges), allies that can take opportunity
  actions; a line to the ally, a broken shield over the target, the free squares to flank from; while
  dragging, the square under the token. Option **Combat advantage in the attack window** (on):
  `bonuses.comAdv.shouldApply` in `dnd4e.evaluateCommonAttackBonuses`. (verify) whether dnd4e already ticks
  it for flanking. Test 89.
- **D12 Sustain** (`sustain.mjs`, card `dnd4eSustain`, world, on): powers with `system.sustain.actionType` or
  "Sustain Minor / Standard / Move" ("Sustentar Mínima…") in the text, used in combat, remembered on the
  actor (flag `sustain`). At the end of each later turn of that creature (`combatTurnChange`, active GM), a
  whispered line (GM + owners) with **End**: through `executeAsGM`, deletes effects whose origin is the caster
  or the power created within 2 minutes after the use, and the Regions / templates its user placed then;
  the line becomes "Ended: N effects, M areas removed". The combat's end forgets them. Test 90. (verify) the
  goblin shaman's power (its sustain field or text) and what its zone is (a Region?).
- **D9, D10, D11's look**: mockups made by a separate helper, `docs/mockups/`; choices in §32.6.
- Not done: D1's split (chat keep-at-bottom out of Chat Log Trim): no change needed now.

### 32.6 Mockup choices (owner, 2026-12-12) — `docs/mockups/4e-ui-mockups.md`
- **D9 Skill challenge window: A (Chronicle), with B's squarer pips and buttons.** Serif title, gold accents,
  successes grouped by stage, DC seals and the three-bar difficulty meter from A; the pips are small squares
  (filled = success, crossed = failure) and the Roll / action buttons are B's flat rectangles, not A's round ones.
- **D10/D11 Movement squares: A (Outline).** One tinted area with a single thin outline (outer edges of the set
  of squares), no box per square; white corner brackets under the pointer; a white path ending in a ring;
  a second move action dotted and fainter. Same colours as today (shift blue, forced orange, charge red,
  plain movement warm white) in softer tones, a dark edge under each line.
- **D10 Mark icons: A (Pennants).** A pennant per mark hanging from a rod at the token's top edge: the kind's
  colour and symbol on the cloth, the applier's face as the pin. Check against Foundry's bar 2 and the
  elevation label.

### 32.7 Harness check (2026-12-12)
- test62 (Chain Lightning) failed every run, also before 0.99: the 10 ms sampler stamped the first token's
  reaction late (the first coin builds its textures and blocks the page), so the first gap looked ~150 ms.
  The test now stamps each coin when the engine makes it; the module's timing was right (gap 240 + travel 120).
- test9 (Dice Stats, player): counted the Actors-tab button straight after the render hooks; the DOM watcher
  adds it a moment later. Now waits for it, then checks it is there once.
- test84 / test85 printed "testNN passed" instead of `PHASE n CHECKS PASSED`; changed so a suite run sees them.
- test44 failed once in a full run and could not be reproduced (18 passes, alone and two at once): left as is.

### 32.8 Built v0.100.0 (the §32.6 choices, and D11)
- **Movement squares, "Outline"** (`core/area-outline.js`, `movement/picker.mjs`): one tint and one thin
  outline for the whole set of squares (outer edges only), dark edge under every line; squares the mover
  can only cross (a charge's way there, step by step) faint with a dotted outline; white corner brackets and
  a ring on the square under the pointer; the route white, its planned stretches in the move's colour.
  Softer colours (shift `#74b9f5`, forced `#f5ab5c`, charge `#f27a68`, plain move `#f3efe4`). Shared
  picks send the same shapes (`size`, `areas`, `route`, `target`) and the watchers draw them alike.
- **Hidden creatures** (`movement/reach.mjs`): the squares are worked out with the creatures this user can
  see only (the GM: all); before, a square left out could give away an unseen enemy.
- **D11 reach while dragging** (`movement/drag-reach.mjs`, option **While dragging, show where you can go**
  on Click-to-move & charge, per player, on): in a started combat, dragging your own token outlines what this
  move action reaches (on its turn what is left of the current walk / run block, else its walk speed) and,
  dotted and fainter, what a second move action adds; brackets on the square under the token. Enemies block,
  allies are passed through, difficult terrain is not counted (§32.4). Test 91.
- **Mark badges, "Pennants"** (`badges.mjs`): per quarry / curse / mark a pennant from a gold rod above the
  token's top edge, right to left, in the kind's colours with its symbol (reticle, eye, shield), the
  applier's face as the pin (a plain pin when unknown); 20% of the token wide. (verify) in Foundry: overlap
  with bar 2 at the top and the elevation label. Test 92.
- **Skill challenge windows** (`skill-challenge.mjs`, `-player.mjs`, `-shared.mjs`, `styles/dnd4e.css`): A's
  look (eyebrow "Skill challenge · Level · XP", the name in Cormorant Garamond, big counts, gold section
  headings with a rule, notes in Spectral italic, the DC in a seal at the left of each GM row, the players'
  difficulty as a three-bar meter and the word) with B's square pips (successes gold, failures red; the GM's
  grouped by stage with the current one underlined) and flat rectangular buttons. Runner 520 px wide (was
  460). Tests 29, 30.

## 33. 13th Age 2e — what the system automates and what we add (owner, 2026-12-16; analysis, nothing built)

The owner will run 13th Age **2nd edition**: the Foundry system `archmage`
(Asacolips) with its "Use 2e Rules" world setting, plus the premium
`13th-age-core-2e` module (Pelgrane), which brings the 2e books, class and
monster content and art. This section compares the 2e Hero's Handbook (in
the private repo; paraphrased here, no book text) with the system's code and
lists what our module should automate. The detailed notes, with page
references, are in `LucD20/lucd20-personal`, `notes/13th-age-2e/`.

### 33.1 The system today (1.42.1, Foundry 14 only)

- **Source.** The live code is `github.com/asacolips-projects/13th-age`; the
  GitLab repository is stale (1.29, Foundry 12).
- **How it works.** Powers and monster actions are text with inline rolls.
  Rolling one makes a chat card, and the system then *marks up* that card:
  hit, miss or crit per targeted token (against AC/PD/MD, with crit-range
  modifiers), and which trigger rows fire (natural even/odd, 16+, ranges,
  escalation thresholds). Almost every consequence is left to a manual
  click or drag.
- **Automated already:**
  - escalation die (display, GM offset, `@ed`, Fear sets it to 0)
  - temp HP rules
  - automatic staggered, dead and unconscious states
  - recoveries, including the half-healing penalty when none are left
  - save buttons (6+/11+/16+)
  - death saves with 2e skulls; last-gasp saves
  - power uses, recharge rolls, cyclic spells, resource costs (momentum, bravado, ki, command points)
  - quick rest and full heal-up, per character
  - effect durations that expire on turn change, with an end-of-turn card that has buttons
  - icon rolls (2e 5s and 6s)
  - background checks (no DC)
  - a flexible-attack list on the attack card
  - fighter momentum (gained at end of turn, 2d20 while held)
  - dragon Stoke
  - about 14 class macros (bard song, Carve an Opening, Skirmisher, …)
- **Partly done:**
  - Damage is never applied by itself. The user right-clicks the number and picks a multiplier. Crits are not doubled and miss damage is not applied.
  - A successful save does not remove its effect.
  - Ongoing damage needs a click and ignores resistance.
  - Conditions are dragged onto each target by hand.
  - 2e vulnerability is only a note in chat. The code doesn't know the attack's damage type.
  - Death saves are not prompted.
  - Monster actions have no use counts.
  - A reroll drops crit modifiers.
- **Not there at all:**
  - mook mob HP
  - resistance (a text field nobody reads)
  - engagement, opportunity attacks, intercept
  - rally as an action
  - action economy
  - start-of-turn prompts
  - monster triggered abilities ("when staggered…")
  - party-wide end of battle and rests
  - skill DCs
  - combat assist and fight in spirit
- **Conditions in 2e:**
  - Only dazed, weakened, stunned, helpless and fear carry numbers.
  - Confused, charmed, hindered, shocked, stuck and grabbed are icons and text.
  - The 2e stunned start-of-turn save and 2e grab damage are text only.
- **Extension points:**
  - The system fires no hooks for attacks, damage or rests.
  - Message flags carry only actor, item and target uuids. Hit results exist only in the card HTML (`dc-crit`, `dc-fail`, `trigger-active`, `span.dc-target`, `a.effect-link[data-*]`).
  - `game.archmage` (`ArchmageUtility`, `MacroUtils`, `ArchmageMacros`) is meant for modules.
  - Methods worth wrapping with `feature.wrap`: `ItemArchmage#roll`, `#recharge`, and `ActorArchmage#rollSave`, `#rollRecovery`, `#restQuick`, `#restFull`, `#rollDisengage`.
- **Unknown:** whether the premium module's powers carry embedded macros or Active Effects. The owner can check in Foundry (a power's Macro tab / Effects).

### 33.2 2e rules that matter for automation (changes from 1e)

- **Usage:** "arc" replaces daily. An arc is four battles, or three hard ones, and the GM decides.
- **New usage "arc/desperate":** a power comes back once per arc on the first failed death save, or when you spend your last recovery.
- **No-trigger attacks:** opportunity attacks and some bonus attacks ignore all riders and talents. A monster's no-trigger attack rolls as many d20s as its attack normally rolls and keeps the best.
- **Interrupt action:** one per round; intercepting uses it.
- **Opportunity attacks:** ranged attacks and non-close-quarters spells always provoke while engaged.
- **Two-weapon fighting:** a natural 2 is a hit. The system still flags it as a 1e reroll.
- **Crits and ongoing damage:** a crit doubles ongoing damage for its first tick.
- **Vulnerable:** +2× attacker level damage on a hit or miss, 3× on a crit, nothing on a natural 1; mooks and weaklings add only their level. It no longer widens the crit range.
- **Resist X N+:** halves damage when the natural roll is under N. Ongoing damage uses the original roll.
- **Death:**
  - Dropping to 0 adds a skull; five skulls kill.
  - Death save bands: 15 or less adds a skull; 16–19 heals and you wake; 20+ also lets you act.
  - Dead at negative half HP.
  - A quick rest leaves one skull.
- **Conditions:**
  - Hindered replaces hampered: no powers or limited abilities, only no-trigger attacks.
  - Shocked: roll every d20 twice and keep the lower.
  - Charmed: cannot attack; ends when an enemy attacks you.
  - Confused is reworked: attack a random nearby ally at half damage, and it ends at end of turn.
  - Stunned: a hard save at the start of your turn allows one action.
  - Bonus saves now work against timed effects too.
- **Other changes:**
  - Combat assist: a standard action giving an ally +2 on one roll.
  - Icon dice are rolled per arc and can be used in combat.
  - "Retreat" replaces flee.
- **Classes:**
  - Barbarian rage is a battle-long state: free once per arc, or a d12 + escalation 9+ roll at the start of a turn. While raging, crit range is +4.
  - Fighter momentum: on/off, lost when hit.
  - Fighter flexible attacks are a talent, chosen after the roll.
  - Rogue Bravado replaces momentum: points from a natural-even initiative roll and the first hit each turn, reset at quick rest.
  - Sorcerer gather power: a chosen "overspill" effect, not a random table.
  - Chain spells are not spent unless they chain.
  - Wizard cyclic spells are spent only at escalation 0 or odd.
  - Bard songs are sustained with a d20 each turn. Riffs fire after hits; miss-effect interrupts fire on enemy misses.
  - Cleric heal: twice per battle, once per round. Only one invocation per side per battle.
  - Spells are cast at the caster's level and add no ability modifier to damage.

### 33.3 Proposed features (system code in `scripts/systems/archmage/`)

Ranked by how often they come up at the table. Every item is togglable. A GM's client does the writes (`executeAsGM`). Nothing reveals hidden HP, hidden tokens or secret rolls.

**Every turn**

1. **Apply attack results** (`archmageApply`). A button on each attack card ("Apply to targets") does the following:
   - reads the system's per-target result from the card
   - applies hit damage, crit damage (multipliers add: double + double = triple) and miss damage; a natural 1 does nothing
   - adds 2e vulnerability from the attacker's level and the target's damage types
   - halves damage for resistance when the natural roll is under N, and stores that result for the attack's ongoing damage
   - applies the card's conditions and ongoing damage to the targets that were hit, with their durations (system issue #560)

   Options: automatic or button; the GM confirms. Damage type comes from the power's text or keywords. This is the 4e `damage-apply` pattern.
2. **Turn engine** (`archmageTurns`).
   - At the start of a turn:
     - death save with the 2e bands, applied
     - stunned hard save
     - grab damage from the grabber
     - barbarian rage roll (d12 + escalation)
     - bard song sustain
     - confused random-ally pick
   - At the end of a turn:
     - apply ongoing damage (resistance, crit first tick, mooks immune)
     - roll each save
     - remove the effect on a success
     - then expire timed effects

   This replaces clicking through the system's end-of-turn card. Options: roll for players or prompt them.
3. **2e conditions with teeth** (`archmageConditions`).
   - shocked: every d20 is rolled twice, keep the lower
   - hindered: a warning or block on powers other than no-trigger attacks
   - stunned and charmed: no actions, or no attacks; charmed ends when an enemy attacks
   - stuck and grabbed: block token movement, except teleport
   - two-weapon fighting: a natural 2 counts as a hit in 2e
   - shooting into melee: on a natural 1, a random engaged ally takes half damage
   - invisible target: a 50% check before the roll
4. **Mooks** (`archmageMooks`).
   - Group selected tokens into a mob with one HP pool.
   - Damage beyond one mook's HP kills the next.
   - Defeated tokens are removed or marked.
   - The mob is staggered when half its bodies are gone.
   - A tracker badge shows the bodies left.
   - Mooks are immune to ongoing damage.
5. **Escalation die extras.**
   - a per-monster "uses the escalation die" switch
   - escalation 0 counts as neither even nor odd
   - an effect snapshots the die when it is created
   - our Turn Announcer shows the die each round

**Every battle**

6. **Engagement and opportunity attacks** (`archmageEngagement`).
   - Adjacent hostile tokens count as engaged. 13th Age has no squares, but our tables use a grid and "next to" means adjacent.
   - Warnings when moving away, or making a ranged or non-close-quarters attack, would provoke.
   - A monster no-trigger opportunity attack button (roll N, keep best, no riders).
   - An intercept prompt for unengaged enemies that still have their interrupt.
   - Disengage counts the engaged enemies itself.
   - Built on the 4e Opportunity Attack Warning (§15) and Pathfinding.
7. **Actions and interrupt** (`archmageActions`). A small per-turn tracker: standard, move, quick and interrupt. A standard can be spent as a move or quick, and the interrupt lasts until the end of your next turn. It feeds the opportunity-attack and intercept rules, plus rally, combat assist and coup de grace.
8. **Rally, assist, fight in spirit** (`archmageRally`).
   - Rally button: the first in a battle is free; later ones need a quick action and an 11+ save.
   - Combat assist: a one-use +2 on the ally.
   - Fight in spirit: +1, or +2 for the first use each battle.
9. **End of battle and the arc** (`archmageArc`). A GM "End battle" button does the following:
   - clears conditions, ongoing damage and temp HP
   - resolves dying PCs
   - counts the battle toward the arc (4, or 3 hard; a retreat counts too)
   - runs a party quick rest: recharge rolls for everyone, skulls down to one, staggered PCs reminded to spend a recovery
   - when the arc is earned, offers a party full heal-up and new icon dice

   "Retreat" ends the battle and logs a loss.
10. **Usage rules the system misses.**
    - 2/arc never twice in one battle
    - arc/desperate on a failed death save or the last recovery
    - per-battle resources reset at combat start
    - extra uses that unlock mid-battle
    - use counts for monster actions
11. **Monster triggers.**
    - The GM gets a whisper when an NPC first becomes staggered, or meets an "escalation N+" or "first time each battle" condition.
    - Read from the action's text, with a list of the nastier specials.
    - Fits Encounter Visibility and NPC Health Bars, without leaking HP.
12. **HP-threshold targeting.** Many 2e control spells (wizard, bard, sorcerer) only work on targets with N HP or fewer. The caster gets a yes/no per target. Never the number, unless the HP would be visible anyway.

**Class helpers** (after the core, in the order the party's classes need)

13. **Fighter:** lose momentum when hit; the flexible-attack chooser locks out a second flexible in the same turn; Carve an Opening counter.
14. **Barbarian:** rage state (crit +4, misses deal double level); rage roll; Building Frenzy counter.
15. **Bard:**
    - The song sustain d20, with the final verse on a fail.
    - A reaction tray: riffs after the bard's own hits, miss-effect interrupts on enemy misses.
16. **Cleric:** heal counter (2 per battle, 1 per round); "for power / for broad effect" choice; one invocation per side per battle; Life and War domain passive reminders.
17. **Paladin:**
    - a smite pool (1 per battle + Charisma per arc)
    - Paladin's Challenge, a paired −4
    - Bastion damage split
18. **Ranger:** double attack (2d20, outcome by even/odd and hit/miss); Skirmisher's second turn (system macro); companion damage threshold and call-in save.
19. **Rogue:** Bravado gained automatically (natural-even initiative, first hit each turn); Sneak Attack or Rush Attack once per turn.
20. **Sorcerer:** gather power state (doubles the next spell) and the overspill choice; chain spells only spent once they chain.
21. **Wizard:** careful or reckless casting; cantrips per battle; utility slot; HP-threshold check (12).

**Generic features to check in `archmage`.** Most of ours declare no system and should run as they are: Turn Announcer, Damage Log, Encounter Report, NPC Health Bars, Defeat Automation, Token Tooltip, Combat Cards and others. Those limited to `["pf2e", "dnd4e"]` need an adapter: Roll Chances (hit chance against AC/PD/MD), Damage Estimate, Modifiers Matter and Party Load. Each gets a quick check before the first 13th Age session.

### 33.4 Open questions for the owner

1. Which classes are in the party? *Owner, 2026-12-16: no party yet (not played).* The class
   helpers (13–21) wait; the core (1–12) comes first.
2. Do the premium module's powers already have macros or Active Effects? In Foundry: open a few 2e powers (fighter flexible, bard spell) and check the Macro and Effects tabs.
3. Five skulls (the book's default) or four?
4. Engagement on the grid by adjacency (proposed), or set by hand?
5. Apply attack results automatically, or with a GM-confirmed button?
6. Recoveries: roll or take the average? The book lets the GM fix one per player.
7. Optional rules: three-battle arcs, base crit range 18+, crits doubling ongoing damage, honorable combat.

### 33.5 Notes for building

- System id `archmage`; features declare `systems: ["archmage"]` and check
  `CONFIG.ARCHMAGE.is2e`, so 1e tables stay untouched.
- The harness needs an `archmage` mock: card HTML as the system makes it,
  actors with `system.attributes.hp`, `recoveries`, `escalation`, AEs with
  `flags.archmage.duration`.
- Reading results: prefer the card markup listed in 33.1; re-run the
  system's `HitEvaluation` only if the markup proves unreliable.
- Before building, check how the system and the premium module write
  resistance and vulnerability text on monsters, so (1) can parse it.

### 33.6 Built (v0.96.0, owner 2026-12-16: "do the automation"; sheet mockups in another chat)

The owner will mock up new character sheets in a separate chat (the system's sheet "doesn't look
great"); the automation here does not touch sheets.

- Settings: a **13th Age** group with a **Core Rules** page (`archmage` category, NAV group).
- **Apply Attack Results** (`archmageApply`, `scripts/systems/archmage/apply.js`, card reading in
  `card.js`): item 1 of 33.3. "Apply to targets" on attack cards with targets (GM and the attacker;
  players go through `executeAsGM`). Per roll: hit / crit (×2) / miss / natural 1 (nothing), the
  defense read from "vs. AC/PD/MD" (lowest of several), a crit or a natural 1 as the system marked it;
  2e natural 2 with two weapons is a hit when the system flags it (`dc-reroll`). 2e vulnerability from
  the attacker's level; resistance from the Resistance field ("fire 16+", also all / energy / weapons).
  Conditions and ongoing damage from the Hit / Miss rows and from trigger rows, **checked per roll**
  (the system lights a trigger row for the card as a whole: "Natural even hit" would otherwise daze an
  odd-rolled target too); escalation rows follow the system's mark. Crits double the first ongoing
  tick; resisted ongoing damage is flagged (`flags.lucd20-automations.resisted`). Summary card to the
  GM and the attacker (GM only with a hidden target), Undo for the GM (HP, temp HP, created effects;
  the 2e skull the system adds at 0 HP is not taken back). Options: button or automatic, effects,
  vulnerability, resistance, crit ongoing, summary for everyone. Not yet: damage on trigger rows
  ("Natural 16+: +1d6 damage"), miss damage written as text ("damage equal to your level"), mooks.
- **Turn Automation** (`archmageTurns`, `turns.js`): item 2, the parts that need no player choice.
  End of turn: ongoing damage (×multiplier, then back to ×1; halved when resisted; mooks immune), then
  a save per save-ends effect, removed on a success. Start of turn: 2e death save bands for PCs at
  0 HP or less (16–19 / 20+ call the system's `rollRecovery`; a failure adds a skull and runs
  `rechargeDesperate`), the 2e stunned hard save. Death at negative half HP or the last skull. End
  and start run in order (a queue), so the cards come out in turn order. Not yet: grab damage, rage,
  bard songs, confused (they need the class / condition work).
- Test 93.

### 33.7 Mooks (v0.97.0, owner 2026-12-16: "continue with mooks")

`archmageMooks` (`scripts/systems/archmage/mooks.js`), item 4 of 33.3. GM-only, on by default.

- **The mob:** every visible, unlinked token of the same actor on a scene whose role (or second role)
  is Mook. Hidden tokens are left out (they are not in the fight yet, and overflow onto them would give
  them away); linked tokens share one HP and cannot form a mob. Two separate mobs of the same mook
  actor on one scene count as one (not handled; rare).
- **Overflow:** on the active GM's client, whatever applied the damage (our Apply Attack Results, the
  system's damage menu, the token HUD). When a mook goes below 0 HP, it is set to 0 and the rest
  carries on to the next living mook, the most hurt first, then the nearest. Several can fall to one
  hit, even out of reach. Damage is read from `updateActor` and `updateToken` (delta) against the last
  known HP; our own writes are not counted as damage.
- **Mob staggered:** once half the mob is down, every living mook gets Staggered, and none before. The
  system marks a single mook staggered by its own HP; that is undone after each change.
- **Card and tracker:** a card names the mooks that fell to the overflow, with how many are left. The
  combat tracker shows "living / all" next to each mook of a mob of two or more.
- Ongoing damage on mooks: already skipped by Turn Automation.
- Test 94.

### 33.8 Engagement and opportunity attacks (v0.98.0, owner 2026-12-16: "continue with engagement")

`archmageEngagement` (`scripts/systems/archmage/engagement.js`), item 6 of 33.3. On by default, for
everyone (the marks show on each client).

- **Engaged** = hostile tokens next to each other on a square grid (the tables use a grid; 13th Age
  itself has none). Friendly (1) against hostile (−1) dispositions; neutral tokens never engage.
- **Moving away provokes:** a step that takes the mover out of the squares next to an engaged enemy.
  Sliding around an enemy while staying next to it does not. Teleport-type moves (blink, displace)
  never do. A successful disengage check frees the mover from every enemy engaged at that moment, for
  the rest of its turn (combatant flag `amDisengaged`, keyed by round and turn).
- **Ranged attacks provoke (2e):** a power whose Range says "ranged" (not close-quarters), or a monster
  action named "R: …", made while engaged: every engaged enemy may attack. Option.
- **Who can't:** stunned, helpless, unconscious, grabbed or dead enemies, an enemy on its own turn, or
  one that already had a card against that creature this turn (combat flag `amOA`).
- **Marks while dragging:** the D&D 4e warning's look (a "!" on the enemy, an arrow to the square left),
  with the "shing". Players only get marks for enemies they can see.
- **Cards:** posted by the GM's client to the enemy's controllers (GM only when the mover is a hidden
  token). **Attack** targets the mover and rolls the enemy's melee attack (a monster's first action
  that is not "R:"/"C:"; a PC's basic melee attack), marked as a **no-trigger attack**: the card gets
  `flags.lucd20-automations.noTrigger` and Apply Attack Results skips its trigger rows. **Pass** closes
  the card. Not done: a monster's no-trigger attack rolling several d20s and keeping the best (it rolls
  its normal attack; the GM ignores the riders, which Apply already does).
- **Disengage:** when the system's check opens, a notice says how many enemies are engaged and the
  penalty (−1 for each beyond the first); the system's own dialog has the penalty buttons.
- **Not yet:** intercepting (an unengaged creature stopping a mover with its interrupt action), and
  "moving past" an enemy without ever being next to it. Both wait for the action tracker (item 7).
- Test 95.

### 33.9 Order agreed, and Conditions (v0.99.0, owner 2026-12-16)

**Order (owner: "Rules features first"):** the action tracker and intercept go into a 13th Age
**Action HUD**, built after the owner's mockups (done in another chat, with the sheet mockups). Until
then, the rules features that need no new UI, in this order: conditions (this), rally / assist / fight
in spirit, end of battle and the arc, usage rules, monster triggers, HP-threshold targeting.

`archmageConditions` (`scripts/systems/archmage/conditions.js`), item 3 of 33.3. On by default.

- **Shocked:** a shocked creature's attack text has every d20 term (d20, 1d20, 2d20kh) turned into
  2d20kl, on the system's throwaway copy of the item (wrapping `ItemArchmage#_handleFighterMomentum`,
  the step just before targeting; momentum's 2d20kh is replaced too, as the rule switches off extra
  d20s). The saves Turn Automation rolls use 2d20kl too (`d20For`). Not covered: skill checks, the
  system's own save / recovery buttons.
- **Hindered, stunned, charmed:** `ItemArchmage#roll` is wrapped. Stunned: anything asks first (a
  successful start-of-turn save allows one action). Charmed: attacks ask first (it ends when attacked: §33.25). Hindered: a basic
  attack (name with "basic"; a monster's first melee action) goes through as a no-trigger attack;
  anything else asks first. Asking, not blocking: the GM and players keep the last word.
- **Stuck, grabbed:** players can't move the token (core `movement-block`; the GM can, for a
  teleport or a forced move).
- **Confused:** at the start of its turn (active GM), a random ally within 6 squares is named as the
  target of its half-damage no-trigger attack; "no ally nearby" otherwise. GM-only when either token is
  hidden.
- **Invisible targets:** when an attack card with targets appears, the attacker's client rolls a d100
  per invisible target (50 or less: misses outright); the result is a card flag (`amInvisible`) that
  Apply Attack Results reads (outcome "missed (invisible)", no miss damage).
- **Shooting into melee** (in Apply Attack Results, option, on): a natural 1 with a ranged or
  close-quarters attack against an enemy engaged with the attacker's allies but not with the attacker:
  one of those allies, at random, takes half the hit damage (rounded up). In the summary and its Undo.
- Test 96.

### 33.10 Rally, Combat Assist, Fight in Spirit (v1.0.0, owner 2026-12-16: "rules features first")

`archmageRally` (`scripts/systems/archmage/rally.js`), item 6 of 33.3. On by default. Three entries in
the chat's Automations menu while an encounter runs (each has its own setting); the active GM's client
does the bookkeeping (GM request `archmageRally`).

- **Rally:** for the user's character (a token they control, else their assigned character; must be
  in the encounter, above 0 HP). The first rally each battle spends a recovery (the system's
  `rollRecovery`, which halves healing with no recoveries left); each later one first rolls a normal
  save (11+, save bonus, 2d20kl when shocked). A failure is recorded on the combatant (flag `amRally`
  {count, failRound}) and the next try is refused until the next round. The count lives on the
  combatant, so a new encounter starts at zero. Actions are not spent for you (no action tracker yet).
- **Combat Assist:** the targeted ally gets an effect (+2 to `system.attributes.attackMod.value`,
  flag `amAssist`). The ally's next chat card with a d20 (its attack, or any roll card) removes it. A
  save rolled by Turn Automation or a rally adds the +2 and spends it (`takeAssist`). The system's own
  save buttons and skill checks don't add it: the card says "+2", the player adds it. One at a time.
  Ends with the encounter.
- **Fight in Spirit:** shown to a player whose character is dead or not in the encounter (and the GM,
  acting for a player). Once per round per user: the targeted ally gets +1 to attacks, AC, PD or MD
  (a dialog asks which) until the round ends; the first use in a battle, by anyone, is +2 (combat
  flag `amSpirit`). A dying character (death saves) can't: it still has rolls to make.
- Test 97.

### 33.11 End of Battle and the Arc (v1.1.0, owner 2026-12-16: "continue with end of battle and the arc")

`archmageBattle` (`scripts/systems/archmage/battle.js`), items 4–5 of 33.3. GM only, on by default.

What the system already does (1.42.1), so we don't: on encounter deletion it clears PCs' temp HP,
deletes effects timed to the battle, and posts its end-of-battle effects card; `ActorArchmage#restQuick`
(recoveries until unstaggered, recharge rolls, per-battle powers back, 2e skulls down to one) and
`#restFull` (HP, recoveries, all powers, skulls, desperate flag, EndOfArc effects; the out-of-recoveries
penalty is redone by the system whenever recoveries change).

Added, on the active GM's client when an encounter that had started is deleted:
- **Harmful effects end** (2e): on each PC (not dead), the effects still there that carry a harmful
  condition (not dead / staggered / invisible), ongoing damage, a save-ends duration, or a negative
  change, unless Infinite / EndOfArc (the negative-recoveries penalty stays) or our assist / spirit
  bonus. Run 300 ms after the system's own step, deleting only what is still there.
- **Dying PCs** (0 HP or below, not dead) spend a recovery as if a death save succeeded.
- **Battle count** toward the arc: world setting `archmageArc` {arc, battles}; "battles per arc"
  option (4; 3 for hard ones). A GM-whispered card lists what ended, "battle N of 4 in arc A", and
  "the party has earned a full heal-up" once reached; buttons: don't count / count once / count twice
  (brutal), and Quick Rest for the party (the system's `restQuick` for each living PC of that battle).
- **Retreat** (chat menu, GM, during an encounter): confirm, flag the encounter, delete it; the card
  says it was a retreat (a narrative loss) and counts it.
- **Full Heal-Up** (chat menu, GM, outside an encounter): confirm (shows the count), the system's
  `restFull` for every living player-owned character, icon dice for the new arc through the system's
  own roller (`sheet.rollAndDisplayIconDice`, active icons; option), the arc number +1 and the count to
  0; a GM card names dead PCs (not healed) and heroes with no 5 or 6 (a consolation connection with a
  twist, GM's pick).
- Not done: potions restocked, casters re-choosing spells, connections lost reminders, honorable
  combat, the "staggered PC must use a recovery" choice (the system's quick rest spends until
  unstaggered).
- Test 98.

### 33.12 Usage Rules (v1.2.0, owner 2026-12-16: "continue usage rules")

`archmageUsage` (`scripts/systems/archmage/usage.js`), item 10 of 33.3. On by default.

Already in the system (1.42.1), so not ours: power uses counted on roll and a confirm at 0; cyclic
powers free on an even escalation die; recharge rolls; per-battle powers back at quick rest;
arc/desperate powers back once per heal-up on a failed death save (the system's and our Turn
Automation's both call `rechargeDesperate`) and when the last recovery is spent (`rollRecovery`).

Added:
- **Monster limited use:** NPC actions have no uses field. An NPC action whose name or description
  says "N/battle" (the system's monsters: "Limited use: 1/battle.") or "once / twice / thrice per
  battle" is counted per battle; using it past the limit asks first (DialogV2 confirm, GM keeps the
  last word). Unlinked tokens count separately (the item uuid includes the token).
- **2 per arc, never twice a battle:** a PC power with arc usage ("daily" or "daily-desperate") and 2
  or more uses asks first if it was already used this battle.
- Uses are counted by the active GM from each card's `flags.archmage.item`, in the encounter flag
  `amUses` {item uuid: count}; a new encounter starts at zero. The check wraps `ItemArchmage#roll`.
- **Per-battle resources:** when round 1 begins (once per encounter, flag `amUsageStart`), each PC's
  momentum, focus and bravado go to their default (0 if none); command points are left to the system,
  which sets them when the combatant is added.
- Not done: extra uses that unlock mid-battle (e.g. "at escalation 5+ you may use it again"), feats'
  own use counts, a use counter shown on NPC sheets.
- Test 99.

### 33.13 Monster Triggers (v1.3.0, owner 2026-12-16: "yes", go on to monster triggers)

`archmageTriggers` (`scripts/systems/archmage/triggers.js`), item 11 of 33.3. GM only, on by default.
The system keeps a monster's conditional abilities as text only. This reads the descriptions of an
NPC's traits, nastier specials, actions and powers (and a parenthesis in the name, e.g. "(1/battle
while staggered)"), splits them into sentences, and sorts each sentence by pattern:
- **staggered:** "when / whenever / the first time / once ... staggered" (not "if the target is
  staggered"; "not staggered at the start of its turn" counts as turn start);
- **while staggered:** "while (it is) staggered";
- **escalation N:** "escalation die is N+ / reaches N / becomes N" (not after "unless" / "until", not
  "N or below");
- **death:** "when ... dies / drops to 0", unless the subject is an ally, enemy, creature or mob member;
- **turn start:** "at the start of each of its turns".

GM-whispered cards: the sentence, with the monster and ability names, when it comes up:
- staggered and while-staggered lines when the system adds the Staggered status (its "automate HP
  conditions" setting; once per battle per token, ability and sentence, combat flag `amTriggers`);
- death lines when the system adds Dead;
- escalation lines when a new round brings the die (`ArchmageUtility.getEscalation`) to N for the
  first time in the battle;
- turn-start lines at the start of the monster's turn, plus its while-staggered lines once staggered.
Each kind has its own setting. Nothing about HP is shown; the cards are GM-only.
Checked against the system's 3,637 sample monster items: 46 staggered, 14 while-staggered, 32
escalation, 57 death and 58 turn-start sentences, almost all real triggers; some turn-start ones are
about an enemy engaged with the monster at the start of *its* (the enemy's) turn, which still reads
as a useful reminder.
- Test 100.

### 33.14 HP-Threshold Targeting (v1.4.0, owner 2026-12-16: "HP targeting next")

`archmageThreshold` (`scripts/systems/archmage/threshold.js`), item 12 of 33.3. On by default. The
last of the rules features agreed in 33.9; next come the Action HUD (after the owner's mockups) and
the class helpers (once there is a party).

- When an attack card with targets appears, its text (the system renders the target line at the
  spell's level) is read for "N hp / hit points or fewer" (N > 0), "fewer hit points than you"
  (the caster's current HP), or "control / HP threshold" (the bard's table: a GM setting, hit points
  for levels 1, 2, 3, … separated by commas; empty by default because the numbers are the book's).
- The active GM whispers the caster's player and the GMs one line per target: valid, or not valid
  (no effect). Never the target's HP. GM only when a target is hidden. Once per card (flag
  `amThreshold`).
- Apply Attack Results: a target over the line gets the outcome "not a valid target" and takes
  nothing (no damage, effects or miss damage). HP is read when the results are worked out.
- Mooks: each mook's own HP is compared (the book's rule for mobs not checked).
- Test 101.

### 33.15 Merged with the 4e branch (v1.4.1, owner 2026-12-16: "merge the 4e branch and release 1.4.1")

The release workflow releases from any branch. The 4e work of 7–12 December
(`claude/inspiring-wozniak-vf6nc7`, §31–§32, released as 0.97.0–0.100.0) and this 13th Age branch both
started from 0.95.2, so 1.0.0–1.4.0 (built from this branch) left that 4e work out. 1.4.1 merges it:
- PLAN: the 4e sections keep §31–§32; 13th Age moved from §31 to §33 (its code comments too).
- Catalog phases and tests: the 4e ones keep 86–92; 13th Age moved from 86–94 to 93–101.
- All 102 harness tests pass on the merge.
Before starting work in a new chat, branch from the latest release's commit, not from `main`, until
the branches are merged into `main`.


### 33.16 Sheets, chat cards and the attack flow (owner 2026-12-16; research done, mockups next)

The system's sheets waste space, its chat cards are unstyled and light-only, and attacks roll the
attack and the damage together. Research for the mockups is in `docs/design/13th-age/` (README =
the brief; style guide; the system's data paths and chat pipeline). Proposed:
- our own AppV2 sheets for `character` and `npc`, picked per actor, calling the system's roll methods;
- a two-step attack card: wrap `ItemArchmage#_rollRender` so only the attack rolls, then a "Roll damage" button;
- light "book page" and dark "plum damask" styles that follow Foundry's theme (owner 2026-12-16: plum damask, not the first "gilded night", which looked like 2d12).
Nothing is built until the owner picks from the mockups.

**Mockups** (`docs/mockups/13a-*.html` / `.png`, light and dark side by side; real 2e powers, spells, icons and numbers, effects worded short in our own words; hero names invented):
`13a-sheet-rail` (recommended), `13a-sheet-dashboard` (the official sheet's grid, for comparison),
`13a-power-cards`, `13a-chat-attack` (the message is the card; attack first, then "Roll damage" fills one
`Apply | ½ | ×2 | Heal` control per target, ticked conditions go on with Apply; GM vs player view),
`13a-npc` (paused until the owner sends the GMG PDF), `13a-chat-other` (saves,
recovery, death save, recharge, icons, rests, end of turn). Shared tokens: `13a-base.css`.

Questions for the owner:
1. Sheet layout: power rail or dashboard?
2. Damage: one roll shared by every target hit (the system today, drawn) or one per target?
3. The attack card grows in place (drawn) or posts a separate damage message?
4. Can the attacking player press Apply, or only the GM? (Today: the attacker can.)
5. When a GM shows an NPC sheet to players, hide its defenses too? — Yes: with the limited permission only picture, name and description (§36.6).
6. Mob of mooks: our own flag, or count the tokens sharing the actor?

Owner feedback on the mockups (2026-12-16):
- NPC sheets waited for the Gamemaster's Guide; built from the owner's monster compendium instead (§36.6).
- Cut what isn't needed: "From natural even hit", "(not lightning)" and the like. Look for repeated
  information (the owner pointed at Wikipedia's "Signs of AI writing" as the kind of padding to avoid).
- No round pills for damage types or conditions ("dazed · save ends"); they don't fit.
- The power name showed twice (message header and card band): the card *is* the chat message,
  merged with its header, not a template inside a chat box.
- The Apply button and the damage buttons need a better, tidier section.
- Examples use real 2e content (class powers, spells, monsters from the books), not invented names.
- Power text is shown **as the system stores it**, field by field (`target, attack, hit, hitEven,
  hitOdd, crit, miss, missEven, missOdd, always`, feats; order from the system's `power-fields.mjs`),
  never rewritten per power. Only field labels are ours ("Even hit" for `hitEven`, for every power).
  Condition tick boxes come from the system's `effect-link`s (condition + duration). Collapsed sheet
  rows show a generated summary (action, attack line, dice, damage type), no effect text.
  Long text fades after one or two lines; a click opens it and closes it again (as PF2e and 2d12 do).
  To check in Foundry with the 2e module (the mockups assume the 1e compendium's shape): which field
  holds "Special" and breath text; whether spells keep base dice in `hit` with `spellLevelN` rows
  (the sheet mockups show the row for the caster's level; Roll damage must roll that row); and
  whether flexible attacks are `trigger` + `effect`.

### 33.17 Built: 13th Age Chat Cards (`archmageCards`, v0.97.0; owner 2026-12-16: build the approved mockups)

`scripts/systems/archmage/cards.js`, `styles/archmage-cards.css`, test 102. On by default, "Look" page.
- **The message is the card.** At render time only (`renderChatMessageHTML`): our header (speaker portrait,
  name, Foundry's own time and delete moved in; then the title, usage and the escalation die at roll time) on
  a band in the usage colour; Foundry's message header, the system's card title and its tag footer hidden.
  Switched off, a re-render gives the system's card back (stored content is never restyled).
- **Power text as stored**, the system's own rows with one label per field (`LUCD20.Archmage.Cards.Field.*`);
  two lines then a fade (measured), a click on the text opens / closes every field. The target names the system
  appends to the Target / Hit / Miss rows are removed (they are in the target rows, and named hidden tokens).
- **Attack first, damage second** (option `damageStep`): `ItemArchmage#_rollRender` is wrapped; dice formulas in
  always / hit / hitEven / hitOdd / crit / miss / missEven / missOdd / hit1–5 / spellLevelN become
  `span.lucd20-dmg[data-formula]`, resolved with the roll-time roll data (so `@ed` is fixed then); flat values
  and "N ongoing X damage" stay for the system. Flag `archmageCard: { ed, held, rolled }`. "Roll damage" (GM and
  the author) rolls each formula once and writes the inline rolls into the same message.
- **Per target**, inside the Attack row (so the system's context menu on the attack rolls, Reroll included,
  still works): d20, token, total vs defense (GM-only number), HIT / MISS / CRIT / FUMBLE; after the damage,
  tick boxes from the effect links that fire for that roll and `Apply N | ½ | ×2 | Heal` (½ rounds up), the GM's
  HP preview, notes (crit, vulnerable, resisted) GM-only; applied, one line with Undo for the GM; "Apply all" with
  several targets. Players: hidden tokens left out, names by the token's name display ("Unknown creature"), no
  HP, defense or resistance, Apply without the number on creatures they don't own.
- **apply.js refactored**: `applyEntry` / `undoRecords` are the only writes; `applyMessage` (button and summary,
  used while the cards are off) and `applyTargets` / `undoTarget` (per target, `archmageTargets.<roll index>` on
  the message, GM request `archmageApplyTargets`) share them. With pending damage nothing applies; automatic
  mode waits for Roll damage. Test 93 switches the cards off to test the button.
- **Other cards** restyled from the system's markup: saves (Save N+, Saved / Failed), death save (dark red band,
  skulls from the actor), recharge (power name, Recharge N+), icon dice (5s / 6s gold in 2e), recovery
  (recoveries left), rests, skill checks, end of turn (name · duration per effect, the system's buttons), and our
  Turn Automation / summary cards. The skull row and the recoveries are the actor's now, not at roll time.
- Not done: mook mob ("kills 3"), reroll link on a miss (mockup §5), the opportunity-attack card, the
  escalation line between rounds.

### 33.18 Built: 13th Age Character Sheet (`archmageSheet`, v0.97.0)

`scripts/systems/archmage/sheet.js`, `templates/archmage/sheet.hbs`, `styles/archmage-sheet.css`, test 103.
**Redrawn in v1.10.0, see §36.** The "power rail" layout (owner confirmed 2026-12-16; the dashboard stays a mockup). An AppV2 sheet for
`character`, not the default: picked per actor ("LucD20 13th Age"); switched off it is unregistered and open
copies close. Reads the system's data paths, writes stored fields only, rolls through the system's methods
(item roll, recharge, saves, recovery, rests, disengage, icons). Power rows are generated from the fields and
expand to the full stored text (two lines, fade, click). Our flags: `turn` (turn strip), `rallied`, `pinned`.
Unsure: coins shape (`system.coins.<k>.value` written), 2e incremental keys `classFeature`/`md`/`pd`.
NPC sheet: §36.6.

### 33.19 Merged with the 13th Age look branch (owner 2026-12-16: "pull claude/stoic-allen-0vtzht as well")

`claude/stoic-allen-0vtzht` (the sheet and chat card chat: research, mockups, `archmageCards`,
`archmageSheet`, fonts, styles) started from 0.96.0. Merged here, both sides kept:
- `apply.js`: their shared writes (`applyEntry` / `undoRecords`, the per-target control's
  `applyTargets`, `pending` damage before Chat Cards' damage step) with this branch's no-trigger
  attacks, invisible targets, HP thresholds and shooting into melee (into melee: still only on the
  "Apply to targets" path, not on Chat Cards' per-target control).
- Their PLAN §31.7–31.9 are §33.16–33.18; their tests 87–88 are 102–103 (test86's change went into
  test93); catalog phases 102–103; the "Look" settings page kept.
- Their branch's version 0.97.0 was never released (the 4e branch had the tag). Not released yet.
- All harness tests pass on the merge.
- Rally is one record (owner: "make them become one"): the sheet's own `rallied` mark is gone. The sheet
  reads Rally, Combat Assist, Fight in Spirit's combatant flag `amRally` (`rallyState`: free while none
  this battle, "Save 11+" after, that button disabled after a failed save this round), and both its Rally
  buttons rally through that feature (`rallyActor`). Outside an encounter, or with Rally off, the sheet's
  button opens the system's recovery dialog as before. The sheet redraws when the record or the round
  changes.

### 33.20 Everything in `main` (v1.5.0, owner 2026-12-16: "then merge")

`main` fast-forwarded to this branch, which by then held every other branch (the 4e work, the look
branch and the older ones). From now on new work branches from `main`, and §33.15's advice to
branch from the latest release no longer applies.

### 33.21 Repairs after the first Foundry test (v1.5.1, owner 2026-12-16: "it looks very broken"; plan made on Fable, owner: "go ahead")

The owner's first test of the cards and the sheet in Foundry (V14, archmage 1.42.1, dark theme). Causes found:
- **Tabs did nothing**: `data-action="tab"` is ApplicationV2's own action (it calls `changeTab`, which throws
  "You must pass both the tab and tab group identifier" without `data-group`); ours never ran. The same was
  true of the 4e Party Stash. Both now use `showTab`. Foundry also handles `close` and `toggleControls` itself.
- **Card text broken ("Ef / fe / ct")**: the sheet's stylesheet had unscoped rules whose class names the cards
  also use (`.l13a-dd` made each card field a flex row). Rule now: every selector in `archmage-sheet.css` names
  `.l13a-sheet` (unscoped ones got `:where(.l13a-sheet)`, so their weight is unchanged), every one in
  `archmage-cards.css` names `.lucd20-13a`; `tools/harness/tests/lint-13a-css.js` checks both, and the reserved
  action names.
- **Sizes 1–3 px off (portrait frame lost its bottom edge)**: Foundry sizes every box `border-box`; the mockups
  and the harness were content-box. The sheet and the cards declare `content-box` for themselves, so the
  mockup's sizes hold in both.
- **The system's chat CSS** still reached the cards: its `#chat-log .message` rules (an ID: background, font,
  `p` margins; answered with `:not(#l13a-none)`), the roll links' hover scale, the purple effect-link underline,
  the trigger rows' underline. Reset in `archmage-cards.css`.
- **Foundry's own buttons, inputs and checkboxes**: the sheet's button reset now covers display, gap, hover and
  shadows; the sheet and the card tick boxes are drawn by us (the mockup's `.ck`).
Also changed:
- A block field's label runs into its first paragraph ("Effect As a free action…"); a row whose label is no
  stored field ("1d6 Improved Sneak Attack Damage") runs in too (class `l13a-run`, still lit per roll).
- **An attack with no targets** gets one row per d20: the die, the total and "vs AC" (owner: "first option").
- **Retarget** (owner: "add a target button on all cards so we can retarget", as 2d12 does): a crosshair button
  on the Target row of every attack card (GM and the author, until a target has been applied). The card's
  targets become the user's targets; its d20 rolls go to them in order (`readAttackCard`), a target past the
  last roll gets none (a notice says so), and the old names the system wrote after the Target text are removed
  from the stored content.
- The sheet: a click anywhere on a power row, or on an open card's header, opens / closes it. HP: the field is
  sized by `field-sizing` where the browser has it (no gap before "/ 30").
- The ability score tag stays upper left (owner).
Harness: the mock ApplicationV2 handles `close` / `tab` / `toggleControls` as Foundry does;
`foundry-core-standin.css` and `archmage-system-standin.css` (hand-written approximations, loaded unlayered,
which is stricter than Foundry) are loaded by tests 102 and 103, whose pages also carry both stylesheets; one
chat column has `id="chat-log"`. With the stand-ins the sheet renders pixel-identical to the content-box harness
except the harness's own window frame.
Not done: delegated chat listeners (the card's listeners are per render; the owner's DOM showed the click works);
whether V14 loads module CSS in a cascade layer or still has `#chat-log` is not known here (both handled).

### 33.22 Audit, first batch of fixes (v1.5.2, owner 2026-12-22: "Fix the first batch")

The 13th Age code was audited (five auditors, then four independent ones checking every finding against the
code and the Hero Core book). Not seen in Foundry: "check" marks what the owner has to confirm there.

Fixed:
- **UUIDs as flag keys** (§26.6 again): `amUses` is now `[{ item, count }]`, `amInvisible` `[{ target, roll,
  missed }]`. Before, monster N/battle, 2 per arc and the invisible 50% miss most likely never worked. The
  mocks of tests 96 and 99 now expand dotted keys as Foundry does.
- **Mooks:** overflow is dealt one step after the other, and a hit landing while our own write is under way is
  added back; Apply waits for it before the next target. A hidden mook's damage no longer spills into the mob.
- **Apply / Undo:** one request after the other on the active GM's client (no double damage). Undo takes back
  differences (`dhp`, `dtemp`, the mob's overflow in `others`), so later damage and healing stay; never above
  the maximum. Undo goes through the active GM (`archmageUndo`). Cards applied before 1.5.2 undo the old way.
- **HP thresholds** are read from the Target row, or another row worded "target / enemy / creature with N hp or
  fewer" (trigger, monster attack line, spell level); never from Hit, Miss or natural-roll rows. "34* hp" is the
  bard's table at the caster's level: with the table setting empty it is only checked for a level 1 caster.
- **`onTurns`** (shared with PF2e) tells each turn's start and end once per round: Previous / Next Turn, or a
  combatant added above the current one, repeats nothing.
- **Sheet:** a redraw waits while a field is being typed in or a text editor is open (our buttons redraw at once).
- **Leaks:** the Disengage hint counts only enemies the player can see; the system's target names are cut from the
  Target row by position, not by looking for the names ("Goblin (1)", renamed, deleted).

The findings left open here were fixed in v1.5.3 (§33.23, medium) and v1.5.4 (§33.24, the rest).
- "Charmed ends when an enemy attacks you" (§33.3 item 3): built in v1.5.6 (§33.25).

To check in Foundry: `game.combat.getFlag("lucd20-automations", "amUses")` after a monster action is a list and
the next use past the limit asks; deleting the current combatant (the next creature may get no start and no end of
turn); a mook below 0 from the token HUD or the system's damage menu spills over (is HP clamped at 0?); an
Observer can switch sheet tabs; a long chat log keeps its order after a reload with Chat Cards on; a text
editor on the sheet saves and closes; recharge on Recharge/Desperate powers.

### 33.23 Audit, medium batch (v1.5.3, owner 2026-12-22: "Fix the medium batch")

- **×2 on a crit** is triple damage, not quadruple; the vulnerability bonus is added once whatever the multiple.
- **Vulnerability on a miss:** added although the miss deals nothing else, when the attack deals damage on a hit. An
  attack that deals no damage at all gets no bonus (owner, 2026-12-22: "No bonus, keep it").
- **"Miss: Half damage"** is applied (half of the Hit row's damage, rounded up). It was not automated before.
- **Hit or miss is settled when the card appears** (message flag `archmageOutcome`, a list per attack roll: target,
  hit, under the HP threshold; never a defense, players can read flags); after Retarget, the changed rolls again. When the defense
  has changed since, the GM's row leaves it out. Vulnerability and resistance are still read when applied.
- **Roll damage** shows while a target needs a formula: a half-damage miss, or a row no roll decides ("Always").
- **Automatic mode** waits for the roller's client (flag `archmageReady`, after its invisible roll and no-trigger
  mark; `addCheck` in card.js), at most 4 seconds.
- **Mobs:** bodies hidden by Defeat at 0 HP count, and so do dead mooks deleted during a started combat (combat flag
  `amMookGone`). Overflow still carries on when the struck mook is hidden first.
- **Encounter Report:** a 13th Age adapter (`archmage/encounter-report.js`): Apply, Chat Cards, the mob's overflow and
  ongoing damage name their source. NPC HP is counted down to 0 only. The system's own damage menu gives no source:
  still "missed". Undo shows as healing without a source; the damage stays counted.
- **Encounter Report, every system:** attacks, saves, natural 20s and moves were added up as damage without an amount,
  which made that creature's numbers NaN.
- **Dark theme:** totals, formulas and labels on a lit row in dark ink. **Sheet, Edit mode:** a click in an ability
  score no longer rolls it; one field for the HP maximum (in the rail).

To check in Foundry: automatic mode with an invisible target; "Miss: Half damage" cards; the ability circles in Edit
mode; the Encounter Report's 13th Age names after a fight with an unlinked monster; deleting dead mooks in a fight
(does the mob keep its count?).

Known limits: new mooks of the same actor dropped into the same fight count with its deleted bodies; a body deleted
while the GM views another combat is not kept; an attack that misses by the invisible roll is a hit in the report's
attack count; an Apply that takes over 2 seconds to write can end up as "missed" damage.

### 33.24 Audit, the rest (v1.5.4, owner 2026-12-22: "Fix the smaller ones")

- **Resistance and vulnerability texts:** lists ("fire and cold 16+", "damage 16+ to fire, holy, and necro"); plain
  "damage N+" is all damage; "necro" and "negative energy" are one type (`canonType`). A row's damage is the roll the
  text calls damage, not simply its first.
- **Apply:** each target is recorded as soon as it is applied, so a failure keeps the others' Undo and leaves the
  failed row open; targets nothing happens to are not marked applied; a request without a sender is refused.
- **Names on our other cards** (opportunity attack, threshold, summary, mook overflow) follow Chat Cards: "Unknown
  creature" is stored when the token's name display hides the name, and the GM's (and owner's) client puts the name back
  when it draws the card (`nameHTML`, `mountNames` in card.js). What a target resists or is vulnerable to is
  never in a summary a player gets: the GMs get a card of their own. Turn cards still name combatants, as the combat tracker does.
- **Chat Cards:** a trigger row lights only for rolls it does something for (not no-trigger, invisible, over the HP
  threshold; players: not for hidden targets); heroes are always named; Roll damage pressed by two people keeps the first
  roll; the cards in the log follow Apply being switched on or off; a card applied by the summary button reads "applied";
  the HP preview follows the creature; one mook at half HP isn't called staggered; the fade is measured when the chat is
  shown; only messages in the log are drawn again; Retarget rolls for new invisible targets, checks the HP threshold
  again, and says when there are more rolls than targets.
- **Opportunity attacks:** called off (or no attack possible), the card stays open and the next attack keeps its riders;
  charmed and confused creatures get none; stepping into an enemy's square isn't leaving; "CQ:" actions are told
  apart, and a monster with no melee attack uses its first close-quarters one; a PC without a basic melee attack gets
  an at-will melee power, never a limited one; only the enemy's player or the GM can close the card.
- **Conditions:** the no-trigger mark of a hindered creature's basic attack no longer needs Engagement; a grabbed hero can
  move after a successful disengage that turn; no confused card for the dying or dead.
- **Turns:** no saves after ongoing damage killed the creature; feats that let a hero die later (two-thirds, 75%) are
  read from the active feats' text (`deathShare`), on the sheet too. `onTurns` (PF2e as well): when the combatant whose
  turn it is gets removed, the next one gets its start and end of turn.
- **Several encounters:** uses, staggered / death triggers, rally and assist go to the encounter the creature is in
  (`combatFor`). Rally and assist check that the sender owns the character.
- **Per-battle resources** are reset when a hero joins an encounter that hasn't begun, so bravado from the initiative
  roll stays; at round 1 only for heroes not reset since their last battle.
- **Battle card:** after a full heal-up its count buttons change nothing. **Triggers:** two sentences of equal length in
  one ability both fire.
- **Dice Stats and the Encounter Report's natural 20s** read the dice inside power cards (`core/message-rolls.js`, a
  reader per system). A GM's roll against a hidden token goes to the GM-only pool.
- **Sheet:** ▲/▼ for effects of V14's `type: "add"`; collapsed rows leave out GM secrets for observers and read entities and
  `@UUID` links; attack bonuses with `max()`, pools and extra dice; an emptied number field goes back (temporary HP: 0);
  Edit mode shows and saves the stored name, kin, class and level, not what effects make of them; right numbers in the
  One Unique Thing; tabs wrap in a narrow window; Temp HP tooltip; quick off / on stays registered; observers can use the
  tabs even if Foundry disables buttons.

To check in Foundry: calling off an opportunity attack (say No to a question) leaves its card open, and a normal one
closes it; deleting the creature whose turn it is starts the next one's turn once; a hidden-name token's cards read
"Unknown creature" for players and the name for the GM; a barbarian's or sorcerer's later death is read from the feat.

**Elevation counts for engagement** (v1.5.5, owner 2026-12-22: "Use elevation"): measured in grid squares like the map
distance. One square up or down is still engaged, two aren't; a creature is as tall as it is wide. Moving up or down out
of reach provokes as any move away does. Shooting into melee, the ranged-attack provocation and Disengage follow it.
To check in Foundry: changing the elevation (Token HUD, the elevation keys, dragging) posts the opportunity attack card
when it takes the token out of an enemy's reach.

Not proven, not changed: the last
skull gained by dropping to 0 HP; the Recharge/Desperate button on the sheet.

### 33.25 Charmed ends when an enemy attacks (v1.5.6, owner 2026-12-22: "Build 'charmed ends when an enemy attacks'")

- Part of Conditions (option "Charmed ends when attacked", on). When an attack card appears, the active GM's client
  removes Charmed from every target that got an attack roll from an enemy, hit or miss, and posts a line in the chat
  (GM only for a hidden token; "Unknown creature" when the name is hidden).
- Enemy: friendly against hostile, as for engagement. An ally's or a neutral creature's attack ends nothing.
- A charm the attack itself puts on stays: only the effects there when the card appeared are removed. An effect that is
  more than Charmed loses only that part. Retarget: the new targets lose it too; the old ones don't get it back, nor
  does Undo restore it (the attack was made).
- Damage without an attack roll (ongoing, HP typed in) ends nothing.
- Numbered 1.5.6 because v1.6.0 (2026-12-16) is the Combat Tracker Window from another branch; merged in v1.7.0.

## 34. PF2e: height while an area is placed (v1.8.0, owner 2026-12-23: "2d12 did an amazing 'area height placement', you should get from it, and adapt for 2e")

Taken from the owner's `2d12` repository (its v0.0.931: `areaplace.mjs`, `areageom.mjs`, mockup
`foundry/mockups/area-height-live`, side view A) and built as part of **Effect Areas** (`pf2eAreas`, option
"Height", on, GM). Rules and details: ledger §20c; code `systems/pf2e/area-height.js` (pure geometry, the side
view) and `area-place.js` (placing); test 108.

Kept from 2d12: Q lowers and E raises; the filled squares are the ground covered at that height, a dashed edge the
widest reach; a small bar with the height; the side view with who is hit, above or below and the distance; around a
creature the area is at that creature's height; unseen creatures are never shown; only creatures the height reaches
are targeted.

Changed for PF2e:
| 2d12 | Here | Why |
|---|---|---|
| Its own placement and squares | Foundry's `placeRegion` and PF2e's own squares; height only takes squares away | On its own level an area is exactly what PF2e draws (tested for bursts and emanations of 5–60 ft, cones in 8 directions, lines) |
| Round bursts, 1-2-1 diagonals | PF2e's 5-10-5 count in three directions (a diagonal in all three 1.75, as PF2e's own helper) | One count for the map, the targets and the range |
| Burst, Emanation, Line | Also cones, cylinders (as tall as the spell's text says, else no limit) and cubes | PF2e's shapes |
| A Line stays level | Q / E aim a cone or line up or down; pointed at a creature you see it aims at that creature by itself | Flying casters and breath weapons |
| Heights in squares | Feet | |
| "Too far" can't be placed | The distance turns red, still placeable | PF2e doesn't stop it; feats change ranges |
| The bar in its HUD, the side view over it | The bar over the hotbar, the side view to its right, faint under the pointer | Off the middle of the map |

Not taken over: Line of Effect to the origin (2d12 refuses the spot), ties of a Line, "You too" (the area window
already has "Include me").

To check in Foundry **(verify)**: PF2e's blue fill shrinking while Q / E are pressed and staying so once placed
(`_getCoveredGridSpaceOffsets` + `refreshGeometry`); Q / E not doing anything else while placing; the bar's place
over the V14 hotbar; an emanation snapping to its caster (its base's x / y = the token's).

## 35. 13th Age 2e: character builder (owner, 2026-12-30: "an intuitive character builder … a button clicked and we go through the character creation process") — built (v1.9.0), to be tried in Foundry

Order agreed with the owner: read and organise the rules, settle them, mock up the screen, then build.

**Where the rules are.** Eight reader agents, then four independent checks against the book, the official module
and printed pages the owner sent. The notes and machine-readable data are private (`lucd20-personal`,
`notes/13th-age-2e/character-creation/`, start at `flow.md`); no book text comes here.

**Source of the entries: the owner's official module `13th-age-core-2e` 1.2.0**, taken by item id, never by name.
No compendium of our own. All but three class entries have an item, and those three are rules or choices. The
module has no import code, so the builder does what its nine "SHEET_SETUP_INSTRUCTIONS" items ask of the
player: sheet flags, recovery die, base AC, uses, ticking feats, `overridePowerLevel`, familiar and utility menus.
Known faults in the pack are patched while importing, only while the faulty value is still there. The packs hold no
ordinary weapons or armor and the ready-made heroes no backgrounds, icons or unique thing: we fill those.

**Proposed steps** (each can be reopened; later steps are re-checked; an unfinished hero can be saved):
class (with bard/ranger melee ability, cleric Armor or Vestments) → kin and kin power → abilities → talents and
their choices → powers (hidden where a class picks none) → feat → One Unique Thing → backgrounds → icons → gear →
review. Reasons: talents change the number of powers (Flexible Attack), armor (Heavy Iron), background points
(Knowledge) and depend on icons (four talents); a feat needs its talent or power.

**Reading rule.** The converted book text shuffles columns; where a level or a feat's place looks odd, the module
or the printed page decides.

**To test in Foundry before building** (macro `tools/foundry-checks/13a-builder-check.js`, run once as GM; it reports
and cleans up; a player's rights to be tried separately): whether an item's effects apply on their own when it is added; whether
items created by script bring their linked items; the order in which the system writes base stats from the class
name; whether players can run the packs' macros.

**Decided (owner, 2026-12-30):** where book and module truly differ the book wins (clear misprints excepted); armor
and shield attack penalties also apply to spells; a paladin's scimitar is d8 heavy/martial; the first version
makes level 1 heroes only, levelling up comes later; the private notes are on the branch
`claude/13th-age-builder-notes` of `lucd20-personal`, not on its `main` (which deploys). Smaller gaps: plainest
reading, the GM can override.

**Mockups** (2026-12-30, `docs/mockups/13a-builder-*.html` / `.png`): `13a-builder-guided` (A: step list, one step
in the middle, live hero on the right; dwarf fighter with Flexible Attack) and `13a-builder-sheet` (B: the sheet with
numbered glowing slots and a picker beside it; human paladin with Evil Way). Recommended: A, with B's full text on
every choice, "Needs / Changes" lines, and the name at the start instead of at Review. **Owner's pick (2026-12-30): A with those
parts of B.**

**Foundry checks done** (owner ran the macro, 2026-12-30: Foundry 14.368, archmage 1.42.1, core module 1.2.0):

| Checked | Result | So the builder |
|---|---|---|
| Hero created with class and base stats together | Ours stay; the system fills nothing in | creates the hero in one call and writes every base itself |
| Class name set later by an update | The system fills AC, hp, recoveries, die (fighter AC 16 = heavy and shield) | writes ours after the class in a separate update when an existing hero changes class |
| Shield box | Does not change AC | adds the +1 to the AC base and ticks the box |
| Current hp and recoveries | Stay at 10 and 8 | writes them to the maximum |
| Items with effects (Shield of Faith, Extra Tough, Rage) | Listed as active, but no number changes | needs no protection against them |
| Linked items | Come along by themselves when created by script, two steps deep, no window | empties `system.children` on the copies, adds only the chosen ones, then links them; else doubles and full menus |
| `@rsc.frenzy`, `@rsc.smitebonus` missing | Count as 0, no error | needs nothing at level 1 |
| Uses | Skulduggery 2, Ghost Sound 1, maximum stored as a formula | sets the uses from the formula |
| `dexToCha`, `dexToInt`, `strongRecovery` | AC only; AC, PD and initiative; +3 on the recovery | ticks them where the rules say so |
| Negative Con | hp ignores it (Con 8: 21, the book's sum is 18) | corrects it with `hp.extra` (only rolled or bought scores get there) |
| `_stats.compendiumSource` | Kept | sets it and recognises its items by it |
| Damage tables | "Sneak Attack Damage (2e)", "Rush Attack Damage (2e)" and "Sword Way Damage" exist; both old links resolve | may point to them by name |
| Who may create actors | Assistant and GM only | lets the GM's client create a player's hero and gives the player ownership (`executeAsGM`); without a GM online the button says so |

Still to try with a real player: opening the packs and the 13 items with a macro.

**Mockup round 2** (2026-12-30): `13a-builder-guided.html` redrawn as chosen (PNGs `13a-builder-guided`, `-2`, `-3`): whole
effect on every choice, "Needs / Changes / Closed because" lines, name and portrait on top of the hero panel from step 1;
new screens for cleric Armor or Vestments, a wizard's spells, Evil Way waiting for its icon, and steps left for later.
For the build: when a list is only full, say so once instead of on every row; keep "Closed because" for real reasons.

**As built** (feature `archmageBuilder`, on by default; `scripts/systems/archmage/builder.js` and `builder/`):

- `data.js` tables (ids, numbers, own labels; made from the private notes, no book text), `rules.js` pure rules (no
  Foundry), `text.js` entry text read from the owner's packs with the hero's numbers filled in, `create.js` the actor
  and items, `app.js` the window, `drafts.js` unfinished heroes.
- "Build a Hero" stands in the Actors tab; without the core module it says what is missing. An unfinished hero is
  **not an actor**: it is kept in the user's flags (up to 12) and shows as a Continue card in the Actors tab. A made hero
  is opened again from its context menu; items the player added by hand stay.
- Feats that the module asks the player to type in by hand are written into the copies (Lay on Hands uses, Grim
  Determination's critical range, Soundburst's targets and so on).
- The companion is an actor of its own with only the chosen animal's entries.
- Checks: `tools/harness/tests/test109.js` (made-up packs; `PACKS=<dumps>` for the owner's), and every number and item
  compared with the 18 ready-made level 1 heroes; the differences left are the decisions above or the pack's misprints.
- **Two reviewers checked it** (rules; code and window). Fixed from that: thrown weapons add Strength only for barbarian,
  fighter and paladin; a sorcerer's familiar has one ability, Tough only through the feat; Wild Breath and Surging need a
  spell that lists them; Two-Weapon Technique's +1 AC, Never Say Die's sixth Skull, Smooth Talk's Social Skills, uses and
  recharges changed by feats; Further Backgrounding raises every background's maximum; a paladin's AC uses Dexterity
  when it is higher than Charisma.
- A Strength melee ranger's extra recovery, d10 and free shield **need Strength 17** (owner, 2026-12-30: the module's
  text; the owner's older book text has no minimum).
  The publisher's errata page (pelgranepress.com, "13th Age 2E Errata & Typo Notes", posted 2025-11-03, text of March
  2026; owner's hint) doesn't mention it. Of its corrections only one changes a level 1 hero: Judgment deals level x 3 on
  a miss (patched). Rogues without two weapons and the sorcerer's spear penalty on spells were already right. The owner's
  book text predates that page.
- Trust: a player's request can only make a new hero for that player (the sender's id comes from their client); a GM
  creates on their own client, and changing a hero runs on its owner's client. `repair()` rebuilds every state from
  allowed values, so a crafted one can't bring markup or impossible scores. A failure leaves no half-made hero.
- Changing a hero: new entries first, then the old go. Name, portrait, One Unique Thing and backgrounds are read from the
  sheet; a custom resource and the potion stay; an earlier companion stays, another animal is a new actor.
- Known limits: Utility Spell at most twice; Rugged on a d12 class is 2d6, which the sheet can't hold (Review says so);
  Heritage of the Sword's damage is by hand (Review says so).

Later: levelling up.

## 36. 13th Age 2e: one look for the hero builder and the character sheet (owner, 2026-12-31) — builder and sheet built (v1.10.0), monster sheet built (v1.11.0), to be tried in Foundry

After the first try of the builder (v1.9.2) the owner found the font hard to read, numbers and words misaligned and the
window "too bare", and wanted the patterned strip on top gone. Mockups A–C, then D: "C is very good … I also really like
the way the class and icons part of B look", approved for the builder **and** the character sheet, with two changes:

- **No textures.** The damask around the page "pollutes": the background is plain dark red, everywhere.
- **No PD / MD lines** under the abilities; hovering a shield says which three abilities it counts and the middle one.

**Rules of the look** (`styles/archmage-gold.css`, `scripts/systems/archmage/look.js`, used by both windows):

- One look, whatever Foundry's theme. Black, dark red and gold around a framed page; reading pages are parchment, picture
  pages (Class, Kin, Icons) are dark with gold banners.
- No text under 14 px, running text 15–16 px, whole-pixel sizes, contrast at least 4.5:1. Metamorphous for titles,
  Alegreya SC for headings, Source Serif for text, Source Sans for numbers and controls (`assets/fonts/13a/`, OFL).
- Filled colours for usage: green at-will, red battle, blue arc, purple recharge and cyclic, grey spent.
- **The paintings, banners and icon symbols are the owner's**: shown from the installed module `13th-age-core-2e` and never
  copied into this repository. Without that module the frames stay and everything can still be clicked.
- The chat cards keep their own look (`archmage.css`).

**Builder** (`builder/app.js`, `archmage-builder.css`): 1160×800, hero on the left, page in the middle, steps as tabs on
the right; an icon's banner adds a point, a list under it sets the tie.

**Sheet** (`sheet.js`, `sheet.hbs`, `archmage-sheet.css`): 1060×820. Left: the actor's picture (a class painting while it
still has a stand-in), name, level, HP, recoveries, defenses, initiative, abilities, escalation die, conditions. Right:
tabs, icons with their dice, advances, Edit. Every function of the "power rail" stays. Moved: One Unique Thing to Icons &
Backgrounds and Notes, effects to Gear; on Features the whole text stands open. An icon named as in the books gets its
banner; any other name shows without a picture.

### 36.6 Monster sheet (owner, 2026-12-31: "Build monster sheet", after a mockup) — `archmageNpcSheet`, built (v1.11.0)

An AppV2 sheet for `npc`, 900×780, not the default, picked per actor ("LucD20 13th Age"). Code: `npc-sheet.js`,
`npc-text.js` (reads names and texts, works out levels), `npc-sheet.hbs`, `archmage-npc-sheet.css`; what it shares with
the character sheet moved to `sheet-base.js`. Test: `test110.js`.

- **Left**: name, level, strength + role, size + type, picture (click = whole picture; the book's are multiplied into
  parchment), HP, defenses, initiative, resistances, escalation die with odd / even, conditions with their saves. A mook
  shows its mob ("5 of 7 up", tokens of the same actor on the scene, as the mob tracker counts them).
- **Fight**: every attack open, coloured by usage. The system keeps attacks as plain text, so reach ("CQ:", "R:"), "Special
  trigger", the action and the limited use ("1/battle … on a 5+ … recharges") are read from it. Dice in a text are buttons.
- **Limited uses** are ours: flag `npc.uses`, stored with the battle, round or turn they were spent in, so a new one frees
  them without a write. "Group ability" uses are kept on the sidebar actor for the whole mob. A limit that grows with the
  mob gets no counter.
- **Nastier specials** have a switch (flag `npc.on`), off at first; they and the random results show only to owners; the monster triggers feature doesn't look at it.
- **Random abilities**: Roll picks from the linked table, result whispered to the GM and kept on the sheet (`npc.rolled`).
- **Level**: old and new numbers first, then a copy (range 0–15). Not the system's own level change: that one also scales
  numbers which aren't damage, empties dice without a number in front and skips two of the hit lines. Same multipliers;
  only damage, healing and hit points in the text scale, attacks shift by the level. Dice it can't scale well are listed.
- **Limited permission**: picture, name, description. Nothing else is in the page.
