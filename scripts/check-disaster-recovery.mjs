// Priority 7 Data Reliability, Disaster Recovery & Campaign Health Check Gate:
// 1. Backup SHA-256 manifest verification + refusal to restore a corrupted backup (live files untouched).
// 2. Catastrophic primary + .bak damage -> automatic recoverFromBackup() skips corrupted backups,
//    quarantines damaged files in damaged-<ts>/, restores newest verified backup, returns plain-English explanation.
// 3. Disk-full (ENOSPC) simulation cleans up .tmp files and preserves previous valid save.
// 4. accounts.json & prefs.json .bak automatic disaster recovery on primary corruption.
// 5. Pre-upgrade backup automatically created on ruleset migration and protected from retention pruning.
// 6. Campaign Health Check detects temp artifacts, corrupted backups, orphaned references (tokens, combat,
//    Stage cast/backdrop, quick slots), and missing assets; repairCampaignHealth() takes a before-repair
//    backup and repairs safely with verified rollback.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const campaigns = require("../electron/campaigns.cjs");
const { inspectCampaignHealth, repairCampaignHealth } = require("../electron/campaignHealth.cjs");
const { createAccountStore } = require("../electron/accounts.cjs");
const { createPrefsStore } = require("../electron/prefs.cjs");

const root = fs.mkdtempSync(path.join(tmpdir(), "mvtt-dr-"));
const file = path.join(root, "campaigns.json");

