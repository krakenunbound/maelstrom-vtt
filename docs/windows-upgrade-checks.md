# MVTT Priority 6 | Windows upgrades and campaign compatibility

**December 12, 2026 · In progress · Local checkpoint `bb110364`**

The tested saves and backups survived the change from the installed 1.3.8 campaign code to the current code. The Windows install, upgrade and rollback still need a disposable Windows system. No setup program ran on the development PC.

## What passed

| Area | Result | Scope |
|---|---|---|
| Previous release | The 489,112,901-byte setup matched the size and SHA-512 in its release manifest. Its application archive matched the installed 1.3.8 archive byte for byte. | Both the installed app and the checkout report 1.3.8. Their campaign code differs. A real update feed needs a higher candidate version. |
| Existing campaigns | 10 of 10 passed across eight rulesets and 24,567 records. | Nine sets of current save files and the latest backup of one campaign with a hosting lock. The active session was left alone. |
| Save and recovery | All 10 copies reopened after saving, restored a manual backup after a chat edit and survived ZIP export and import. All 47 historical backups opened and survived a separate save and reopen. | Compared state and records, excluding internal save generation and record file metadata. Hashes of all 122 original files read and the campaign index were unchanged. |
| Supporting files | Three synthetic campaigns written by the previous code retained maps, pictures, adventure files and game state through save, import and recovery. | Rollback used untouched pre-upgrade copies. The existing campaign test covered saved state and records. External assets for every real campaign still need a visual check. |
| Packaged application | The production build and compressed Windows payload passed integrity checks. Six checks passed under Node using the extracted application code. | Updater and folder policy, campaign files, saving, campaign assets, damage scales and pack play. No desktop UI was involved. |
| Bundled content | The old and new archives had the same 46 KPACK paths. The shelf loaded all 45 game packs and resolved all 4,227 indexed pages in the 37 books. | The other pack is a dice example. Page lookup tests loading, without judging the text or illustrations. |
| Updater | A deliberately damaged response failed checksum verification. A manual retry accepted the full setup. Hosting blocked both download and installation requests. | The packaged updater ran with a simulated 1.3.7 version and a local feed serving 1.3.8. The test stopped before installation. |
| Project suite | 81 of 81 non-desktop checks passed with the installed C&C Player's Handbook available to the spell test. | A separate run with an empty book folder excluded that required fixture and passed 80 of 81. |

The campaign sample covered AD&D 2E, Apeira Astra, Castles & Crusades, D&D 3.5E, D&D 5E, PFRPG, Traveller and Worldbuilding.

## Folder protection

The previous Settings code accepted the application directory as a content location. Setup replaces that tree during an update. The old installer customization also tried to delete an older installation recursively after calling its uninstaller, even if that call failed.

- Settings now rejects the program directory and its descendants before writing the preference. The test includes a simulated junction and a similarly named sibling.
- Setup checks the previous and selected content paths. It uses the saved preference first, then Documents under Maelstrom VTT, then the older Kraken VTT folder when that is the only one present.
- Registered updates use the standard electron-builder upgrade path. Removing an unregistered legacy installation is opt-in. The custom step runs before installing new files and stops on a failed uninstaller. The extra recursive deletion was removed.
- The installer checks are based on source inspection against the project's electron-builder templates. Native behavior remains unverified. Do not assume that a changed preference moved existing assets.

## Remaining Windows acceptance checks

Use disposable Windows snapshots, a separate copy of the last released setup and a candidate built from the reviewed source. Keep Electron 45.2.1 and the normal sandbox. Record the build versions, hashes and observed results. Keep a separate copy of the old profile and content folder.

| Trial | Acceptance criteria |
|---|---|
| 1. Build and clean install | Compile the NSIS installer and uninstaller. Install on a clean machine. Confirm one desktop shortcut, one Start Menu entry, one uninstall entry, correct installation path, launch, bundled packs and a successful restart. Repeat with custom paths including spaces and non-ASCII text. |
| 2. Upgrade a populated installation | Install the previous release. Create a disposable campaign, add a map, token and custom pack, save and close. Snapshot the profile and external content. Upgrade through setup and repeat from the snapshot through the updater with a higher version. Check settings, selected folder, pack visibility, shortcuts, registration and existing campaign files. |
| 3. Exercise path protection | Test the program directory, a subfolder, mixed case, trailing separators, a sibling, a junction and an older Documents folder with no saved preference. Include a previously unsafe folder even when setup selects a new one. Check that unsafe operations stop before file removal. Verify a marker file survives. |
| 4. Exercise legacy cleanup | Verify the unchecked option leaves a separate legacy installation alone. In a separate snapshot test successful cleanup and a failing legacy uninstaller. A failure must stop the upgrade and leave the previous data intact. |
| 5. Play and save | Reopen the upgraded campaign. Join from a browser, verify GM and player visibility, change a map, roll, apply cross-scale damage and save. Reopen and compare both seats. Check startup, memory and responsiveness on the installed build. |
| 6. Recover and roll back | Restore the previous backup on a copy and check records and assets. Uninstall with the default keep-data choice and confirm the profile and content survive. Restore the pre-upgrade snapshot, launch the previous release and reopen the untouched save. Avoid opening a newly journaled save with older code. |

This runner could build the Windows application and compressed payload. It could not start the NSIS compiler or launch the packaged UI through Playwright. Those results leave the native tests open. They do not change the independently verified startup result on the development PC.

## Repeatable checks

Run `node scripts/check-upgrade.mjs` for folder and updater policy using a disposable profile and simulated updater events. Run `npm run check:project` for the non-desktop suite. The installed C&C Player's Handbook supplies the spell test fixture. With an isolated Windows desktop available, point `KRAKEN_APP` at the candidate executable and run `node scripts/verify-clean-install.mjs` for the fresh-profile UI check. The installer and upgrade trials above are separate.
