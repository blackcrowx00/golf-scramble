# Golf Scramble: setup

Steps 1 and 2 are done once. After that, everything happens inside the app.

## 1. Paste the new database rules (about 3 minutes)
1. Open https://console.firebase.google.com and pick the **max-batch** project (the database kept its old name).
2. In the left menu open **Realtime Database**, then the **Rules** tab.
3. Delete what's there, paste everything from [`firebase-rules.json`](../firebase-rules.json), and tap **Publish**.
4. Open the app, tap **Admin** at the top, and type the code you want (4 to 12 digits). The first code entered becomes the admin code, so do it right away. You can change it there later.

## 2. Put the app online (about 2 minutes)
1. In the GitHub repo: **Settings**, **General**, scroll to the bottom, **Change visibility**, **Public**. Free GitHub accounts can only host a site from a public repo.
2. **Settings**, **Pages**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, **Save**.
3. After a minute the app is at **https://blackcrowx00.github.io/golf-scramble/**. This link never changes.

## 3. Each person, once
1. Open the link in **Safari**, tap **Share**, then **Add to Home Screen**.
2. For alerts on a locked phone: install the free **ntfy** app, tap **+**, and subscribe to the name shown at the bottom of the **Leaders** tab.

## 4. Each scramble
1. Host: **Admin**, **Start a new round**. Pick or add the course, name the teams, tap **Start this round on every phone**.
2. One person per team: **Score**, pick the team, save each hole.

Do a two-phone practice before the day: start a round on one, save a score, and watch both show up on the other.

## Adding a course
On **Admin**, **Start a new round**, **Add a new course**: paste the par row, upload a text or CSV file, or tap the pars in. It is saved for next time. You can also send Corvin a photo of the scorecard.

## Good to know
- **Anyone with the link** can see and enter scores and chat. Only the admin code can change rounds, teams and courses, send announcements or delete chat.
- **Announcements** stay at the top of every phone until cleared, and also go to locked phones. Chat stays in the app.
- **Forgot the code?** In Firebase, Realtime Database, Data tab, open `secret` to see it.
- **A short code** stops friends and accidents, not someone determined to guess. Use more digits if that matters.
- **ntfy is a public service.** Team names and scores go through it. To stop that, set "Locked-phone alerts for" to Off.
- **No signal:** scores wait on the phone and send by themselves once the app is open with signal.
- **A red bar** means scores are not being shared. Check step 1. It clears by itself a few seconds after the rules are fixed.
