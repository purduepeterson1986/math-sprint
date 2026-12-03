# Math Sprint

A timed math card game for 1 to 4 players, played in any web browser with a mouse or a touch screen.

**Play it here:** https://purduepeterson1986.github.io/math-sprint/

## How to play

1. Choose the number of players and a math level, then press **Start game**.
2. Players take turns. When it is your turn, press **Go!** After a 3-2-1 countdown all 16 cards turn over and your clock starts.
3. Each card shows an equation. The 16 answers are the numbers 1 to 16, one card each.
4. Tap the card whose answer is 1, then the card whose answer is 2, and so on up to 16.
5. A correct card flips back over. A wrong tap adds a penalty to your time, based on the level (see below).
6. When every player has had a turn, the shortest time wins.

## Cards for each player

With two or more players, the **Cards** setting chooses what each player sees:

- **New cards each turn:** every player gets a new set of equations at the same level, so watching an earlier turn doesn't give the answers away.
- **Same cards for everyone:** every player gets exactly the same equations in the same places. Players who are waiting should look away.

## Math levels

| Level | Equations | Example | Penalty per wrong tap |
|---|---|---|---|
| Level 1 | Add and subtract, numbers up to 20 | `9 + 4` | 5 seconds |
| Level 2 | One add or subtract. Subtractions use bigger numbers | `63 − 48`, `72 − 56`, `9 + 7` | 10 seconds |
| Level 3 | Multiply and divide | `3 × 4`, `56 ÷ 8` | 15 seconds |
| Level 4 | Two steps, including brackets | `2 × 5 + 4`, `(9 + 6) ÷ 3` | 30 seconds |
| Level 5 | Three or four steps, always with division | `(36 − 5 × 3) ÷ 3` | 1 minute |

Equations follow the usual order of operations: brackets first, then × and ÷, then + and −.

## Features

- Every player's time is always visible, with the current player highlighted.
- In a one-player game you race your own best time, which is remembered for each level.
- **Restart** and **Settings** stop the clock and hide the equations while they ask you to confirm.
- The board arranges itself to fit the screen, from a phone to a large touch-screen monitor.
- Sound effects with a mute button, and a full-screen button.
- Can be installed as an app from the browser.
- Settings are remembered between visits.

## Running it yourself

No installation or build step is needed. Download the files and open `index.html` in a browser.

## Files

| File | Purpose |
|---|---|
| `index.html` | The page |
| `styles.css` | Appearance and animations |
| `game.js` | Game rules, timing and scoring |
| `math.js` | Makes the equations |
| `manifest.json`, `icon-192.png`, `icon-512.png` | Lets the game be installed as an app |
