import { SavingSettings } from "./settings/SavingSettings";
import { useEffect, useMemo, useState, useRef } from "react";
import type { Session } from "../session/useSession";
import { SettingRow, SettingsSection, Toggle } from "./SettingsParts";
import { manifestOf, PANELS } from "../rulesets";
import { TokenOptionsSection } from "../table/TokenOptions";
import { BookkeepingSettings } from "../bookkeeping/BookkeepingSettings";
import { KritsWindow } from "../combat/KritsWindow";
import { DeathMarkersWindow } from "../combat/DeathMarkersWindow";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { GM } from "./gmTitle";
import { agentCommands } from "./agentCommands";
import { COMBAT_VFX_CATEGORIES, DEFAULT_TABLE_COMBAT_VFX, combatVfxTestBus } from "../table/combatVfxPrefs";
import { useWindows } from "./Windows";
import { AccessibilitySettings, YouAtTheTable } from "./settings/PersonalSettings";
import { type SettingsTab, type SettingsSearchItem, STATIC_SETTINGS_INDEX } from "./settings/settingsSearch";
import { DiceHubWindow } from "./settings/DiceSettings";
import { gameOptionsOf, GameOptionsSetting, ModifierPresetsSetting, CurrencySetting, LanguagesSetting, CardsSetting, TurnTimerSetting } from "./settings/GameOptions";
import { ThemesWindow } from "./settings/ThemesWindow";
import { DecalPicker } from "./settings/DecalPicker";

export { DiceHubWindow } from "./settings/DiceSettings";
export { SystemDataFoldersPanel, SystemExportImportPanel, SystemGettingStartedPanel, SystemLicensesPanel } from "./settings/SystemPanels";
export { ThemesWindow, SHEET_STYLES } from "./settings/ThemesWindow";
export { TableDecal, DecalPicker } from "./settings/DecalPicker";

