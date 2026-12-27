---
# gstack: design-md-format=spec
name: Chess Coach
description: A post-game clock and annotated scoresheet in chess.com's dark warm room; one lit clock face holds the leak, everything else points at the fix.
colors:
  bg: "#312e2b"
  surface: "#262421"
  surface-raised: "#3c3a37"
  surface-sunk: "#1f1e1c"
  line: "#4b4847"
  text: "#f4f2ec"
  text-muted: "#c3c2c1"
  text-dim: "#a9a59d"
  primary: "#81b64c"
  primary-hover: "#95c760"
  primary-shadow: "#45753c"
  on-primary: "#1a2412"
  leak: "#fa412d"
  leak-text: "#ff6b5a"
  leak-surface: "#3d2522"
  mistake: "#ffa459"
  watch: "#f7c631"
  strength: "#26c2a3"
  strength-surface: "#1f3631"
  best-move: "#3d7bd9"
  clock-glass: "#c5cbb0"
  clock-segment: "#1c1e16"
  clock-segment-losing: "#5c130b"
  board-light: "#ebecd0"
  board-dark: "#739552"
typography:
  display:
    fontFamily: Archivo Variable
    fontWeight: 820
    fontStretch: 118%
    fontSize: clamp(32px, 4.6vw, 52px)
    letterSpacing: -0.012em
  heading:
    fontFamily: Archivo Variable
    fontWeight: 820
    fontStretch: 110%
    fontSize: 21px
  clock:
    fontFamily: DSEG7 Classic
    fontWeight: 700
    fontSize: clamp(44px, 6.2vw, 76px)
  body:
    fontFamily: Atkinson Hyperlegible Next Variable
    fontSize: 17px
    lineHeight: 1.55
    fontFeature: tnum
  label:
    fontFamily: Atkinson Hyperlegible Next Variable
    fontWeight: 700
    fontSize: 14px
  mono:
    fontFamily: JetBrains Mono Variable
    fontFeature: tnum
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  clock: 14px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 56px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    shadow: 0 4px 0 #45753c
    minHeight: 52px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
  grade-chip:
    rounded: "{rounded.sm}"
    height: 26px
  fix-primary:
    backgroundColor: "{colors.leak-surface}"
    rounded: "{rounded.lg}"
  fix-next:
    backgroundColor: "{colors.surface-raised}"
    rounded: "{rounded.lg}"
  clock-side:
    backgroundColor: "{colors.clock-glass}"
    textColor: "{colors.clock-segment}"
    rounded: "{rounded.sm}"
---

# Chess Coach

## Overview

**Creative North Star:** "Flag Fall." The report opens on one object, a matte tournament-clock face showing the player's own two scores, with the flag down on the losing side. Below it the page reads like a scoresheet a coach annotated: graded habits, real positions, one button each.
**Product context:** free browser app for adult club players (≈800–1800) on chess.com and Lichess. Peers: chess.com Game Review/Insights, Aimchess, Noctie, DecodeChess.
**Anchor:** "It knows my leak": one unmistakable number about my own play, and one button to fix it today. Every decision below serves this.
**Mode per surface:** Report = Persuade on first view, then Operate. Train = Operate. Landing = Persuade.
**Reference sites:** aimchess.com, decodechess.com, noctie.ai (screenshots 2026-12-22; chess.com refused the headless browser).
**Key characteristics:**
- The first screen is a poster: one sentence, one clock, one green button.
- Colour means something: it is chess.com's move-grade scale, which users already read without a legend.
- Habits are graded like moves (`??`, `?`, `?!`), ranked, and only #1 carries the big button.
- Real positions from the player's games, never illustrations.

## Colors

**Strategy:** full palette, semantic. Neutrals and the board are chess.com's; the meaning colours are chess.com's move grades.
**Light or dark:** dark, from the use scene: evenings, right after a session, in a tab next to chess.com's own dark UI. Not a toggle.

