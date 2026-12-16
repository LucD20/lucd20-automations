# 13th Age 2e: visual style guide for sheets, chat cards and the attack flow

Scope: the look and feel for the lucd20 `archmage` redesign (PC sheet, NPC/monster sheet, chat
attack cards), Foundry V14, light and dark. Rules and data are covered by other reports.
All colors below were sampled from official material (method: ImageMagick colour quantising
on rendered pages, plus the CMYK fill operators inside the official PDFs), then adjusted
where needed to pass WCAG AA. Images were looked at in the scratchpad only. **None may go into the
repository**: describe, don't copy.

---

## 1. What 13th Age 2e looks like (findings)

### 1.1 Three visual registers in the official 2e material

| Register | Where | Look |
|---|---|---|
| **A. Book page** | Heroes' Handbook / GMG interiors (via "Changes from 1E" PDF, InDesign, same fonts as the books) and the 2E preview PDF | Warm cream page `#FBF2E2`/`#FCF5EA`, warm near-black body `#2E2720`. A **baroque gilt frieze** across the top of each page (bronze/gold scrollwork, `#2D1805`→`#8E6C18`→`#A99031`), or a **plum damask band** in the preview (`#5B2D51` / `#322630`). Section heads in **Mason Serif Bold**, centred, ochre-gold `#977219`, between two thick (≈3pt) gold rules. In the preview, H1 heads are **crimson** `#B62D3C`, class heads plum, run-in heads bold-italic crimson. |
| **B. Character sheet** | Official 2e pregens (Fire Opal Media, 2025), e.g. Wizard War Monger | White paper, **one ink: royal navy** (CMYK 100/80/0/15 ≈ `#1F3A7F` sRGB) plus a light blue (C35 M16 ≈ `#A6C3E6`) and a pale fill (C13 M2 ≈ `#DDEFF8`). Section titles in Mason Serif small caps, centred on a hairline rule that ends in **curled arrow terminals** (`⟵ ABILITY SCORES ⟶` shape). Labels in **Sofia Sans Condensed** (Light/Medium). Badge shapes carry meaning (see 1.3). |
| **C. Icon / trade-dress gilt** | 2e Kickstarter banner (13 icon pennants), cover title bar | **Black and gold leaf**: black `#070504`, gold `#CBAA63`/`#AC9259`, bronze `#654F2A`. Each icon is a gold silhouette in a **pointed-arch pennant** (shield-bottom), topped by a **round medallion with the icon's symbol**; Art-Nouveau/Deco frame lines. The cover title bar is a black band edged by a thin red-orange rule, with the logo in cream `#FAF0E4` outlined in oxblood `#AD1810`/`#52260C` and a small orange heraldic shield (the Heroes' Handbook mark). Cover art: ultramarine/violet sky, emerald magic, rust-orange robes. |

The **Foundry premium module `13th-age-core-2e`** (Pelgrane, screenshots on its package page)
mixes A and B: journal pages are cream `#F9F0E6` with a **plum damask header band**
`#56324E`/`#43323F`; chapter titles in a Mason-like display, centred, on a rule. **Power cards**
have a full-width **dark crimson header band** `#690203`→`#840909` with white small-caps title and
a small square art icon on the left; body on white; **feat rows on a light-blue tint** `#CBEDF3`
with a bold "Adventurer Feat:" label; a footer of tag cells
`Free | Per Battle | Race | Power | Level 1` divided by hairlines. Tables have a **navy header**
`#153C54` with white caps, alternate rows `#D4DCE3`. The monster sheet in that module is
still the archmage system sheet (see 1.4).

### 1.2 Typography (official, from embedded PDF fonts)

