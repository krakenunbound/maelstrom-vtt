import { diceStore, type DiceLook } from "../../dice/diceStore";
import { dicePacks } from "../../dice/dicePacks";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Session } from "../../session/useSession";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { TABLE_THEMES, resolveThemeDice, rulesetThemeFor, themeInfoOf } from "../themes";
import { loadCustomThemes, persistCustomThemes, type CustomTheme, type ThemeColors } from "../customThemes";
import { FRAME_STYLES, frameStyleInfoOf } from "../frameStyles";

// Dedicated Themes window (Settings > Themes button): GM sets the live table
// theme for every screen (and can optionally override their own); players choose
// "Follow the table" or pick any of the 10 themes just for their own screen.
export function ThemesWindow({ session }: { session: Session }) {
  const gm = session.role === "dm";
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const packs = useSyncExternalStore(dicePacks.subscribe, dicePacks.list);
  const packSets = useMemo(() => packs.flatMap((pack) => pack.sets), [packs]);
  const [applyDice, setApplyDice] = useState(true);
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([]);
  const [savingOpen, setSavingOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveBlurb, setSaveBlurb] = useState("");
  const [saveNote, setSaveNote] = useState("");
  const [confirmMatch, setConfirmMatch] = useState(false);
  const tableTheme = session.options.theme ?? "";
  const tableFrame = session.options.frameStyle ?? "";
  const tableColors: ThemeColors = session.options.themeColors ?? {};
  const activeCustomId = session.options.customThemeId ?? "";
  const override = settings.themeOverride ?? "";
  const active = gm ? tableTheme : override === "default" ? "" : override;
  const following = !gm && !override;
  const game = rulesetFor(session.ruleset ?? "");
  const rulesetTheme = rulesetThemeFor(game.id, session.ruleset ?? "");
  const tableInfo = TABLE_THEMES.find((item) => item.id === tableTheme) ?? TABLE_THEMES[0];

  useEffect(() => {
    let alive = true;
    void loadCustomThemes().then((list) => {
      if (alive) setCustomThemes(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  const flashNote = (msg: string) => {
    setSaveNote(msg);
    window.setTimeout(() => setSaveNote((cur) => (cur === msg ? "" : cur)), 2400);
  };

  const applyDiceLook = (next: DiceLook) => {
    if (!applyDice) return;
    const picture = next.theme === "picture";
    const cleanLook: DiceLook = {
      ...next,
      dieColors: next.dieColors,
      inclusion: next.inclusion,
      emblem: next.emblem,
      pips: Boolean(next.pips),
      texture: picture ? next.texture : undefined,
      glowTexture: picture ? next.glowTexture : undefined,
    };
    if (picture) void dicePacks.preload([cleanLook]);
    diceStore.update({ look: cleanLook });
  };

  const applyDiceChoice = (diceSet: string, diceFallback: string) => {
    if (!applyDice) return;
    const resolved = resolveThemeDice(diceSet, diceFallback, packSets);
    if (!resolved) return;
    applyDiceLook(resolved.look);
  };

  const pick = (id: string) => {
    const info = themeInfoOf(id);
    if (gm) {
      // A full tabletop theme switches the chrome, wallpaper, matching decal, matching painted dice tower, GM icon, and (when enabled) matching dice.
      // Any of those can still be customized individually afterwards in their own tabs.
      session.setTableOptions({ theme: id, frameStyle: "", themeColors: null, customThemeId: "", wallpaper: "", decal: info.decal, towerStyle: info.towerStyle, gmIcon: info.gmIcon });
      // Clearing a stale local override makes the GM immediately see the table theme they just picked.
      if (override) diceStore.update({ themeOverride: "" });
    } else {
      diceStore.update({ themeOverride: id || "default" });
    }
    applyDiceChoice(info.diceSet, info.diceFallback);
  };

  const pickRulesetMatch = () => {
    if (gm) {
      session.setTableOptions({
        theme: rulesetTheme.theme,
        frameStyle: "",
        themeColors: null,
        customThemeId: "",
        wallpaper: "",
        decal: rulesetTheme.decal,
        towerStyle: rulesetTheme.towerStyle,
        gmIcon: rulesetTheme.gmIcon,
      });
      if (override) diceStore.update({ themeOverride: "" });
    } else {
      diceStore.update({ themeOverride: rulesetTheme.theme || "default" });
    }
    applyDiceChoice(rulesetTheme.diceSet, rulesetTheme.diceFallback);
  };

  const snapshotCurrent = (id: string, name: string, blurb: string): CustomTheme => ({
    id,
    name: name.trim(),
    ...(blurb.trim() ? { blurb: blurb.trim() } : {}),
    baseTheme: tableTheme,
    ...(tableFrame ? { frameStyle: tableFrame } : {}),
    themeColors: tableColors.accent || tableColors.panel || tableColors.edge || tableColors.text || tableColors.muted ? { ...tableColors } : null,
    wallpaper: session.options.wallpaper ?? "",
    wallpaperFit: session.options.wallpaperFit ?? "tile",
    decal: session.options.decal ?? "",
    decalFit: session.options.decalFit ?? "center",
    gmIcon: session.options.gmIcon ?? "",
    towerStyle: session.options.towerStyle ?? "",
    towerScale: session.options.towerScale ?? 1,
    towerExternal: Boolean(session.options.towerExternal),
    diceLook: settings.look,
    playerColor: settings.color ?? null,
    sheetStyle: settings.sheetStyle === "herald" ? "herald" : "ledger",
    savedAt: new Date().toISOString(),
  });

  const saveCurrentAsTheme = async () => {
    const cleanName = saveName.trim();
    if (!cleanName) return;
    const id = `custom-${Date.now().toString(36)}`;
    const entry = snapshotCurrent(id, cleanName, saveBlurb);
    const next = await persistCustomThemes([entry, ...customThemes]);
    setCustomThemes(next);
    setSavingOpen(false);
    setSaveName("");
    setSaveBlurb("");
    if (gm) session.setTableOptions({ customThemeId: id });
    flashNote(`Saved "${cleanName}"`);
  };

  const applyCustomTheme = (ct: CustomTheme) => {
    if (gm) {
      session.setTableOptions({
        theme: ct.baseTheme ?? "",
        frameStyle: ct.frameStyle ?? "",
        themeColors: ct.themeColors ?? null,
        customThemeId: ct.id,
        wallpaper: ct.wallpaper ?? "",
        wallpaperFit: ct.wallpaperFit ?? "tile",
        decal: ct.decal ?? "",
        decalFit: ct.decalFit ?? "center",
        gmIcon: ct.gmIcon ?? "",
        ...(ct.towerStyle ? { towerStyle: ct.towerStyle } : {}),
        ...(typeof ct.towerScale === "number" ? { towerScale: ct.towerScale } : {}),
        ...(typeof ct.towerExternal === "boolean" ? { towerExternal: ct.towerExternal } : {}),
      });
      if (override) diceStore.update({ themeOverride: "" });
    } else {
      diceStore.update({ themeOverride: ct.baseTheme || "default" });
    }
    if (ct.diceLook) applyDiceLook(ct.diceLook);
    if (ct.playerColor !== undefined) diceStore.update({ color: ct.playerColor });
    if (ct.sheetStyle) diceStore.update({ sheetStyle: ct.sheetStyle === "herald" ? "herald" : "" });
    flashNote(`Applied "${ct.name}"`);
  };

  const updateCustomTheme = async (ct: CustomTheme) => {
    const updated = snapshotCurrent(ct.id, ct.name, ct.blurb ?? "");
    const next = await persistCustomThemes(customThemes.map((item) => (item.id === ct.id ? updated : item)));
    setCustomThemes(next);
    if (gm) session.setTableOptions({ customThemeId: ct.id });
    flashNote(`Updated "${ct.name}"`);
  };

  const deleteCustomTheme = async (ct: CustomTheme) => {
    const next = await persistCustomThemes(customThemes.filter((item) => item.id !== ct.id));
    setCustomThemes(next);
    if (gm && activeCustomId === ct.id) session.setTableOptions({ customThemeId: "" });
    flashNote(`Removed "${ct.name}"`);
  };

  const setColorOverride = (key: keyof ThemeColors, value: string) => {
    const merged: ThemeColors = { ...tableColors, [key]: value };
    session.setTableOptions({ themeColors: merged });
  };

  const clearColorOverrides = () => {
    session.setTableOptions({ themeColors: null });
  };

  const matchedDice = resolveThemeDice(rulesetTheme.diceSet, rulesetTheme.diceFallback, packSets);
  const hasCustomColors = Boolean(tableColors.accent || tableColors.panel || tableColors.edge || tableColors.text || tableColors.muted);
  const hasCustomSetup = hasCustomColors || Boolean(tableFrame) || Boolean(session.options.wallpaper);
  const niceLeaf = (p?: string) => (p ? p.split("/").pop()?.replace(/\.[^.]+$/, "") ?? p : "");

  const requestRulesetMatch = () => {
    if (gm && hasCustomSetup && !confirmMatch) {
      setConfirmMatch(true);
      return;
    }
    setConfirmMatch(false);
    pickRulesetMatch();
  };

  return (
    <div className="settings-window themes-window" data-setting="theme">
      <div className="theme-picker-stack">
        <p className="hint" style={{ margin: 0 }}>
          {gm
            ? "Full tabletop theme: updates window borders, font colors, desktop wallpaper, decal, dice tower, GM icon, dice, right menu, quick slots and top portraits live. Customize any piece individually, then save your setup as your own reusable theme."
            : `The table is currently using ${tableInfo.label}. Follow the table, or pick any theme below just for your screen.`}
        </p>

        {!gm ? (
          <div className="theme-header-actions">
            <button
              type="button"
              className={`theme-match-btn${following ? " on" : ""}`}
              aria-pressed={following}
              data-theme-follow
              onClick={() => {
                diceStore.update({ themeOverride: "" });
                applyDiceChoice(tableInfo.diceSet, tableInfo.diceFallback);
              }}
            >
              {following ? `Following table: ${tableInfo.label}` : `Follow table (${tableInfo.label})`}
            </button>
            <label className="theme-dice-toggle">
              <input type="checkbox" checked={applyDice} onChange={(e) => setApplyDice(e.target.checked)} />
              <span>Also switch dice</span>
            </label>
          </div>
        ) : null}

        {gm ? (
          <div className="theme-custom-colors" data-theme-colors>
            <span className="theme-colors-title">Custom colors</span>
            <label className="theme-color-chip" title="Accent & highlight color (gold/brass trim, active tabs, headings)">
              <input type="color" value={tableColors.accent || tableInfo.accent} onChange={(e) => setColorOverride("accent", e.target.value)} aria-label="Accent color" />
              <span>Accent</span>
            </label>
            <label className="theme-color-chip" title="Window background panel color">
              <input type="color" value={tableColors.panel || tableInfo.panel} onChange={(e) => setColorOverride("panel", e.target.value)} aria-label="Panel color" />
              <span>Panel</span>
            </label>
            <label className="theme-color-chip" title="Window frame & border line color">
              <input type="color" value={tableColors.edge || tableInfo.edge} onChange={(e) => setColorOverride("edge", e.target.value)} aria-label="Border color" />
              <span>Border</span>
            </label>
            <label className="theme-color-chip" title="Main font & text color across windows, chat and buttons">
              <input type="color" value={tableColors.text || tableInfo.text} onChange={(e) => setColorOverride("text", e.target.value)} aria-label="Font color" />
              <span>Text</span>
            </label>
            <label className="theme-color-chip" title="Secondary font color for hints, labels and subtitles">
              <input type="color" value={tableColors.muted || tableInfo.muted} onChange={(e) => setColorOverride("muted", e.target.value)} aria-label="Muted font color" />
              <span>Muted text</span>
            </label>
            {hasCustomColors ? (
              <button type="button" className="ghost theme-color-reset" data-action="theme-colors-reset" onClick={clearColorOverrides}>
                Reset colors
              </button>
            ) : (
              <small className="hint" style={{ margin: 0 }}>
                Optional overrides over {tableInfo.label}
              </small>
            )}
          </div>
        ) : null}

        {gm ? (
          <div className="theme-frame-section" data-theme-frames>
            <div className="theme-frame-head">
              <span className="theme-colors-title">Window border style</span>
              <small className="hint" style={{ margin: 0 }}>
                {tableFrame ? frameStyleInfoOf(tableFrame).blurb : `Using ${tableInfo.label}'s default frame`}
              </small>
            </div>
            <div className="theme-frame-grid" role="radiogroup" aria-label="Window border style">
              {FRAME_STYLES.map((frame) => {
                const picked = tableFrame === frame.id;
                return (
                  <button
                    key={frame.id || "default"}
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    className={`theme-frame-card${picked ? " is-active" : ""}`}
                    data-frame-pick={frame.id || "default"}
                    title={frame.blurb}
                    onClick={() => session.setTableOptions({ frameStyle: frame.id })}
                  >
                    <span className="theme-frame-swatch" aria-hidden="true">
                      {frame.cornerSvg ? (
                        <span className="theme-frame-svg" dangerouslySetInnerHTML={{ __html: frame.cornerSvg }} />
                      ) : (
                        <span className="theme-frame-auto">Auto</span>
                      )}
                    </span>
                    <span className="theme-frame-label">{frame.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {gm ? (
          <div className="theme-save-bar">
            <button
              type="button"
              className="theme-save-trigger"
              data-action="theme-save-open"
              onClick={() => {
                setSavingOpen((o) => !o);
                if (!saveName) setSaveName(`My ${tableInfo.label}`);
              }}
            >
              + Save current setup as theme
            </button>
            {saveNote ? <span className="theme-save-toast">{saveNote}</span> : null}
          </div>
        ) : null}

        {gm && savingOpen ? (
          <form
            className="theme-save-form"
            data-theme-save-form
            onSubmit={(e) => {
              e.preventDefault();
              void saveCurrentAsTheme();
            }}
          >
            <div className="theme-save-fields">
              <label>
                <span>Theme name</span>
                <input
                  type="text"
                  required
                  maxLength={48}
                  placeholder="e.g. Saltmarsh Storm, Greyhawk Night…"
                  value={saveName}
                  data-theme-save-name
                  onChange={(e) => setSaveName(e.target.value)}
                />
              </label>
              <label>
                <span>Short note (optional)</span>
                <input
                  type="text"
                  maxLength={90}
                  placeholder="e.g. Custom walnut wallpaper, Kraken decal & sea glass dice"
                  value={saveBlurb}
                  onChange={(e) => setSaveBlurb(e.target.value)}
                />
              </label>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              Captures your active base theme, window border style, custom colors (including font colors), desktop wallpaper &amp; fit, background decal, GM icon, dice tower, 3D dice look, seat color, and character sheet style — available in every campaign.
            </p>
            <div className="theme-save-buttons">
              <button type="submit" className="primary" data-action="theme-save-confirm" disabled={!saveName.trim()}>
                Save Theme
              </button>
              <button type="button" className="ghost" onClick={() => setSavingOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {customThemes.length > 0 ? (
          <>
            <h3 className="theme-section-title">Your saved themes</h3>
            <div className="theme-cards theme-custom-grid" role="radiogroup" aria-label="Your saved themes">
              {customThemes.map((ct) => {
                const base = themeInfoOf(ct.baseTheme);
                const checked = gm && activeCustomId === ct.id;
                const swatchAccent = ct.themeColors?.accent || base.accent;
                const swatchPanel = ct.themeColors?.panel || base.panel;
                const swatchEdge = ct.themeColors?.edge || base.edge;
                const summary = [
                  ct.frameStyle ? `Frame: ${frameStyleInfoOf(ct.frameStyle).label}` : "",
                  ct.wallpaper ? `Wall: ${niceLeaf(ct.wallpaper)}` : "",
                  ct.decal ? `Decal: ${niceLeaf(ct.decal)}` : "",
                  ct.gmIcon ? `Icon: ${niceLeaf(ct.gmIcon)}` : "",
                  ct.themeColors ? "Custom colors" : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div key={ct.id} className={`theme-card-wrap${checked ? " is-active" : ""}`} data-custom-theme={ct.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      className={`theme-card${base.mode === "light" ? " is-light" : ""}`}
                      style={{ "--swatch-accent": swatchAccent, "--swatch-panel": swatchPanel, "--swatch-edge": swatchEdge } as React.CSSProperties}
                      onClick={() => applyCustomTheme(ct)}
                    >
                      <span className="theme-card-preview" aria-hidden="true">
                        <i className="theme-card-bar" />
                        <i className="theme-card-dot" />
                      </span>
                      <span className="theme-card-info">
                        <strong>
                          {ct.name}
                          <em className="theme-card-mode theme-custom-badge">Custom</em>
                        </strong>
                        <small>{ct.blurb || summary || `Based on ${base.label}`}</small>
                        {ct.blurb && summary ? <small className="theme-card-dice">{summary}</small> : null}
                      </span>
                    </button>
                    {gm ? (
                      <div className="theme-card-actions">
                        <button type="button" className="ghost" title="Overwrite this saved theme with your current tabletop setup" onClick={() => void updateCustomTheme(ct)}>
                          Update
                        </button>
                        <button type="button" className="ghost danger" title="Delete this saved theme" onClick={() => void deleteCustomTheme(ct)}>
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        <div className="theme-builtin-head">
          <h3 className="theme-section-title">Built-in themes</h3>
          {gm ? (
            <div className="theme-builtin-tools">
              <label className="theme-dice-toggle">
                <input type="checkbox" checked={applyDice} onChange={(e) => setApplyDice(e.target.checked)} />
                <span>Also switch dice</span>
              </label>
              {confirmMatch ? (
                <span className="theme-match-confirm">
                  <span>Replace current custom setup?</span>
                  <button type="button" className="danger" data-theme-match-confirm onClick={requestRulesetMatch}>
                    Yes, reset
                  </button>
                  <button type="button" className="ghost" onClick={() => setConfirmMatch(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="ghost theme-match-btn"
                  data-theme-match
                  title="Switch the table back to the recommended built-in theme and dice for this game"
                  onClick={requestRulesetMatch}
                >
                  Reset to {session.ruleset || game.names?.[0] || "game"} preset ({rulesetTheme.label}
                  {matchedDice ? ` · ${matchedDice.name} dice` : ""})
                </button>
              )}
            </div>
          ) : null}
        </div>

        <div className="theme-cards" role="radiogroup" aria-label="Theme">
          {TABLE_THEMES.map((theme) => {
            const checked = gm ? !activeCustomId && tableTheme === theme.id : !following && active === theme.id;
            const resolvedDice = resolveThemeDice(theme.diceSet, theme.diceFallback, packSets);
            return (
              <button
                key={theme.id || "kraken"}
                type="button"
                role="radio"
                aria-checked={checked}
                className={`theme-card${theme.mode === "light" ? " is-light" : ""}`}
                data-theme-pick={theme.id || "kraken"}
                style={{ "--swatch-accent": theme.accent, "--swatch-panel": theme.panel, "--swatch-edge": theme.edge } as React.CSSProperties}
                onClick={() => pick(theme.id)}
              >
                <span className="theme-card-preview" aria-hidden="true">
                  <i className="theme-card-bar" />
                  <i className="theme-card-dot" />
                </span>
                <span className="theme-card-info">
                  <strong>
                    {theme.label}
                    <em className="theme-card-mode">{theme.mode === "light" ? "Light" : "Dark"}</em>
                  </strong>
                  <small>{theme.blurb}</small>
                  {resolvedDice ? <small className="theme-card-dice">Dice: {resolvedDice.name}</small> : null}
                </span>
              </button>
            );
          })}
        </div>
        <SheetStylePicker style={settings.sheetStyle ?? ""} />
      </div>
    </div>
  );
}

// The look of character sheets, each person's own choice (the GM's too): the same sheet, the same fields.
export const SHEET_STYLES = [
  { id: "", label: "Ledger", blurb: "The standard sheet: ruled boxes, everything in reach" },
  { id: "herald", label: "Herald", blurb: "Banner art, heraldic shields and bright bars" },
] as const;

function SheetStylePicker({ style }: { style: string }) {
  return (
    <>
      <h3 className="theme-section-title">Character sheets</h3>
      <p className="hint" style={{ margin: 0 }}>
        Only your screen: every sheet you open takes this look.
      </p>
      <div className="theme-cards sheet-style-cards" role="radiogroup" aria-label="Character sheet style">
        {SHEET_STYLES.map((item) => (
          <button key={item.id || "ledger"} type="button" role="radio" aria-checked={style === item.id} className="theme-card sheet-style-card" data-sheet-style-pick={item.id || "ledger"} onClick={() => diceStore.update({ sheetStyle: item.id })}>
            <span className="theme-card-preview" data-sheet-preview={item.id || "ledger"} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="theme-card-info">
              <strong>{item.label}</strong>
              <small>{item.blurb}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
