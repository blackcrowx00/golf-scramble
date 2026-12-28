# CLAUDE.md: Golf Scramble

A phone web app for golf scrambles, used by a group of friends a few times a year. It has to work on the day, outdoors, on patchy signal.

## Stack and layout
Plain HTML, CSS and JavaScript modules on GitHub Pages. No build step and no framework. Firebase Realtime Database shares the scores.
- `logic.js` scoring, alerts and par reading. Pure: no page, network or clock.
- `sync.js` everything that talks to Firebase, and the outbox of unsent scores.
- `app.js`, `index.html`, `style.css` the screens.
- `config.js` Firebase web settings (public by design) and the ntfy name.
- `firebase-rules.json` the database rules. **The owner pastes these into Firebase by hand.**
- `sw.js` keeps a copy of the app for no signal.
- `vendor/`, `fonts/` bundled copies, nothing loads from a CDN.

## Data
- `current`: the id of the live round. Every phone follows it.
- `rounds/<id>/setup`: name, date, course (name and a string of 9 or 18 pars), teams, mulligans, phoneAlerts.
- `rounds/<id>/scores/<team id>/h<hole>`: `{ s: strokes, m: mulligan, at: time }`. `s: 0` means cleared.
- `courses/<id>`: saved courses.

## Commands
- `npm test`: scoring and par reading.
- `npm run test:phones`: several pretend phones on the Firebase emulator with the real rules. Needs Java and Playwright. Add `SHOTS=<folder>` for screenshots.
- `npm start`: serves the app locally. It uses the **real** database, so don't start rounds from it.

## Hard rules
1. **Never fail silently.** An unsent or refused score always shows on screen. The build before this one failed because Firebase refused to share scores and nobody was told.
2. A score goes into the outbox first and leaves only when the server confirms it.
3. Any change to what is stored changes `firebase-rules.json` too, and `test:phones` must cover it. Mark that pull request `[Needs you]`, because the owner has to paste the rules.
4. Teams, courses and pars are set in the app, never in code.
5. Escape every name before putting it on a page.
6. Tap targets of at least 44px, readable in sunlight. Body text is OpenDyslexic, bundled.
7. Never skip or weaken a test to get to green.
8. The owner's other apps share the same web address: never touch their saved copies or storage. Ours start with `golf-scramble-` and `gs:`.
9. New or removed files: update the list and the cache number in `sw.js`.
10. No secrets in the repo, ever.

## Crow's Nest studio
This repo is the Golf Scramble room of the owner's agent studio, Crow's Nest. Everything above applies to every agent.
- **Corvin (Chief)** runs the studio from `blackcrowx00/crows-nest-hq`: its `CLAUDE.md` has the studio rules and its `STATUS.md` is the logbook. He is the only agent the owner talks to. In a session on this repo alone, you are Corvin too: hand the work to the right agent, report back in short, plain language, and say when the logbook needs updating.
- **The team:** Swift (scores and syncing), Ozzie (screens and courses), Birdie (practice rounds and game day). Jack (Checker) and Rook (Ops) come from HQ.
- **Only approved work.** New work starts when the owner asks. Ideas go to the owner as a one-line question.
- **Branches:** `agent/<name>/<short-topic>`, for example `agent/swift/faster-sync`.
- **Pull requests:** into `main`, titled `<Name>: <what changed>`. If it waits on the owner, start with `[Needs you]` and say exactly what is needed in the first line.
- **The gate:** Jack reviews, and `npm test` and `npm run test:phones` pass, before anything merges. Then Corvin merges and tells the owner, except `[Needs you]` ones.
- **Keep it cheap:** small tasks, short sessions, one agent at a time.