- `primary` green is for *actions only* (do this now). Never for a "good" statistic: strengths use `strength` teal, so green always means "click".
- `leak` red marks what costs points: the primary habit, the losing clock side, a blunder chip. `#fa412d` only for large text (≥24px bold), glyphs and fills; small red text uses `leak-text` `#ff6b5a` (AA on `surface`).
- `mistake` orange and `watch` yellow grade lesser habits. `strength` teal (chess.com's "brilliant") marks what to keep doing.
- `best-move` blue outlines the engine's move on boards, as on chess.com.
- `clock-glass` is the only light surface above the fold. Nothing else may use a light ground there, or the clock stops being the focus.
- Tinted surfaces (`leak-surface`, `strength-surface`) signal state. Never a coloured left border.

## Typography

- **Archivo Variable** (Omnibus-Type, OFL), width 110–118%, weight 820: headlines and big figures. Wide and heavy like a scoreboard. Drops to width 100% below 480px so headlines fit phones.
- **DSEG7 Classic Bold** (keshikan, OFL): **only the hero clock digits**. Faint "88" unlit segments sit behind the real digits. Using it anywhere else turns the page into a gimmick.
- **Atkinson Hyperlegible Next Variable** (Braille Institute, OFL): body, labels, tables, buttons, with tabular numerals. Built for legibility on a phone at night. Its zero is slashed by design.
- **JetBrains Mono Variable** (OFL): move notation (SAN), engine lines, clock times in text.
- All self-hosted from npm (`@fontsource-variable/*`, `dseg`); no request to Google. `font-display: swap`. The system font stack is fallback only.
- Scale: display 32–52px, h2 26–36px, h3 21px, body 17px, small 15px, label 14px. Levels differ by size, not just weight.

## Layout

- Max width 1180px; side padding `max(5vw, 16px)`; sections 36–64px vertical.
- Report order: poster (verdict + clock + one button) → "Fix these in order" queue → strength row → Clock Sense → positions filmstrip → openings → two-week plan → stop rule → quiet email sign-up.
- Poster: 7/5 grid on desktop, verdict left, clock right; single column under 860px with the clock between headline and button.
- Fix queue: #1 is a full-width row with its own board (260px) and primary button; #2–#3 are compact rows with secondary actions. Unequal weight on purpose.
- Positions: horizontal scroll-snap filmstrip, 230–280px frames.

## Elevation & Depth

Flat panel steps (`surface-sunk` → `surface` → `bg` → `surface-raised`). Buttons get a hard 4px bottom shadow (chess.com's chunky press). The clock gets one soft drop shadow (`0 10px 28px rgba(0,0,0,.45)`) because it is a physical object. No glow, no blur panels.

## Shapes

Radii: chips 6px, buttons 8px, rows 12px, clock case 14px (inner glass 6px). No pills, no uniform bubble radius. Boards are square with a 4px corner.

## Components

- **Primary button:** green, 52px (60px in the hero), press moves 3px down and shortens the shadow. Labels name the outcome and the time ("Drill the clock · 5 min").
- **Grade chip:** `??` leak, `?` mistake, `?!` watch, `!!` strength. Always paired with words; colour is never the only signal.
- **Fix row:** grade chip + title + one-line proof + actions. Each habit leads to a Train deep link.
- **Clock:** two sides, label top-left, digits right-aligned, unit under. Losing side digits in `clock-segment-losing`, flag glyph in `leak`. `role="img"` with the full sentence as its label.
- States: hover lightens one step; `:focus-visible` is a 3px `primary-hover` outline, 2px offset; disabled at 50% opacity with no shadow; loading uses skeleton blocks in `surface-raised`, never a spinner over content; empty and error states say what happened and what to do.
- Tap targets ≥ 44px everywhere.

## Do's and Don'ts

- Do lead every section with the player's own number, then the action.
- Do keep exactly one primary button per screen region; secondary actions are text links or quiet buttons.
- Do pair every colour signal with a glyph or a word.
- Don't use green for statistics, or red for decoration.
- Don't use DSEG7 outside the hero clock, or a light surface anywhere near it.
- Don't add radar charts, skill scores, three-up feature grids, emoji, gradients or glow.
- Don't nest cards; use surface steps.

## Motion

- **Approach:** minimal-functional plus one authored moment.
- **Easing:** ease-out `cubic-bezier(0.16, 1, 0.3, 1)` for enter and exit, ease-in-out `cubic-bezier(0.65, 0, 0.35, 1)` to move; never ease-in on UI.
- **Duration:** press and hover 120–150ms; controls 150–250ms; toasts 200ms.
- **The one authored moment:** when the report opens, the flag on the losing clock side drops (220ms, after a 500ms beat). With `prefers-reduced-motion` it is shown already down. An optional plunger "clack" can join it later (Phase 4 sound work), off by default.

## Decisions Log
| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-22 | Initial design system "Flag Fall" | /design-consultation: user anchor "It knows my leak"; research on aimchess, decodechess, noctie; independent directions from Codex ("Post-Game Scorecard") and a Claude agent ("Flag Fall") converged on leading with one self-comparison number and grading habits like moves. |
| 2026-12-22 | Move-grade colours as the meaning scale; green reserved for actions | Users already read chess.com's grade colours; keeping green for buttons only makes "click here" unambiguous. |
| 2026-12-22 | Rejected Space Grotesk, Familjen Grotesk, cream analysis sheets | Overused display face; a third display voice was unnecessary; a second light surface would compete with the clock. |
| 2026-12-22 | Move-grade chips in the game viewer use chess.com's grade colours, greens included | In a move list the grade vocabulary (Best, Excellent, Good in greens) is what players read at a glance; there it labels a move, not an action. Outside move grades, green stays reserved for buttons. |
| 2026-12-25 | Year in chess (#wrapped): one card per stat, one big Archivo figure each; teal for strengths, red only for the clock leak; the report banner is a quiet panel with a text link | Seasonal share moment; the poster keeps the page's one green button, and the cards reuse the move-grade meaning scale rather than adding colors. |
| 2026-12-26 | App shell: brand mark (home) on every screen; one player menu (name ▾) holds refresh, switch player, settings, shortcuts, account; phones get a bottom tab bar (current tab in `primary-hover` text with a top bar, not a filled pill) | The header had four equal buttons and took ~150px on phones; tabs under the thumb are the chess.com / Lichess mobile pattern. |
| 2026-12-26 | Game viewer: eval graph and move times under the board; side panel tabs Moves · Key moments · Grades (Key moments opens first on a reviewed game with moments); on phones and tablets a fixed move bar with a "More" menu | Moves were below two charts while the board column sat empty; coaching stays one look away; one row of controls under the thumb. |
| 2026-12-26 | Pause-or-play card: flat panel, secondary button; "Where the points leak" clock bars neutral with only the costliest bucket red | One primary per region (Train's daily session); no gradients; red only for what costs points. |
| 2026-12-26 | Fair play: official verdicts only (chess.com `closed:fair_play_violations`, Lichess `tosViolation`), in the site's own words; a neutral tag with a `watch` yellow flag glyph, never red; the note sits under "Your record" with a secondary toggle | Red means "costs you points"; this is information about the opponent, not a leak of yours. Our own cheat scoring was ruled out (false positives, defamation risk). |
| 2026-12-26 | Landing: the username form stays the hero's one primary; below it "What you get" is a numbered scoresheet of three rows (copy left, real screenshot right), then How it works, FAQ excerpt and a closing band with its own primary. "See an example report" is a text link | A three-up feature grid is banned; screenshots of the real report persuade more than icons. Each band has at most one green button. |
| 2026-12-26 | Example report (#demo): a `sunk` strip under the header ("Example report. … names removed") with a secondary button back to the form; share and refresh are removed there | It must be unmistakably an example, never a real person's report, and never ask a chess site about a made-up name. |
| 2026-12-26 | First-run tour: three tips on a flat `panel` card with a solid offset shadow, the target outlined in `ink`; shown once | Green stays for actions (the tip's Next button); no glow or dimmed overlay, so the report stays readable behind it. |
| 2026-12-26 | Today tab (returning visits): one primary (review the game just played, else today's session), streak and goal from Train, cards in `panel` blocks, progress as thin neutral sparklines with "better/worse" in words; phone tab bar grows to four equal columns | One green button per screen region; colour never carries meaning alone. A reload stays on the report, so Today only greets a new visit. |
| 2026-12-26 | Pro moments: "Explain more" opens a `sunk` box under the move, labelled as written by AI from the engine line; the deep-review upsell is one small dismissible sentence; the pricing CTA reads "Start 7 days free" | No walls or modals over the free core; the AI text is always marked as such and grounded in our own engine facts. |
| 2026-12-26 | Scout an opponent (#scout): a site page with the landing's form pattern, prep tips first, then plain tables by color; ends with "habits in public games, not a judgment of the player" | Facts, not labels about a person; same form controls as the landing so it needs no new components. |
| 2026-12-26 | Static guides (/learn/): the app's colours and button, system fonts, one green button per page, no scripts | They must load instantly for search and stay inside the CSP; the self-hosted fonts are hashed into the app bundle. |
| 2026-12-26 | Sharing: "Challenge a friend" is a text link beside Share; a key moment shares as a 1200×630 card (board with red played / blue engine arrows) | Share stays the one button; the moment card reuses the report card's look. |
| 2026-12-27 | Player annotations: right-drag arrows and right-click circles on every interactive board (Shift red, Alt blue, both orange, plain green), a dashed `ok` outline while touch Draw mode is on; kept per move in the viewer, cleared on each move in Train | The player's own marks follow the chess.com/Lichess convention players already know, like grade chips; they're a separate layer from the engine's blue/red arrows, so neither clears the other. |
| 2026-12-27 | Game viewer More menu at every width (Guess the move, Copy PGN, Copy position, Download PGN, Open on Lichess); flip, keys and settings stay as their own buttons on desktop. Saved lines sit on a `sunk` row under the move they branch from | Board utilities players expect, without adding buttons to the move bar; the played game stays the main line. |
| 2026-12-27 | Command palette (⌘K, Ctrl+K, `/`, and a quiet Search button in the header): a native dialog on `panel`, games first (result chip + opponent + opening), then commands with their key hints; the highlighted row is `panel-2`, never green | Findability without another tab; green stays for actions on the page, and the palette is navigation. |
| 2026-12-27 | Report "On this page": a sticky chip row under the poster at every width (the poster stays the first screen), current section in `ink` on `panel-2` with a thin `acc-hi` underline; shown only with 3+ sections. Definitions open in native popovers from a small info glyph; the openings table folds behind a one-line best/weakest summary | A long report needs a map; a sidebar would fight the full-width bands. Popovers need no script and work by keyboard. |
| 2026-12-27 | Habit loop: the daily goal ring is neutral (`text-muted`) while filling and `strength` teal when reached (it's a statistic, not an action); "Win your streak back" is a quiet `panel` line, never a modal; personal records are a small teal "PR" tag where they happened (Games row, viewer title, a Today card); Monday's Today adds "Your week"; the rating goal states plainly when the trend won't get there and links the #1 fix | Green stays for buttons; streaks and records motivate without nagging, and an honest projection is the trust rule applied to goals. |
| 2026-12-27 | Your data: a `panel` box on Privacy with two quiet buttons (Download my data, Delete everything); destructive actions are ghost buttons in `leak-text`, behind a confirm, never a filled red button | Ownership of data is part of trust; red text marks the cost without shouting. |
