# makefun-best-soccer-game-20261207-1600

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/yuyan5319-crypto/makefun-best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/yuyan5319-crypto/makefun-best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A 2D arcade soccer game that plays in the browser with keyboard + mouse. No build step, no network requests, no assets to download — the pitch, the players, the sounds and the menus are all drawn and synthesized in code.

- **12 clubs** — Ember City FC, Neon Harbor United, Solar Flare Rovers, Midnight Owls, Copper Canyon FC, Thunder Bay Athletic, Velvet Vipers, Ironwood Town, Coral Coast FC, Aurora Peaks, Jade Dragon SC and Stormlight City, each with its own attack / defense / speed ratings that shape AI shot power, tackling and sprint speed.
- **8 skills** — Sprint Burst (SHIFT), Slide Tackle (S), Chip Shot (C + shoot), Curve Shot (V + shoot), Rainbow Flick (F), Through Pass (T), Bicycle Kick (B on a high ball) and Keeper Dive (automatic, G). Every skill has a stamina cost and a cooldown; the result screen names your most-used skill.
- **3 match lengths** — Blitz 60 seconds, Classic 90 seconds, Marathon 120 seconds.
- **5 modes** — Quick Match, Volta Cup (4-club knockout: semi-final then final), Penalty Shootout (5 rounds each, then sudden death), Skills Challenge (60 seconds, smash 6 target rings for 100 points each) and Golden Goal (first goal wins, no clock limit).

## How to play

- **Move:** WASD or arrow keys. The yellow ring marks the player you control; control switches automatically to the teammate nearest the ball, or press TAB to cycle.
- **Shoot:** click the mouse (shots go where you aim) or press SPACE (shoots at the goal). Hold C for a chip shot over the keeper, V for a curving shot.
- **Pass:** X for a ground pass to the best-placed teammate, T for a through pass into space ahead of them.
- **Skills:** SHIFT sprint, S slide tackle, F rainbow flick over a marker, B bicycle kick when the ball is high and close.
- **Menus:** ← → pick a club, ↑ ↓ pick a mode, 1 / 2 / 3 pick a match length, ENTER kicks off, ESC goes back, M mutes.

## The match

5-a-side: a keeper, two defenders, a midfielder and a forward per team. The AI holds formation, presses the ball carrier, lays the ball off when crowded, shoots at the far post when in range, and its keepers track the ball and dive at fast shots. The ball has friction, curve (spin) and height — chips, flicks and bicycle kicks are real physics, not animations. Goals trigger a banner, confetti, a screen shake and a synthesized crowd cheer. The clock runs down, the scoreboard shows both clubs and the time, and full time brings a result screen with shots, tackles, passes, saves and your top skill.

Cup ties go to 30 seconds of golden goal, then the team with more shots advances. Golden Goal mode ends on the first goal (a 5-minute scoreless draw is called a draw).

## Sound

All sound is synthesized with the Web Audio API — kick thump, pass blip, slide noise, whistle, goal cheer arpeggio, save thud and target chime. No audio files ship with the game.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

Screenshots: `?shot=start` (title screen), `?shot=play` (mid-match), `?shot=goal` (goal celebration), `?shot=end` (full-time result) render deterministic scenes for capture.

## Files

- `game/index.html` — the page (canvas + HUD text).
- `game/src/config.js` — clubs, skills, modes, match lengths, physics constants.
- `game/src/main.js` — state machine, match flow, skills, the 5 modes, the cup, penalties, the skills challenge, screenshot scenes.
- `game/src/ai.js` — team brains: formation, pressing, passing, shooting, keeper dives.
- `game/src/physics.js` — ball (velocity, spin, height, friction) and player bodies.
- `game/src/render.js` — pitch, players, ball, scoreboard, clock, banners, menus.
- `game/src/input.js` — keyboard + mouse with per-frame edge detection.
- `game/src/audio.js` — synthesized sound effects.
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

## License

MIT — see `LICENSE`.
