// Leaf loader for the SIEGE rules engine (shared/siege/*) so combat/siege.cjs and siege.cjs share it without a cycle.
const path = require("path");
const { pathToFileURL } = require("url");

let loaded = null;
function siege() {
  if (!loaded) {
    const base = path.join(__dirname, "..", "shared", "siege");
    loaded = Promise.all(["engine.mjs", "builder.mjs", "interchange.mjs"].map((file) => import(pathToFileURL(path.join(base, file)).href))).then(([engine, builder, interchange]) => ({ engine, builder, interchange }));
  }
  return loaded;
}

function siegeGame(records) {
  return records.list({ type: "siegegame" })[0]?.data;
}

function siegeLibrary(records) {
  const data = (type) => records.list({ type }).map((record) => record.data);
  return { packages: data("siegepackage"), items: data("item"), powers: data("siegepower"), game: siegeGame(records) };
}

module.exports = { siege, siegeGame, siegeLibrary };