try {
  // 1. Verified backup manifest + corrupted backup refusal
  const camp = campaigns.create(file, { name: "Aihrde Saga", ruleset: "Castles & Crusades" });
  const campDir = campaigns.folder(file, camp.id);
  const hero = { id: "pc-1", type: "character", name: "Sir Aldric", data: { level: 5, hp: { total: 42, wounds: 0 } } };
  campaigns.writeState(file, camp.id, { chat: [], records: [hero], map: { tokens: {} } });

  const b1 = campaigns.backup(file, { id: camp.id, reason: "manual", label: "Good rev 1" });
  assert.ok(b1 && b1.integrity === "ok" && b1.verified === true, "new backup must pass SHA-256 verification");
  assert.ok(fs.existsSync(path.join(campDir, "backups", b1.id, "manifest.json")), "backup must write manifest.json");

  // Save rev 2 and make backup b2, then corrupt 1 byte of b2's records.json
  const heroRev2 = { ...hero, data: { level: 6, hp: { total: 50, wounds: 0 } } };
  campaigns.writeState(file, camp.id, { chat: [], records: [heroRev2], map: { tokens: {} } });
  const b2 = campaigns.backup(file, { id: camp.id, reason: "hourly" });
  assert.equal(b2.integrity, "ok");

  const b2RecordsPath = path.join(campDir, "backups", b2.id, "records.json");
  const rawB2 = fs.readFileSync(b2RecordsPath);
  rawB2[rawB2.length - 2] ^= 0x01; // flip 1 bit to simulate silent bit-rot
  fs.writeFileSync(b2RecordsPath, rawB2);

  const checkB2 = campaigns.verifyBackup(file, camp.id, b2.id);
  assert.equal(checkB2.ok, false, "bit-rotted backup must fail verifyBackup");
  assert.equal(checkB2.integrity, "corrupted");
  assert.ok(checkB2.issues.some((m) => m.includes("checksum") || m.includes("corrupted") || m.includes("hash")));

  // Attempting to restore corrupted b2 MUST refuse and leave rev 2 live files untouched
  assert.throws(() => campaigns.restore(file, { id: camp.id, backup: b2.id }), /integrity verification/);
  assert.equal(campaigns.readState(file, camp.id).records[0].data.level, 6, "refused restore must leave live save untouched");

  // 2. Catastrophic primary + .bak damage -> Health Check flags critical + recoverFromBackup skips corrupted b2 & recovers b1
  fs.writeFileSync(path.join(campDir, "state.json"), "{truncated-power-cut");
  fs.writeFileSync(path.join(campDir, "state.json.bak"), "{also-corrupted");

  const critHealth = inspectCampaignHealth({ file, id: camp.id });
  assert.equal(critHealth.status, "critical");
  assert.ok(critHealth.checks.some((c) => c.id === "save-damaged" && c.severity === "critical"));
  assert.ok(critHealth.checks.some((c) => c.id === "backups-corrupted" && c.severity === "warning"));
  assert.ok(critHealth.repairable.includes("recover-backup"));
  assert.ok(critHealth.repairable.includes("prune-corrupted-backups"));

  const rec = campaigns.recoverFromBackup(file, camp.id, { cause: "power cut" });
  assert.equal(rec.ok, true, "recoverFromBackup should recover from newest verified backup b1");
  assert.equal(rec.backup.id, b1.id, "recoverFromBackup must skip corrupted b2 and choose verified b1");
  assert.equal(rec.skippedCorrupted, 1);
  assert.ok(rec.quarantined.startsWith("damaged-"), "damaged files must be quarantined");
  assert.ok(fs.existsSync(path.join(campDir, rec.quarantined, "state.json")), "quarantined copy of damaged state.json must exist");
  assert.ok(rec.explanation.includes("Good rev 1") && rec.explanation.includes("Skipped 1 corrupted"), `explanation must be clear: ${rec.explanation}`);
  assert.equal(campaigns.readState(file, camp.id).records[0].data.level, 5, "recovered state should match Good rev 1");

  // 3. Disk-full (ENOSPC) simulation: cleans .tmp and keeps valid save intact
  const origWrite = fs.writeFileSync;
  let enospcCaught = null;
  try {
    fs.writeFileSync = (target, data, ...rest) => {
      if (typeof target === "number") {
        throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
      }
      return origWrite(target, data, ...rest);
    };
    try {
      campaigns.writeState(file, camp.id, { chat: [], records: [heroRev2], map: { tokens: {} } });
    } catch (err) {
      enospcCaught = err;
    }
  } finally {
    fs.writeFileSync = origWrite;
  }
  assert.ok(enospcCaught && enospcCaught.code === "ENOSPC", "ENOSPC error must propagate with code ENOSPC");
  assert.ok(enospcCaught.message.includes("Disk is full"), `ENOSPC message must be clear: ${enospcCaught.message}`);
  const leftoverTmps = fs.readdirSync(campDir).filter((n) => n.endsWith(".tmp"));
  assert.equal(leftoverTmps.length, 0, `ENOSPC must clean up .tmp files (found: ${leftoverTmps.join(",")})`);
  assert.equal(campaigns.readState(file, camp.id).records[0].data.level, 5, "previous valid save must survive ENOSPC");

  // 4. accounts.json preserves damaged primary by default + supports explicit .bak recovery; prefs.json auto-recovers from .bak
  const acctFile = path.join(root, "accounts.json");
  const acctStore1 = createAccountStore(acctFile);
  acctStore1.create("Valeros", "shield123");
  acctStore1.create("Merisiel", "dagger456"); // second save writes valid .bak containing Valeros
  acctStore1.setPassword("Merisiel", "newdagger789"); // third save writes valid .bak containing both!
  fs.writeFileSync(acctFile, "{truncated-accounts");
  const acctDefault = createAccountStore(acctFile);
  assert.equal(acctDefault.damaged(), true, "accounts store refuses silent overwrite by default when primary is damaged");
  const acctRecovered = createAccountStore(acctFile, { recoverFromBackup: true });
  assert.equal(acctRecovered.damaged(), false, "explicit recoverFromBackup restores accounts from .bak");
  assert.equal(acctRecovered.has("Valeros"), true);
  assert.equal(acctRecovered.has("Merisiel"), true);

  const prefsFile = path.join(root, "prefs.json");
  const prefs1 = createPrefsStore(prefsFile, () => null);
  prefs1.set("@gm", { color: "#d2a15a", sound: false });
  prefs1.set("Valeros", { color: "#44aa88" }); // writes valid .bak
  prefs1.set("@gm", { color: "#e0b464" }); // .bak now has both @gm and Valeros
  fs.writeFileSync(prefsFile, "{corrupted-prefs");
  const prefs2 = createPrefsStore(prefsFile, () => null);
  assert.equal(prefs2.get("Valeros").color, "#44aa88", "prefs store should auto-recover from .bak");

  // 5. Pre-upgrade backup on ruleset migration (and protected from automatic retention pruning)
  campaigns.setRuleset(file, { id: camp.id, ruleset: "D&D 5E" });
  const afterMigrate = campaigns.backups(file, { id: camp.id });
  const preUpgrade = afterMigrate.find((b) => b.reason === "pre-upgrade");
  assert.ok(preUpgrade && preUpgrade.integrity === "ok", "ruleset migration must create verified pre-upgrade backup");
  for (let i = 0; i < 4; i++) campaigns.backup(file, { id: camp.id, reason: "hourly", retention: 2 });
  assert.ok(
    campaigns.backups(file, { id: camp.id }).some((b) => b.id === preUpgrade.id),
    "automatic retention pruning must never delete pre-upgrade backups",
  );

  // 6. Campaign Health Check: temp artifacts, orphaned references, missing assets, and transactional repair + rollback
  const ownMapsDir = path.join(root, "own-maps");
  const ownAssetsDir = path.join(root, "own-assets");
  fs.mkdirSync(ownMapsDir, { recursive: true });
  fs.mkdirSync(ownAssetsDir, { recursive: true });

  const dirtyState = {
    chat: [],
    records: [
      { id: "pc-1", type: "character", name: "Sir Aldric", data: { portrait: "@campaign/portraits/missing-face.png" } },
    ],
    map: {
      tokens: {
        scene1: [
          { id: "tok-1", name: "Sir Aldric", recordId: "pc-1", x: 100, y: 100 },
          { id: "tok-orphan", name: "Deleted Goblin", recordId: "deleted-npc", x: 200, y: 200 },
        ],
      },
    },
    combat: {
      entries: [
        { id: "ct-1", name: "Ghost", recordId: "deleted-pc", tokenId: "tok-missing" },
      ],
    },
    theater: {
      acts: [
        {
          id: "act-1",
          name: "Lost Tavern",
          backdropKind: "picture",
          backdropId: "@own|missing-tavern.png",
          spotlight: [{ id: "c1", name: "Innkeeper", recordId: "deleted-innkeeper", visible: true }],
        },
        {
          id: "act-2",
          name: "Broken Image Act",
          backdropKind: "image",
          backdropId: "deleted-img-rec",
          spotlight: [],
        },
      ],
    },
    quickSlots: {
      "@gm": [{ kind: "sheet", id: "deleted-sheet", label: "Old Sheet" }, null],
    },
    books: {
      active: ["missing-book-id"],
      shared: [],
      images: [{ book: "@own", file: "missing-handout.png" }],
    },
  };
  campaigns.writeState(file, camp.id, dirtyState);
  fs.writeFileSync(path.join(campDir, "state.json.tmp"), "partial-crash-write");
  // Also inject a corrupted backup right before the Health Check so repair tests pruning it.
  const badBackup = campaigns.backup(file, { id: camp.id, reason: "manual", label: "Corrupted Copy" });
  fs.writeFileSync(path.join(campDir, "backups", badBackup.id, "state.json"), "{broken-json");

  const fakeBooks = { info: () => null };
  const report = inspectCampaignHealth({
    file,
    id: camp.id,
    books: fakeBooks,
    ownMapsFolder: ownMapsDir,
    ownAssetsFolder: ownAssetsDir,
  });
  assert.equal(report.status, "warnings");
  assert.ok(report.checks.some((c) => c.id === "save-temp-artifacts"));
  assert.ok(report.checks.some((c) => c.id === "backups-corrupted"));
  assert.ok(report.checks.some((c) => c.id === "orphaned-references"));
  assert.ok(report.checks.some((c) => c.id === "missing-assets"));
  assert.equal(report.orphans.tokens.length, 1);
  assert.equal(report.orphans.combat.length, 1);
  assert.equal(report.orphans.stageCast.length, 1);
  assert.equal(report.orphans.stageBackdrops.length, 1);
  assert.equal(report.orphans.quickSlots.length, 1);
  assert.equal(report.missingAssets.maps.length, 2);
  assert.equal(report.missingAssets.campaignArt.length, 1);
  assert.equal(report.missingAssets.books.length, 1);

  // Run safe transactional repair
  const repaired = repairCampaignHealth({
    file,
    id: camp.id,
    books: fakeBooks,
    ownMapsFolder: ownMapsDir,
    ownAssetsFolder: ownAssetsDir,
  });
  assert.ok(repaired.backupId, "repair must create a before-repair backup first");
  assert.ok(repaired.repaired.length >= 3, `expected temp + corrupted-backups + orphans repaired: ${JSON.stringify(repaired.repaired)}`);
  assert.ok(!fs.existsSync(path.join(campDir, "state.json.tmp")), "repair must remove leftover .tmp file");
  assert.equal(repaired.health.backups.corrupted, 0, "repair must prune corrupted backups");
  assert.ok(repaired.health.checks.some((c) => c.id === "references-ok"), "all orphaned references should be cleared");

  // Verify the token itself was preserved (only dangling recordId cleared), and before-repair rollback works!
  const cleanedState = campaigns.readState(file, camp.id);
  const keptTok = cleanedState.map.tokens.scene1.find((t) => t.id === "tok-orphan");
  assert.ok(keptTok && keptTok.recordId === null, "token preserved with dangling recordId cleared");
  assert.equal(cleanedState.quickSlots["@gm"][0], null, "dangling quickSlot cleared");

  campaigns.restore(file, { id: camp.id, backup: repaired.backupId });
  const rolledBack = campaigns.readState(file, camp.id);
  assert.equal(rolledBack.map.tokens.scene1.find((t) => t.id === "tok-orphan").recordId, "deleted-npc", "before-repair backup must roll back cleanly");

  console.log("disaster-recovery: PASS (backup checksums, corrupt-backup refusal, auto-recovery + quarantine, ENOSPC cleanup, accounts/prefs .bak, pre-upgrade snapshot, Health Check + transactional repair/rollback)");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