| Role | Official face (commercial) | Free, loadable stand-in | Notes |
|---|---|---|---|
| Display / section heads | **Mason Serif** Bold/Regular (Emigre; also "Mason Serif Alt") | **Almendra SC** (OFL, Google Fonts), with `-webkit-text-stroke: .025em currentColor` to fake the bold; fallback **Cinzel** 700, then archmage's bundled `Nodesto` (`systems/archmage/assets/fonts/NodestoCapsCondensed.otf`), then `Georgia, serif` | Rendered side-by-side with the book head "ARCS REPLACE DAYS": Almendra SC is the closest free match (flared caps, small-cap lowercase, curled R). Metamorphous was too thin, Uncial Antiqua too Celtic. Use it for **≥ 13px headings only**, never for numbers. |
| Body prose (descriptions, flavour, monster text) | **Warnock Pro** (Adobe) | **Crimson Pro** 400/600/400i (OFL), fallback `"Palatino Linotype", "Book Antiqua", Georgia, serif` | The archmage system already asks for `warnock-pro` from Typekit (kit `iui3juu`), so users with that kit see the real face. Keep `warnock-pro` first in the stack. |
| Labels, numbers, UI, chips, buttons | **Sofia Sans Condensed** (official 2e sheet) | **Sofia Sans Condensed** 300/400/500/700 (OFL, on Google Fonts, the *same* face) | Use for all numerals (tabular: `font-variant-numeric: tabular-nums`). Condensed suits a dense 800px sheet. Fallback `Signika` (Foundry's UI font), `"Roboto Condensed"`, `sans-serif`. |

**Loading.** Bundle the woff2 files in the module (`fonts/`) with `@font-face` (the OFL allows it). That works
offline and avoids the Google request that `styles/chronicle.css` makes today. Optionally register them
in `CONFIG.fontDefinitions` so they show up in Foundry's font pickers. Sizes: heading 15–18px, section
title 12.5–13px tracked `.06em`, body 13px/1.35, labels 10.5–11px uppercase tracked `.05em`, big
numbers 20–28px Sofia Sans Condensed 500.

### 1.3 Ornament and shape language (official character sheet)
- **Section title**: small-caps head centred on a 1px rule. The rule ends in curled "scroll"
  terminals at both ends. Next to the title, a tiny **refresh glyph** says when the section's values change.
- **Ability score**: a square "SCORE" tab clipped into a **round medallion with four notches**
  that holds the big modifier; "MODIFIER" is curved along the bottom.
- **Defenses**: **heater shields**. AC is the largest, in the middle, with PD and MD beside it.
  **Initiative** is a circle. A tiny 8-point star on each shield's corner marks "changes at
  new level".
- **Level** and **skill check**: an **8-point star** (two squares rotated 45°).
- **HP**: a central oval/wreath with the max HP, and **STAGGERED** (½) and **DEAD** (−½)
  values beside it. **Recoveries** are a row of empty checkboxes, and the **recovery dice** sit in a circle
  ("2d6+3", with the average above). **Death saves** are skull glyphs.
- **Usage table**: three columns, `AT-WILL & RECHARGE | PER BATTLE | PER ARC`, with a checkbox per use.
- **Refresh legend** (sheet footer): four glyphs: *changes/refresh at new level* (8-point
  star), *at new level with incremental advance* (dashed star), *refresh at new arc*
  (circular arrow), *refresh at end of battle* (crossed swords in a circle). **Reuse these
  as the usage glyphs** for powers: per battle = crossed-swords circle, per arc = circular arrow.
- **Feats**: a list with **tier circles A / C / E** (adventurer, champion, epic).
- **Icon relationships**: a table `#D6 | + / ± / − | ICON | 5+ ☐☐☐ | USED ☐☐☐`. The footnote reads
  "+ positive, ± conflicted, − negative".
- **Incremental advances**: a checklist of outline **triangles**.
- **Power lines**: `Std | Shocking Grasp | text… +6 vs PD. Hit: 18 force damage | HH190`, with
  the action type in a narrow left column and the page reference on the right.

### 1.4 Monster stat block (book convention, 1e Bestiary sample and 2e GMG, same scheme)
Order: **Name** (Mason caps) → *italic flavour line* → `6th level wrecker [DEMON]` →
`Initiative: +13` → attack lines, each **bold name + bonus**: `Damned katar +12 vs. AC—20 damage`
→ indented trigger lines with an **italic label**: `Natural even hit:`, `Natural even hit or miss:`,
`Miss:`, `Natural odd miss:` → abilities as *italic run-in name:* text → **Nastier Specials** → a
**defence box**: a pale tinted panel (pale green-grey in the Bestiary sample) with a 3-row
`AC 21 / PD 19 / MD 15` stack on the left and **HP 80** (or `HP 13 (mook)`) bold on the right. Sidebars
have a blue-grey header band (`#A9B5CA`) with white Mason caps. Page headers carry a frieze band
(teal-green in the Bestiary).
The Foundry monster sheet (archmage system, seen in the premium module's screenshots) has: a title
in Mason-like caps, an italic flavour line in a grey box, a token portrait at top right, `+6 Initiative`,
`• 1st level • Archer • [HUMANOID]`, then a four-cell strip
`Hit Points (bar + 32/32, Temp HP) | Defenses 16 AC 14 PD 11 MD | Saves 6+ Easy / 11+ Normal / 16+ Hard | Disengage 11+`,
then tabs *Details / Actions / Effects / Adjust*, then lists headed *Actions*, *Traits*, *Nastier Specials*.
In those lists the attack bonus and damage are coloured crimson inline (`+6`, `5`).

### 1.5 What users already associate with the archmage system (what we replace)
`src/scss/v2/utils/_colors.scss`, `_typography.scss`, `theme/_nightmode.scss`:
- Fonts: `warnock-pro` body, `mason-serif` → `Nodesto` secondary, `Roboto` labels.
- Sheet background: a paper texture image (`paper-v2.webp`). **"Night mode" is the system's own
  setting** (`archmage.nightmode`): it adds a `nightmode` class to its sheets (`#292929` background, white
  text). It does **not** follow Foundry's `theme-dark`. Only the archmage hotbar reacts to `.themed.theme-light/.theme-dark`.
- Power usage colours (gradients at 45°): **at-will green** `#003c15→#5ee25e`, **once per battle
  red** `#3c0000→#dc0000`, **daily (arc) navy-grey** `#01003c→#ababab`, **recharge blue**
  `#01003c→#71a2ec`, other purple, equipment copper `#80361a→#efc44a`. There are two colour-blind sets
  (`.colorBlindRG`, `.colorBlindBY`).
- Triggers in chat: `.trigger-active` = green text + green tint + underline; `.trigger-miss` =
  dark red; `.trigger-unknown` = dashed underline at 0.8 opacity; `.trigger-inactive` = 0.4 opacity.
  **Keep these semantics** (lit / dim / unknown). Players already read them that way.
- HP bar steps: full `#41c179`, hurt `#f7d601`, staggered `#f78c01`, dire `#ca0000`.

---

## 2. Foundry V14 theming: what to build on

- V13 brought **ThemeV2**. In Settings → Core → UI, the user picks a colour scheme for **applications** (windows/sheets)
  and the **interface** (sidebar, chat, HUD) separately: light, dark or "follow the browser".
  Foundry puts `theme-light`/`theme-dark` on `body` (for applications) and on `#interface`. A themed
  application carries `.themed.theme-dark` or `.themed.theme-light` on its own element. Since V13 each document sheet
  can **override the theme** in its sheet configuration (release notes 13.334: "per-sheet theming
  options for Document sheets"). The archmage hotbar's `.themed.theme-light/.theme-dark` rules confirm the pattern. V14 is unchanged here.
  *Verified: the release note. From memory, not re-checked: the exact setting key
  `core.uiConfig.colorScheme.{applications,interface}`.*
- **Rule for us:** resolve the theme from the **nearest themed ancestor**. That ancestor is the sheet window
  for sheets and `#interface`/`#chat` for chat cards (a chat card follows the *interface* scheme,
  not the applications one; a popped-out chat log is an application). In CSS:
  ```css
  .l13a { /* light tokens (default) */ }
  .theme-dark .l13a, .l13a.theme-dark, .archmage-v2.nightmode .l13a { /* dark tokens */ }
  .theme-light .l13a, .l13a.theme-light { /* light tokens again, so a light sheet inside a dark body wins */ }
  ```
  Order matters: the nearest ancestor must win. Simplest: re-declare the tokens on every
  `.themed.theme-*` element and nested component. Optionally honour archmage's `nightmode` class as dark.
- Foundry core variables worth inheriting: `--font-body` (Signika), `--font-size-*`,
  `--color-text-primary`, `--color-border`, `--color-warm-1/2/3`, `--color-level-*`. Use them
  **only as fallbacks**. Our cards define their own palette so that they look like 13th Age.
- Existing repo practice: `styles/lucd20.css` uses `var(--color-warm-2, #c9593f)` and
  `.theme-light .x, .x.theme-light` overrides (dice stats). `scripts/systems/dnd4e/party-stash.mjs`
  reads `body.theme-dark`. The 4e HUD mockup (`docs/mockups/hud-4e-sheet.html`) defines
  `.hud.dark` / `.hud.light` token sets (`--bg --bg2 --ink --mute --line --gold --btn --edge`) and
  usage colours as variables (`--atwill --enc --daily --basic`), with plate headers in a display font
  over Signika 12px. **Reuse that token naming shape** (it is proven in this repo). The PF2e condensed cards
  (`lucd20.css` ~3129) are fixed-light parchment with a 3px coloured left edge. That is a good card
  skeleton, but the 13A version must also have a dark variant.
- Mockups in this repo render on a dark `#2b2a30` page. For 13A, mock up **each component on both a
  cream and a near-black backdrop**, side by side.

---

## 3. Design tokens

Prefix `--l13a-`. Light is the "Book page" register (A). Dark is "Plum damask" (owner's pick 2026-12-16, replacing "Gilded night", which matched 2d12; the live values are in `docs/mockups/13a-base.css`). Gilded night was (C: black and gold
leaf, like the icon pennants). Usage colours keep archmage's hue associations (green, red, slate, blue),
but as flat, darker fills so that white text passes AA in both modes.

```css
.l13a {                                  /* LIGHT: book page */
  --l13a-paper:      #FBF3E4;  /* window/body background (book cream) */
  --l13a-paper-2:    #F1E4CB;  /* alt rows, inset panels */
  --l13a-card:       #FFFDF8;  /* power card body (premium-module white) */
  --l13a-ink:        #2B221A;  /* body text, warm near-black */
  --l13a-muted:      #6A5A48;  /* labels, secondary text */
  --l13a-line:       #C9B38A;  /* hairlines (decorative, not text) */
  --l13a-gold:       #8A6714;  /* section heads, ornaments (text-safe gold) */
  --l13a-gold-rule:  #977219;  /* thick head rules (book value) */
  --l13a-crimson:    #9E1F2C;  /* H1, attack bonus/damage numbers, run-in heads */
  --l13a-navy:       #1F3A7F;  /* sheet-ink labels, shields, stars (official sheet ink) */
  --l13a-plum:       #5B2D51;  /* damask band / title bar */
  --l13a-on-band:    #FFF8EC;  /* text on any filled band */
  --l13a-link:       #1F4F99;
  /* usage (band fills, white text) */
  --l13a-atwill:     #2F6B3A;  --l13a-battle: #8A1C1C;  --l13a-arc: #3E4466;
  --l13a-recharge:   #2E5E8C;  --l13a-other:  #5B2D51;  --l13a-item: #7A3418;
  /* tiers (feat rows) */
  --l13a-adv:        #DCEBF4;  --l13a-champ: #EADCEA;  --l13a-epic: #F3E3BE;
  /* results */
  --l13a-hit:        #2E6B2E;  --l13a-miss: #9A2A2A;  --l13a-crit: #E3B341; --l13a-on-crit: #2B1A00;
  --l13a-trigger-lit:#F6D98A;  /* lit trigger row fill */
  --l13a-esc:        #A3202F;  /* escalation die face */
  --l13a-staggered:  #F2C46B;  --l13a-dead: #5A1414;
}
.theme-dark .l13a, .l13a.theme-dark {   /* DARK: gilded night */
  --l13a-paper:      #17130F;  --l13a-paper-2: #2C251D;  --l13a-card: #221D17;
  --l13a-ink:        #EDE3CF;  --l13a-muted:   #B3A68E;  --l13a-line: #4A3F30;
  --l13a-gold:       #D8B25E;  --l13a-gold-rule: #8C6E2E;
  --l13a-crimson:    #EF8A8F;  --l13a-navy:    #A9BCEB;  --l13a-plum: #5B2D51;
  --l13a-on-band:    #FFF8EC;  --l13a-link:    #8FB6F0;
  /* usage fills unchanged (same hex in both modes = recognisable) */
  --l13a-adv:        #1E2E3A;  --l13a-champ: #33233A;  --l13a-epic: #3A2F15;
  --l13a-hit:        #7FD08A;  --l13a-miss: #F08C84;  --l13a-crit: #E3B341; --l13a-on-crit: #17130F;
  --l13a-trigger-lit:#E3B341;  /* lit row turns gold with dark ink */
  --l13a-esc:        #A3202F;
}
```

### 3.1 Contrast (WCAG 2.x relative luminance, computed)

| Pair | Light | Dark |
|---|---|---|
| ink on paper | 14.14 | 14.51 |
| ink on paper-2 | 12.40 | 11.87 |
| ink on card | ≈14.9 | 13.13 |
| muted on paper / paper-2 | 6.01 / 5.27 | 7.71 / 6.31 |
| gold heads on paper | 4.72 (`#8A6714`; book `#977219` = 4.02, **rules/ornament only**) | 9.19 (on card 8.32) |
| crimson on paper | 7.09 | 7.66 |
| navy on paper (on white 10.66) | 9.67 | 9.75 |
| plum on paper | 9.82 | n/a (band only) |
| link | 7.22 | 8.90 |
| white on at-will / battle / arc | 6.39 / 9.28 / 9.44 | same |
| white on recharge / other / item | 6.78 / 10.83 / 9.01 | same |
| on-band cream on plum band | 10.26 | same |
| ink on adv / champ / epic tint | 12.80 / 11.83 / 12.29 | 10.94 / 11.43 / 10.32 |
| muted on adv tint / champ tint | 5.44 | 6.08 |
| hit / miss text on paper | 5.84 / 6.95 | 9.94 / 7.73 |
| white on HIT badge / MISS badge | 6.44 / 7.67 | (dark uses same badge fills) |
| crit badge ink on gold | 8.63 | 9.49 |
| white on escalation die | 7.49 | 7.49 |
| ink on lit trigger row | 11.30 | 9.49 (dark ink on gold) |
| ink on staggered fill / white on dead | 9.57 / 13.59 | same |

Hairlines (`--l13a-line`, 1.8:1) are decorative separators only. Any **interactive** boundary
(inputs, pips, buttons) uses `--l13a-muted` or a usage colour (≥ 3:1 for non-text UI).

---

## 4. Ornament rules

1. **Section title** = small caps (Almendra SC, `--l13a-gold` in light, `--l13a-gold` in dark),
   centred on a 1px `--l13a-gold-rule` line. The line ends in a curl. Draw the curl with an inline SVG
   (a 6×8 spiral, `currentColor`) in `::before/::after`. *Don't* use the book's thick double gold rules
   inside sheets (too heavy at 800px). Reserve them for the sheet's title bar and chat card headers.
2. **One band per window**: a thin (6px) plum damask band (CSS: `--l13a-plum` with a
   repeating radial-gradient pattern at 6% lighter, no image) at the top of the sheet, like the
   module's journals and the preview pages. In dark mode, swap it for a 1px gold rule plus a black band.
3. **Shapes carry meaning, as on the official sheet**: shields = defences, circle = initiative,
   8-point star = level / skill check, notched medallion = ability modifier, wreath/oval = HP,
   square die face = escalation die, triangles = incremental advances, A/C/E circles = feat tiers.
   Shapes are 1.5px `--l13a-navy` outlines (light) or `--l13a-gold` outlines (dark), with no fills.
4. **Gold is for structure, crimson for numbers that hurt.** Attack bonus and damage are crimson (the archmage and
   module convention). Defence numbers are ink. Usage is shown by colour bands.
5. Corner radius 3px max (book = square). Shadows only on floating chat cards (`0 1px 3px #0004`).
   No gradients except the faint damask band and the crit foil.
6. Glyphs: Font Awesome (already in Foundry) for actions. Small inline SVGs for the four refresh
   glyphs (star, dashed star, circular arrow, crossed-swords-in-circle) and for the shapes.
   **Icon-faction symbols**: draw simple monochrome symbols ourselves (no copying of Pelgrane art),
   in a 16px circle medallion like the pennant medallions.
7. Never place prose over texture. If someone wants paper texture, it goes only behind the header.

---

## 5. Components (spec for the mockup maker)

Base unit 4px. The sheet content width is 760–880px. Type: labels in Sofia Sans Condensed 10.5px caps,
values in Sofia Sans Condensed 500, prose in Crimson Pro 13px.

1. **Sheet header (PC)**, 96px tall. Left: portrait 84×84 with a 1px gold frame and a 2px inner
   paper gap. Middle: name (Almendra SC 22px, ink). Below it, one line in muted text: `Human · Wizard 2 · Champion tier`.
   Below that, the **One Unique Thing** in italic Crimson Pro 12.5px, clamped to 2 lines (it is the most "13th
   Age" field, so it gets a header spot, not a tab). Right: **level star** (8-point star, 44px, number
   in Sofia 20px) and an **XP/incremental chip** (`3/4 advances`). Top edge: the plum band.
2. **Vitals block**, 220×96. HP as a horizontal bar, 14px, with a big `36 / 36`, and tick marks at
   **staggered (½)** and at 0. The bar colour steps (full `--l13a-hit`, staggered `--l13a-staggered`,
   ≤0 `--l13a-dead`) and keeps archmage's 4-step idea. `Temp` is a cyan cap over the bar. Under the bar:
   the recoveries tracker (item 5) and the recovery dice chip `2d6+3 (avg 10)` in a 28px circle.
   Death saves: 4 skull pips, shown only when HP ≤ 0.
3. **Defense trio**: three heater shields in a row, **AC the largest in the middle (44px)**, PD and MD
   at 36px, with a label under each in muted 10px caps. Initiative is a circle to the right. Temporary changes
   show a small ▲/▼ in `--l13a-hit`/`--l13a-miss` at the shield's corner, plus a tooltip with the sources.
   Vs-defence colour hints in power cards reuse the same shield glyph, 12px.
4. **Ability row**: six notched medallions (36px) in one row. Each holds the modifier (Sofia 18px) with
   the score in a small tab at top left and a 3-letter label below. **2e twist**: the official sheet groups
   STR/CON/DEX under "Physical Defense" and INT/WIS/CHA under "Mental Defense". Show this as a
   thin bracket labelled PD / MD under each half (and AC over STR–CON–DEX), as on the PDF.
   Skill check helper: an 8-point star `d20 + ability + background`, opened by clicking a background.
5. **Recoveries tracker**: a row of N square pips (12px, 1.5px `--l13a-navy`/`--l13a-gold` outline).
   Filled = available, hollow = spent (fill the available ones, mirroring the sheet's checkboxes
   for used). Text `6/8` to the right. Click spends one, right-click restores one. The free-recovery
   state after a full heal-up flashes once in gold.
6. **Escalation die badge**: a 40px square d6 face, rounded 6px, fill `--l13a-esc`, number in white
   Sofia 24px 700, with a thin gold inner border. 0 = hollow outline with a muted "0". Place it in the sheet
   header (read-only, mirrored from the combat tracker) and in chat cards (16px mini version).
   A tooltip lists who it applies to (monsters only on even rounds for some abilities, etc.).
7. **Power card** (the core component). The collapsed row is 28px: a left usage bar 5px in the usage colour, the
   action type chip (`Std` / `Move` / `Quick` / `Int` / `Free`, 32px column, muted, like the official sheet's first
   column), the name in bold, the attack summary in muted text (`+6 vs PD · 3d6 lightning`), the **usage pips** on
   the right, and a roll button. Expanded, it becomes a card in the premium-module style:
   - Header band in the usage colour, with the name in Almendra SC 14px `--l13a-on-band`, the usage text right-aligned
     (`Per battle`, `Recharge 11+`, `Per arc`, `At-will`, `Cyclic`) and the refresh glyph.
   - Body lines with bold labels: `Target`, `Attack` (bonus in crimson), `Hit`, `Miss`.
   - **Trigger rows** for `Natural even hit:`, `Natural odd miss:`, `Escalation 2+:`. Each is
     an indented row with an italic label. Idle: plain. **Lit** (chat only): `--l13a-trigger-lit` fill and a 3px gold left edge.
     **Unknown**: dashed underline. **Not met**: 0.45 opacity. This matches archmage's trigger states.
   - **Feat rows** tinted by tier (`--l13a-adv/champ/epic`), with a 14px circled `A`/`C`/`E` at the left.
     Untaken feats are hidden behind a "+2 feats" toggle.
   - Footer tag cells (premium-module style): `Std | Per battle | Ranged | Spell | Level 3`.
   - **Usage pips**: per battle = 1 pip (crossed-swords glyph when spent), per arc = N pips
     (circular-arrow glyph), recharge = pip + `11+` chip (click rolls the recharge), cyclic = a pip with a
     dotted ring that becomes "free" when the ED is even. Spent cards: header desaturated to `--l13a-muted`,
     title struck through, body opacity 0.55 (as in the 4e HUD mockup's `.pw.used`).
8. **Power group (collapsible)**: Almendra SC 13px header (`Spells`, `Talents`, `Basic attacks`,
   `Kin power`, `Flexible attacks`), with a count, a caret and a usage filter pill row (All · At-will · Battle · Arc).
   Remember the open/closed state per actor in a user flag.
9. **Icon relationship chips**: a 26px-tall pill per relationship: a 16px icon medallion (symbol), the icon name,
   a relation mark (**+** in `--l13a-hit`, **±** in `--l13a-gold`, **−** in `--l13a-miss`), then the dice as
   small d6 squares (one per point). Rolled 6 = filled gold square, 5 = half-filled gold, 1–4 = hollow.
   A "used" state strikes the square through. A click rolls the relationship dice. 2e defaults to 3 points.
10. **Background list**: rows of `name … +3`, with the bonus in a right-aligned Sofia 14px chip. Clicking a row opens the
    skill check star (ability picker). Max 2 lines per name; a dotted leader as in the book's tables.
11. **NPC stat block** (book layout, one column, 420–560px wide):
    - Title bar: name in Almendra SC 18px on paper, with a crimson 2px rule beneath. Flavour in italic Crimson Pro.
    - Meta line: `6th level` **`wrecker`** `[DEMON]` · `Initiative +13` · size, plus a mook badge if relevant.
    - **Defence box** (right-floated, or top on narrow): a tinted panel `--l13a-paper-2`, `AC 21 / PD 19 / MD 15` in
      a 3-row grid and **HP 80** big. For mooks: `HP 13 (mook)` with a mook-pool bar.
    - Attack lines: `R:` / `C:` prefix chip for ranged/close, **bold name +12 vs. AC**, then `—20 damage`, with the
      numbers in crimson. Trigger rows under each attack, as in the power card, with italic labels
      (`Natural even hit or miss:`). Abilities as *italic run-in name:* text. **Nastier Specials** under a gold
      section title. GM-only blocks (nastier specials, notes) carry a muted eye-slash and must never render
      for players.
12. **Chat attack card: step 1 (attack)**. Width = chat column (≈ 290–300px).
    - Header band in the usage colour: power name (Almendra SC 13.5px), the actor portrait at 20px, the usage text and
      a mini **escalation badge** (`+2`) at the right.
    - Sub-line: `+6 vs PD · 1d3+1 nearby enemies · Ranged spell`.
    - **One row per target** (Signika/Sofia 13px): target token 20px, name (hidden name rules apply), the
      d20 face, the total `23 = 17 + 4 + 2 ED`, then a **badge**. HIT = `--l13a-hit` fill, white. MISS = `--l13a-miss` fill,
      white. CRIT = gold `--l13a-crit` fill, dark ink, with a 1px foil gradient edge. FUMBLE (natural 1) = outline
      miss. The natural roll shows as `nat 17 · odd` in muted text, because parity drives 13A triggers.
    - **Trigger rows** below the targets, listed **once** and lit per target (chips name which targets lit them):
      `Natural even hit → Ana, Grub`. Lit = gold fill. Unmet = dim.
    - Footer buttons, full width: primary `Roll damage` (usage colour). Secondary `Miss damage` (only if the
      power has a Miss line). Plus a reroll chip if a reroll is available ("Bow mastery: reroll").
13. **Chat attack card: step 2 (damage)**. Either a separate message or the same card extended:
    - A **damage block** with the formula, the total in Sofia 22px crimson, the type chips (`lightning`), and a crit marker
      `×2` when it applies. Each **Hit:** / **Miss:** amount is in its own row.
    - **Apply rows per target**: name, the amount it will take, and buttons `Apply` (primary), `½`, `×2`, `Heal`.
      Mooks show "kills 2 mooks". Applied rows collapse to `✓ Ana −18 (36→18, staggered)` in muted text, with the
      HP state as a coloured word. HP numbers for NPCs are shown to the GM only. Players see
      "staggered" etc. only where the existing NPC Health Bars rules allow.
    - Ongoing damage and conditions appear as chips under the apply row with an Apply button.
14. **Condition chips**: 20px pills, 11px Sofia, icon + name (+ save target `11+`, or "ends: save/EoT").
    Harmful (dazed, weakened, stunned, hampered, vulnerable, confused, ongoing) = `--l13a-miss` text and border on
    paper. Helpful = `--l13a-hit`. Neutral (engaged, staggered) = navy/gold outline. A click on a save chip
    rolls the save. On sheets, they sit in a single wrapping row under the vitals.

---

## 6. Patterns borrowed from good Foundry sheets

- **dnd5e 4.x/5.x sheet**: a **sidebar of vitals** (portrait, HP, AC, death saves) that stays visible while
  tabs change; item rows with **usage pips** and a uses counter; **play/edit toggle** (big numbers are
  read-only in play mode, inputs only in edit). *Borrow:* play/edit split, pips, persistent vitals.
- **Tidy5e**: a **Favorites** tab/sidebar that holds the actions you use every round; dense item tables;
  pips for spell slots. *Borrow:* a "Combat" first tab that holds basic attacks + favourited powers.
- **PF2e**: a left **sidebar** with saves/attributes and strikes as **action rows with buttons inline**
  (MAP buttons). *Borrow:* inline roll buttons in the row (no need to open the item); action-type column.
- **Daggerheart (Foundryborne and its add-ons)**: **resource pips** for HP/Stress/Armor that resize with
  the max. Click −1, right-click +1. *Borrow:* the recoveries and per-arc pips interaction.
- **Draw Steel**: stamina with **winded** threshold + recoveries pips in the header. This maps directly onto 13A
  staggered + recoveries. *Borrow:* the threshold tick on the HP bar.
- At 700–900px: a 2-column layout where the left column is fixed at 220–240px fits comfortably. Powers need ≥ 480px
  for a one-line summary. Use `container-type: inline-size` and collapse the rail under 720px.

## 7. Chat patterns compared
- **PF2e**: the attack card shows a degree-of-success line per target (coloured "Critical Success"), then
  `Damage` / `Critical` buttons. The damage card has apply buttons per token (full, half, double, block).
  *Borrow:* separate damage message; per-target apply buttons; per-target outcome text.
- **dnd5e 4.x+** (no midi-qol): the attack message has a collapsible **targets list with hit/miss against
  AC**, and a `Damage` button. The damage message lists targets with multipliers and **Apply**. *Borrow:* the
  collapsible target list, so a 5-target card stays short.
- **archmage today**: one power card with all lines; triggers highlighted inline (green/red/dashed/dim).
  *Keep:* trigger semantics. *Fix:* per-target result badges, ED shown, damage as a deliberate step 2.
- **This repo's 4e/PF2e cards**: condensed card = coloured left edge, title line, one facts line,
  full-width buttons (first filled) (`reaction-cards-condensed`, A3 picked by the owner). *Borrow:*
  that skeleton, with the 13A header band replacing the 3px edge on attack cards.

---

## 8. Three layout directions for the PC sheet (~820×760 default)

### Direction 1: "Book stat block"
One scrolling page that reads like a 2e book entry. Plum band → header (name, OUT, level star) →
ability medallions + defense shields on one row → HP/recoveries row → **gold section titles**: *Combat*
(basic attacks, powers by usage), *Talents & Features*, *Feats*, *Icons & Backgrounds*, *Gear*.
A sticky mini-bar (HP, ED, recoveries) appears when you scroll past the header.
- Pros: maximum "13th Age" feel; everything is searchable with Ctrl+F; prints well; one place to look; the same
  component also serves the NPC stat block.
- Cons: long scroll at higher levels (wizards hit ~25 spells); vitals scroll away (the sticky bar
  mitigates this); weak for in-combat quick use.

### Direction 2: "Dashboard" (the official sheet, digitised)
A fixed grid that mirrors the 2e PDF: top strip = header + abilities + defenses; left column =
OUT, backgrounds, icon relationships; centre = power list (the official "Features, Talents & Spells"
table with `Std | name | trigger/target/effect | page`); right column = HP & recoveries, **usage table
(At-will / Per battle / Per arc)**, conditions, feats with A/C/E. Tabs only for Inventory and Bio.
- Pros: veterans of the paper sheet find things where they expect; everything for a turn is visible at once;
  the usage column doubles as the "what's left" tracker.
- Cons: dense, so it needs ≥ 860px; a fragile grid when panels grow; hard to make collapse gracefully;
  less room for power text (summary only, with full text on hover/expand).

### Direction 3: "Two columns with a power rail" (recommended starting point)
Left **rail** 232px, always visible: portrait, level star, HP bar with staggered tick, recoveries pips, defense
trio, initiative, ED badge, conditions, and the ability row as a 2×3 grid. Right pane with tabs
**Combat · Features · Icons & Backgrounds · Gear · Notes**. *Combat* = collapsible power groups of power
cards (basic attacks pinned on top, favourites next), a usage filter, and the ED-aware highlighting (cyclic/even
powers glow when the ED is even).
- Pros: vitals never scroll away (dnd5e/PF2e lesson); fits 760–900px; power cards get full width;
  collapses cleanly to one column with container queries; the NPC sheet can reuse the rail.
- Cons: less "book"-like (fix: book typography and section titles inside the pane); tabs hide
  icons/backgrounds during play (fix: icon chips also in the rail footer as compact dice).

NPC sheet: Direction 1 (stat block) by default, with a GM toggle to an editable form view.

---

## 9. Sources

Official / publisher:
- 13th Age 2e hub: https://pelgranepress.com/13th-age-second-edition/
- Heroes' Handbook product page + cover: https://pelgranepress.com/product/13th-age-heroes-handbook/ ,
  https://pelgranepress.com/wp-content/uploads/2025/07/PEL13A202-scaled.jpg ,
  https://pelgranepress.com/wp-content/uploads/2025/07/PEL13A202D.jpg
- 13th Age downloads page (pregens, sheets): https://pelgranepress.com/13th-age/
- Official 2e character sheet (pregen, fonts Mason Serif + Sofia Sans Condensed, ink CMYK 100/80/0/15):
  https://pelgranepress.com/files/13th_Age/13A_2e/Character%20builds/Wizard_War_Monger_2nd_Lvl_Pregen.pdf
- "13th Age 2E: Changes from 1E" (InDesign; Warnock Pro + Mason Serif; gilt frieze, gold heads):
  https://pelgranepress.com/files/13th_Age/13A_2e/13A_Changes_from_1e.pdf
- 2E preview (plum damask band, crimson/plum heads, tiered feat tints):
  https://pelgranepress.com/wp-content/uploads/2024/05/13th_Age_2E_preview_updated.pdf
- Bestiary sample (monster stat block layout, defence box): https://pelgranepress.com/files/13th_Age/friday13th/bestiarysample.pdf
- Kickstarter icon banner (black/gold pennants): https://pelgranepress.com/wp-content/uploads/2024/04/Screen4a.png
- 2e errata (GMG stat blocks exist, p.211): https://pelgranepress.com/2025/11/03/13th-age-2e-errata-typo-notes/
- Premium Foundry module announcement: https://pelgranepress.com/2026/11/13/13th-age-2e-premium-module-now-available-for-foundry-vtt/
- Premium module package page + screenshots: https://foundryvtt.com/packages/13th-age-core-2e ;
  https://mattsmithin-files.s3.us-east-1.amazonaws.com/screenshots/kin-classes.webp ,
  .../monsters-treasure.webp , .../badmoon.webp , .../13th-age-core-2e-cover.webp
- Archmage system package: https://foundryvtt.com/packages/archmage ; source (local)
  `asacolips-projects/13th-age: src/scss/v2/utils/_colors.scss`, `_typography.scss`,
  `theme/_nightmode.scss`, `global/_archmage-global.scss` (trigger classes), `templates/chat/power-card.html`

Foundry:
- V13 release notes, ThemeV2 / per-sheet theme: https://foundryvtt.com/releases/13.334
- CONST.CSS_THEMES: https://foundryvtt.com/api/v13/variables/CONST.CSS_THEMES.html

Sheets/patterns:
- dnd5e releases: https://github.com/foundryvtt/dnd5e/releases
- Tidy 5e: https://foundryvtt.com/packages/tidy5e-sheet , https://www.github.com/kgar/foundry-vtt-tidy-5e-sheets
- Daggerheart: https://foundryvtt.com/packages/daggerheart , https://github.com/Foundryborne/daggerheart ,
  https://foundryvtt.com/packages/daggerheart-sleek-ui , https://foundryvtt.com/packages/dh-nice-sheets
- Draw Steel: https://foundryvtt.com/packages/draw-steel , https://foundryvtt.com/packages/draw-steel-plus
- Fonts: https://fonts.google.com/specimen/Sofia+Sans+Condensed , https://fonts.google.com/specimen/Almendra+SC ,
  https://fonts.google.com/specimen/Crimson+Pro , https://fonts.google.com/specimen/Cinzel

Repo (this project): `styles/lucd20.css` (theme overrides ~1072, condensed cards ~3129),
`docs/mockups/hud-4e-sheet.html` (dark/light token sets), `docs/mockups/reaction-cards*.html`,
`docs/mockups/combat-cards*.html`, `docs/mockups/settings-base.css`.

Caveats: PF2e/dnd5e/Tidy/Draw Steel sheet details in §6–7 come from working knowledge of those
systems, plus their package pages; their screenshots were not re-inspected this session. The exact V14 setting
key for colour scheme is from memory. Pantone/CMYK → sRGB values are approximate (±5%).
