// Dedicated Pre-Session Campaign Health Check & Safe Transactional Repair engine.
// Scans a campaign for save/journal corruption, backup integrity failures, orphaned references
// (tokens, combat tracker, Theater Stage acts, quick slots), and missing assets/books/audio.
// Safe repairs always take a verified "before-repair" backup first (or quarantine damaged files).
const fs = require("fs");
const path = require("path");
const campaigns = require("./campaigns.cjs");
const { isCampaignArt } = require("./campaignAssets.cjs");

function check(id, category, severity, title, detail, fix = "") {
  return { id, category, severity, title, detail, ...(fix ? { fix } : {}) };
}

function referencedStagedFiles(dir) {
  const keep = new Set();
  for (const name of ["state.json", "state.json.bak"]) {
    try {
      const raw = fs.readFileSync(path.join(dir, name), "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed._recordsFile === "string" && parsed._recordsFile) {
        keep.add(path.basename(parsed._recordsFile));
      }
    } catch {
      /* missing or unreadable state file */
    }
  }
  return keep;
}

function listTempArtifacts(dir) {
  if (!fs.existsSync(dir)) return [];
  const referenced = referencedStagedFiles(dir);
  const found = [];
  for (const name of fs.readdirSync(dir)) {
    if (referenced.has(name)) continue;
    if (name.endsWith(".tmp") || /^records\.g\d+\.json(\.tmp)?$/.test(name)) found.push(name);
  }
  return found;
}

