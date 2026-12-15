// Every action an agent can take in Maelstrom VTT. The MCP server exposes these,
// and the in-app assistant will call the same list. An agent acts as the GM.
//
// ctx gives the tools what they need from the app:
//   table()          the running table server, or null when not hosting
//   hosting()        { campaignId, port } or null
//   campaigns        { list(), create(input) }
//   ui(command)      asks the app window to do something (host, leave, ...)
//   window()         the main BrowserWindow, for screenshots and page text

const TOOLS = [
  ...require("./campaignTools.cjs").TOOLS,
  ...require("./recordTools.cjs").TOOLS,
  ...require("./creationTools.cjs").TOOLS,
  ...require("./gameTools.cjs").TOOLS,
  ...require("./chatTools.cjs").TOOLS,
  ...require("./bookTools.cjs").TOOLS,
  ...require("./sheetTools.cjs").TOOLS,
  ...require("./mediaTools.cjs").TOOLS,
  ...require("./playerTools.cjs").TOOLS,
  ...require("./tokenTools.cjs").TOOLS,
  ...require("./combatTools.cjs").TOOLS,
  ...require("./partyTools.cjs").TOOLS,
  ...require("./settingsTools.cjs").TOOLS,
  ...require("./timeTools.cjs").TOOLS,
  ...require("./mapTools.cjs").TOOLS,
  ...require("./sceneTools.cjs").TOOLS,
  // Map Studio's editor for agents: every action of the map maker (electron/studio/agentTools.cjs).
  require("../studio/agentTools.cjs").tool,
  // The campaign's own content: copies, story, tables, identification, encounters, parcels, quests (contentTools.cjs).
  ...require("./contentTools.cjs").TOOLS,
  // The dice, chat and combat flow: the modifier stack, chat links, the session log (diceTools.cjs).
  ...require("./diceTools.cjs").TOOLS,
  ...require("./desktopTools.cjs").TOOLS,
  ...require("./migrationTools.cjs").TOOLS,
  ...require("./uiTools.cjs").TOOLS,
];

const byName = new Map();
for (const tool of TOOLS) {
  if (byName.has(tool.name)) throw new Error("Duplicate agent tool " + tool.name);
  byName.set(tool.name, tool);
}

function listTools() {
  return TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

async function callTool(name, args, ctx) {
  const tool = byName.get(name);
  if (!tool) throw new Error(`Unknown tool ${name}.`);
  // The agent is the GM: its rolls read the GM's modifier stack (electron/modifiers.cjs).
  return require("../modifiers.cjs").run("@gm", () => tool.run(args && typeof args === "object" ? args : {}, ctx));
}

module.exports = { listTools, callTool };
