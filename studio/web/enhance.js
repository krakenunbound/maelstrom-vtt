/* Small integration additions kept separate from the canvas editor. */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const say = (m, bad = false) => window.KrakenStudio?.toast(m, bad);
  $("#artBtn").addEventListener("click", () => $("#artInput").click());
  $("#artInput").addEventListener("change", async (ev) => {
    const files = [...ev.target.files];
    if (!files.length) return;
    try {
      for (const file of files) {
        const r = await fetch(
          "/api/upload?name=" + encodeURIComponent(file.name),
          {
            method: "POST",
            headers: {
              "Content-Type": file.type || "application/octet-stream",
            },
            body: file,
          },
        );
        if (!r.ok) throw Error((await r.text()) || r.status);
      }
      await window.KrakenStudio.refreshAssets();
      $("#categories").dataset.active = "Imported";
      window.KrakenStudio.showAssets();
      say(
        `Added ${files.length} picture${files.length === 1 ? "" : "s"} to the library (shown under "Imported"). Click one to stamp it on the map.`,
      );
    } catch (e) {
      say("Artwork import failed: " + e.message, true);
    }
    ev.target.value = "";
  });
  $("#demoBtn").addEventListener("click", async () => {
    try {
      const r = await fetch("/api/demo");
      if (!r.ok) throw Error((await r.text()) || r.status);
      const data = await r.json(),
        project = data.project || data;
      const file = new File([JSON.stringify(project)], "kraken-demo.json", {
          type: "application/json",
        }),
        dt = new DataTransfer();
      dt.items.add(file);
      const input = $("#fileInput");
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (e) {
      say("Could not load demo: " + e.message, true);
    }
  });
})();
