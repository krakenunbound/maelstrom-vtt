import { useEffect, useMemo, useRef, useState } from "react";
import type { SoundPackCategories, SoundPackDraft } from "../kraken";
import { Icon } from "../ui/icons";
import { askConfirm } from "../ui/Ask";
import { GM } from "../ui/gmTitle";

// The Sound window's Make a pack (electron/soundPackMaker.cjs; its agent tool is kraken_sound_pack_maker): every
// folder Maelstrom listens for, by section, each a place to drop sounds (on its row, or in its folder on disk,
// Documents/Maelstrom VTT/Sound Packs/Make a pack, which its + opens in Explorer); a folder of the GM's own under music,
// ambience, voices or effects; then a name and Create pack, and one .kpack lands in Documents/Maelstrom VTT/Sound Packs,
// laid out as Maelstrom's own packs are, so its sounds play from the chat triggers, doors and the Sound window at once.

const OWN_PREFIX: Record<string, string> = { music: "music", ambience: "ambience", effects: "sfx/Effects", voices: "oneshots", triggers: "sfx" };
// Under the chat triggers: a new creature's folder (found from a creature's name) or a new weapon's (played by a trigger).
const NEW_TRIGGER_FOLDER = /^sfx\/(Monsters|Animals)\/[^/]+\/(Attack|Hurt|Death)$|^sfx\/Weapons\/[^/]+\/(Attack|Hit|Crit|Fumble)$/;
const leaf = (folder: string) => folder.split("/").pop() || folder;
const parent = (folder: string) => folder.split("/").slice(0, -1).join(" / ");

