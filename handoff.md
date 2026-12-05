# Handoff: releasing Maelstrom VTT (GitHub, Discord, the website)

For the next session, as of 2026-12-04 (after 1.0.1). It covers where the project stands, what
is still open, how a release gets onto GitHub, how the Discord server's #release-notes channel
picks it up, and how maelstromvtt.com gets updated. Older handoffs are in git history and
[docs/HANDOFF-2026-11-21.md](docs/HANDOFF-2026-11-21.md). Also read [CLAUDE.md](CLAUDE.md),
[AGENT.md](AGENT.md), [PLAN.md](PLAN.md), [CHANGELOG.md](CHANGELOG.md) and
[docs/release-1.0.md](docs/release-1.0.md) (the road to 1.0, its backup tags and decisions).

## Where things stand (2026-12-04)

- Repository: **krakenunbound/maelstrom-vtt** (public, PolyForm Shield 1.0.0, not MIT). The old
  address krakenunbound/kraken-vtt redirects, so old installs still find their updates.
- Newest release: **v1.0.1**, "The last of the list" (2026-12-04), a full release (not a
  prerelease), after **v1.0.0**, "The first full release" (same day). Both built from clean
  checkouts of their tags. `package.json` says 1.0.1; `build.publish.releaseType` is `release`.