function inspectCampaignHealth({ file, id, books = null, art = null, sounds = null, ownMapsFolder = "", ownAssetsFolder = "", liveState = null } = {}) {
  const list = campaigns.read(file);
  const campaign = list.find((item) => item.id === String(id ?? ""));
  if (!campaign) throw new Error("That campaign is missing.");

  const dir = campaigns.folder(file, campaign.id);
  const checks = [];
  const repairable = new Set();

  // 1. Backups integrity scan (always runs even if primary save is damaged)
  const backupList = campaigns.backups(file, { id: campaign.id });
  const verifiedBackups = backupList.filter((b) => b.integrity === "ok" && b.verified);
  const legacyBackups = backupList.filter((b) => b.integrity === "ok" && !b.verified);
  const usableBackups = [...verifiedBackups, ...legacyBackups];
  const corruptedBackups = backupList.filter((b) => b.integrity !== "ok");
  const isManualProtected = (b) => Boolean(b.salvageable && (b.reason === "manual" || b.reason === "pre-upgrade" || b.label));
  const quarantineableBackups = corruptedBackups.filter((b) => !isManualProtected(b));
  const salvageableManualBackups = corruptedBackups.filter((b) => isManualProtected(b));

  // 2. Primary save & journal integrity — ALWAYS verify on-disk checkpoint & journal even when liveState is provided!
  let state = liveState;
  let diskState = null;
  let primaryError = "";
  const hasSavedFiles = fs.existsSync(dir) && ["state.json", "records.json", "state.json.bak"].some((n) => fs.existsSync(path.join(dir, n)));
  if (hasSavedFiles) {
    try {
      diskState = campaigns.readState(file, campaign.id);
      if (!state) state = diskState;
    } catch (error) {
      primaryError = error instanceof Error ? error.message : String(error);
    }
  }

  if (primaryError) {
    const canRecover = usableBackups.length > 0;
    const liveNote = liveState ? " Live session state is still in memory — save a fresh checkpoint or review backups." : "";
    checks.push(
      check(
        "save-damaged",
        "save",
        "critical",
        "Primary campaign save is damaged",
        (canRecover
          ? `${primaryError} ${verifiedBackups.length} verified backup(s)${legacyBackups.length ? ` and ${legacyBackups.length} legacy backup(s)` : ""} are available for recovery.`
          : `${primaryError} No verified backup is available in this campaign folder.`) + liveNote,
        canRecover ? "recover-backup" : "",
      ),
    );
    if (canRecover) repairable.add("recover-backup");
  } else if (!hasSavedFiles && !state) {
    checks.push(check("save-new", "save", "ok", "Fresh campaign (not yet hosted)", "No save files have been written yet. Host the campaign once to create its initial save and backup."));
  } else {
    checks.push(check("save-ok", "save", "ok", "Primary save & journal intact", `On-disk save, journal, and ${(state?.records ?? []).length} record(s) passed JSON and generation integrity checks.`));
  }

  // Leftover crash/interrupted-save staging artifacts
  const temps = listTempArtifacts(dir);
  if (temps.length > 0) {
    checks.push(
      check(
        "save-temp-artifacts",
        "save",
        "warning",
        `${temps.length} leftover temporary save file(s)`,
        `Interrupted write artifacts found in campaign folder: ${temps.slice(0, 6).join(", ")}.`,
        "clean-temp",
      ),
    );
    repairable.add("clean-temp");
  }

  // Pending crash-recovery copy in <userData>/recovery/<id>.json
  const recFile = path.join(path.dirname(file), "recovery", `${campaign.id}.json`);
  if (fs.existsSync(recFile)) {
    checks.push(
      check(
        "save-pending-recovery",
        "save",
        "warning",
        "Unsaved crash-recovery copy waiting",
        "A previous session could not save cleanly and wrote a recovery copy. Review and restore it from My Campaigns before starting a new session.",
      ),
    );
  }

  // Backup health findings
  if (corruptedBackups.length > 0) {
    const manualNote = salvageableManualBackups.length
      ? ` (${salvageableManualBackups.length} labeled/manual snapshot(s) still contain readable JSON and will be preserved by default repair.)`
      : "";
    checks.push(
      check(
        "backups-corrupted",
        "backups",
        "warning",
        `${corruptedBackups.length} corrupted backup(s) detected`,
        corruptedBackups
          .slice(0, 4)
          .map((b) => `${b.label || b.id}: ${(b.issues || ["failed verification"]).join(", ")}`)
          .join(" | ") + manualNote,
        quarantineableBackups.length > 0 ? "prune-corrupted-backups" : "",
      ),
    );
    if (quarantineableBackups.length > 0) repairable.add("prune-corrupted-backups");
  }
  if (hasSavedFiles && verifiedBackups.length === 0) {
    checks.push(
      check(
        "backups-none",
        "backups",
        primaryError && legacyBackups.length === 0 ? "critical" : "warning",
        legacyBackups.length > 0 ? `${legacyBackups.length} legacy backup(s) (not checksum-verified)` : "No verified backups available",
        legacyBackups.length > 0
          ? "Older backups without SHA-256 manifests are readable, but creating a fresh verified backup before game night is recommended."
          : "Create a verified backup before game night so you can roll back cleanly if anything goes wrong.",
        primaryError ? "" : "create-backup",
      ),
    );
    if (!primaryError) repairable.add("create-backup");
  } else if (verifiedBackups.length > 0) {
    checks.push(
      check(
        "backups-ok",
        "backups",
        "ok",
        `${verifiedBackups.length} verified backup(s) ready`,
        `Newest verified backup: ${verifiedBackups[0].label || new Date(verifiedBackups[0].at).toLocaleString()}.${legacyBackups.length ? ` (${legacyBackups.length} older unverified legacy backup(s) also present.)` : ""}`,
      ),
    );
  }

  // 3 & 4. Reference & Asset integrity (when state is readable)
  const orphans = { tokens: [], combat: [], stageCast: [], stageBackdrops: [], quickSlots: [] };
  const missingAssets = { maps: [], campaignArt: [], books: [], sounds: [] };

  if (state && typeof state === "object") {
    const records = Array.isArray(state.records) ? state.records : [];
    const recordIds = new Set(records.map((r) => r?.id).filter(Boolean));

    // Map tokens referencing missing records
    const tokensByScene = state.map && typeof state.map === "object" && state.map.tokens && typeof state.map.tokens === "object" ? state.map.tokens : {};
    const allTokenIds = new Set();
    for (const [sceneId, listOfTokens] of Object.entries(tokensByScene)) {
      if (!Array.isArray(listOfTokens)) continue;
      for (const token of listOfTokens) {
        if (!token || typeof token !== "object") continue;
        if (token.id) allTokenIds.add(token.id);
        if (token.recordId && !recordIds.has(token.recordId)) {
          orphans.tokens.push({ sceneId, tokenId: token.id, name: token.name || token.id, recordId: token.recordId });
        }
        if (typeof token.artId === "string" && isCampaignArt(token.artId)) {
          const existsArt = art ? art.has(token.artId) : checkCampaignArtOnDisk(ownAssetsFolder, token.artId);
          if (existsArt === false) missingAssets.campaignArt.push(`Token "${token.name || token.id}": ${token.artId}`);
        }
      }
    }

    // Record custom campaign art check
    for (const rec of records) {
      const data = rec?.data;
      if (!data || typeof data !== "object") continue;
      for (const field of ["portrait", "token", "picture"]) {
        const val = data[field];
        if (typeof val === "string" && isCampaignArt(val)) {
          const existsArt = art ? art.has(val) : checkCampaignArtOnDisk(ownAssetsFolder, val);
          if (existsArt === false) missingAssets.campaignArt.push(`${rec.name || rec.id} (${field}): ${val}`);
        }
      }
    }

    // Combat tracker entries referencing missing records or missing tokens
    const combatEntries = Array.isArray(state.combat?.entries) ? state.combat.entries : [];
    for (const entry of combatEntries) {
      if (!entry || typeof entry !== "object") continue;
      if (entry.recordId && !recordIds.has(entry.recordId)) {
        orphans.combat.push({ id: entry.id, name: entry.name || entry.id, missing: `record ${entry.recordId}` });
      } else if (entry.tokenId && allTokenIds.size > 0 && !allTokenIds.has(entry.tokenId)) {
        orphans.combat.push({ id: entry.id, name: entry.name || entry.id, missing: `token ${entry.tokenId}` });
      }
    }

    // Theater Stage Acts referencing missing records, own-maps, or sounds
    const acts = Array.isArray(state.theater?.acts) ? state.theater.acts : [];
    for (const act of acts) {
      if (!act || typeof act !== "object") continue;
      if (act.backdropKind === "image" && act.backdropId && !recordIds.has(act.backdropId)) {
        orphans.stageBackdrops.push({ actId: act.id, actName: act.name, backdropId: act.backdropId });
      }
      if (act.backdropKind === "picture" && typeof act.backdropId === "string" && act.backdropId.startsWith("@own|")) {
        const fileName = act.backdropId.slice(5);
        if (ownMapsFolder && fileName && !fs.existsSync(path.join(ownMapsFolder, path.basename(fileName)))) {
          missingAssets.maps.push(`Stage Act "${act.name}": ${fileName}`);
        }
      }
      for (const member of Array.isArray(act.spotlight) ? act.spotlight : []) {
        if (member?.recordId && !recordIds.has(member.recordId)) {
          orphans.stageCast.push({ actId: act.id, actName: act.name, castId: member.id, name: member.name, recordId: member.recordId });
        }
      }
      if (sounds) {
        if (act.music?.id && !sounds.file(act.music.id)) {
          missingAssets.sounds.push(`Stage Act "${act.name}" music: ${act.music.id}`);
        }
        for (const amb of Array.isArray(act.ambience) ? act.ambience : []) {
          if (amb?.id && !sounds.file(amb.id)) {
            missingAssets.sounds.push(`Stage Act "${act.name}" ambience: ${amb.id}`);
          }
        }
      }
    }

    // QuickSlots referencing missing records
    const quickSlots = state.quickSlots && typeof state.quickSlots === "object" ? state.quickSlots : {};
    for (const [seatKey, slots] of Object.entries(quickSlots)) {
      if (!Array.isArray(slots)) continue;
      slots.forEach((slot, idx) => {
        if (!slot || typeof slot !== "object") return;
        const targetId = slot.record || slot.id;
        if (["sheet", "record", "note"].includes(slot.kind) && targetId && !recordIds.has(targetId)) {
          orphans.quickSlots.push({ seatKey, index: idx, label: slot.label || targetId, id: targetId });
        }
      });
    }

    // Shared @own campaign map images missing on disk
    const sharedImages = Array.isArray(state.books?.images) ? state.books.images : [];
    if (ownMapsFolder) {
      for (const img of sharedImages) {
        if (img?.book === "@own" && img.file && !fs.existsSync(path.join(ownMapsFolder, path.basename(String(img.file))))) {
          missingAssets.maps.push(`Shared image: ${img.file}`);
        }
      }
    }

    // Active books missing from installed library
    if (books) {
      const activeIds = Array.isArray(state.books?.active) ? state.books.active : [];
      for (const bookId of activeIds) {
        if (bookId && !books.info(bookId)) {
          missingAssets.books.push(String(bookId));
        }
      }
    }

    const totalOrphans =
      orphans.tokens.length + orphans.combat.length + orphans.stageCast.length + orphans.stageBackdrops.length + orphans.quickSlots.length;
    if (totalOrphans > 0) {
      const parts = [];
      if (orphans.tokens.length) parts.push(`${orphans.tokens.length} token(s)`);
      if (orphans.combat.length) parts.push(`${orphans.combat.length} combat entry(s)`);
      if (orphans.stageCast.length) parts.push(`${orphans.stageCast.length} Stage cast link(s)`);
      if (orphans.stageBackdrops.length) parts.push(`${orphans.stageBackdrops.length} Stage backdrop(s)`);
      if (orphans.quickSlots.length) parts.push(`${orphans.quickSlots.length} Quick Slot(s)`);
      checks.push(
        check(
          "orphaned-references",
          "references",
          "warning",
          `${totalOrphans} broken reference(s) found`,
          `Dangling links to deleted records/tokens in ${parts.join(", ")}. Safe repair clears only the broken link pointers without deleting characters or maps.`,
          "clean-orphans",
        ),
      );
      repairable.add("clean-orphans");
    } else {
      checks.push(check("references-ok", "references", "ok", "All campaign references intact", "Tokens, combat entries, Stage cast, and Quick Slots all point to valid records."));
    }

    const totalMissingAssets =
      missingAssets.maps.length + missingAssets.campaignArt.length + missingAssets.books.length + missingAssets.sounds.length;
    if (totalMissingAssets > 0) {
      const details = [
        ...missingAssets.maps.slice(0, 4),
        ...missingAssets.campaignArt.slice(0, 4),
        ...missingAssets.books.slice(0, 4).map((b) => `Missing book: ${b}`),
        ...missingAssets.sounds.slice(0, 4),
      ];
      checks.push(
        check(
          "missing-assets",
          "assets",
          "warning",
          `${totalMissingAssets} missing asset(s) or book(s)`,
          details.join(" · "),
        ),
      );
    } else {
      checks.push(check("assets-ok", "assets", "ok", "All referenced campaign assets found", "No missing campaign maps, custom portraits/tokens, active books, or Stage audio detected."));
    }
  }

  const hasCritical = checks.some((c) => c.severity === "critical");
  const hasWarning = checks.some((c) => c.severity === "warning");
  const status = hasCritical ? "critical" : hasWarning ? "warnings" : "healthy";
  const summary =
    status === "healthy"
      ? "Campaign is healthy and ready for game night."
      : status === "critical"
        ? "Critical save issue detected — recovery action recommended before hosting."
        : `${checks.filter((c) => c.severity === "warning").length} warning(s) found — review or run safe repair before game night.`;

  return {
    status,
    checkedAt: Date.now(),
    campaign: { id: campaign.id, name: campaign.name, ruleset: campaign.ruleset },
    summary,
    checks,
    orphans,
    missingAssets,
    backups: {
      total: backupList.length,
      verified: verifiedBackups.length,
      legacy: legacyBackups.length,
      corrupted: corruptedBackups.length,
      list: backupList,
    },
    repairable: [...repairable],
  };
}

