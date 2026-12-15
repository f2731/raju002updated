# Raju Kaif Bot — Advanced Dashboard Build

This package preserves the existing WhatsApp bot source and adds a password-protected dashboard at `/dashboard`.

## Heroku Config Vars

Keep your existing working variables unchanged, especially:

- `MONGODB_URI` or `MONGODB_URL` — existing MongoDB connection string
- `SESSION_ID` — your existing WhatsApp session identifier
- `PHONE_NUMBER` — optional; only keep if you already use automatic pairing-code generation
- Any existing API keys / downloader variables required by your bot

Add:

- `DASHBOARD_PASSWORD` — a new long, unique admin password (at least 16 characters recommended)

See `.env.example` for variable names only; never commit a real `.env` file.

Do not commit `.env`, `botConfig.json`, WhatsApp auth/session data, or database credentials to GitHub.

## Dashboard

After deployment, open:

`https://YOUR-HEROKU-APP.herokuapp.com/dashboard`

Sign in with `DASHBOARD_PASSWORD`. Settings are stored in MongoDB collection `raju_dashboard_settings`.

## Settings included

- WhatsApp status and pairing-code request (only for an unregistered session)
- Auto Forward, Album Forward, Anti Call, Anti Link
- Image, Video, Document, Text, Voice, Audio, Album and Sticker forward-type switches
- Multiple source-to-destination group mappings
- Literal text replacement rules, remove-text rules, replacement text, caption editing
- Auto reconnect control, temporary-file cleanup and interval
- Download timeout/retry values used by the shared HTTP fetch helpers
- Manual cleanup and authenticated restart action

## Important behavior notes

- Existing `ADVANCED_MAPPING` remains a fallback when no dashboard mappings are saved. Add mappings in the dashboard to manage routes there.
- Dashboard text rules are literal string matches, not regular expressions.
- Anti-Link deletes messages containing detected links from non-admin members; it does not kick members.
- Temporary cleanup removes files older than 24 hours; it does not force-delete active temporary files.
- Pairing Code is available only while the current WhatsApp session is not already registered/connected. Do not clear a working MongoDB session just to generate another code.
- `Download Timeout` and `Download Retry` are applied to `wasi_get` and `wasi_getBuffer` HTTP helpers. They do not change third-party service limits or WhatsApp's own media limits.
- Restart uses Heroku's normal dyno restart behavior (`process.exit`); Heroku must have a working web dyno to restart the process.

## Mobile deployment using GitHub Codespaces

1. Download and extract this ZIP on your phone, or upload the ZIP to a GitHub Codespace.
2. Open your existing GitHub repository in Codespaces.
3. Upload/extract these project files into the repository root, replacing the matching old files. Keep your repository's existing Git history.
4. Before committing, confirm `.env`, `botConfig.json`, WhatsApp session files and secrets are not included.
5. In the Codespaces terminal run:

   ```bash
   npm install
   node --check index.js
   node --check dashboard.js
   node --check wasilib/fetch.js
   git add .
   git commit -m "Add MongoDB advanced dashboard"
   git push
   ```

7. In Heroku, open the app → Settings → Config Vars. Add `DASHBOARD_PASSWORD`. Do not delete or replace existing MongoDB/session variables.
8. Open the Deploy tab and confirm the GitHub-connected branch is the branch you pushed. If automatic deploy is off, press **Deploy Branch**.
9. Wait for build and release to finish. Open the app URL plus `/dashboard`.
10. Sign in and save a harmless test setting. Confirm the Dashboard reports MongoDB Connected.

## Rollback

If the new release fails, use Heroku Activity → Rollback to the previous release. Do not delete MongoDB data or reset the WhatsApp session as a troubleshooting shortcut.