export function SettingsWindow({ session }: { session: Session }) {
  const windows = useWindows();
  const gm = session.role === "dm";
  const [tab, setTab] = useState<SettingsTab>("you");
  const [search, setSearch] = useState("");
  const [activeMatch, setActiveMatch] = useState(0);
  const [pendingJump, setPendingJump] = useState<SettingsSearchItem | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const manifestSettings = manifestOf(session.ruleset).settings ?? [];
  const hasBookkeeping = gm && Boolean(rulesetFor(session.ruleset ?? "").bookkeeping);
  const gameOptions = useMemo(() => gameOptionsOf(session), [session.ruleset, session.role]);
  const hasGameOptions = gameOptions.length > 0;
  const hasHouseRules = gm && manifestSettings.some((item) => "component" in item && Boolean(PANELS[item.component]));
  const hasPlayerManifestPanels = !gm && manifestSettings.some((item) => "component" in item && !item.gm && Boolean(PANELS[item.component]));

  const tabs: { id: SettingsTab; setting?: string; label: string; title?: string; gmOnly?: boolean; show?: boolean }[] = [
    { id: "you", label: "You", title: "Your colour, UI scale, turn alerts, bubbles and ability cards" },
    { id: "themes", label: "Themes", title: "Choose a full table theme (window borders, wallpapers, fonts and light or dark mode)" },
    { id: "dice", label: "Dice", title: gm ? "Your 3D dice skins, sets, dice tower and table dice rules" : "Your 3D dice skins, presets, colours and quality" },
    { id: "decal", label: "Background Decal", gmOnly: true },
    { id: "wallpaper", label: "Desktop Wallpaper", gmOnly: true },
    { id: "gmicon", label: GM("GM Icon"), gmOnly: true },
    { id: "combat", label: "Combat", title: "Combat tracker, targeting, initiative, NPC HP and wound display", gmOnly: true },
    { id: "tokens", label: "Tokens & Map", title: "Token health bars, effect badges, animated effects, fog of war, facing arrows and diagonals", gmOnly: true },
    { id: "krits", label: "Crits & Fumbles", title: "Critical hits and fumbles on a natural 20 or 1", gmOnly: true },
    { id: "deathmarkers", setting: "death-markers", label: "Death Markers", title: "Markers left on the map when creatures die", gmOnly: true },
    { id: "bookkeeping", label: "Bookkeeping", title: "Ammunition, consumables, rations, torches and encumbrance", show: hasBookkeeping },
    { id: "campaign", label: "Campaign", title: "Saving & Recovery", gmOnly: true },
    { id: "party", label: "Party", title: "Party sheet visibility, top portraits and campaign currency", gmOnly: true },
    { id: "chat", label: "Chat", title: "Creature voice, spoken languages and modifier presets", gmOnly: true },
    { id: "rules", label: "Game Options", title: "This game's options and house rules, and its character creation options", show: hasGameOptions || hasHouseRules || hasPlayerManifestPanels },
  ];
  const visibleTabs = useMemo(
    () => tabs.filter((item) => (item.show !== undefined ? item.show : !item.gmOnly || gm)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gm, hasBookkeeping, hasGameOptions, hasHouseRules, hasPlayerManifestPanels],
  );
  const activeTab: SettingsTab = visibleTabs.some((item) => item.id === tab) ? tab : "you";

  const searchItems = useMemo<SettingsSearchItem[]>(() => {
    const tabNames = new Map(visibleTabs.map((item) => [item.id, item.label]));
    const items: SettingsSearchItem[] = [];
    for (const entry of STATIC_SETTINGS_INDEX) {
      const tabLabel = tabNames.get(entry.tab);
      if (!tabLabel) continue;
      // Hide GM-only dice table rules from players.
      if (!gm && entry.tab === "dice" && entry.id !== "dice-skins") continue;
      items.push({ ...entry, tabLabel });
    }
    if (tabNames.has("rules")) {
      const tabLabel = tabNames.get("rules")!;
      for (const opt of gameOptions) {
        items.push({
          id: `rule-${opt.key}`,
          tab: "rules",
          tabLabel,
          label: opt.label,
          hint: opt.hint ?? opt.group ?? "Game option",
          keywords: opt.group ?? "",
          gameOption: opt.key,
          setting: `rule-${opt.key}`,
        });
      }
    }
    return items;
  }, [visibleTabs, gm, gameOptions]);

  const query = search.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return [];
    const terms = query.split(/\s+/).filter(Boolean);
    return searchItems
      .map((item) => {
        const labelLow = item.label.toLowerCase();
        const hay = `${labelLow} ${item.hint.toLowerCase()} ${item.tabLabel.toLowerCase()} ${(item.keywords ?? "").toLowerCase()}`;
        if (!terms.every((term) => hay.includes(term))) return null;
        const score = labelLow.startsWith(query) ? 0 : labelLow.includes(query) ? 1 : terms.every((t) => labelLow.includes(t)) ? 2 : 3;
        return { item, score };
      })
      .filter((entry): entry is { item: SettingsSearchItem; score: number } => Boolean(entry))
      .sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label))
      .map((entry) => entry.item);
  }, [query, searchItems]);

  useEffect(() => setActiveMatch(0), [query]);

  const jumpTo = (item: SettingsSearchItem) => {
    setTab(item.tab);
    setSearch("");
    setPendingJump(item);
  };

  useEffect(() => {
    if (!pendingJump || activeTab !== pendingJump.tab) return;
    let timer = 0;
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const selector = pendingJump.gameOption
        ? `[data-game-option="${CSS.escape(pendingJump.gameOption)}"]`
        : pendingJump.setting
          ? `[data-setting="${CSS.escape(pendingJump.setting)}"]`
          : "";
      let found: Element | null = selector ? panel.querySelector(selector) : null;
      if (!found) {
        const wanted = pendingJump.label.toLowerCase();
        found = [...panel.querySelectorAll(".set-label, legend")].find((el) => el.textContent?.trim().toLowerCase() === wanted) ?? null;
      }
      const target = (found?.closest(".set-row, .studio-folder-list, .set-section") ?? found) as HTMLElement | null;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.remove("setting-jump-hit");
        void target.offsetWidth;
        target.classList.add("setting-jump-hit");
        timer = window.setTimeout(() => target.classList.remove("setting-jump-hit"), 1800);
      } else {
        panel.scrollTo({ top: 0, behavior: "smooth" });
      }
      setPendingJump(null);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [pendingJump, activeTab]);

  return (
    <div className="settings-window settings-hub">
      <div className="settings-search-bar">
        <input
          ref={searchRef}
          type="search"
          className="settings-search-input"
          data-setting="settings-search"
          aria-label="Search settings"
          placeholder="Search settings… (e.g. fog of war, UI scale, initiative, dice, currency)"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && search) {
              event.preventDefault();
              setSearch("");
            } else if (event.key === "ArrowDown" && matches.length) {
              event.preventDefault();
              setActiveMatch((index) => (index + 1) % matches.length);
            } else if (event.key === "ArrowUp" && matches.length) {
              event.preventDefault();
              setActiveMatch((index) => (index - 1 + matches.length) % matches.length);
            } else if (event.key === "Enter" && matches.length) {
              event.preventDefault();
              jumpTo(matches[activeMatch] ?? matches[0]);
            }
          }}
        />
        {search ? (
          <button
            type="button"
            className="settings-search-clear"
            title="Clear search"
            aria-label="Clear search"
            onClick={() => {
              setSearch("");
              searchRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : null}
      </div>

      {query ? (
        <div className="settings-search-results" role="listbox" aria-label="Matching settings">
          {matches.length === 0 ? (
            <p className="settings-search-empty">No settings match &ldquo;{search.trim()}&rdquo;.</p>
          ) : (
            matches.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === activeMatch}
                className={index === activeMatch ? "settings-search-item active" : "settings-search-item"}
                data-search-jump={item.id}
                onMouseEnter={() => setActiveMatch(index)}
                onClick={() => jumpTo(item)}
              >
                <span className="settings-search-text">
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
                <span className="settings-search-tab">{item.tabLabel}</span>
              </button>
            ))
          )}
        </div>
      ) : null}

      <div className="settings-grid settings-tabs" role="tablist" aria-label="Settings categories">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeTab === item.id}
            className={activeTab === item.id ? "settings-button on" : "settings-button"}
            data-setting={item.setting ?? item.id}
            title={item.title}
            onClick={() => {
              setTab(item.id);
              if (search) setSearch("");
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div ref={panelRef} className="settings-panel" role="tabpanel" data-settings-panel={activeTab}>
        {activeTab === "you" ? (
          <>
            <YouAtTheTable session={session} />
            <AccessibilitySettings />
            <CardsSetting />
            {/* A player's own Getting started (PlayerGettingStarted): the GM's is under Table & Tools. */}
            {!gm ? (
              <SettingsSection title="Getting started" setting="player-getting-started">
                <div className="settings-tools-row">
                  <button type="button" className="settings-button" data-setting="player-getting-started-show" title="The Getting started card again: your character, your token, dice, chat and your own settings, ticked as you do them" onClick={() => void agentCommands.run({ kind: "player-getting-started", action: "open" }).catch(() => undefined)}>
                    Show the checklist again
                  </button>
                  <button type="button" className="settings-button" data-setting="player-getting-started-tour" title="A short tour: the sidebar, the map, chat and dice, your characters, the party and your settings" onClick={() => void agentCommands.run({ kind: "player-getting-started", action: "tour", stop: 0 }).catch(() => undefined)}>
                    Take the tour
                  </button>
                </div>
              </SettingsSection>
            ) : null}
          </>
        ) : null}

        {activeTab === "themes" ? <ThemesWindow session={session} /> : null}

        {activeTab === "dice" ? <DiceHubWindow session={session} embedded /> : null}

        {activeTab === "decal" && gm ? <DecalPicker key="decal" session={session} kind="decal" /> : null}
        {activeTab === "wallpaper" && gm ? <DecalPicker key="wallpaper" session={session} kind="wallpaper" /> : null}
        {activeTab === "gmicon" && gm ? <DecalPicker key="gmicon" session={session} kind="gmicon" /> : null}

        {activeTab === "combat" && gm ? (
          <SettingsSection title="Combat" setting="combat">
            <SettingRow label="Clear targets" hint="When a creature's targets are cleared on the combat tracker.">
              <select value={(session.options as { clearTargets?: string }).clearTargets ?? "never"} onChange={(event) => session.setTableOptions({ clearTargets: event.target.value } as never)} aria-label="Clear targets" data-setting="clear-targets">
                <option value="never">Never</option>
                <option value="action">After a spell or an attack's damage</option>
                <option value="turn">At the end of the creature's turn</option>
              </select>
            </SettingRow>
            <SettingRow label="Remove on miss" hint="After an attack, the targets it missed come off the attacker's targets: never, always, or only when it had several targets.">
              <select value={(session.options as { removeOnMiss?: string }).removeOnMiss ?? "multi"} onChange={(event) => session.setTableOptions({ removeOnMiss: event.target.value } as never)} aria-label="Remove on miss" data-setting="remove-on-miss">
                <option value="multi">With several targets</option>
                <option value="on">Always</option>
                <option value="off">Never</option>
              </select>
            </SettingRow>
            <SettingRow label="Initiative" hint="Each creature rolls its own, one roll for each kind of creature (all the goblins together), or one plain roll a side (the party and their friends, then their foes; a tie goes to the party).">
              <select value={(session.options as { initGroup?: string }).initGroup ?? "each"} onChange={(event) => session.setTableOptions({ initGroup: event.target.value } as never)} aria-label="Initiative" data-setting="init-group">
                <option value="each">Each creature</option>
                <option value="kind">By kind of creature</option>
                <option value="sides">One roll a side (the party, their foes)</option>
              </select>
            </SettingRow>
            <SettingRow label="Creatures' hit points" hint="When a creature joins the tracker: the book's listed hit points, its hit dice rolled each time (no two goblins alike), or the most they can be.">
              <select value={(session.options as { npcHp?: string }).npcHp ?? "listed"} onChange={(event) => session.setTableOptions({ npcHp: event.target.value } as never)} aria-label="Creatures' hit points" data-setting="npc-hp">
                <option value="listed">As listed</option>
                <option value="roll">Rolled</option>
                <option value="max">Maximum</option>
              </select>
            </SettingRow>
            <Toggle label="Roll initiative every round" hint="A house rule: at each new round everyone rolls initiative again and the order changes." checked={Boolean((session.options as { initEachRound?: boolean }).initEachRound)} onChange={(on) => session.setTableOptions({ initEachRound: on } as never)} setting="init-each-round" />
            <Toggle label="Stop at the start of each round" hint="A new round waits for your next click before anyone acts, so you can handle what happens at the top of the round." checked={Boolean((session.options as { roundStop?: boolean }).roundStop)} onChange={(on) => session.setTableOptions({ roundStop: on } as never)} setting="round-stop" />
            <SettingRow label="Skip turns" hint="Whose turns the tracker passes over: dead and unconscious creatures, characters too, or no one.">
              <select value={(session.options as { skipDead?: string }).skipDead ?? "enemies"} onChange={(event) => session.setTableOptions({ skipDead: event.target.value } as never)} aria-label="Skip turns" data-setting="skip-dead">
                <option value="enemies">The dead and unconscious creatures</option>
                <option value="all">Characters too</option>
                <option value="off">No one</option>
              </select>
            </SettingRow>
            <SettingRow label="NPC numbering" hint="The same creature added again: numbered in order (Goblin 1, Goblin 2), with a random number (Goblin 14), or left as it is.">
              <select value={(session.options as { npcNumbering?: string }).npcNumbering ?? "append"} onChange={(event) => session.setTableOptions({ npcNumbering: event.target.value } as never)} aria-label="NPC numbering" data-setting="npc-numbering">
                <option value="append">In order</option>
                <option value="random">Random</option>
                <option value="off">Off</option>
              </select>
            </SettingRow>
            {(() => {
              const o = session.options as { ctHealthPc?: string; ctHealthNpc?: string; turnOrder?: string; skipHidden?: boolean; woundCategories?: string; healthColors?: string; turnEffects?: string };
              const pick = (key: string, label: string, hint: string, value: string, options: [string, string][]) => (
                <SettingRow key={key} label={label} hint={hint}>
                  <select value={value} onChange={(event) => session.setTableOptions({ [key]: event.target.value } as never)} aria-label={label} data-setting={key}>
                    {options.map(([id, text]) => (
                      <option key={id} value={id}>
                        {text}
                      </option>
                    ))}
                  </select>
                </SettingRow>
              );
              return (
                <>
                  {pick("turnOrder", "Players see the turn order", "Everyone's initiative, the allies' alone, or none (the tracker then lists allies first, by name).", o.turnOrder ?? "on", [["on", "Everyone"], ["friend", "Allies only"], ["off", "None"]])}
                  {pick("ctHealthPc", "Players see allies' health", "On the tracker: the hit points, the status words, or nothing.", o.ctHealthPc ?? "detailed", [["detailed", "Hit points"], ["status", "Status"], ["off", "Nothing"]])}
                  {pick("ctHealthNpc", "Players see enemies' health", "On the tracker: the hit points, the status words, or nothing.", o.ctHealthNpc ?? "status", [["detailed", "Hit points"], ["status", "Status"], ["off", "Nothing"]])}
                  {pick("woundCategories", "Wound categories", "Simple: Wounded and Heavy. Detailed: Light, Moderate, Heavy and Critical, a quarter of the hit points each.", o.woundCategories ?? "simple", [["simple", "Simple"], ["detailed", "Detailed"]])}
                  {pick("healthColors", "Health colours", "A smooth fade from green to red, or one colour for each wound category.", o.healthColors ?? "gradient", [["gradient", "Gradient"], ["tiered", "Tiered"]])}
                  {pick("turnEffects", "Effects on the turn notice", "The creature's effects with its turn in the chat: all of them, its conditions, or none. Players see an ally's, never the GM's own.", o.turnEffects ?? "conditions", [["all", "All"], ["conditions", "Conditions"], ["off", "None"]])}
                  <Toggle label="Skip hidden creatures" hint="A creature hidden from the players has no turn of its own." checked={Boolean(o.skipHidden)} onChange={(on) => session.setTableOptions({ skipHidden: on } as never)} setting="skip-hidden" />
                  <TurnTimerSetting session={session} />
                </>
              );
            })()}
            <SettingRow label="Apply damage" hint="Damage and healing land as the roll does, or wait on the chat card's buttons. Either way the card's buttons change what a creature took.">
              <select value={session.options.autoApply === false ? "card" : "auto"} onChange={(event) => session.setTableOptions({ autoApply: event.target.value === "auto" })} aria-label="Apply damage" data-setting="auto-apply">
                <option value="auto">At once</option>
                <option value="card">From the chat card</option>
              </select>
            </SettingRow>
          </SettingsSection>
        ) : null}
        {activeTab === "combat" && gm ? (() => {
          const vfx = {
            ...DEFAULT_TABLE_COMBAT_VFX,
            ...(session.options.combatVfx ?? {}),
            categories: { ...DEFAULT_TABLE_COMBAT_VFX.categories, ...(session.options.combatVfx?.categories ?? {}) },
          };
          const updateVfx = (patch: Partial<typeof vfx>) =>
            session.setTableOptions({ combatVfx: { ...vfx, ...patch, categories: { ...vfx.categories, ...(patch.categories ?? {}) } } });
          return (
            <SettingsSection title="Combat & spell map VFX" setting="combat-vfx-section">
              <SettingRow label="Map combat animations" hint="Off by default for a pure tabletop feel. Turn on all effects or pick individual categories. Every player can still disable or auto-throttle them on their own machine.">
                <select value={vfx.mode} onChange={(e) => updateVfx({ mode: e.target.value as "off" | "all" | "custom" })} aria-label="Map combat animations" data-setting="combat-vfx-mode">
                  <option value="off">Off (Classic tabletop)</option>
                  <option value="all">Enable all effects</option>
                  <option value="custom">Custom (Pick specific effects)</option>
                </select>
              </SettingRow>
              {vfx.mode !== "off" ? (
                <SettingRow label="Effect intensity" hint="How bold or subtle map animations appear across the table.">
                  <select value={vfx.intensity} onChange={(e) => updateVfx({ intensity: e.target.value as "subtle" | "standard" | "cinematic" })} aria-label="Effect intensity" data-setting="combat-vfx-intensity">
                    <option value="subtle">Subtle (lightweight tabletop accents)</option>
                    <option value="standard">Standard</option>
                    <option value="cinematic">Cinematic</option>
                  </select>
                </SettingRow>
              ) : null}
              {vfx.mode === "custom" ? (
                <div className="vfx-category-grid" data-gm-vfx-categories>
                  {COMBAT_VFX_CATEGORIES.map((cat) => (
                    <Toggle
                      key={cat.id}
                      label={cat.label}
                      hint={cat.hint}
                      checked={vfx.categories[cat.id] !== false}
                      setting={`combat-vfx-cat-${cat.id}`}
                      onChange={(on) => updateVfx({ categories: { ...vfx.categories, [cat.id]: on } })}
                    />
                  ))}
                </div>
              ) : null}
              <SettingRow className="set-row-wide" label="Preview on open map" hint="Fire a sample animation right now on the active map window (local preview on your screen).">
                <div className="vfx-test-bar">
                  {(
                    [
                      ["melee", "Slash"],
                      ["ranged", "Arrow"],
                      ["fireball", "Fireball"],
                      ["lightning", "Lightning"],
                      ["cold", "Frost Cone"],
                      ["missile", "Magic Missile"],
                      ["healing", "Heal"],
                      ["miss", "Miss"],
                      ["crit", "Crit"],
                    ] as const
                  ).map(([kind, label]) => (
                    <button key={kind} type="button" className="ghost" data-vfx-test={kind} onClick={() => combatVfxTestBus.fire(kind)}>
                      {label}
                    </button>
                  ))}
                </div>
              </SettingRow>
            </SettingsSection>
          );
        })() : null}

        {activeTab === "tokens" && gm ? (
          <>
            <SettingsSection title="Map vision & effects" setting="token-effects-section">
              <SettingRow label="Fog of war" hint="What the players' tokens have seen stays on their map, dim; or they see only what is in sight now.">
                <select value={(session.options as { tokenFog?: string }).tokenFog ?? "pc"} onChange={(event) => session.setTableOptions({ tokenFog: event.target.value } as never)} aria-label="Fog of war" data-setting="token-fog">
                  <option value="pc">Remember what they saw</option>
                  <option value="off">Only what is in sight</option>
                </select>
              </SettingRow>
              <SettingRow label="Token effects" hint="Conditions and effects on tokens (Zzz, flames, frost, a buff's glow): animated, icons only, or not drawn. Everyone's screen; motion stops anyway where the computer asks for reduced motion.">
                <select value={session.options.tokenEffects ?? "full"} onChange={(event) => session.setTableOptions({ tokenEffects: event.target.value as "full" })} aria-label="Token effects" data-setting="token-effects">
                  <option value="full">Animated</option>
                  <option value="icons">Icons only</option>
                  <option value="off">Off</option>
                </select>
              </SettingRow>
            </SettingsSection>
            <SettingsSection title="Theater Stage & Campaign Landing Scene" setting="theater-settings-section">
              <Toggle
                label="Campaign Landing Scene"
                hint="Off by default. When enabled and no battle map is open, displays your chosen Stage Act behind the tabletop. Never locks or hides player windows, character sheets, notes, books, or party sheet."
                checked={session.theater.landingEnabled}
                setting="theater-landing-enabled"
                onChange={(on) => session.theaterCommand({ action: "settings", settings: { landingEnabled: on } })}
              />
              <SettingRow label="Landing Scene Act" hint="Choose which pre-built Stage Act shows when Campaign Landing Scene is enabled.">
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select
                    value={session.theater.landingActId ?? ""}
                    aria-label="Landing Scene Act"
                    data-setting="theater-landing-act"
                    onChange={(e) => session.theaterCommand({ action: "settings", settings: { landingActId: e.target.value || null } })}
                  >
                    <option value="">— None selected —</option>
                    {session.theater.acts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="ghost" onClick={() => windows.open("theater", "Stage & Theater of the Mind")}>
                    Open Stage Director
                  </button>
                </div>
              </SettingRow>
              <Toggle
                label="Auto-tuck battle map when Stage goes live"
                hint="Tucks docked battle map windows into the tray when Theater Mode goes live and restores them when Stage ends (popped-out monitor windows are untouched; players can override locally)."
                checked={session.theater.autoMinimizeMap}
                setting="theater-auto-tuck-gm"
                onChange={(on) => session.theaterCommand({ action: "settings", settings: { autoMinimizeMap: on } })}
              />
              <Toggle
                label="Show cast portraits on stage"
                hint="Displays visible NPC/character portrait cards along the lower stage during Theater of the Mind scenes."
                checked={session.theater.showCast}
                setting="theater-show-cast-gm"
                onChange={(on) => session.theaterCommand({ action: "settings", settings: { showCast: on } })}
              />
            </SettingsSection>
            <TokenOptionsSection session={session} />
          </>
        ) : null}
        {activeTab === "krits" && gm ? <KritsWindow session={session} /> : null}
        {activeTab === "deathmarkers" && gm ? <DeathMarkersWindow session={session} /> : null}
        {activeTab === "bookkeeping" && gm ? <BookkeepingSettings session={session} /> : null}

        {activeTab === "campaign" && gm ? (
          <>
            <SettingsSection
              title="Module Playtest & Authoring"
              setting="module-playtest"
              note="Off by default to keep normal game nights clutter-free. Turn this on when beta-testing or polishing a .kpack module so you can flag structural fixes and cherry-pick them back into the source .kpack without ever leaking party play state."
            >
              <Toggle
                label="Module Playtest Mode"
                hint="Enables door starting-state fixes (Closed / Open / Locked), Flag as Book Fix toggles on maps & book pages, and Promote Fixes to Book… in Modules and the Map Editor. Tokens, fog of war, live door clicks, drawings, and campaign-only records are never written to a book."
                checked={Boolean(session.options.modulePlaytest)}
                setting="module-playtest"
                onChange={(on) => session.setTableOptions({ modulePlaytest: on })}
              />
            </SettingsSection>
            <SavingSettings id={session.hostInfo?.campaignId ?? ""} />
          </>
        ) : null}
        {activeTab === "party" && gm ? (
          <>
            <SettingsSection title="Party & portraits" setting="party">
              <Toggle label="Players see the party's details" hint="On the party sheet: every member's abilities, health, AC and senses (off: names and portraits only)." checked={session.options.partyDetails !== false} onChange={(on) => session.setTableOptions({ partyDetails: on } as never)} setting="party-details" />
              <Toggle label="Players see what the party carries" hint="On the party sheet: everyone's items and coins (off: the loot and the stash only)." checked={session.options.partyCarried !== false} onChange={(on) => session.setTableOptions({ partyCarried: on } as never)} setting="party-carried" />
              <Toggle label="Party portraits in initiative order" hint="During a fight the portraits along the top of every screen re-arrange into turn order, the first to act on the left. Off: they keep the party's order." checked={Boolean((session.options as { partyByInitiative?: boolean }).partyByInitiative)} onChange={(on) => session.setTableOptions({ partyByInitiative: on } as never)} setting="party-by-initiative" />
              <SettingRow label="Characters along the top" hint="Every character's portrait, or only those whose players are at the table.">
                <select value={session.options.partyShown ?? "all"} onChange={(event) => session.setTableOptions({ partyShown: event.target.value } as never)} aria-label="Characters along the top" data-setting="party-shown">
                  <option value="all">All</option>
                  <option value="active">Players at the table</option>
                </select>
              </SettingRow>
              <SettingRow label="Experience awards" hint="Applies to defeated foes, completed encounters, and quests. Custom RP and idea awards on the Party Sheet always wait for your click.">
                <select value={session.options.xpMode ?? "bank"} onChange={(event) => session.setTableOptions({ xpMode: event.target.value as "bank" | "immediate" })} aria-label="Experience awards" data-setting="party-xp-mode">
                  <option value="bank">Bank in the party sheet and distribute later</option>
                  <option value="immediate">Award as it is earned</option>
                </select>
              </SettingRow>
            </SettingsSection>
            <CurrencySetting session={session} />
          </>
        ) : null}

        {activeTab === "chat" && gm ? (
          <>
            <SettingsSection title="Chat & table voice" setting="chat">
              <Toggle label="Speak as the creature whose turn it is" hint="Your chat speaks as the active creature on its turn, and as you again on a character's turn." setting="gm-voice-active" checked={Boolean((session.options as { gmVoiceActive?: boolean }).gmVoiceActive)} onChange={(on) => session.setTableOptions({ gmVoiceActive: on } as never)} />
            </SettingsSection>
            <LanguagesSetting session={session} />
            <ModifierPresetsSetting session={session} />
          </>
        ) : null}

        {activeTab === "rules" ? (
          <>
            <GameOptionsSetting session={session} />
            {manifestSettings.map((item) => {
              const ref = "component" in item && (!item.gm || gm) ? item.component : "";
              const Part = ref ? PANELS[ref] : null;
              return Part ? <Part key={ref} session={session} /> : null;
            })}
          </>
        ) : null}
      </div>
    </div>
  );
}
