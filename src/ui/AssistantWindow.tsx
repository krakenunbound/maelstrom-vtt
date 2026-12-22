import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { GM } from "./gmTitle";

// The DM assistant (the GM's alone): a chat with the AI model of the GM's
// choice (Claude, OpenAI, Gemini, Grok, DeepSeek, OpenRouter or another
// OpenAI-compatible service, on the GM's own key), which acts at the table
// with Maelstrom's own tools (electron/assistant.cjs). Each tool it uses is
// shown as it runs, so the GM sees what it did.

type AssistantEvent =
  | { kind: "user" | "assistant"; text: string; at?: number }
  | { kind: "tool"; name: string; input?: unknown }
  | { kind: "tool-result"; name: string; ok: boolean; text: string }
  | { kind: "note" | "error"; text: string }
  | { kind: "thinking" | "done" | "reset" };
type Provider = { id: string; name: string; placeholder: string; env: string; hasKey: boolean; keyFrom: string | null };
type Status = { busy: boolean; provider: string; model: string; base: string; log: AssistantEvent[]; hasKey: boolean; keyFrom: string | null; providers: Provider[] };

const IDEAS = [
  "Roll a random encounter for the party's level and put it on the tracker",
  "Re-roll that last roll: the die fell off the table",
  "What does Hold Person do, and what save does it allow?",
  "Who is hurt? Sum up the party's hit points",
];