- `main` is ahead of `origin/main` (local commit `a441d118` + this handoff update, not pushed yet).
  Work since 1.0.1 is in CHANGELOG.md under **`## Next`**, including the latest v1 polish pass:
  - **Realistic 3D dice physics & no post-roll auto-twist** (`src/dice/models.ts`, `src/dice/throw.ts`, `src/dice/DiceLayer.tsx`): analytical `CANNON.Box` collider for d6, merged 12-pentagon collider for d12, tuned gravity/solver/felt/rail contact materials, natural throw arcs and rolling resistance, and removal of the post-landing upright yaw rotation (combat's End Turn button is untouched).
  - **Themed Three.js dice particle trails + Settings toggle** (`src/dice/effects.ts`, `src/dice/diceStore.ts`, `src/dice/DiceWindow.tsx`, `src/ui/Settings.tsx`, `electron/prefs.cjs`): custom procedural sprite families per theme (snowflakes, celestial starbursts, arcane runes, flames/embers, musical notes, plasma ion streaks, smoke, sparks), bounce impact puffs, settle rings, and a persistent **Dice trails** toggle under Settings > Dice and Settings > You.
  - **Stacked spell cards with grey-out cycling & rest restore** (`shared/cards/cards.mjs`, `src/cards/CardsWindow.tsx`, `src/cards/cards.css`): multi-cast spells (slot pools and 2E/BFRPG memorized copies) render as a visual stack with peeking corners and a `left/total` badge; casting sweeps the spent greyed-out copy to the back while the next coloured card rises to the top; `restChanges()` now restores `pactslots`, `spellrows.*.cast`, and `spellcasting[].used`; `FitHand` padding/zoom fixed so bottom card rows don't clip.
  - **21 v1 bug-hunt fixes** across cards, dice/WebGL, combat rules, table visibility, map gestures, and UI/session sync (details in commit `a441d118` and CHANGELOG `## Next`).
  - **ElevenLabs SFX sound pack** generated and installed in the user's local Sound Packs folder (`Maelstrom-Sounds-Tabletop-Action-Triggers.kpack`, 80 clips + 18 chat triggers — never commit `.kpack` files).
  - **Next immediate step for the new session:** Launch Maelstrom VTT visibly on the GM's desktop (`npm run launch` / `electron .`) so the GM can live-test the new dice physics, themed trails toggle, and stacked spell cards, then apply any feel/visual tweaks the GM wants before pushing or cutting a release. (Verified clean with `npm run build`, all 18 Node suites, and Electron Playwright UI checks `verify-cards-ui`, `verify-cards-play`, `verify-dice-hold`, `verify-dicepacks-ui`, `check-token-display`.)
- Backup tags for every phase of the road to 1.0: `v1.0-phase0-start` to `v1.0-phase6-done`
  (see docs/release-1.0.md for what each one is before).
- todo.md: every pre-1.0 item is done; the open work after 1.0 is its first section.
  BUGLIST.md and bugslist.md have no open bug.
- The guides agents follow to make content are in `skills/` (index: [skills/README.md](skills/README.md)).
- The GM's rule: **releases only at a major step, or when the GM asks**. Don't cut one
  unprompted. Keep CHANGELOG `## Next` current as work lands.

## 1. Before a release

1. Run `git pull --ff-only`. Another session may have pushed.
2. Run the tests:
   - `bash scripts/full-test.sh --window-less` is safe while the GM uses the PC.
   - `bash scripts/full-test.sh` is the full GUI run (about 2 hours). It opens windows on the
     left monitor (`KRAKEN_WINDOW_AT=-2500,40`) and takes focus, so only run it when the GM is
     away. Warn first: heavy UI tests can stall the PC.
   - At the least, run `npm run build`, `npm run coverage` and the checks for what changed.
3. Set the version. `npm run bump` (scripts/bump-version.mjs) **only knows -alpha.N/-beta.N
   versions**: on 1.0.1 it would give `1.0.1-beta.1`. For a full release, edit `"version"` in
   **both** package.json and package-lock.json (the top level and `packages[""]`), e.g. 1.1.0.
4. Turn CHANGELOG's `## Next` into the release section, in the same form as earlier releases:
   ```
   ## 1.1.0: <short title>

   <one paragraph saying what this release is about>

   - **Item:** what changed ...
   ```
   Then open a new, empty `## Next` above it. **The opening paragraph matters most:** Discord
   shows only the first 3800 characters of the notes (see section 3).
5. Update [docs/wiki/release-notes.md](docs/wiki/release-notes.md). Put the new release's
   highlights first, marked "(latest)", and take the mark off the one before. Pushing a
   change under `docs/wiki/` rebuilds the wiki on GitHub Pages
   (https://krakenunbound.github.io/maelstrom-vtt/) through `.github/workflows/wiki.yml`.
6. Commit only release files: version, CHANGELOG, PLAN, wiki. No attribution lines in commits.
   Never commit keys, personal paths (C:\Users\...), licensed content, .kpack files or the
   GM's packs.

## 2. Posting to GitHub

The GitHub CLI `gh` is signed in on this PC. Since 1.0.0 every release is a **full release**
(no `--prerelease`), and package.json's `build.publish.releaseType` is `release`. The
betas before it were prereleases.

### Tag and push

```bash
git push origin main
git tag v1.1.0
git push origin v1.1.0
```

If the tag has to move after a last-minute fix, run `git tag -f v1.1.0 HEAD` and then
`git push -f origin v1.1.0`. Do this only before the release is published.

### Windows build (on Windows, from the repo)

```bash
npm run exe
```

This runs `npm run build`, then `scripts/build-packs.mjs`, then
`electron-builder --win nsis --publish never`, then `scripts/copy-exe.mjs`. It writes to
`F:\Kraken VTT Web\release\`:

- `Maelstrom-VTT-Setup.exe` (about 380 MB)
- `Maelstrom-VTT-Setup.exe.blockmap`
- `latest.yml`

`copy-exe` also copies the installer to `F:\Kraken VTT Web\Maelstrom VTT Setup.exe` (with
spaces) for local installs. **Never upload the spaced copy.** The updater looks for
`Maelstrom-VTT-Setup.exe` by that exact name.

For a build that leaves the dirty working tree out, build from a clean export of HEAD and run
the same steps there:

```bash
rm -rf /f/mvtt-build && mkdir /f/mvtt-build
git archive HEAD | tar -x -C /f/mvtt-build
cd /f/mvtt-build && npm install && npm run exe
```

The files then land in `F:\mvtt-build\release\`.

### Linux build (in WSL Debian, in a clean folder every time)

Steps:

1. On Windows, make a tarball of the tag:
   `git archive -o <scratch>/kNN.tar v1.1.0`
2. In WSL, make a new folder (`~/kraken-110`) and unpack the tarball there:
   `tar xf /mnt/c/...kNN.tar` or `/mnt/f/...`.
3. Move the previous build folder's `node_modules` across.
4. Run `npm install`, then `npm run linux`.
5. The output is in `~/kraken-110/release/`:
   - `Maelstrom-VTT-1.1.0-x86_64.AppImage`
   - `maelstrom-vtt_1.1.0_amd64.deb`
   - `latest-linux.yml`

Pitfalls:

- **Never unpack over an old folder.** Deleted source files linger and break the type check
  (this happened with alpha.91).
- From Git Bash, set `MSYS_NO_PATHCONV=1` or `/mnt/...` paths get rewritten.
- Keep the quoting simple. A quoting slip once skipped the unpack and silently built the
  old version.
- **Check that the file names and `latest-linux.yml` say the new version** before uploading.

Copy the three Linux files out of WSL, for example into the Windows `release\` folder through
`/mnt/f/...`.

### Create the release

Write the notes file first: the CHANGELOG section for this version, without its `## ...`
heading line. Then:

```bash
gh release create v1.1.0 --repo krakenunbound/maelstrom-vtt --verify-tag \
  --title "1.1.0: <short title>" --notes-file notes.md \
  release/Maelstrom-VTT-Setup.exe release/Maelstrom-VTT-Setup.exe.blockmap release/latest.yml \
  Maelstrom-VTT-1.1.0-x86_64.AppImage maelstrom-vtt_1.1.0_amd64.deb latest-linux.yml
```

- The title follows the form `1.0.1: The last of the list`. It becomes the
  Discord post's title, and the start screen and website show it.
- All **six files** must be on the release:
  - `Maelstrom-VTT-Setup.exe`
  - `Maelstrom-VTT-Setup.exe.blockmap`
  - `latest.yml`
  - the `.AppImage`
  - the `.deb`
  - `latest-linux.yml`

  Without the yml files, installed copies never see the update.
- If the upload fails partway, add the missing files with
  `gh release upload v1.1.0 <files> --clobber`. Fix the notes with
  `gh release edit v1.1.0 --notes-file notes.md`.
- **GitHub sometimes answers 500/502/503 and still succeeds.** Check before retrying:
  `gh release view v1.1.0 --json assets,isDraft`.
- Check that the uploaded `latest.yml` matches the local one (version, file name, sha512).
- The **`art-packs` release** holds the four optional art packs. Re-upload them only when the
  art changes: run `npm run art-packs`, then
  `gh release upload art-packs <files> --clobber`. Keep `art-packs` **older** than the
  version releases, so the newest release is always a real version.

### After publishing

- **Installed copies** check GitHub once at launch (`electron/updater.cjs`, prereleases
  allowed). Only the start screen offers the update (Download, then Restart and install),
  never during a game. Don't install the new build on the GM's PC unless asked. The GM
  updates through the start screen to test the updater.
- **The start screen's "What's new"** (`src/setup/ReleaseNotes.tsx`) reads the newest 8
  releases from the GitHub API. It shows the new notes with no further step.

## 3. How Discord sees the release and posts it

There is no Discord bot. A **GitHub Actions workflow** posts each release through a Discord
**channel webhook**.

- Workflow: [.github/workflows/discord-release.yml](.github/workflows/discord-release.yml),
  named "Discord release notes".
- When it runs:
  - `release: types: [published]`: when a release is **published**, including prereleases.
    `gh release create` without `--draft` publishes at once, so the post goes out within
    seconds (about 8 s).
  - A release made with `--draft` posts only when it is published, for example with
    `gh release edit <tag> --draft=false`.
  - Editing notes or uploading files to an already published release does **not** post again.
  - `workflow_dispatch`: run it by hand to post the **newest** release again:
    `gh workflow run discord-release.yml --repo krakenunbound/maelstrom-vtt`, or use the
    Actions tab's "Run workflow" button.
- Where it posts: the webhook URL is in the repository secret **`DISCORD_RELEASE_WEBHOOK`**
  (set 2026-11-17). It belongs to the webhook "Maelstrom Releases" on the Maelstrom VTT
  server's **#release-notes** channel.
  - Only the GM sets or changes the secret: Settings > Secrets and variables > Actions on
    GitHub, or `gh secret set DISCORD_RELEASE_WEBHOOK`.
  - Never print it or commit it.
  - If the secret is missing, the workflow posts nothing and still passes.
  - If the secret is not a `https://discord.com/api/webhooks/...` address, the workflow fails.
  - The workflow strips stray spaces and quotes from the pasted value.
- What it posts:
  1. It reads the release from the GitHub API (`gh api repos/<repo>/releases/tags/<tag>`).
  2. It sends one embed:
     - poster name "Maelstrom VTT", with `build/icon.png` from `main` as the avatar;
     - title "Maelstrom VTT " followed by the release title;
     - a link to the release page;
     - the notes as the description, **cut at 3800 characters** with "…" (Discord's embed
       limit is 4096);
     - colour 3381196.
- **Every published release posts, the `art-packs` release included.** The Art packs release
  posted on 2026-11-25. Creating another non-version release (a test, a pack) posts to the
  players' channel too. Make such a release as a `--draft` if it shouldn't be announced.
- To check it worked:
  `gh run list --workflow discord-release.yml --repo krakenunbound/maelstrom-vtt --limit 3`
  should show `completed success` for the new tag. Then look at #release-notes.
- Discord server facts:
  - Permanent invite https://discord.gg/8jj4v8UdXr. The start screen, the wiki header, the
    README and the website link it; update all of them if it changes.
  - Info channels are read-only for @everyone.
  - Roles: Dev (the GM), Moderator, Tester, GM, Player.

## 4. The website (maelstromvtt.com on Cloudflare)

- Source: [website/](website/) in this repository.
  - `website/public/` holds the static site: index.html, site.js, style.css, img/ and find/.
  - `website/src/worker.js` runs the "Find a game" list and its `/api/*`.
  - `website/schema.sql` defines the D1 database **maelstrom-lobby** (binding `LOBBY`).
  - `website/wrangler.jsonc` holds the config:
    - worker **maelstromvtt-web**;
    - custom domains `maelstromvtt.com` and `www.maelstromvtt.com`;
    - a daily cron (`17 4 * * *`) that deletes listings not seen for 60 days.
- The domain is registered on the GM's Cloudflare account and served by that Cloudflare
  Worker. The Cloudflare connectors on claude.ai are not enabled in Code sessions: deploy with
  wrangler.
- **A release normally needs no website deploy.** `site.js` asks the GitHub API at page load
  for the highest `v...` tag. It uses that release's assets only if it has a `Setup.exe` and
  is not a draft; otherwise it falls back to the newest usable release. It points the
  download buttons at those files and writes "Latest: <release title>".
  - The `art-packs` release is never chosen.
  - Without the API (offline, rate limit), the buttons stay on the GitHub releases page.
  - So once the release has its files, the site shows it.
- Deploy only when something under `website/` changes (text, pictures, the worker,
  wrangler.jsonc):
  ```bash
  cd "/f/Kraken VTT Web/website"
  /f/Website2/node_modules/.bin/wrangler deploy
  ```
  - wrangler is installed in `F:\Website2`. `npx wrangler deploy` also works but downloads it.
  - It is signed in to the GM's Cloudflare account through OAuth (redone 2026-11-17). If
    wrangler asks to log in, run `wrangler login`; **the GM clicks Allow** in the browser.
  - Success prints the worker's URLs and a deployment id.
  - A change to `schema.sql` must also reach the database:
    `wrangler d1 execute maelstrom-lobby --remote --file=schema.sql`. Make changes additive;
    the table holds live listings.
- After a deploy, refresh the GM's local copy at **`F:\website3`**. It is a copy, not a link:
  ```bash
  cp -r "/f/Kraken VTT Web/website/public/"* /f/website3/public/
  cp "/f/Kraken VTT Web/website/src/worker.js" /f/website3/src/
  ```
- Check https://maelstromvtt.com:
  - the hero reads "Latest: 1.1.0: ...";
  - the Windows and Linux buttons point at the new files.
  - A hard refresh may be needed because of Cloudflare's cache.

## 5. Release checklist (in order)

1. `git pull --ff-only`. The tests pass.
2. The version is set in package.json and package-lock.json.
3. CHANGELOG `## Next` has become the release section, and an empty `## Next` sits above it.
4. docs/wiki/release-notes.md is updated.
5. Commit, then `git push origin main`.
6. `git tag v1.1.0`, then `git push origin v1.1.0`.
7. Run `npm run exe`. Check that release/ has the exe, the blockmap and latest.yml.
8. Run the WSL Debian build in a new folder. Check the version in the AppImage and .deb names
   and in latest-linux.yml.
9. Write notes.md and run `gh release create ... ` with the six files (no `--prerelease`).
10. Check the release's assets, that it is not a draft, and that latest.yml matches.
11. Check that the Discord workflow run succeeded and the post is in #release-notes.
12. Check that maelstromvtt.com shows the new version. Deploy with wrangler only if
    `website/` changed, then refresh `F:\website3`.
13. Tell the GM. They update through the start screen; don't install it for them.

## Files that are never committed

- Never commit: `.claude/`, `Maelstrom VTT Setup.exe`, `branding/`, `sheet-*.png`,
  `scripts/_*.tmp.mjs`, `__pycache__/`, `.kpack` files or any of the GM's packs.
- Another session may leave uncommitted work in this folder. Check `git status` and
  `git diff --stat` before every commit, stage files by name, and leave other sessions'
  files out unless their owner says otherwise.
