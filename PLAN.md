# SHORT CORNER: design and plan

An original retro field hockey game. Play the attacks yourself, run the club between matches.
("Short corner" is the everyday name for hockey's penalty corner, the game's signature set piece.)

## The pitch in one paragraph

You coach a small club on a watered blue turf. In a match you play your own attacks: drag to aim, release to
strike, swipe to beat a lunging tackler. The other side's attacks fly past as short commentary, and now and then
you are thrown in to make the tackle or the save. Between matches, one or two quick choices shape the club.

## Pillars

1. **Read, then act.** Time slows while you aim. Every tackle is telegraphed. If you lose the ball you know why.
2. **Hockey, not football with sticks.** The circle, corners, strokes, self-passes, cards and shootouts all matter.
3. **One more match.** Under a minute between matches. Each match changes something you care about.

## Architecture

```
 core/    seeded RNG, maths                                (no imports)
 match/   LiveSim (attacks), duels (save/tackle/corner),   pure, seeded, no DOM
          Director (quarters, clock, cards, possessions),
          QuickSim (AI v AI), Bot (headless player)
 career/  players, clubs, calendar, market, money, events  pure, seeded, one JSON-able GameState
 save/    versioned slots, migration, export and import    storage is injected
 render/  pixel art generators, Phaser match and goal views   reads sim state, never changes it
 audio/   chiptune sequencer and sound effects
 ui/      DOM screens drawn over the canvas
```

Data flow: input -> controller -> `LiveSim.command()` -> `step(dt)` -> state and events -> renderer, audio, HUD.
The career hands the match a `MatchSetup`, and gets back a `MatchResult`. Nothing else crosses that line.

The sim runs at a fixed 60 Hz step. Slow motion scales the time fed to it, so results do not depend on frame rate.

## Match loop

`Director` hands the presentation one phase at a time: drive, opposition attack, tackle duel, save duel, corner,
stroke, quarter break, shootout, full time. Each phase returns a result. The headless bot answers the same phases,
so balance can be measured without a screen.

## Career loop

Home -> (dilemma) -> match -> result -> week report -> Home. A season is 14 league weeks and up to 5 cup weeks.
Three divisions of eight clubs, two up and two down.

## Visual identity

A printed matchday programme pinned over a floodlit blue turf: cream paper, navy ink, ball yellow, coral.
32 colours. Own pixel fonts, drawn in this repo. One art pixel is always a whole number of device pixels.

## Test plan

| Layer | What | How |
|---|---|---|
| Unit | rules, scoring, tables, money, contracts, progression, saves | vitest |
| Property | same seed gives same match; save round trip; no NaN | vitest |
| Simulation | 100+ seasons: crashes, money, ratings, scorelines | `npm run sim` |
| Bot matches | drive outcomes and scores per difficulty | `npm run sim:match` |
| Browser | tutorial, matches, corners, shootout, season rollover, refresh, mobile | Playwright |

## Milestones

- [ ] M1 Live attack is playable with placeholder art
- [ ] M2 Full match: director, defence duels, corners, strokes, cards, shootout
- [ ] M3 Career logic with tests and the season simulation
- [ ] M4 Career screens, saves
- [ ] M5 Art, animation, audio, replays
- [ ] M6 Tutorial, settings, accessibility
- [ ] M7 Balance, three play and improve passes
- [ ] M8 Reviews, README, Vercel config
