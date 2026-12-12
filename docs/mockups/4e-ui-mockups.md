# D&D 4e UI mockups (PLAN §32: D9, D10, D11)

Static pages with made-up content; nothing is wired. Open the HTML in a browser, or look at the PNG next to it
(2x screenshots). Each page offers three looks, A / B / C, to pick from.

## 1. Skill challenge window (D9)

- `skill-challenge-4e.html`, `skill-challenge-4e.png` (whole page), `skill-challenge-4e-a.png`, `-b.png`, `-c.png` (one look each).
- Every look shows the GM runner and the players' window with the same challenge in the same state. Look A also
  shows the waiting banner, a group check in progress, the end banner, and the players' window in pt-BR.
- **A · Chronicle**: the Session Chronicle's look (serif title, gold accents); successes as diamonds grouped by stage, each DC in a round seal, the players' difficulty word as a three-bar meter. Same single-column window as today.
- **B · Ledger**: the module's present colours and buttons, tidied; one tug-of-war bar (successes from the left, failures from the right), stages as three steps, skills in aligned columns (effect, uses, DC), log and notes side by side. The densest.
- **C · Trail**: progress as a path with a node per success and the stages marked under it; skills as tiles; a wide two-pane window (who rolls and skills on the left; what is waiting, notes and the log on the right).
- **Recommendation: A.** It matches the Chronicle the owner liked, fits the window size used today (no new layout to learn), and the staged diamonds answer "where are we" at a glance. C's trail is the prettiest tracker and could be borrowed for A's header if the owner prefers it; C's wide window suits a GM screen but is a bigger rebuild.

## 2. Movement squares (D10, and D11's reach while dragging)

- `movement-squares-4e.html`, `movement-squares-4e.png`.
- Rows: today, A, B, C. Columns: a shift of 2, a push of 2 (pull and slide are drawn the same), a charge (end squares and the way there), and the squares reachable while dragging (this move action and a second one). Four different map arts, to check each look on light and dark ground. A close-up of the charge is at the bottom.
- All three keep the colour meanings (shift blue, forced movement orange, charge red; plain movement a warm white) in softer tones, with a dark edge under every line.
- **A · Outline**: one tinted shape with a single thin outline for the whole area, no box per square; white corner brackets under the pointer; a white path ending in a ring. Second move action: dotted outline, fainter; the path turns dashed where it starts.
- **B · Marks**: only a small dot per legal square (a ring on a charge's end squares, hollow dots for the second action), ticks under the pointer, a dotted trail with an arrowhead. Lightest, but the edge of the area is the least clear.
- **C · Soft tiles**: a rounded, gapped tile per square fading with distance; a coloured ribbon to a diamond. The closest to today.
- **Recommendation: A.** It removes what reads as "gamey" (the grid of bright boxes) while keeping the limit of the area obvious, and the same outline works for the reach display in D11 without covering the map. To build: the outline is the outer edges of the set of squares (cheap to draw in PIXI); the tint is one fill.

## 3. Mark badges on tokens (D10)

- `mark-badges-4e.html`, `mark-badges-4e.png` (whole page), `mark-badges-4e-a.png`, `-b.png`, `-c.png`.
- Rows: today, A, B, C. Left: tokens on a 70 px grid (round ring tokens and square art, one to three marks, one Large creature). Right: close up. Kinds: Hunter's Quarry (green, reticle), Warlock's Curse (violet, eye), mark (red, shield); each still shows who applied it.
- **A · Pennants**: a small heraldic pennant per mark hanging from a rod at the token's top edge: the kind's colour and symbol on the cloth, the applier's face as the pin. Half of it sits above the token.
- **B · Rim gems**: each mark lights an arc of the token's ring (or the edge of a square token) and sets a gem with the kind's symbol on it, the applier's face a small disc beside it.
- **C · Auras**: a glowing ring on the ground per mark (solid = quarry, dotted = curse, double line = mark) with the applier's face riding it. Covers no art, but three rings are busy and reach into the next squares.
- **Recommendation: A.** The kind and the applier both stay readable at table zoom, it covers far less art than today's 40%-wide discs, and it does not depend on the token being round. B is the most discreet if the owner wants less. C looks best with a single mark; its ring could be added to A or B as an option for "my own quarry / curse".
- To check when building A: the pennants sit where Foundry draws the token's second bar (top) and near the elevation label; they may need to shift down when bar 2 is shown.
