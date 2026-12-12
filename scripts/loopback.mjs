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