export function PackMaker({ onMade }: { onMade: () => void }) {
  const api = window.kraken;
  const [draft, setDraft] = useState<SoundPackDraft | null>(null);
  const [categories, setCategories] = useState<SoundPackCategories | null>(null);
  const [search, setSearch] = useState("");
  const [onlyFilled, setOnlyFilled] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [own, setOwn] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string[]>([]);
  const [over, setOver] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [hearing, setHearing] = useState("");
  const audio = useRef<{ player: HTMLAudioElement; url: string } | null>(null);
  const hearSeq = useRef(0);
  const stopAudio = () => {
    const active = audio.current;
    if (!active) return;
    audio.current = null;
    active.player.pause();
    URL.revokeObjectURL(active.url);
  };

  const load = async () => {
    if (!api?.soundPackMaker) return;
    const init = await api.soundPackMaker("init");
    if (init && typeof init === "object" && "state" in init && "categories" in init) {
      setDraft(init.state);
      setCategories(init.categories);
    } else {
      const [state, folders] = await Promise.all([api.soundPackMaker("state"), api.soundPackMaker("categories")]);
      setDraft(state);
      setCategories(folders);
    }
  };
  useEffect(() => {
    void load();
    // Back from Explorer: the sounds dropped into the folders show.
    const back = () => void load();
    window.addEventListener("focus", back);
    return () => {
      hearSeq.current += 1;
      window.removeEventListener("focus", back);
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const files = useMemo(() => new Map((draft?.folders ?? []).map((item) => [item.folder, item.files])), [draft]);
  const rows = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const known = categories?.folders ?? [];
    const extra = pending.filter((folder) => !known.some((item) => item.folder === folder)).map((folder) => ({ folder, what: "A folder of your own", plays: "the GM", core: false, own: true, section: Object.entries(OWN_PREFIX).find(([, prefix]) => folder.startsWith(`${prefix}/`))?.[0] ?? "effects" }));
    return [...known, ...extra].filter((item) => (!wanted || `${item.folder} ${item.what}`.toLowerCase().includes(wanted)) && (!onlyFilled || files.has(item.folder)));
  }, [categories, pending, search, onlyFilled, files]);

  const report = (added: string[], refused: string[]) =>
    setNote(`${added.length ? `Added ${added.length} sound${added.length === 1 ? "" : "s"}.` : "Nothing added."}${refused.length ? ` Not added: ${refused.join("; ")}.` : ""}`);

  const drop = async (folder: string, list: FileList) => {
    setOver("");
    if (!api?.soundPackMaker) return;
    setBusy(true);
    try {
      const sent = await Promise.all([...list].map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
      const done = await api.soundPackMaker("add", { folder, files: sent });
      setDraft(done.state);
      setOpen((current) => new Set(current).add(folder));
      report(done.added, done.refused);
    } catch (error) {
      setNote(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Could not add those sounds.");
    } finally {
      setBusy(false);
    }
  };

  // Its folder on disk, opened in Explorer: sounds dropped there are in the pack when Maelstrom is looked at again.
  const openFolder = async (folder: string) => {
    let failed = "";
    try {
      failed = (await api?.soundPackOpen?.(folder)) ?? "";
    } catch (error) {
      failed = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "it did not open";
    }
    if (failed) return setNote(`Could not open ${leaf(folder)}'s folder: ${failed}`);
    setOpen((current) => new Set(current).add(folder));
    setNote(`${leaf(folder)}'s folder is open: drop sounds into it, then come back here.`);
  };

  const hear = async (id: string) => {
    const token = ++hearSeq.current;
    stopAudio();
    if (hearing === id || !api?.soundPackMaker) return setHearing("");
    const { mime, bytes } = await api.soundPackMaker("bytes", { id });
    if (token !== hearSeq.current) return;
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const player = new Audio(url);
    player.onended = () => {
      if (audio.current?.player === player) {
        audio.current = null;
        setHearing("");
      }
      URL.revokeObjectURL(url);
    };
    audio.current = { player, url };
    setHearing(id);
    void player.play();
  };

  const remove = async (id: string) => setDraft((await api?.soundPackMaker?.("remove", { ids: [id] })) ?? draft);
  const keep = async (patch: { name?: string; author?: string; blurb?: string; credits?: string }) => setDraft((await api?.soundPackMaker?.("set", patch)) ?? draft);

  const addOwn = (section: string) => {
    // A chat trigger's folder keeps its parts (Monsters/Banshee/Attack); any other is one folder.
    const name = section === "triggers" ? (own[section] ?? "").trim().split(/[\\/]+/).map((part) => part.trim()).filter(Boolean).join("/") : (own[section] ?? "").trim().replace(/[\\/]+/g, " ");
    if (!name) return;
    const folder = `${OWN_PREFIX[section]}/${name}`;
    if (section === "triggers" && !NEW_TRIGGER_FOLDER.test(folder)) {
      setNote(`A new creature's folder is Monsters/<Name>/Attack (or Hurt, Death; Animals the same), a new weapon's Weapons/<Name>/Attack (or Hit, Crit, Fumble).`);
      return;
    }
    setPending((current) => (current.includes(folder) ? current : [...current, folder]));
    setOwn({ ...own, [section]: "" });
    setNote(`${name} is ready: drop sounds on it.`);
  };

  const make = async () => {
    if (!api?.soundPackMaker || !draft) return;
    let replace = false;
    if (draft.exists) {
      replace = await askConfirm(`There is already a ${draft.file} in your Sound Packs folder. Replace it with this pack?`, { ok: "Replace it", danger: true });
      if (!replace) return;
    }
    setBusy(true);
    setNote(`Making ${draft.file}…`);
    try {
      const done = await api.soundPackMaker("make", { replace });
      setNote(`Made ${done.name}: ${done.sounds} sounds in ${done.folders} folders (${done.mb} MB), in your Sound Packs folder. Its sounds play now. Its folders stay, to change and make it again.`);
      await load();
      onMade();
    } catch (error) {
      setNote(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Could not make the pack.");
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (!(await askConfirm("Start again? Every sound in the Make a pack folder is deleted (a pack you made already stays).", { ok: "Start again", danger: true }))) return;
    setPending([]);
    setDraft((await api?.soundPackMaker?.("clear")) ?? draft);
    setNote("");
  };

  if (!api?.soundPackMaker) return <p className="hint">{GM("Sound packs are made in the GM's Maelstrom app.")}</p>;
  if (!draft || !categories) return <p className="hint">Gathering the folders…</p>;
  return (
    <div className="pack-maker" data-window="sound-pack-maker">
      <div className="pack-maker-head">
        <label>
          Pack name
          <input
            key={`name-${draft.name}`}
            data-field="pack-name"
            defaultValue={draft.name}
            placeholder="Cinder Barrow Sounds"
            maxLength={80}
            onBlur={(event) => event.target.value.trim() !== draft.name && void keep({ name: event.target.value })}
            onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()}
          />
        </label>
        <label>
          Made by
          <input key={`author-${draft.author}`} data-field="pack-author" defaultValue={draft.author} placeholder="Your name" maxLength={80} onBlur={(event) => event.target.value.trim() !== draft.author && void keep({ author: event.target.value })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()} />
        </label>
        <label className="pack-maker-blurb">
          What is in it
          <input key={`blurb-${draft.blurb}`} data-field="pack-blurb" defaultValue={draft.blurb} placeholder="Doors, wind and the barrow's music" maxLength={400} onBlur={(event) => event.target.value.trim() !== draft.blurb && void keep({ blurb: event.target.value })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()} />
        </label>
        <label className="pack-maker-credits">
          Credits (CREDITS.txt in the pack: one line per sound that is not your own, with its author, licence and source)
          <textarea
            key={`credits-${draft.credits}`}
            data-field="pack-credits"
            defaultValue={draft.credits}
            placeholder="sfx/Doors/Rusty/Open/gate.mp3 | Rusty gate | Author | CC0 | https://…"
            maxLength={20000}
            rows={3}
            onBlur={(event) => event.target.value.trim() !== draft.credits && void keep({ credits: event.target.value })}
          />
        </label>
        {draft.triggers.length ? (
          <span className="hint" data-pack-triggers={draft.triggers.length}>
            {draft.triggers.length} chat trigger{draft.triggers.length === 1 ? "" : "s"} of its own (triggers.json)
          </span>
        ) : null}
        <div className="pack-maker-make">
          <span className="hint" data-pack-summary>
            {draft.sounds} sound{draft.sounds === 1 ? "" : "s"}, {draft.mb} MB{draft.file ? ` → ${draft.file}` : ""}
          </span>
          <button type="button" className="ghost" data-action="pack-clear" title="Take every sound out and start again" aria-label="Start again" disabled={busy || (!draft.sounds && !draft.name)} onClick={() => void clear()}>
            <Icon name="trash" size={16} />
          </button>
          <button type="button" data-action="pack-make" disabled={busy || !draft.sounds || !draft.name} title={!draft.name ? "Name the pack first" : !draft.sounds ? "Drop some sounds into its folders first" : `Write ${draft.file} into your Sound Packs folder`} onClick={() => void make()}>
            <Icon name="save" size={16} /> Create pack
          </button>
        </div>
      </div>
      <p className="hint">
        Drop sounds on a folder here, or use its <b>+</b> to open that folder on your computer and drop them in there. A folder plays one of its sounds at random; the chat triggers, doors and traps listen for these folders by name.
      </p>
      <div className="sound-add">
        <input type="search" placeholder="Find a folder: sword, door, tavern…" aria-label="Find a folder" value={search} onChange={(event) => setSearch(event.target.value)} />
        <label className="pack-maker-only" title="Show only the folders that have sounds in this pack">
          <input type="checkbox" checked={onlyFilled} onChange={(event) => setOnlyFilled(event.target.checked)} /> In this pack
        </label>
        <button type="button" className="ghost" data-action="pack-maker-refresh" disabled={busy} title="Re-read your sound pack draft folders for newly added files" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {note ? (
        <p className="pack-maker-note" role="status" aria-live="polite">
          {note}
        </p>
      ) : null}
      <div className="pack-maker-sections">
        {categories.sections.map((section) => {
          const list = rows.filter((item) => item.section === section.id);
          const count = list.reduce((sum, item) => sum + (files.get(item.folder)?.length ?? 0), 0);
          if (!list.length && !OWN_PREFIX[section.id]) return null;
          return (
            <details key={section.id} className="pack-maker-section" data-section={section.id} open={Boolean(search) || count > 0 || section.id === "music"}>
              <summary>
                {section.title}
                <small>
                  {list.length} folder{list.length === 1 ? "" : "s"}
                  {count ? `, ${count} sound${count === 1 ? "" : "s"}` : ""}
                </small>
              </summary>
              {OWN_PREFIX[section.id] ? (
                <div className="sound-add pack-maker-own">
                  <input
                    placeholder={section.id === "triggers" ? "A new creature or weapon: Monsters/Banshee/Attack, Weapons/Raygun/Hit" : `A folder of your own under ${OWN_PREFIX[section.id]}/`}
                    aria-label={`New ${section.title.toLowerCase()} folder`}
                    data-field={`own-${section.id}`}
                    value={own[section.id] ?? ""}
                    maxLength={60}
                    onChange={(event) => setOwn({ ...own, [section.id]: event.target.value })}
                    onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && addOwn(section.id)}
                  />
                  <button type="button" className="ghost" data-action="own-folder" title="Make this folder, then drop sounds on it" aria-label={`Make a ${section.title.toLowerCase()} folder`} disabled={!(own[section.id] ?? "").trim()} onClick={() => addOwn(section.id)}>
                    <Icon name="plus" size={16} />
                  </button>
                </div>
              ) : null}
              <ul className="pack-maker-folders">
                {list.map((item) => {
                  const inside = files.get(item.folder) ?? [];
                  const shown = open.has(item.folder) && inside.length > 0;
                  return (
                    <li
                      key={item.folder}
                      className={over === item.folder ? "is-over" : ""}
                      data-pack-folder={item.folder}
                      onDragOver={(event) => {
                        if (!event.dataTransfer.types.includes("Files")) return;
                        event.preventDefault();
                        setOver(item.folder);
                      }}
                      onDragLeave={() => setOver((current) => (current === item.folder ? "" : current))}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (event.dataTransfer.files.length) void drop(item.folder, event.dataTransfer.files);
                      }}
                    >
                      <div className="pack-maker-row">
                        <button
                          type="button"
                          className="pack-maker-name"
                          aria-expanded={inside.length ? shown : undefined}
                          disabled={!inside.length}
                          title={`${item.folder}\nWhat goes in it: ${item.what}\nPlays: ${item.plays}`}
                          onClick={() => setOpen((current) => {
                            const next = new Set(current);
                            if (next.has(item.folder)) next.delete(item.folder);
                            else next.add(item.folder);
                            return next;
                          })}
                        >
                          <span>
                            {parent(item.folder) ? <small>{parent(item.folder)} / </small> : null}
                            {leaf(item.folder)}
                          </span>
                          <small className="pack-maker-what">{item.what}</small>
                        </button>
                        <span className={inside.length ? "sound-count has" : "sound-count"} data-count={inside.length}>
                          {inside.length}
                        </span>
                        <button type="button" className="ghost" data-action="pack-add" title={`Open ${leaf(item.folder)}'s folder (Documents/Maelstrom VTT/Sound Packs/Make a pack/${item.folder}) to drop sounds into`} aria-label={`Open the folder for ${item.folder}`} disabled={busy} onClick={() => void openFolder(item.folder)}>
                          <Icon name="plus" size={16} />
                        </button>
                      </div>
                      {shown ? (
                        <ul className="pack-maker-files">
                          {inside.map((one) => (
                            <li key={one.id} data-pack-sound={one.id}>
                              <button type="button" className="ghost" title={hearing === one.id ? "Stop it" : "Hear it (on your screen only)"} aria-label={`${hearing === one.id ? "Stop" : "Hear"} ${one.name}`} aria-pressed={hearing === one.id} onClick={() => void hear(one.id)}>
                                <Icon name={hearing === one.id ? "pause" : "play"} size={14} />
                              </button>
                              <span>{one.name}</span>
                              <button type="button" className="ghost" title="Take it out of the pack" aria-label={`Take ${one.name} out`} onClick={() => void remove(one.id)}>
                                <Icon name="trash" size={14} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
    </div>
  );
}
