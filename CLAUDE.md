# Dash

Tauri v2 desktop app for Windows and macOS: a tray to-do list with a global
hotkey quick-add window, notes and attachments, on a local SQLite file. It
talks to the network only for the update check (GitHub). Sibling apps with the
same shape: `C:\dev\flashcards`, `C:\dev\lingo`.

## Commands
- `npm install` once.
- `npm run tauri:dev` runs the app (Vite on :1420 + Rust debug build). On
  Windows use `run-dev.cmd` if linking fails with LNK1104.
- `npm test` Vitest (pure modules in `src/lib`).
- `npm run typecheck` tsc.
- `cargo test --manifest-path src-tauri/Cargo.toml` Rust unit tests (needs
  `dist/` to exist; `mkdir dist` if missing).
- `npm run tauri:build` local installer in `src-tauri/target/release/bundle/`.
- Icon: drawn in `app-icon.svg` (the same in `public/icon.svg` and
  `src/components/DashMark.tsx`): `npx tauri icon app-icon.svg`, then delete everything in
  `src-tauri/icons/` except the five files `tauri.conf.json` lists.

## Testing without touching real data
The installed app and `tauri dev` share the identifier
`com.dash.quickcapture`: a dev run while Dash is running exits at once (single
instance), and otherwise uses the real `dash.db`. Run dev builds under another
identifier: `npx tauri dev --config '{"identifier":"com.dash.quickcapture.dev"}'`
(the default hotkey stays with the installed app if it is running).
WebView2 debugging: set
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334` and read
`http://localhost:9334/json`. Never drive the GUI while Michele may be using
the PC.

## Layout
- `src-tauri/src/lib.rs` windows (built in Rust behind a navigation guard),
  tray, hotkey, attachments, account linking, update check, every command.
- `src-tauri/src/settings.rs` `settings.json` (hotkey, switches), written
  tmp + rename; `src/lib/settings.ts` its commands and the one-time carry-over
  from localStorage. Never keep a user setting in localStorage: WebView2 drops
  recent writes when the tray app is killed at a restart.
- `src/lib/db.ts` all SQL (tauri-plugin-sql); `link.ts` the one-time merge
  into the shared database; `updates.ts` the update check schedule.
- `src/quick/` the hotkey window; `src/full/` the main window.
- `CHANGELOG.md` bundled with `?raw` (`src/lib/releases.ts`), parsed by
  `src/lib/changelog.ts` for the main window's "What's new" card
  (`src/full/WhatsNew.tsx`), shown once after an update; `lastSeenVersion` in
  `settings.json` remembers what was seen. Every release newer than the
  running one comes back from `check_update` as `missed` (version + GitHub body,
  newest first, from `releases?per_page=20`, falling back to the latest alone),
  read by `missedEntries` / `parseReleaseNotes`, shown before installing in the update notice
  ("What's new" toggle) and in Settings after "Check now".

## Conventions
- Data stays in `tauri-plugin-sql` (not a Rust-owned rusqlite like
  Flashcards): the windows load only bundled code under a strict CSP with no
  remote content and no HTML injection, so the SQL permission is not reachable
  by anyone but the app's own code. Account linking also needs two databases
  open by connection string. Revisit if the UI ever renders remote or HTML
  content.
