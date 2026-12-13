// Imported first by every test and demo that hosts a table: the table listens
// on this computer only (127.0.0.1), so a test run never opens a port to the
// network and Windows Firewall never asks about it. The app itself listens on
// every network, for LAN and internet players.
process.env.KRAKEN_BIND ??= "127.0.0.1";
// Test windows open on the GM's left monitor, out of the way of the screen in use (a test sets its own to override).
process.env.KRAKEN_WINDOW_AT ??= "-2500,40";

// An unfocused or covered Electron test window still needs animation frames
// for Playwright to verify the stability of a real button before clicking it.
export function desktopTestArgs(profile) {
  return [
    // Software rendering is opt-in for virtual or locked desktops.
    ...(process.env.KRAKEN_TEST_SOFTWARE === "1" ? ["--disable-gpu"] : []),
    "--mute-audio", "--disable-backgrounding-occluded-windows",
    "--disable-features=CalculateNativeWinOcclusion",
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
    `--user-data-dir=${profile}`,
  ];
}

// The launcher can paint before this test profile's agent file is ready.
// Retry only that startup race. Propagate other protocol failures immediately.
export async function initializeDesktop(rpc) {
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      return await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
    } catch (error) {
      if (Date.now() >= deadline || !error.message.includes("no agent.json")) throw error;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  }
}
