// Map Studio's editor code (studio/web) in Node, with a stand-in page: the agent's door on a closed
// room's last side cuts the wall there; the light preview works its shape out again when a wall's
// kind changes, not only when a wall is added or removed.
import { readFileSync } from "node:fs";
import vm from "node:vm";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const element = () => ({ addEventListener() {}, querySelector: () => null, click() {}, getContext: () => null, style: {} });
const project = { grid: 70, width: 700, height: 700, walls: [], objects: [], lights: [], effects: [], layers: [] };
let shapes = 0;
const window = {
  addEventListener() {},
  KrakenStudio: { project, revision: 1, snapshot() {}, save() {}, draw() {} },
  KrakenEditorCore: {
    visibilityPolygon() {
      shapes += 1;
      return [];
    },
  },
};
const context = vm.createContext({ window, document: { querySelector: element, createElement: element, addEventListener() {} }, crypto, performance, localStorage: { getItem: () => null, setItem() {} }, console });
// The agent's squares (agent-grid.js keeps itself on the page's global, the stand-in window here).
vm.runInContext(readFileSync(new URL("../studio/web/agent-grid.js", import.meta.url), "utf8"), context, { filename: "agent-grid.js" });
window.KrakenAgentGrid = context.KrakenAgentGrid;
for (const file of ["los.js", "play.js", "agent.js"]) vm.runInContext(readFileSync(new URL(`../studio/web/${file}`, import.meta.url), "utf8"), context, { filename: file });

// A closed room, 1..5 squares, drawn as one wall; a door on its last side (the left, back to the first corner).
const room = window.KrakenLOS.addShape([{ x: 70, y: 70 }, { x: 350, y: 70 }, { x: 350, y: 350 }, { x: 70, y: 350 }], true, { type: "wall", split: false });
assert(room.flags.includes("closed"), "the room is a closed wall");
const made = await window.KrakenStudioAgent.run("door", { from: [1, 2], to: [1, 3], art: false });
assert(made.ok, `the door is made: ${made.error}`);
const blocking = project.walls.filter((wall) => wall.type === "wall");
const across = (wall) => {
  const points = wall.flags.includes("closed") ? [...wall.points, wall.points[0], wall.points[1]] : wall.points;
  for (let i = 2; i < points.length; i += 2) {
    const [x1, y1, x2, y2] = points.slice(i - 2, i + 2);
    if (x1 === 70 && x2 === 70 && Math.max(y1, y2) > 145 && Math.min(y1, y2) < 205) return true;
  }
  return false;
};
assert(!blocking.some(across), `the wall is cut where the door is: ${JSON.stringify(blocking.map((wall) => [wall.points, wall.flags]))}`);
console.log("ok a door on a closed room's last side cuts the wall");

// The light preview: worked out once, again when a wall turns into a window.
const light = { x: 210, y: 210 };
window.KrakenPlay.lightPolygon(project, light, 200);
window.KrakenPlay.lightPolygon(project, light, 200);
const before = shapes;
assert(before === 1, `worked out once while nothing changes: ${before}`);
Object.assign(project.walls[0], window.KrakenLOS.normalizeWall({ ...project.walls[0], type: "window", flags: ["toggleable", "allow_vision"] }));
window.KrakenStudio.revision += 1;
window.KrakenPlay.lightPolygon(project, light, 200);
assert(shapes === before + 1, "a wall made a window: the light's shape is worked out again");
console.log("ok the light preview follows a wall's kind");
console.log("STUDIO_WEB_OK");