- User text only goes into SQL as a bound `$n` parameter.
- Motion: `src/motion.css` and `src/components/motion/` are the same files in Dash and Lingo; change both. `Presence` (things that also animate out), `useGlide` (highlights), `useListMotion` (lists; `data-flip`, a `scene`, the list stays mounted when empty). Input never waits for an animation; reduced motion is kept just above 0 ms so `animationend` still fires.
- Title bar: the native one, in the page's background (`titlebar.rs`, the same file in Dash, Lingo, Flashcards and Prep; Windows 11 only). The page sends the colour (`src/lib/titlebar.ts`), because only it knows its theme, and again whenever Windows switches light/dark.
- Settings look like Prep's: tabs, a search across all of them, words left and control right. `src/components/SettingsKit.tsx`, `src/settings.css`, `src/lib/find.ts` and `src/lib/look.ts` are the same files in Dash and Lingo; the colours are `--set-*` in `index.css`. A new setting is a `Row` in a `Section` with a `tab`; give it `find` words when its name isn't what one would type.
- Theme: Rust sets the window's own theme, and the pages only ask `prefers-color-scheme`. Animations off: `data-motion` on `<html>`, set by `followMotion` in each window.
- Backups: `backup.rs` copies the list in use to `backups/` beside `dash.db` (`VACUUM INTO`), once a day and, on the first run of a version, before a window opens the list and migrates it. It deletes only files named like its own. Attachments are not in them.
- Taskbar icon: Windows keeps the picture it stored for a program after an update replaced it, so the first run of a version asks it to read the new one (`taskicon.rs`, the same file in all five apps). `SHChangeNotify` or `WM_SETICON` alone did nothing; `SHUpdateImageW` did.
- The big window is built when it is first shown, on its own thread (building one inside a command deadlocks on Windows); only the hotkey window exists from the start. Nothing that must run in the background may live in it.
- Long lists draw 50 rows at a time (`src/components/motion/useDrawn.ts`, the same file in Dash and Lingo).
- The quick-add window: Rust shows it blank (`quick-focus`), the page plays `card-in`; closing sends `quick-hide`, the page plays `card-out`, then calls `quick_closed` and only then does Rust hide it (600 ms fallback). Never call `win.hide()` on it directly. `useCardFit` sizes it: measure with `offsetHeight` (never `getBoundingClientRect`, which includes the entrance's transforms) and send sizes one at a time (`latestOnly`).
- Nothing is drawn by the system: `src/controls.css` (the same file in Dash, Lingo, Flashcards, Prep and QuickSpace; colours are `--ctl-*`) styles scrollbars, `<select>` (`base-select`; macOS keeps its own list) and number fields. No `scrollbar-width`/`scrollbar-color` in page CSS (it switches the bars off), no `<datalist>`, no `type="time"`. A button that opens a menu (`aria-haspopup`) gets no press scale: even `scale: 1` starts an animation that makes its letters soft, which looks like a nudge.
- A list under a button gets `fx-drop` (`controls.css`; `Presence motion="drop"`): it unrolls, its words never move. No translate, scale or opacity on it, and nothing beside it may animate a transform meanwhile (the button's arrow turns at once), or its letters go soft. Check with photographed pixels. The release history in Settings is the bundled CHANGELOG.md.
- Look: IBM Plex Sans (Windows' system font has no real 500, so `font-medium` drew as semibold). Flat surfaces, no gradients, inner rings, glass or ALL-CAPS titles.
- The UI never names a URL or a file path for Rust: links go through
  `open_download_page` (fixed URL), files through the attachment commands
  (sanitised names, numeric ids).
- Sharing: turning it off asks first. `stopSharing(true)` copies the shared list into the account's own (`copyPlan.ts`: same task = same title and creation time, newer wins, nothing deleted) and only then unlinks, so a failed copy leaves sharing on. Shared and own copies of a file have the same id: while not linked, delete only the own one.
- Updates: the updater restarts the app with the arguments it was started with, so `--hidden` after a login launch. The first run of a version (`last-run` in the config folder) opens the window anyway.
- Schema changes: add the next `Migration` in `lib.rs`. Never edit a shipped one.
- Do not change the identifier (`com.dash.quickcapture`, the data folder name)
  or set `bundle.publisher` (NSIS finds the old install via
  `Software\<publisher>\<product>`) without a carry-over like Flashcards'.
- Version lives in three places: `package.json`, `src-tauri/tauri.conf.json`,
  `src-tauri/Cargo.toml`. The release job refuses a tag that does not match all
  three.
- The repo is public (since 2026-11-17; recreated that day so no pre-rewrite
  commits remain). The update check reads
  `api.github.com/repos/michi-121/dash/releases/latest` without a token, and the
  in-app updater (`install_update`, main window only) reads
  `releases/latest/download/latest.json`, so both need the repo public.

## Releasing
Every release first adds its section to `CHANGELOG.md`:
`## [X.Y.Z] — YYYY-MM-DD`, then `### Added / Changed / Fixed / Removed`, one
line per change a user would notice (not internal names), checked against
`git log --no-merges <last tag>..HEAD`. That section is the GitHub release
notes and the in-app "What's new" card; the release job refuses a tag without
one, and `npm test` fails when `package.json`'s version has none.
Then bump the three versions, commit, tag `vX.Y.Z`, push the tag.
`.github/workflows/release.yml` tests, builds Windows x64 + macOS arm64/x64,
signs each build for the updater, uploads installers, `.sha256`, `.sig` and
`latest.json` to a draft release and publishes it in the `release` environment
(deployment tags `v*`). macOS runners sometimes never start: rerun the failed
jobs.
Updater key: `C:\Users\miche\.tauri\dash-updater.key` and `.password` (never in
the repo or the vault), stored as repo secrets `TAURI_SIGNING_PRIVATE_KEY` /
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; the public key is
`plugins.updater.pubkey` in `tauri.conf.json`. Without the secrets the build
fails. Builds signed with another key are refused by installed apps, so losing
it means everyone installs by hand once more.

The download page (404canvas.ch/projects/dash) shows the newest published release by itself.

## Only Michele can do
- Keep the repo public (the update check and the updater read its releases
  without a token).
- Keep a backup of the updater key and its password (a password manager), and
  set the two repo secrets from them.
- Code signing certificates (Apple Developer ID, Windows signing) if wanted.
