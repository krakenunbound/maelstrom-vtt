// Priority 7 Data Reliability & Campaign Health Check Live Electron UI Gate (Castles & Crusades test bench):
// 1. Hosts a Castles & Crusades campaign in Electron 45.2.1.
// 2. Opens the in-table Save & Backups window ([data-window="campaign"]) and creates a labeled backup.
// 3. Verifies backup rows show the "Verified" SHA-256 integrity badge ([data-integrity="ok"]).
// 4. Clicks "Run Health Check" ([data-action="campaign-health"]) and verifies live health check cards render.
// 5. Exercises kraken_campaigns agent tool action: "health" and verifies structured status/checks/backups output.
import assert from "node:assert/strict";
import { startKraken } from "./studio-agent-harness.mjs";

const port = 47558;
const { page: gm, tool, close } = await startKraken({
  name: "Priority 7 Health Check Bench",
  ruleset: "Castles & Crusades",
  port,
  preparePacks() {},
});

const errors = [];
gm.on("pageerror", (e) => errors.push(`GM: ${e.message}`));

try {
  gm.setDefaultTimeout(25000);

  // Get hosted campaign id via kraken_status
  const status = await tool("kraken_status", {});
  assert.ok(status.hosting && status.campaignId, "campaign should be hosted");

  // 1. Open Save & Backups inside System window
  await gm.click('[data-launch="system"]');
  await gm.click('[data-system-tab="backups"]');
  const win = gm.locator('[data-window="campaign"]');
  await win.waitFor({ state: "visible", timeout: 10000 });

  // 2. Create a labeled manual backup -> verify Verified badge appears
  await win.locator('input[name="label"]').fill("Before Goblin Ambush");
  await win.locator('[data-action="campaign-backup"]').click();
  await win.locator('[data-backup][data-integrity="ok"]').first().waitFor({ state: "visible", timeout: 10000 });
  const badgeText = await win.locator('[data-backup][data-integrity="ok"] .backup-badge').first().innerText();
  assert.ok(badgeText.includes("Verified") || badgeText.includes("OK"), `backup should show Verified badge, got: ${badgeText}`);

  // 3. Run Campaign Health Check inside the GUI
  await win.locator('[data-action="campaign-health"]').click();
  await win.locator('.campaign-health-list .health-item').first().waitFor({ state: "visible", timeout: 10000 });
  const healthStatus = await win.locator('.campaign-health').getAttribute("data-health-status");
  assert.ok(["healthy", "warnings"].includes(healthStatus || ""), `expected healthy or warnings status, got: ${healthStatus}`);
  const healthText = await win.locator('.campaign-health-list').innerText();
  assert.ok(healthText.includes("Primary save & journal intact"), "GUI Health Check must report intact save & journal");
  assert.ok(healthText.includes("verified backup"), "GUI Health Check must report verified backup count");

  // 4. Verify kraken_campaigns agent tool supports health check with full parity
  const toolHealth = await tool("kraken_campaigns", { action: "health", id: status.campaignId });
  assert.equal(toolHealth.status, "healthy", `expected healthy campaign via agent tool, got: ${JSON.stringify(toolHealth)}`);
  assert.ok(toolHealth.backups.verified >= 1, "agent health check must report verified backup(s)");

  assert.deepEqual(errors, [], `Unexpected page errors: ${errors.join("; ")}`);
  console.log("disaster-recovery-ui: PASS (Verified backup badges, GUI Run Health Check, kraken_campaigns health parity)");
} finally {
  await close();
}