function toolLine(event: { name: string; input?: unknown }) {
  const input = event.input && typeof event.input === "object" ? (event.input as Record<string, unknown>) : {};
  const bits = Object.entries(input)
    .filter(([, value]) => value !== undefined && value !== null && typeof value !== "object")
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${String(value).slice(0, 40)}`);
  return `${event.name.replace(/^kraken_/, "")}${bits.length ? ` (${bits.join(", ")})` : ""}`;
}

// Lightweight safe Markdown renderer for assistant replies (headings, bullets, bold, inline code, tables).
function inlineMd(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let rest = text;
  let k = 0;
  while (rest.length) {
    const m = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/.exec(rest);
    if (!m) { parts.push(rest); break; }
    if (m.index > 0) parts.push(rest.slice(0, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) parts.push(<code key={k++}>{tok.slice(1, -1)}</code>);
    else parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    rest = rest.slice(m.index + tok.length);
  }
  return parts;
}
function AssistantMarkdown({ text }: { text: string }) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push(<p key={i} className="assistant-md-h"><strong>{inlineMd(heading[2])}</strong></p>);
      i++;
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(<li key={i}>{inlineMd(lines[i].replace(/^\s*[-*•]\s+/, ""))}</li>);
        i++;
      }
      blocks.push(<ul key={`ul-${i}`} className="assistant-md-list">{items}</ul>);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(<li key={i}>{inlineMd(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>);
        i++;
      }
      blocks.push(<ol key={`ol-${i}`} className="assistant-md-list">{items}</ol>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s+/.test(lines[i]) && !/^\s*([-*•]|\d+\.)\s+/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(<p key={`p-${i}`}>{inlineMd(para.join("\n"))}</p>);
  }
  return <div className="assistant-md">{blocks}</div>;
}

export function AssistantWindow() {
  const api = window.kraken?.assistant;
  const [status, setStatus] = useState<Status | null>(null);
  const [log, setLog] = useState<AssistantEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [key, setKey] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [keyVersion, setKeyVersion] = useState(0);
  const [problem, setProblem] = useState("");
  // The chosen provider's models (its own list), and a service's address being typed.
  const [models, setModels] = useState<string[] | null>(null);
  const [base, setBase] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!api) return;
    void api.status().then((value) => {
      setStatus(value);
      setLog(value.log);
      setBusy(value.busy);
      if (!value.hasKey && value.provider !== "custom") setSettingsOpen(true);
    });
    const off: unknown = api.onEvent((event: AssistantEvent) => {
      if (event.kind === "reset") {
        setLog([]);
        setProblem("");
      } else if (event.kind === "thinking") setBusy(true);
      else if (event.kind === "done") setBusy(false);
      else setLog((items) => [...items, event].slice(-400));
    });
    // What comes back over the preload bridge may not be callable here.
    return () => {
      if (typeof off === "function") off();
    };
  }, [api]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [log, busy]);
  // The provider's own list of models, once it has a key.
  useEffect(() => {
    if (!api || !status?.hasKey) return setModels(null);
    let live = true;
    setModels(null);
    void api
      .models()
      .then((list: string[]) => live && setModels(list))
      .catch((error: unknown) => {
        if (!live) return;
        const msg = error instanceof Error ? error.message : String(error);
        setModels([]);
        setProblem(`The model list could not be read: ${msg}`);
        if (/api key|invalid.*key|unauthorized|401|403/i.test(msg)) setSettingsOpen(true);
      });
    return () => {
      live = false;
    };
  }, [api, status?.provider, status?.hasKey, status?.base, keyVersion]);
  useEffect(() => setBase(status?.base ?? ""), [status?.base]);

  if (!api) return <p className="assistant-empty">{GM("The assistant runs in the GM's Maelstrom app.")}</p>;

  const lastPrompt = (() => {
    for (let i = log.length - 1; i >= 0; i--) {
      const ev = log[i];
      if (ev.kind === "user" && ev.text.trim()) return ev.text;
    }
    return "";
  })();

  const send = async (said = text) => {
    if (!said.trim() || busy) return;
    setText("");
    setProblem("");
    setSettingsOpen(false);
    setConfirmForget(false);
    setBusy(true);
    try {
      await api.ask(said);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const choose = async (patch: { provider?: string; model?: string; base?: string }) => {
    try {
      setProblem("");
      setConfirmForget(false);
      const next = await api.settings(patch);
      setStatus(next);
      if (!next.hasKey && next.provider !== "custom") setSettingsOpen(true);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const provider = status?.providers.find((item) => item.id === status.provider) ?? null;
  const saveKey = async () => {
    try {
      const next = await api.setKey(key, status?.provider);
      setStatus(next);
      setKey("");
      setConfirmForget(false);
      setProblem("");
      setKeyVersion((v) => v + 1);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const forgetKey = async () => {
    if (!status) return;
    try {
      const next = await api.setKey("", status.provider);
      setStatus(next);
      setConfirmForget(false);
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const clearChat = async () => {
    try {
      setProblem("");
      const next = await api.reset();
      setLog([]);
      if (next && typeof next === "object") {
        setStatus((prev) => (prev ? { ...prev, ...next, log: [] } : prev));
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  const showSettings = Boolean(status && (settingsOpen || (!status.hasKey && status.provider !== "custom")));

  return (
    <div className="assistant" data-assistant={busy ? "busy" : "idle"}>
      {status ? (
        <div className="assistant-header">
          <div className="assistant-header-info" title={`${provider?.name ?? status.provider}${status.model ? ` — ${status.model}` : ""}`}>
            <span className="assistant-provider-pill">{provider?.name ?? status.provider}</span>
            {status.model ? <span className="assistant-model-pill">{status.model}</span> : null}
            {!status.hasKey && status.provider !== "custom" ? <span className="assistant-nokey-pill">No key</span> : null}
          </div>
          <button
            type="button"
            className={`ghost assistant-settings-toggle${showSettings ? " active" : ""}`}
            title="Provider, model, and API key settings"
            onClick={() => {
              setSettingsOpen((v) => !v);
              setConfirmForget(false);
            }}
          >
            <Icon name="settings" size={13} /> Settings
          </button>
        </div>
      ) : null}

      {status && showSettings ? (
        <div className="assistant-settings">
          <div className="assistant-setup">
            <label>
              Provider{" "}
              <select data-assistant="provider" value={status.provider} disabled={busy} onChange={(event) => void choose({ provider: event.target.value })}>
                {status.providers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.hasKey ? "" : " (no key)"}
                  </option>
                ))}
              </select>
            </label>
            {status.provider === "custom" ? (
              <label title="Where the local AI answers: Ollama on this computer is 127.0.0.1:11434; on another computer, its IP and port (192.168.1.20:11434). LM Studio is port 1234. A full URL works too.">
                Address{" "}
                <input
                  data-assistant="base"
                  value={base}
                  placeholder="127.0.0.1:11434"
                  onChange={(event) => setBase(event.target.value)}
                  onBlur={() => base !== status.base && void choose({ base })}
                  onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && base !== status.base && void choose({ base })}
                  spellCheck={false}
                />
              </label>
            ) : null}
            {status.hasKey ? (
              <label>
                Model{" "}
                {models && models.length ? (
                  <select data-assistant="model" value={status.model} disabled={busy} onChange={(event) => void choose({ model: event.target.value })}>
                    {status.model && !models.includes(status.model) ? <option value={status.model}>{status.model}</option> : null}
                    {status.model ? null : <option value="">Choose a model…</option>}
                    {models.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input data-assistant="model" defaultValue={status.model} key={`${status.provider}-${status.model}`} placeholder={models ? "the model's name" : "reading its models…"} onBlur={(event) => event.target.value !== status.model && void choose({ model: event.target.value.trim() })} spellCheck={false} />
                )}
              </label>
            ) : null}
          </div>

          {provider && status.provider !== "custom" ? (
            <div className="assistant-key">
              <p>
                {status.hasKey
                  ? `${provider.name} API key is active (${status.keyFrom === "app" ? "saved encrypted in app" : `loaded from ${status.keyFrom ?? "config"}`}). Paste a new key below to replace it.`
                  : `Paste your ${provider.name} API key: it stays on this computer, encrypted, and is never shown to players.`}
              </p>
              <div className="assistant-key-row">
                <input
                  type="password"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && key.trim() && void saveKey()}
                  placeholder={provider.placeholder}
                  aria-label={`${provider.name} API key`}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="button" onClick={() => void saveKey()} disabled={!key.trim()}>
                  Save key
                </button>
              </div>
              {status.hasKey && status.keyFrom === "app" ? (
                <div className="assistant-key-danger">
                  {confirmForget ? (
                    <>
                      <span>Remove saved {provider.name} key?</span>
                      <button type="button" className="ghost danger" disabled={busy} onClick={() => void forgetKey()}>
                        Confirm forget
                      </button>
                      <button type="button" className="ghost" onClick={() => setConfirmForget(false)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button type="button" className="ghost" disabled={busy} onClick={() => setConfirmForget(true)}>
                      Forget saved key…
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="assistant-log" aria-live="polite">
        {log.length === 0 ? (
          <div className="assistant-ideas">
            <p>Ask for anything at the table: look up a rule, roll or re-roll, run a combat round, make a random encounter, set up a map.</p>
            {IDEAS.map((idea) => (
              <button key={idea} type="button" className="ghost" onClick={() => setText(idea)}>
                {idea}
              </button>
            ))}
          </div>
        ) : null}
        {log.map((event, index) =>
          event.kind === "user" ? (
            <div key={index} className="assistant-line you">
              {event.text}
            </div>
          ) : event.kind === "assistant" ? (
            <div key={index} className="assistant-line it">
              <AssistantMarkdown text={event.text} />
            </div>
          ) : event.kind === "tool" ? (
            <div key={index} className="assistant-tool" data-tool={event.name}>
              <Icon name="sparkle" size={12} /> {toolLine(event)}
            </div>
          ) : event.kind === "tool-result" ? (
            event.ok ? null : (
              <div key={index} className="assistant-tool failed">
                {event.name.replace(/^kraken_/, "")}: {event.text}
              </div>
            )
          ) : event.kind === "note" || event.kind === "error" ? (
            <div key={index} className={`assistant-note ${event.kind}`}>
              {event.text}
              {event.kind === "error" && !busy && lastPrompt && index === log.length - 1 ? (
                <div className="assistant-retry-inline">
                  <button type="button" className="ghost" onClick={() => void send(lastPrompt)}>
                    Retry last question
                  </button>
                </div>
              ) : null}
            </div>
          ) : null,
        )}
        {busy ? <div className="assistant-note">Working...</div> : null}
        <div ref={end} />
      </div>

      {problem ? <p className="assistant-note error">{problem}</p> : null}
      <form
        className="assistant-say"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            } else if (event.key === "ArrowUp" && !text.trim() && lastPrompt) {
              event.preventDefault();
              setText(lastPrompt);
            }
          }}
          placeholder="Ask the assistant… (↑ to recall last prompt)"
          aria-label="Ask the assistant"
          rows={2}
        />
        <div className="assistant-buttons">
          <button
            type="button"
            className="ghost assistant-clear-btn"
            title="Clear the conversation history and start fresh"
            disabled={busy || (log.length === 0 && !problem)}
            onClick={() => void clearChat()}
          >
            Clear chat
          </button>
          <div className="assistant-buttons-right">
            {!busy && lastPrompt ? (
              <button type="button" className="ghost" title={`Resubmit: ${lastPrompt.slice(0, 80)}`} onClick={() => void send(lastPrompt)}>
                Retry
              </button>
            ) : null}
            {busy ? (
              <button type="button" className="ghost" onClick={() => void api.stop()}>
                Stop
              </button>
            ) : (
              <button type="submit" disabled={!text.trim()}>
                Send
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
