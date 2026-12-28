# Golf Scramble: setup

Steps 1 and 2 are done once. After that, everything happens inside the app.

## 1. Paste the new database rules (about 3 minutes)
The old rules are why nobody could see anyone else's scores.
1. Open https://console.firebase.google.com and pick the **max-batch** project (the database kept its old name).
2. In the left menu open **Realtime Database**, then the **Rules** tab.
3. Delete what's there, paste everything from [`firebase-rules.json`](../firebase-rules.json), and tap **Publish**.

## 2. Put the app online (about 2 minutes)
1. In the GitHub repo: **Settings**, **General**, scroll to the bottom, **Change visibility**, **Public**. Free GitHub accounts can only host a site from a public repo.
2. **Settings**, **Pages**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, **Save**.
3. After a minute the app is at **https://blackcrowx00.github.io/golf-scramble/**. This link never changes.

## 3. Each person, once
1. Open the link in **Safari**, tap **Share**, then **Add to Home Screen**.
2. For alerts on a locked phone: install the free **ntfy** app, tap **+**, and subscribe to the name shown on the app's **Setup** tab.

## 4. Each scramble
1. Host: **Setup**, **Start a new round**. Pick or add the course, name the teams, tap **Start this round on every phone**.
2. One person per team: **Score**, pick the team, save each hole.

Do a two-phone practice before the day: start a round on one, save a score, and watch both show up on the other.

## Adding a course
On **Setup**, **Start a new round**, **Add a new course**: paste the par row, upload a text or CSV file, or tap the pars in. It is saved for next time. You can also send Corvin a photo of the scorecard.

## Good to know
- **Anyone with the link** can see scores, enter them and change the setup. There are no logins. Share it with your group only.
- **ntfy is a public service.** Team names and scores go through it. To stop that, set "Locked-phone alerts for" to Off.
- **No signal:** scores wait on the phone and send by themselves once the app is open with signal.
- **A red bar** means scores are not being shared. Check step 1. It clears by itself a few seconds after the rules are fixed.
