# Decisions

Choices made while building Short Corner, and why. Newest thinking wins: if the code and this file disagree, fix this file.

## Identity

- **Name: Short Corner.** It is what players call the penalty corner, hockey's signature set piece. All clubs, players, sponsors and competitions are invented.
- **Look: a printed matchday programme pinned over a floodlit blue turf.** Cream paper, navy ink, ball yellow, coral. 32 colours in total. This gives the menus a character of their own.
- **All art and sound is made in code.** Sprites, stadiums, crests, faces, kits, both fonts, the music and every effect come from this repository. There are no outside assets, so there are no licences to track.

## Technology

- **Phaser draws the match, HTML draws everything else.** Menus are full of tables and forms. HTML gives them real text, keyboard focus, screen reader names and scaling for free.
- **One art pixel is always a whole number of device pixels.** The view shows more or less of the pitch instead of stretching. Menus carry more text, so they use their own, smaller unit.
- **The rules never touch the screen.** `core`, `match`, `career` and `save` are plain TypeScript with a seeded random number generator. The tests, the season simulator and the browser all run the same code.
- **The match steps with the frame, never by more than 1/60 of a second at a time.** Slow motion scales the time that goes in.
- **Saves live in `localStorage`**: three slots, a version number, step by step migrations, and checks on everything that is imported. A save is about 300 kB after a dozen seasons.
- **Reloading in the middle of a match takes you back to before it.** Saving inside a match would need the whole live state in the save format for little gain.

## Hockey, simplified

| Real rule | In the game | Why |
|---|---|---|
| Four quarters of 15 minutes | The same on the clock, about four minutes of real time | "One more match" |
| Teams change ends | You always attack to the right | Aiming stays familiar |
| Goal 3.66 m wide, 2.14 m high | 5.4 m by 2.6 m | Readable at this size, and more goals |
| Long corner from the 23 m line, in line with where the ball went out | From one of two spots on the 23 m line | Fewer awkward angles |
| Free hits near the circle are taken 5 m outside it | From 17.5 m out | Otherwise they are free shots |
| 5 m space for a player receiving an aerial | Left out | The defender would have to stand still |
| Goal scored from outside the circle | No goal, the ball goes over | As in the real game, with a clear message |
| Green 2, yellow at least 5 minutes, red for the match | The same in match minutes. A red also brings a two match ban | |
| A corner is completed after the hooter | The same, and a shot already struck counts | Losing to the clock should feel fair |
| No offside | The same | |
| Shootout: 8 seconds, one against one | The same, five each and then sudden death | |

## Balance

- **You play the attacks, and meet a few of theirs.** Most opposition attacks are short commentary. Two to five a match hand you a tackle or a save, so defending stays tense without taking over.
- **Every tactic costs something.** Pressing wins the ball higher but tires legs and leaves gaps. Direct play makes more goals at both ends. Extra forwards mean fewer defenders. These costs were measured with 50 bot matches for each option.
- **Difficulty changes time, not luck.** Harder levels shorten warnings, slow motion and timing windows, and tighten marking. Your players' attributes work the same way at every level.
- **Adaptive difficulty is the default.** It moves after each played match, and faster on a run of results. Skipped matches do not move it.
- **At most five stars in a squad of 14 to 22.** Stars count for nearly double, so who they are matters more than filling the bench.
- **The transfer window never closes.** Fewer dates to remember. The list changes every week instead.
- **The board pays off debt after six weeks in the red**, at a heavy cost in confidence and fans. A career never ends in a dead end.
- **Trialists fill the gaps** if injuries, bans and expired contracts leave too few players.
- **You can only be sacked at the end of a season**, and other clubs always offer you a job. Clubs that have just won promotion do not call a sacked coach.
- **A forfeit is recorded as 5–0.**

## Accessibility

- Your players stand in a white ring, and opponents on a dark cross, so teams never depend on colour alone. Clashing kits are swapped automatically.
- Danger on a pass line is shown with crosses as well as colour. Dummies are hollow arrows, real moves are solid.
- Text scales to 150%, all keys can be changed, aim assist is adjustable, and reduced motion turns off shake, confetti and replays.
- Waiting before a restart never costs anything.

## Improvement passes

1. **Reading the pitch.** Full matches were played with mouse, touch and keyboard. The old team markers made the opponents look as if they were on skateboards, large banners hid the ball in live play, and red text was hard to read on navy. All three were redrawn.
2. **Choices that matter.** Bot matches showed that Press, Direct and four forwards were simply better than the rest. Each now gives something away. Adaptive difficulty was too slow to reach a player's level.
3. **Pace and feedback.** The view was too far away on short laptop windows, the crossbar hid the shooter in the save view, and a free hit in the first lesson gave no hint. All three were fixed. More in `PLAN.md`.
