# Short Corner

A retro pixel-art field hockey game for the browser. Play your club's attacks in four-minute matches, then run the club between them.

Everything runs in the browser. There is no server, account or tracking, and saves stay on your device.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm run dev
```

Open the address it prints, normally http://localhost:5173.

## Play it

Choose **New career**, pick a club or design your own, and press **Play match**. The first attack teaches the controls. To see the lesson again, choose **Repeat the tutorial** in the career menu.

| | Mouse or touch | Keyboard |
|---|---|---|
| Pass or shoot | Pull back, aim along the dots, let go | Hold Space, aim with the arrows, let go |
| Dodge a tackle | Swipe up or down | ▲ ▼ or W S |
| Drag back | Swipe left | ◀ or A |
| Sprint, or take a free hit to yourself | Swipe right | ▶ or D |
| Lift the ball | LIFT button, right click or second finger | Shift or E, before or while aiming |
| Deflect a pass on goal | Tap as the ring closes | Tap Space |
| Save | Move or tap where the ball is going | Arrows |
| Pause | II button | Esc or P |

Three things to know:

- Goals only count from **inside the circle**, the solid white arc.
- **!** means a defender is about to tackle. Dodge then, not before.
- Crosses on the aiming line mean the pass will probably be cut out.

Keys, text size, aim assist, difficulty, match pace, volumes and reduced motion are all in **Settings**.

### Saves

The game saves itself after every change, in one of three slots. To back a career up or move it to another device, export it from the career's menu and import the file from the title screen. Clearing your browser's site data deletes the saves. If you close the page during a match, you go back to just before it.

## Test it

| Command | What it checks |
|---|---|
| `npm run typecheck` | Types |
| `npm test` | Rules, scoring, tables, money, contracts, player growth and saves |
| `npm run sim -- 12 10` | 12 careers of 10 seasons without a screen: crashes, money, ratings and scorelines |
| `npm run sim:match` | How bots of different skill do at each difficulty |
| `npm run test:browser` | Full matches with mouse, touch and keyboard, a season into the next, a refresh, and the finished build. Takes about two minutes |

`test:browser` needs Chrome or Chromium. Set `CHROME` to its path if it is not found. Add `-- mouse`, `touch`, `keys`, `season` or `build` to run one part.

## Deploy it

```sh
npm run build      # type check, then write the site to dist/
npm run preview    # look at the finished build locally
```

`dist/` is a plain static site that any web host can serve from the root of a domain.

For **Vercel**, `vercel.json` already holds the build settings, security headers and caching. Import the repository at [vercel.com/new](https://vercel.com/new), or run `npx vercel`. The first deployment of a new project goes live at once. No environment variables are needed.

## Find your way around

| Folder | Holds |
|---|---|
| `src/core` | Seeded random numbers and maths |
| `src/match` | Hockey: live attacks, set pieces, the match director, and the bot |
| `src/career` | The club: players, market, money, events, seasons |
| `src/save` | Save slots, versions, import and export |
| `src/render` | Pixel art made in code, and the two Phaser scenes |
| `src/audio` | Music and sound effects, made with Web Audio |
| `src/ui` | Input, menus and the match on screen |
| `tools` | Font builder, simulators and the browser checks |

`core`, `match` and `career` never touch the screen, so they run the same in tests and in the game. [PLAN.md](PLAN.md) has the design, and [DECISIONS.md](DECISIONS.md) says why things are the way they are.

All art, fonts, music and sounds were made for this game in this repository. The clubs and players are invented.
