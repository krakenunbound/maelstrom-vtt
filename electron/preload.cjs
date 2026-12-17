const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("kraken", {
  // Electron 32+ removed File.path; webUtils.getPathForFile resolves dropped local file/folder paths safely.
  getPathForFile: (file) => {
    try {
      return webUtils?.getPathForFile ? webUtils.getPathForFile(file) : "";
    } catch {
      return "";
    }
  },
  // A window of its own brought back (restored if minimized, in front), and whether it is minimized.
  popOutShow: (name) => ipcRenderer.invoke("popout-show", name),
  setUiScale: (factor) => ipcRenderer.send("ui-scale", factor),
  popOutMinimized: (name) => ipcRenderer.invoke("popout-minimized", name),
  popOutOnTop: (name, on) => ipcRenderer.invoke("popout-ontop", name, Boolean(on)),
  popOutPin: (name, on) => ipcRenderer.invoke("popout-pin", name, Boolean(on)),
  popOutMinimize: (name) => ipcRenderer.invoke("popout-minimize", name),
  popOutMaximize: (name) => ipcRenderer.invoke("popout-maximize", name),
  popOutClose: (name) => ipcRenderer.invoke("popout-close", name),
  popOutBounds: (name) => ipcRenderer.invoke("popout-bounds", name),
  popOutResizeStart: (name) => ipcRenderer.invoke("popout-resize-start", name),
  popOutResizeStep: (payload) => ipcRenderer.send("popout-resize-step", payload),
  // Full screen and back (the GM's window); answers whether it is now full screen.
  fullScreen: () => ipcRenderer.invoke("full-screen"),
  addresses: () => ipcRenderer.invoke("addresses"),
  network: () => ipcRenderer.invoke("network"),
  campaigns: () => ipcRenderer.invoke("campaigns"),
  restoreRecovery: (id) => ipcRenderer.invoke("restore-recovery", { id }),
  saveCampaign: (input) => ipcRenderer.invoke("save-campaign", input),
  touchCampaign: (input) => ipcRenderer.invoke("touch-campaign", input),
  setCampaignRuleset: (input) => ipcRenderer.invoke("campaign-ruleset", input),
  rulesetLogos: () => ipcRenderer.invoke("ruleset-logos"),
  // The games the GM's packs define (shared/packgame): their game.json, read.
  packGames: () => ipcRenderer.invoke("pack-games"),
  // The games whose books are installed (the campaign screen offers only these).
  installedGames: () => ipcRenderer.invoke("installed-games"),
  ownGames: () => ipcRenderer.invoke("own-games"),
  // Maelstrom's art packs: which are installed; download some (ids), progress in the state.
  artPacks: () => ipcRenderer.invoke("art-packs"),
  artPacksDownload: (ids) => ipcRenderer.invoke("art-packs-download", { ids }),
  // Maelstrom's sound packs: which are installed; download some (ids), progress in the state.
  soundPacks: () => ipcRenderer.invoke("sound-packs"),
  soundPacksDownload: (ids) => ipcRenderer.invoke("sound-packs-download", { ids }),
  // The GM's sound pack maker (electron/soundPackMaker.cjs): an action and its input; Add files asks for files.
  soundPackMaker: (action, input) => ipcRenderer.invoke("sound-pack-maker", action, input),
  soundPackOpen: (folder) => ipcRenderer.invoke("sound-pack-open", folder),
  studioUrl: () => ipcRenderer.invoke("studio-url"),
  studioOpenImage: (input) => ipcRenderer.invoke("studio-open-image", input),
  studioSettings: (input) => ipcRenderer.invoke("studio-settings", input),
  // Kraken's updates (looked for once, at launch; the start screen shows them).
  updater: {
    state: () => ipcRenderer.invoke("updater-state"),
    download: () => ipcRenderer.invoke("updater-download"),
    install: () => ipcRenderer.invoke("updater-install"),
    onEvent: (handler) => {
      const listener = (_event, value) => handler(value);
      ipcRenderer.on("updater-event", listener);
      return () => ipcRenderer.removeListener("updater-event", listener);
    },
  },
  studioPickFolder: (kind) => ipcRenderer.invoke("studio-pick-folder", kind),
  // Map Studio saved into an image of the hosted campaign (its picture may be new).
  onStudioSaved: (handler) => {
    const listener = (_event, value) => handler(value);
    ipcRenderer.on("studio-saved", listener);
    return () => ipcRenderer.removeListener("studio-saved", listener);
  },
  copy: (text) => ipcRenderer.invoke("copy", text),
  startHost: (options) => ipcRenderer.invoke("start-host", options),
  stopHost: () => ipcRenderer.invoke("stop-host"),
  invite: () => ipcRenderer.invoke("invite"),
  // The maelstrom://join link that started this copy, once.
  launchLink: () => ipcRenderer.invoke("launch-link"),
  // Join a Game's lists: maelstromvtt.com's Find a game, and whether a past table answers.
  lobbyGames: () => ipcRenderer.invoke("lobby-games"),
  lobbyStatus: (ids) => ipcRenderer.invoke("lobby-status", ids),
  lobbyJoin: (id) => ipcRenderer.invoke("lobby-join", id),
  tableProbe: (tables) => ipcRenderer.invoke("table-probe", tables),
  // The start screen's campaign menu (rename, duplicate, export, delete, backups, restore, folder); Settings > Open logs.
  onSaveHealth: (receive) => {
    const listener = (_event, payload) => receive(payload);
    ipcRenderer.on("campaign-save-health", listener);
    return () => ipcRenderer.removeListener("campaign-save-health", listener);
  },
  manageCampaign: (input) => ipcRenderer.invoke("campaign-manage", input),
  saveCharacterExport: (input) => ipcRenderer.invoke("character-export", input),
  openLogs: () => ipcRenderer.invoke("open-logs"),
  systemMetrics: () => ipcRenderer.invoke("system-metrics"),
  setSceneImage: (bytes, mime, stage) => ipcRenderer.invoke("set-scene-image", bytes, mime, stage),
  preloadSceneImage: (bytes, mime) => ipcRenderer.invoke("preload-scene-image", bytes, mime),
  ownPictureAdd: (name, bytes, category) => ipcRenderer.invoke("own-picture-add", name, bytes, category),
  campaignAssetAdd: (kind, name, bytes) => ipcRenderer.invoke("campaign-asset-add", kind, name, bytes),
  setTokenArt: (list, keep) => ipcRenderer.invoke("set-token-art", list, keep),
  pickDecal: (kind) => ipcRenderer.invoke("decal-pick", kind),
  addDecal: (name, bytes, kind) => ipcRenderer.invoke("decal-add", name, bytes, kind),
  openDecalFolder: (kind) => ipcRenderer.invoke("decal-folder", kind),
  // Documents/Maelstrom VTT, or one of its folders (dice, towers, gmicons, decals, wallpapers, packs).
  openKrakenFolder: (kind) => ipcRenderer.invoke("kraken-folder", kind),
  // The GM's Folders window: the folders, files dropped into one, everything read again, a folder opened.
  contentFolders: () => ipcRenderer.invoke("content-folders"),
  contentAdd: (kind, files) => ipcRenderer.invoke("content-add", kind, files),
  contentRefresh: () => ipcRenderer.invoke("content-refresh"),
  contentOpen: (kind) => ipcRenderer.invoke("content-open", kind),
  pickContentRoot: () => ipcRenderer.invoke("content-pick-root"),
  customThemesList: () => ipcRenderer.invoke("custom-themes-list"),
  customThemesSave: (list) => ipcRenderer.invoke("custom-themes-save", list),
  pickSounds: (kind, group) => ipcRenderer.invoke("sound-pick", kind, group),
  addSound: (kind, group, name, bytes) => ipcRenderer.invoke("sound-add", kind, group, name, bytes),
  keepSound: (kind, group, name, bytes) => ipcRenderer.invoke("sound-keep", kind, group, name, bytes),
  openSoundFolder: () => ipcRenderer.invoke("sound-folder"),
  campaignView: (id) => ipcRenderer.invoke("campaign-view", id),
  campaignBundle: (id) => ipcRenderer.invoke("campaign-bundle", id),
  saveBundle: (id, bytes) => ipcRenderer.invoke("save-bundle", id, bytes),
  saveView: (id, view) => ipcRenderer.invoke("save-view", id, view),
  // Kraken packs: the GM's FG books in Kraken's own files (the GM's window only).
  packs: {
    view: (input) => ipcRenderer.invoke("packs", input),
    make: (ids) => ipcRenderer.invoke("packs-make", ids),
    foundry: () => ipcRenderer.invoke("packs-foundry"),
    makeFoundry: (ids) => ipcRenderer.invoke("packs-foundry-make", ids),
    openFolder: () => ipcRenderer.invoke("packs-folder"),
    onEvent: (handler) => {
      const listener = (_event, value) => handler(value);
      ipcRenderer.on("packs-event", listener);
      return () => ipcRenderer.removeListener("packs-event", listener);
    },
  },
  // Unified migration hub (FG campaigns/modules, Foundry worlds/modules, pack verification, v2 ruleset tools).
  migrate: {
    scan: (input) => ipcRenderer.invoke("migrate-scan", input),
    importCampaign: (input) => ipcRenderer.invoke("migrate-campaign", input),
    importPack: (input) => ipcRenderer.invoke("migrate-pack-import", input),
    verifyPack: (input) => ipcRenderer.invoke("migrate-pack-verify", input),
    ruleset: (input) => ipcRenderer.invoke("migrate-ruleset", input),
    pick: (mode) => ipcRenderer.invoke("migrate-pick", mode),
  },
  // The DM assistant (the GM's window only).
  assistant: {
    status: () => ipcRenderer.invoke("assistant-status"),
    ask: (text) => ipcRenderer.invoke("assistant-ask", text),
    stop: () => ipcRenderer.invoke("assistant-stop"),
    reset: () => ipcRenderer.invoke("assistant-reset"),
    setKey: (key, provider) => ipcRenderer.invoke("assistant-key", key, provider),
    settings: (patch) => ipcRenderer.invoke("assistant-settings", patch),
    models: () => ipcRenderer.invoke("assistant-models"),
    onEvent: (handler) => {
      const listener = (_event, value) => handler(value);
      ipcRenderer.on("assistant-event", listener);
      return () => ipcRenderer.removeListener("assistant-event", listener);
    },
  },
  // Commands from the agent bridge (host, leave...). The handler's answer goes back.
  onAgentCommand: (handler) => {
    const listener = async (_event, req, command) => {
      try {
        ipcRenderer.invoke("agent-reply", req, true, await handler(command));
      } catch (error) {
        ipcRenderer.invoke("agent-reply", req, false, error instanceof Error ? error.message : String(error));
      }
    };
    ipcRenderer.on("agent-command", listener);
    return () => ipcRenderer.removeListener("agent-command", listener);
  },
});
