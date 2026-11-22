# რა? სად? როდის? — სკოლის ვერსია · Brand guidelines

## Idea
A dark, quiet hall with one warm light over a round table. The look borrows the *feeling*
of the classic TV game — candle-warm brass on ink black, a ring of sectors, a spinning arrow —
without copying any broadcaster's logo or artwork. The arrow-and-sector ring is our own mark.

## Voice
- Georgian first. Short, formal, calm: «ყურადღება, კითხვა!», «დრო!», «პასუხი».
- Headings use Mtavruli (ᲛᲗᲐᲕᲠᲣᲚᲘ) capitals, letter-spaced, in brass.
- Never show the question text on the projector — the host reads it aloud.

## Colour (primitive → semantic)
| Primitive | Hex | Semantic use |
|---|---|---|
| ink-950 | `#070605` | projector background |
| ink-900 | `#0d0b09` | panel background |
| ink-800 | `#1a1713` | cards, inputs |
| ink-700 | `#26221c` | borders |
| stone-400 | `#8f8576` | muted text (≥4.5:1 on ink-900) |
| parchment-100 | `#f3ece0` | primary text |
| brass-400 | `#e3b65c` | accent, numerals, focus ring, **the experts' side of the final** |
| brass-300 | `#f0d48f` | highlight |
| azure-400 | `#63b4d6` | **the viewers' side of the final** (8.7:1 on ink-950) |
| azure-300 | `#a6dcf0` | highlight on the viewers' side |
| ember-400 | `#ff6b4a` | last 10 seconds, destructive, point to the viewers |
| sage-400 | `#5fd39a` | correct answer, point to the experts |

Gold numerals use a vertical brass gradient (`--gradient-brass`), the viewers' numerals
`--gradient-azure`. Red appears on the projector only during the last 10 seconds of the timer.

### Warm against cool — the final
The final has two sides, so it needs two voices. The experts keep the brass of the whole
show: they are the people at the table, lit by the same warm lamp. The viewers get azure —
the cool light of the hall watching them. It is the one cool colour in the system and it
exists only for this one job, which is why the scoreboard reads at a glance from the back row.

Never a white panel on the projector: in a dark hall a large light surface is glare, and it
does not belong to this show. The scoreboard is a brass plaque lit from above
(`--board-face`, `--board-frame`, `--board-glow`), with a tug-of-war rail along the bottom —
one segment per sector of the final, brass from the left, azure from the right, unplayed in
between — so the score, the lead and how much is left are one picture.

Which side is ahead is always said in words («ლიდერობს», «თანაბარია») as well as shown in
light, and the verdict stamp pairs its colour with a tick or a cross. Colour alone never
carries the meaning.

## Type
| Role | Family | Notes |
|---|---|---|
| Display / Mtavruli headings / answers | Noto Serif Georgian (variable 100–900) | supports Mkhedruli + Mtavruli |
| UI, body, team names | FiraGO | very legible Georgian sans, used for controls |
| Numerals (question number, scores, timer) | Playfair Display (variable 400–900) | high-contrast Didone-style, flagged «1» stays readable at a distance; lining + tabular figures |

All fonts are bundled locally (no internet needed at the event).

## The wheel
Twelve sectors on a dark table inside a brass rim. A sector keeps its place for the whole
game: once played it only dims and gets an upright tick, so the audience can still count
what is left. The number of each sector sits in a coin — a disc with a hairline — because a
bare numeral on a patterned wheel stops being readable past a few metres. Blitz and
superblitz are one sector each, tinted brass and labelled «ბ» / «სბ».

While the arrow turns, the sector under it lights faintly and two ghost arrows trail behind
it; when it stops, the chosen sector glows and its coin inverts. The arrow decelerates
(`1 - (1-p)^3.4`) — easing out, never ease-in-out, because a wheel loses speed and never
gains it at the end.

## Projector rules
- Everything on the projector is sized in `vh`/`vmin`, so it scales from 4:3 1024×768 up to 4K.
- Minimum projected text: 2.2vh. Answers auto-fit by length.
- Motion: 300–700 ms ease-out; respects `prefers-reduced-motion`.