function checkCampaignArtOnDisk(ownAssetsFolder, artId) {
  if (!ownAssetsFolder) return null;
  const rel = String(artId).replace(/^@campaign\//, "");
  if (!rel || rel.includes("..")) return null;
  return fs.existsSync(path.join(ownAssetsFolder, ...rel.split("/")));
}

// Transactional repair: always backs up live state ("before-repair") before mutating campaign files.
function repairCampaignHealth({ file, id, fixes = null, also = {}, playing = false, books = null, art = null, sounds = null, ownMapsFolder = "", ownAssetsFolder = "" } = {}) {
  const before = inspectCampaignHealth({ file, id, books, art, sounds, ownMapsFolder, ownAssetsFolder });
  const wanted = new Set(Array.isArray(fixes) && fixes.length ? fixes : before.repairable);
  const dir = campaigns.folder(file, id);
  const repaired = [];
  const skipped = [];
  let backupId = null;

  // 1. Recover from newest verified backup (when primary save is damaged)
  if (wanted.has("recover-backup")) {
    if (playing) {
      skipped.push("recover-backup (leave the table first)");
    } else {
      const res = campaigns.recoverFromBackup(file, id, { also, cause: "Health Check recovery" });
      if (!res.ok) throw new Error(res.explanation);
      repaired.push(res.explanation);
    }
  }

  // 2. Clean leftover .tmp / records.g*.json staging artifacts (never while hosted, and never referenced by state.json/.bak)
  if (wanted.has("clean-temp")) {
    if (playing) {
      skipped.push("clean-temp (leave the table first)");
    } else {
      const temps = listTempArtifacts(dir);
      for (const name of temps) {
        try { fs.rmSync(path.join(dir, name), { force: true }); } catch { /* ignore */ }
      }
      if (temps.length) repaired.push(`Removed ${temps.length} leftover temporary save file(s).`);
    }
  }

  // 3. Quarantine unrecoverable corrupted backup folders reversibly instead of permanent deletion.
  // Labeled/manual backups whose JSON is still readable are preserved untouched unless explicitly requested.
  if (wanted.has("prune-corrupted-backups")) {
    const allBad = campaigns.backups(file, { id }).filter((b) => b.integrity !== "ok");
    const isProtectedManual = (b) => Boolean(b.salvageable && (b.reason === "manual" || b.reason === "pre-upgrade" || b.label));
    const toQuarantine = allBad.filter((b) => !isProtectedManual(b));
    const keptManual = allBad.filter((b) => isProtectedManual(b));
    if (toQuarantine.length) {
      const qRoot = path.join(dir, "backups", "quarantine");
      fs.mkdirSync(qRoot, { recursive: true });
      for (const item of toQuarantine) {
        const src = path.join(dir, "backups", item.id);
        let dst = path.join(qRoot, item.id);
        if (fs.existsSync(dst)) dst = path.join(qRoot, `${item.id}-${Date.now()}`);
        fs.renameSync(src, dst);
      }
      repaired.push(`Moved ${toQuarantine.length} corrupted backup folder(s) to reversible quarantine (backups/quarantine/).`);
    }
    if (keptManual.length) {
      skipped.push(`preserved ${keptManual.length} salvageable manual backup(s)`);
    }
  }

  // 4. Clean orphaned recordId/tokenId links (requires offline campaign + creates before-repair backup first)
  if (wanted.has("clean-orphans")) {
    if (playing) {
      skipped.push("clean-orphans (leave the table first to repair references)");
    } else {
      const state = campaigns.readState(file, id);
      const pre = campaigns.backup(file, { id, reason: "before-repair", label: "Before Health Check repair", also });
      backupId = pre?.id ?? null;
      const records = Array.isArray(state.records) ? state.records : [];
      const recordIds = new Set(records.map((r) => r?.id).filter(Boolean));
      let fixedCount = 0;

      // Clean dangling recordId on tokens (keeps the token itself on the map)
      const tokensByScene = state.map && typeof state.map === "object" && state.map.tokens && typeof state.map.tokens === "object" ? state.map.tokens : {};
      const allTokenIds = new Set();
      for (const listOfTokens of Object.values(tokensByScene)) {
        if (!Array.isArray(listOfTokens)) continue;
        for (const token of listOfTokens) {
          if (!token || typeof token !== "object") continue;
          if (token.id) allTokenIds.add(token.id);
          if (token.recordId && !recordIds.has(token.recordId)) {
            token.recordId = null;
            fixedCount += 1;
          }
        }
      }
      // Clean dangling recordId / tokenId on combat entries
      if (Array.isArray(state.combat?.entries)) {
        for (const entry of state.combat.entries) {
          if (!entry || typeof entry !== "object") continue;
          if (entry.recordId && !recordIds.has(entry.recordId)) {
            entry.recordId = null;
            fixedCount += 1;
          }
          if (entry.tokenId && allTokenIds.size > 0 && !allTokenIds.has(entry.tokenId)) {
            entry.tokenId = null;
            fixedCount += 1;
          }
        }
      }
      // Clean dangling recordId on Theater Stage cast / backdrops
      if (Array.isArray(state.theater?.acts)) {
        for (const act of state.theater.acts) {
          if (!act || typeof act !== "object") continue;
          if (act.backdropKind === "image" && act.backdropId && !recordIds.has(act.backdropId)) {
            act.backdropKind = "mood";
            act.backdropId = "";
            fixedCount += 1;
          }
          for (const member of Array.isArray(act.spotlight) ? act.spotlight : []) {
            if (member?.recordId && !recordIds.has(member.recordId)) {
              member.recordId = "";
              fixedCount += 1;
            }
          }
        }
      }
      // Clear orphaned record/sheet/note quick slots
      if (state.quickSlots && typeof state.quickSlots === "object") {
        for (const slots of Object.values(state.quickSlots)) {
          if (!Array.isArray(slots)) continue;
          for (let i = 0; i < slots.length; i += 1) {
            const slot = slots[i];
            const targetId = slot?.record || slot?.id;
            if (slot && ["sheet", "record", "note"].includes(slot.kind) && targetId && !recordIds.has(targetId)) {
              slots[i] = null;
              fixedCount += 1;
            }
          }
        }
      }
      if (fixedCount > 0) {
        campaigns.writeState(file, id, state, { records: false });
        repaired.push(`Cleared ${fixedCount} broken reference pointer(s) (backup saved as ${backupId || "before-repair"}).`);
      }
    }
  }

  // 5. Create fresh verified backup if requested
  if (wanted.has("create-backup")) {
    const made = campaigns.backup(file, { id, reason: "manual", label: "Health Check backup", also });
    if (made) {
      backupId = backupId || made.id;
      repaired.push(`Created fresh verified backup "${made.label}".`);
    }
  }

  const health = inspectCampaignHealth({ file, id, books, art, sounds, ownMapsFolder, ownAssetsFolder });
  return { repaired, skipped, backupId, health };
}

module.exports = { inspectCampaignHealth, repairCampaignHealth };
