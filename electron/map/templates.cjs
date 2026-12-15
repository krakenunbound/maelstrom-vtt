// Host map area templates, spell area placement, off-tracker token effects, and line-of-effect reach.
const { cleanEffect } = require("../combat.cjs");
const { num } = require("./values.cjs");
const { MAX_TEMPLATES, cleanTemplate } = require("./tokens.cjs");

function createMapTemplates(ctx) {
  const {
    state,
    colorOf,
    onChange,
    getScene,
    getGeometry,
    getAreas,
    units,
    tokensHere,
    wallsHere,
    doorsHere,
    findToken,
    invisibleTo,
    masked,
    sightOn,
    changed,
  } = ctx;

  function templatesHere() {
    const scene = getScene();
    if (!scene) return [];
    state.templates = state.templates ?? {};
    state.templates[scene.id] = state.templates[scene.id] ?? [];
    return state.templates[scene.id];
  }

  // A template where it is now: an emanation sits on its token.
  function placed(template) {
    if (!template.attach) return template;
    const token = tokensHere().find((item) => item.id === template.attach);
    return token ? { ...template, x: token.x, y: token.y } : template;
  }

  // Everyone sees the templates, but one on a token they are not shown.
  function templatesFor(seat) {
    const tokens = tokensHere();
    return templatesHere()
      .filter(
        (template) =>
          !template.attach ||
          seat.role === "dm" ||
          (() => {
            const token = tokens.find((item) => item.id === template.attach);
            return token && !token.hidden && !invisibleTo(token, seat);
          })()
      )
      .map(placed);
  }

  // The tokens a template covers (shared/actions/areas.mjs: any square they fill
  // whose centre is inside; walls that stop movement stop it).
  function tokensInTemplate(template) {
    const scene = getScene();
    const areas = getAreas();
    const geometry = getGeometry();
    if (!scene || !areas) return [];
    const shape = areas.toPixels(placed(template), geometry.gridSize(scene), units());
    return areas.tokensIn(shape, tokensHere(), {
      gridPx: geometry.gridSize(scene),
      gridPxY: geometry.gridSizeY(scene),
      gridless: geometry.gridKind(scene) === "none",
      walls: wallsHere(),
      doors: doorsHere(),
      firstBlock: geometry.firstBlock,
    });
  }

  return {
    templatesFor,
    tokensInTemplate,
    // Area templates: placed by anyone (a player's in their colour), moved or
    // removed by their placer or the GM; the GM clears them all.
    templates: () => templatesHere().map(placed),
    placeTemplate(input, seat) {
      if (!getScene()) throw new Error("No scene is open.");
      const template = cleanTemplate({ ...input, id: undefined, by: seat.role === "dm" ? "" : seat.name, color: input?.color ?? seat.color ?? colorOf(seat.name) });
      if (!template) throw new Error("A template needs a shape (circle, cone, line, square), a place and a size.");
      if (template.attach) {
        const target = tokensHere().find((token) => token.id === template.attach);
        const canAttach =
          target &&
          (seat.role === "dm" ||
            (!target.hidden && !invisibleTo(target, seat) && !(masked && masked(target.x, target.y))));
        if (!canAttach) delete template.attach;
      }
      const list = templatesHere();
      list.push(template);
      if (list.length > MAX_TEMPLATES) list.splice(0, list.length - MAX_TEMPLATES);
      changed({ keepVision: true });
      return placed(template);
    },
    moveTemplate(id, patch, seat) {
      const template = templatesHere().find((item) => item.id === id);
      if (!template) throw new Error("That template is gone.");
      if (seat.role !== "dm" && template.by !== seat.name) throw new Error("You can move only your own templates.");
      const next = cleanTemplate({ ...template, ...patch, id: template.id, by: template.by });
      if (next?.attach && seat.role !== "dm") {
        const target = tokensHere().find((token) => token.id === next.attach);
        if (!target || target.hidden || invisibleTo(target, seat) || (masked && masked(target.x, target.y))) {
          delete next.attach;
        }
      }
      Object.assign(template, next ?? {});
      changed({ keepVision: true });
      return placed(template);
    },
    removeTemplate(id, seat) {
      const list = templatesHere();
      const template = list.find((item) => item.id === id);
      if (!template) throw new Error("That template is gone.");
      if (seat.role !== "dm" && template.by !== seat.name) throw new Error("You can remove only your own templates.");
      list.splice(list.indexOf(template), 1);
      changed({ keepVision: true });
      return template;
    },
    clearTemplates(seat, { turn = false } = {}) {
      const scene = getScene();
      if (!turn && seat.role !== "dm") throw new Error("Only the GM clears every template.");
      const list = templatesHere();
      const kept = list.filter((template) => turn && !template.turn);
      const gone = list.length - kept.length;
      if (gone) {
        state.templates[scene.id] = kept;
        changed({ keepVision: true });
      }
      return gone;
    },
    // Where a spell's area goes when its caster (a token, or null) points at x, y (shared/actions/areas.mjs place).
    areaAt(area, token, x, y) {
      const scene = getScene();
      const areas = getAreas();
      const geometry = getGeometry();
      if (!scene || !areas) throw new Error("No scene is open.");
      const origin = geometry.gridOrigin(scene);
      return areas.place(area, token, num(x, 0), num(y, 0), {
        gridPx: geometry.gridSize(scene),
        gridPxY: geometry.gridSizeY(scene),
        originX: origin.x,
        originY: origin.y,
        feetPerSquare: units(),
        gridless: geometry.gridKind(scene) === "none",
      });
    },
    // A token's own effects (one not on the tracker): put on, changed, taken off, all taken (it joins the tracker).
    tokenEffects(id) {
      return findToken(id).effects ?? [];
    },
    setTokenEffects(id, list) {
      const token = findToken(id);
      const clean = (Array.isArray(list) ? list : []).map(cleanEffect).filter(Boolean).slice(0, 30);
      if (clean.length) token.effects = clean;
      else delete token.effects;
      changed({ keepVision: true });
      return token.effects ?? [];
    },
    // Game time passes for the effects on tokens out of the fight (the calendar): see tableServer. Every scene's tokens,
    // not only the open one's: a torch lit on a map the GM has put away burns down all the same.
    tokensWithEffects: () => Object.values(state.tokens ?? {}).flatMap((list) => (Array.isArray(list) ? list : [])).filter((token) => token.effects?.length),
    // A token's effects set where it stands, on whichever scene (the calendar's time passing).
    setEffectsOn(token, list) {
      const clean = (Array.isArray(list) ? list : []).map(cleanEffect).filter(Boolean).slice(0, 30);
      if (clean.length) token.effects = clean;
      else delete token.effects;
      if (tokensHere().includes(token)) changed({ keepVision: true });
      else onChange?.();
      return token.effects ?? [];
    },
    canReach(from, to) {
      if (!getScene() || !sightOn() || !from || !to) return true;
      return getGeometry().firstBlock(wallsHere(), doorsHere(), from, to) === null;
    },
  };
}

module.exports = { createMapTemplates };
