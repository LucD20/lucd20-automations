# Converting a 1e adventure to 2e: the guide

How Claude converts a Paizo 1e book (Starfinder 1e → SF2e, Pathfinder 1e →
PF2e) for the owner (PLAN §23). Built from the owner's feedback, one book at
a time; every rule here is the owner's unless marked *(proposal)*. Book text
and conversions never go into this repository (it is public).

**Changed 2026-12-22 (owner):** sentences with rolls are no longer extracted
for Rise of the Runelords. The private repository can hold the whole book, so
the full text goes into the game, organised as chapter folder → journal per
part ("Chapter Background", "Part One: …") → page per heading (rooms as
sub-pages). Importer and pack: `lucd20-personal`
(`tools/import/rise-of-the-runelords/`, pack `rotr-journal`). The rules below
(codes, skills, DCs) still say how a 1e roll is written in 2e.

## Steps

(Where the work stopped and the full tool list: PLAN §25.)

0. **Compare material** (optional): dump the owner's finished world with
   `node tools/convert/dump_world.mjs <world> <out>` and infer the levels
   they used with `python3 tools/convert/infer_level.py <out> "<folder>" rolls.json sf1e`.

1. **PDF → Markdown**: `python3 tools/pdf-to-md/pdf_to_md.py book.pdf -o book.md`
   (Paizo 1e AP layout detected by its fonts; check the `#`/`##`/`###`
   headings with `grep -n "^#" book.md`).
2. **Find the rolls**: `python3 tools/convert/find_rolls.py book.md --from "PART 1" --to "CONTINUING THE CAMPAIGN" -o rolls.json`
   (adjust `--from`/`--to` to the adventure's first part and the first
   back-matter article).
3. **Write the 2e lines** for each passage (rules below). Write 1e DCs as
   `{N}`; the converter fills them in.
4. **DCs**: `scripts/conversion/dc.js` `convertDc(dc1e, level, "sf1e"|"pf1e")`
   (the owner's DC sheets, exact). Never pick a DC by hand.
5. **Review page** for the owner: `python3 tools/convert/build_review.py <dir> --source sf1e --title "…" --level "PART 1=9" --level "PART 2=10"`
   (`<dir>` holds `rolls.json` and `conv.py`; add `--world <dump> --folder "…"`
   to compare with a finished world). Every row is numbered (#1, #2 …) so
   the owner can refer to lines.

A book split over several PDFs (Rise of the Runelords Anniversary Edition):
join the chapter's pages into one PDF first (PyMuPDF `insert_pdf`); the
PDF's bookmarks (`get_toc()`) give the chapter's page range.

## Which checks convert on their own (Pathfinder 1e)

Added 2026-12-22. Not every 1e check has one 2e answer, so each check is
sorted first. Counts: all 440 DCs in the running text of Rise of the
Runelords (stat blocks left out), sorted by a draft script, so approximate.
*Owner's pages* = what the owner wrote in their finished chapters 1–2.
*(proposal)* = not confirmed by the owner yet.

| Group | Share | What happens |
|---|---|---|
| **A. Direct** | 193 (44 %) | one answer, whatever the sentence says |
| **B. By context** | 212 (48 %) | the words around the check pick the answer |
| **C. By hand** | 35 (8 %) | no safe answer: left as printed and listed for the owner |

The DC is never a judgement call: `convertDc` at the party level, for all
three groups. When no rule in B clearly fits, the check goes to C; it is
never guessed.

### A. Direct

| 1e | 2e |
|---|---|
| Fortitude, Reflex, Will | `@Check[fortitude\|dc:N]` …; "half" on a success → `\|basic` |
| Climb, Swim | `[[/act climb dc=N]]`, `[[/act swim dc=N]]` |
| Break DC | `[[/act force-open dc=N]]`, hardness and HP as printed |
| Heal | `@Check[medicine\|dc:N]` |
| Sense Motive | `[[/act sense-motive dc=N]]` |
| Bluff | `@Check[deception\|dc:N]` (owner's pages) |
| Knowledge (arcana) | Recall Knowledge, arcana |
| Knowledge (religion) | Recall Knowledge, religion |
| Knowledge (nature, geography) | Recall Knowledge, nature |
| Knowledge (local, history, nobility) | Recall Knowledge, society |
| Knowledge (engineering) | Recall Knowledge, crafting |

"Knowledge (arcana or history)" → one code per skill, joined with "or", same
DC. A fitting Lore may be added.

### B. By context

| 1e check | The sentence is about | 2e |
|---|---|---|
| **Perception** (89) | finding what is hidden: secret door, compartment, concealed item, loose brick | `[[/act seek dc=N]]` |
| | noticing, hearing, or making out something in plain view | `@Check[perception\|dc:N]` |
| **Strength** (29) | a door, gate, lid or lock forced open or broken | `[[/act force-open dc=N]]` |
| | pushing, lifting, pulling a lever, moving a body or furniture | `@Check[athletics\|dc:N]` *(proposal)* |
| **Disable Device** (29) | opening a door, chest, cell or lock (also a door nailed shut: owner's pages) | `[[/act pick-a-lock dc=N]]` |
| | stopping, jamming or sabotaging a machine; a trap | `@Check[thievery\|dc:N]` |
| **Diplomacy** (15) | "to gather information", asking around | `[[/act gather-information dc=N]]` |
| | persuading, calming, haggling with one person | `@Check[diplomacy\|dc:N]` |
| **Survival** (13) | reading a scene or prints, finding a route | `@Check[survival\|dc:N]` (owner's pages) |
| | following a trail from place to place | `[[/act track dc=N]]` |
| **Acrobatics** (8) | narrow, sloped, icy or slippery footing | `[[/act balance dc=N]]` |
| | anything else (jumping clear, tumbling) | `@Check[acrobatics\|dc:N]` |
| **Knowledge (planes)** (5) | a fiend or celestial / a spirit, dream or alien thing / an elemental | Recall Knowledge: religion / occultism / arcana or nature |
| **Spellcraft** (4) | an item, aura or spell in front of the PCs | `[[/act identify-magic …]]` |
| | understanding a picture, text or old magic | Recall Knowledge, arcana (occultism if psychic or alien) |
| **Handle Animal, wild empathy** (5) | calming, commanding, befriending | `@Check[nature\|dc:N]` (owner's pages) |
| | knowing something about the animal | Recall Knowledge, nature |
| **Escape Artist** (3) | bonds, a grab, a trap's grip | `[[/act escape dc=N]]` |
| | a tight gap | `[[/act squeeze dc=N]]` *(proposal)* |
| **Linguistics** (3) | a cipher or unknown writing | `@Check[society\|dc:N]` (owner's pages) |
| **Craft** (4) | making, cleaning, repairing | `@Check[crafting\|dc:N]` |
| | judging an object's age or make | Recall Knowledge, crafting |
| **Appraise** (1) | value or fakes | `@Check[crafting\|dc:N]` *(proposal)* |
| **Perform** (2) | playing or singing | `@Check[performance\|dc:N]` |
| | knowing about music or instruments | Recall Knowledge, performance (owner's pages) |
| **Sleight of Hand** (1) | delicate handling, palming | `@Check[thievery\|dc:N]` |
| **Use Magic Device** (1) | tricking an item or device | `@Check[arcana\|dc:N]` *(proposal)* |

Two traps:
- *Hidden* decides Seek, not the word "notice": "notices a secret door" is
  Seek, "notices smoke on the horizon" is Perception.
- A door often lists two ways in: convert both and keep the "or".

### C. By hand

| Case | Suggestion *(all proposals)* |
|---|---|
| **Lore tables** (20 rows: DC 15 / 20 / 25 …) | one Recall Knowledge or Gather Information code without a DC above the table; each row shows its converted DC (as on the owner's pages) |
| **Ability checks** (Wisdom to sense or remember, Intelligence for a puzzle) | Wisdom → Perception, or Will when it resists dread; Intelligence → a fitting skill |
| **Caster level checks** | a counteract check at the converted DC |
| **No skill named** ("a DC 15 check to do so") | read the sentence before it |
| **Off the DC table** (1e DC more than 30 above the level, or more than 3 below it) | up to 30 above, the table's cap (+10) counts (owner's pages: DC 35 at level 6 is 32). The table stops at ±10, so DC 50 and DC 68 at level 13 both become 41. Far above: decide whether it should be possible at all. Far below: consider dropping the roll |

### Around the check

| 1e | 2e |
|---|---|
| succeeds by 5 or by 10 more | **Critical Success** sub-bullet |
| "failure by 5 or more" | **Critical Failure** |
| a second, higher DC for more detail | its own converted DC, as a sub-bullet |
| "the DC increases by 5" (wet, dark, hurried) | convert the raised 1e DC too and give both numbers, not a +5 *(proposal)* |
| +4 / −4 bonus or penalty | half, rounded up |
| X % chance | flat check, 21 − X/5 |
| Bluff, Intimidate or Stealth with no DC | code without a DC; the target's Perception or Will DC applies |
| a negative level | drained 1 *(proposal)* |

### Inside the full text (owner, 2026-12-22: "replace in the text")

The book's text is now in the journals as printed, so only the check phrase
changes and the sentence stays:

- 1e: A successful DC 20 Perception check reveals a loose stone.
- 2e, level 6: A successful `[[/act seek dc=23]]` reveals a loose stone.

"Writing the line" below is for separate lists of checks; it does not apply
here. Creature stat blocks stay 1e: the PF2e actor replaces them. Done for
Rise of the Runelords by `checks.py` in `lucd20-personal`
(`tools/import/rise-of-the-runelords/`); its levels and leftovers are in
`conversion/rotr-checks.md` there. After `@Check` the book's word "check" or
"save" stays; after an action code it goes. "Exceeds the DC by 10" and
"failure by 5 or more" become "critical success" and "critical failure" in
the sentence.

### Worked examples (invented)

| 1e, party level | Group | 2e |
|---|---|---|
| DC 15 Climb check to scale the wall, 8 | A | `[[/act climb dc=22]]` |
| DC 25 Perception check finds the hidden latch, 8 | B: hidden | `[[/act seek dc=26]]` |
| DC 20 Perception check to hear chanting, 8 | B: heard | `@Check[perception\|dc:24]` |
| locked: Disable Device DC 30 or Strength DC 25, 8 | B: both ways | `[[/act pick-a-lock dc=29]]` or `[[/act force-open dc=26]]` |
| DC 20 Strength check to shove the statue aside, 8 | B: pushing | `@Check[athletics\|dc:24]` |
| DC 15 Wisdom check to recall the voice, 8 | C | listed for the owner |

## Party level

- Look for the book's milestones: `grep -n -iE "begin this adventure at|should (reach|be) [0-9]+th level|[0-9]TH LEVEL:" book.md`.
- The party level is the book's level at that point ("always the same
  level"). Levels change inside a book: Book 6 (The God-Host Ascends) was
  converted at 11 through area B and 12 from C1, where the book only says
  "reach 12th level during the missions". So the level is set **per
  heading** ("from here on"), defaulting to the book's milestones; ask the
  owner where a level-up falls when the book is vague.

## What to convert, what to skip

Convert every mechanical interaction, including the ones easy to miss (the
reason for this tool): travel and downtime dice ("1d6 days"), rule
consequences ("the psychovox gains +1 to Acrobatics"), checks inside
**Treasure** / **Development** paragraphs, hazards in the room text (acid
water, vents), conditions with lasting effect, critical thresholds, sidebar
checks (Firewatch Station, Temple of Hylax).

Haunts and hazards: their own stat blocks are skipped (they become hazard
actors), but rolls written in the room text around them are converted. An
**event that works like a hazard** (repeated saves, damage each round: Book
5's Mental Mirage) becomes a hazard actor too: skip its rolls in the journal
with the note "hazard actor".

Skip, with the reason on the review page:
- **1e starship combat** mechanics (placement, wreckage fields, gunnery):
  the owner builds SF2e starship encounters separately.
- **Chase** rules and obstacles: the owner builds chases as 2e chase tables
  by hand (Book 5: Connection Storm, Desert of the Mind, Connection Rift).
  List a chase's passages under one "chase: build separately" note instead
  of converting them one by one.
- **Short conditions outside combat** ("stunned for 1 round" in a room):
  not worth converting; convert them when they last.
- GM advice and rule notes with no roll ("you can roll these in secret":
  becomes the `secret` trait on the checks instead).
- Stat blocks: converted with the NPC, not in the journal.

## Writing the line

- One `<li><p>` per interaction. The check comes first, then **"to" + what
  it does, with enough context to understand without the book** (the owner
  reads the page with the book open, but the line must still say what is
  found, who rolls and when):
  `[[/act recall-knowledge statistic=crafting dc=30]] or [[/act recall-knowledge statistic=nature dc=29]] while examining the pit to determine that wide digging tools, like a Swarm molitera's, excavated the stone.`
- Short and mechanical; no flavour, no GM advice. Keep names (NPCs, items,
  areas) so the line can be found again.
- Bonuses / penalties: half, rounded up, as a sub-bullet (−4 → −2). Morale
  bonuses become status bonuses.
- "Exceeds the DC by 5 or more" → a sub-bullet **Critical Success**;
  "fails by 5 or more" → **Critical Failure**.
- Durations / counts with dice: `[[/gmr 1d4+1]]{1d4+1 days}`.
- Damage: `@Damage[6d6[bludgeoning]]`; SF1e damage dice stay as written
  (the owner adjusts them in play). Attack bonuses are not DCs: flag them
  for the owner.
- Conditions: link them, `@UUID[Compendium.pf2e.conditionitems.Item.<id>]{Name}`
  (add the value: `{Frightened 1}`). Ids from the owner's journals:

  | Condition | id | Condition | id |
  |---|---|---|---|
  | Blinded | XgEqL1kFApUbl5Z2 | Friendly | v66R7FdOf11l94im |
  | Broken | 6dNUvdb1dhToNDj3 | Frightened | TBSHQspnbcqxsmjL |
  | Clumsy | i3OJZU2nk64Df3xm | Grabbed | kWc1fhmv9LBiTuei |
  | Concealed | DmAIPqOBomZ7H95W | Helpful | v44P3WUcU1j0115l |
  | Confused | yblD8fOR1J8rDwEQ | Hidden | iU0fEDdBp3rXpTMC |
  | Controlled | 9qGBRpbX9NEwtAAr | Immobilized | eIcWbB5o3pP6OIMe |
  | Dazzled | TkIyaNPgTZFBCCuh | Invisible | zJxUflt9np0q4yML |
  | Deafened | 9PR9y0bi4JPKnHPR | Off-Guard | AJh5ex99aV6VTggg |
  | Doomed | 3uh1r86TzbQvosxv | Paralyzed | 6uEgoh53GbXuHpTF |
  | Drained | 4D2KBtexWXa6oUMR | Petrified | dTwPJuKgBQCMxixg |
  | Dying | yZRUzMqrMmfLu0V1 | Prone | j91X7x0XSomq8d60 |
  | Encumbered | D5mg6Tc7Jzrj6ro7 | Quickened | nlCjDvLMf2EkV2dl |
  | Enfeebled | MIRkyAjyBeXivMa7 | Restrained | VcDeM8A5oI6VqhbM |
  | Fascinated | AdPVz7rbaVSRxHFg | Sickened | fesd1n5eVhpCSS18 |
  | Fatigued | HL2l2VRSaQHu9lUw | Slowed | xYTAsEpcJE1Ccni3 |
  | Fleeing | sDPxOjQ9kx2RZE8D | Stunned | dfCMdR4wnpbYNTix |
  | Stupefied | e1XGnhKNSQIm5IXg | Unconscious | fBnFDH2MTzgFijKf |
  | Undetected | VRSef5y1LmL2Hkjf | Wounded | Yl48xTdMh3aeQYL2 |

  1e conditions without a value (sickened, frightened…) become value 1.
- Percent chances: flat check with DC = 21 − X/5 (`50%` → `@Check[flat|dc:11]`,
  `25%` → 16, `20%` → 17, `75%` → 6).
- Bonuses and penalties without a type, and morale / profane / sacred /
  luck ones: halved (rounded up), as circumstance (untyped) or status
  (morale, profane, sacred, luck).
- "Exceeds the DC by 5 / by 10 or more" → **Critical Success** either way.
- A check with no DC in the book (1e attitude DCs come from Charisma, a
  Perform check "against" nothing): write it without a DC
  (`@Check[diplomacy]`) and note "no DC in the book: set by hand".
- Checks a creature rolls (a ghoul's Perception, a rat escaping a tub):
  the same codes.
- Ability damage / drain → the matching condition at value 1 (owner:
  agreed): Str → enfeebled, Dex → clumsy, Con → drained, Int / Wis / Cha →
  stupefied.
- Doors and objects to break: keep the 1e hardness and HP as written and
  convert the Break DC (owner, as in Book 6; the older presets are not used).
- Leave 1e hit point amounts and falling damage as written; flag them.
- "Save for half" → a basic save: `@Check[reflex|dc:N|basic]`.
- 1e action costs: standard action → 2 actions, move action → 1 action,
  full-round → 3 actions, swift / immediate → 1 action or a reaction.
- A DC given as a formula ("DC 10 + the creature's CR", "identify the
  creature") → Recall Knowledge without a DC (the creature's own DC applies).
- 1e conditions with no 2e match (owner: agreed): shaken →
  frightened 1; entangled → immobilized (or clumsy 1 when it can still
  move); staggered → slowed 1; exhausted → fatigued (note "exhausted");
  sickened / nauseated for rounds → sickened 1; stunned 1 round in combat →
  stunned 1.
- Starfinder Stamina Points have no SF2e equivalent: fold them into HP.
- 1e AC, EAC / KAC and save-bonus targets are not DCs: flag them, like
  attack bonuses.
- Break stats: `hardness X, HP Y, [[/act force-open dc=…]]` (Break DC
  converted like any DC).

## Codes

`@Check[skill|dc:N]` (lower case), `[[/act <action> dc=N]]`:

| Book says | Code |
|---|---|
| search / notice something hidden (Perception) | `[[/act seek dc=N]]` |
| Sense Motive | `[[/act sense-motive dc=N]]` |
| recognise / identify / know / realise (a knowledge check) | `[[/act recall-knowledge statistic=<skill> dc=N]]` |
| Computers to access / bypass / crack / hack | `[[/act hack dc=N]]` |
| climb | `[[/act climb dc=N]]` |
| swim | `[[/act swim dc=N]]` |
| Strength check / break / force a door | `[[/act force-open dc=N]]` |
| pick a lock | `[[/act pick-a-lock dc=N]]` |
| gather information | `[[/act gather-information dc=N]]` |
| Spellcraft / identify magic | `[[/act identify-magic statistic=<arcana|nature|occultism|religion> dc=N]]` |
| saving throws | `@Check[fortitude|dc:N]`, `reflex`, `will` |
| balance on a ledge / slope (Acrobatics) | `[[/act balance dc=N]]` |
| escape bonds / a grapple (Escape Artist) | `[[/act escape dc=N]]` |
| follow tracks (Survival) | `[[/act track dc=N]]` |
| Bluff to lie / Intimidate to coerce | `[[/act lie dc=N]]`, `[[/act coerce dc=N]]` (the owner used both) |

**Seek or Perception?** Seek (`[[/act seek]]`) when the PCs search for
something hidden (a loose brick, a keyhole, a datapad under a table). A plain
`@Check[perception|dc:N]` for noticing, hearing, watching or spotting a clue
in something already in view (a recording, a sound upstairs).

**Recall Knowledge or a plain check?** Recall Knowledge when the PC *knows,
recognises or identifies* something from what they know. A plain `@Check`
(e.g. `@Check[medicine]`) when the PC *examines* something hands-on to learn
from it (a corpse, a wound).

## Skills (1e → 2e)

From the owner's DC sheets, plus the owner's choices in finished books.

**Starfinder 1e → SF2e**: Acrobatics → acrobatics; Athletics → athletics;
Bluff / Disguise → deception; Computers → computers (hack when accessing);
Culture → society; Diplomacy → diplomacy; Engineering → crafting (Thievery
for disabling devices, *(proposal)* when it is a trap or lock); Intimidate →
intimidation; Life Science → medicine for bodies and biology, nature for
creatures and ecology (often both); Medicine → medicine; Mysticism →
arcana / occultism / religion by context (magic theory → arcana; the
planes and psychic → occultism; gods, temples, faith → religion; elementals
→ arcana or nature); Perception → perception / seek; Physical Science →
crafting or nature; Piloting → piloting; Profession (soldier, mercenary) →
society or a matching Lore (`mercenary-lore`, `warfare-lore`); Sense Motive → sense-motive;
Sleight of Hand → thievery; Stealth → stealth; Survival → survival.

**Pathfinder 1e → PF2e**: the owner's sheet: Acrobatics, Fly → acrobatics;
Knowledge (arcana), Knowledge (planes), Spellcraft, Use Magic Device →
arcana; Climb, Swim → athletics; Appraise, Craft, Knowledge (engineering),
Profession → crafting; Bluff, Disguise, Sleight of Hand → deception;
Diplomacy → diplomacy; Intimidate → intimidation; Heal → medicine; Handle Animal, Knowledge (geography / nature / planes),
Ride → nature; Knowledge (dungeoneering / planes), Spellcraft → occultism;
Perception, Sense Motive → perception; Perform → performance; Knowledge
(planes / religion) → religion; Appraise, Knowledge (history / local /
nobility), Linguistics → society; Stealth → stealth; Survival → survival;
Disable Device, Escape Artist, Sleight of Hand → thievery.

Where the table lists a 1e skill under several 2e skills (Knowledge
[planes], Spellcraft, Appraise, Sleight of Hand, Mysticism), pick by the
subject (next section) and list every one that fits. **Knowledge checks are
Recall Knowledge with the subject's skill, plus a matching Lore when one
fits** (owner: "Lores are good", skipped by hand only because they took
time): Profession (sailor) → `statistic=sailing-lore`, Knowledge (local)
about Sandpoint → society or `sandpoint-lore`. Lore slugs: lower case, ending
in `-lore`. Linguistics to decipher → `@Check[society|dc:N]` (owner's pages).

## Recall Knowledge statistic by subject

Arcana: arcane theory, constructs, beasts, elementals. Nature: fauna, flora,
geography, weather, animals, fey, plants, elemental planes. Occultism:
mysteries, philosophy, aberrations, spirits, oozes, esoteric planes.
Religion: divine agents, theology, celestials, fiends, undead. Medicine:
bodies, wounds, diseases, biology. Crafting: devices, machines, structures.
Computers: code, data. List every one that applies.

## Known gaps in the tools

- `find_rolls.py` misses lines with a bonus / penalty and no dice or DC
  ("−2 to attack and damage until …", "maximum Stamina −15", "ability DCs
  +1"). Add a pattern for them when starting a new book (it changes the
  passage numbers, so not in the middle of a book's review).

## Owner's feedback log

- Book 6, round 1 (2026-11-19): convert the travel / downtime dice, rule
  consequences, Treasure / Development checks and hazards (they were missed
  by hand: the point of the tool); skip 1e starship combat, chase
  obstacles, 1-round conditions outside combat; write lines with context
  ("to determine that …"); number the review rows.
- Books 5 and RotR 2, written by agents from this guide alone (2026-11-19):
  the gaps they reported are filled above (conditions, percentages, bonus
  types, Seek vs Perception, Recall Knowledge vs a check, basic saves,
  action costs, 1e conditions, chases). Owner's RotR pages used door
  presets; Book 6 converted the Break DC (owner to choose).
