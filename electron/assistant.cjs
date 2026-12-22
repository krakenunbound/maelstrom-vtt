// The DM assistant: a chat with an AI model for the GM alone, in the GM's own
// window (the sidebar's Assistant). It drives the table with the same tools
// the MCP bridge gives an outside agent (electron/agent/tools.cjs), through
// the same host functions and permission checks as the GM's clicks: look
// things up in the books and records, roll (or re-roll) in front of the table
// or secretly, run the combat tracker, build random encounters from an
// adventure's tables and NPCs, and so on. Its instructions are the skill
// document skills/kraken-dm-assistant/SKILL.md.
//
// Any provider the GM has a key for: Claude (Anthropic's API), and every
// service with an OpenAI-style API: OpenAI (GPT, Codex), Google Gemini, xAI's
// Grok, DeepSeek, OpenRouter (many models behind one key), or another such
// service at an address the GM gives (Ollama, LM Studio, a company's own).
// The model is the GM's choice from the provider's own list.
//
// The keys: one for each provider, in the environment or in .env.local beside
// the app (ANTHROPIC_API_KEY, OPENAI_API_KEY...), or typed into the Assistant
// window (kept on this computer, encrypted with the operating system's
// keychain by Electron's safeStorage). They are never sent to players,
// written to chat or logged.

const fs = require("node:fs");
const path = require("node:path");
const { listTools, callTool } = require("./agent/tools.cjs");

// Claude's model when none is chosen (the other providers': the first of their own list the GM picks).
const MODEL = "claude-opus-5-5";
// The providers, as the Assistant window offers them. kind: which API they speak.
const PROVIDERS = {
  anthropic: { name: "Claude (Anthropic)", kind: "anthropic", env: ["ANTHROPIC_API_KEY"], placeholder: "sk-ant-...", model: MODEL },
  openai: { name: "OpenAI (GPT, Codex)", kind: "openai", base: "https://api.openai.com/v1", env: ["OPENAI_API_KEY"], placeholder: "sk-..." },
  gemini: { name: "Google Gemini", kind: "openai", base: "https://generativelanguage.googleapis.com/v1beta/openai", env: ["GEMINI_API_KEY", "GOOGLE_API_KEY"], placeholder: "AIza..." },
  xai: { name: "xAI Grok", kind: "openai", base: "https://api.x.ai/v1", env: ["XAI_API_KEY"], placeholder: "xai-..." },
  deepseek: { name: "DeepSeek", kind: "openai", base: "https://api.deepseek.com/v1", env: ["DEEPSEEK_API_KEY"], placeholder: "sk-..." },
  openrouter: { name: "OpenRouter (many models)", kind: "openai", base: "https://openrouter.ai/api/v1", env: ["OPENROUTER_API_KEY"], placeholder: "sk-or-..." },
  // A model on this computer or the network (Ollama, LM Studio, llama.cpp, vLLM...): its address, no key needed.
  custom: { name: "Local AI (Ollama, LM Studio...) or other", kind: "openai", base: "", env: [], placeholder: "its key, if it asks for one" },
};
const providerOf = (id) => PROVIDERS[id] ?? PROVIDERS.anthropic;
// A local service's address as the GM types it ("192.168.1.20:11434", "localhost:1234", a full URL): its
// OpenAI-compatible root, http:// and /v1 added when left out.
function serviceBase(text) {
  const given = String(text ?? "").trim();
  if (!given) return "";
  const full = /^https?:\/\//i.test(given) ? given : `http://${given}`;
  try {
    const url = new URL(full);
    if (url.pathname === "/" || url.pathname === "") url.pathname = "/v1";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return full.replace(/\/+$/, "");
  }
}

// Tools the assistant does not get: running code in the GM's window, and
// players' accounts (it reads what players write, so it never resets a password),
// and code mode (kraken_code could call either of the other two).
const WITHHELD = new Set(["kraken_ui_eval", "kraken_accounts", "kraken_code", "kraken_sound_pack_maker"]);
// Dev, disk-import/export, pack-building and UI-chrome tools omitted from the
// assistant's prompt schema so every turn stays fast and well within provider
// token-per-minute limits (e.g. Gemini free tier).
const PROMPT_OMIT = new Set([
  "kraken_ui_screenshot", "kraken_ui_text", "kraken_logs", "kraken_getting_started", "kraken_updates", "kraken_assistant",
  "kraken_folders", "kraken_studio", "kraken_map_studio", "kraken_packs", "kraken_pack_import", "kraken_pack_verify",
  "kraken_ruleset_tools", "kraken_migrate_scan", "kraken_migrate_campaign", "kraken_foundry_import",
  "kraken_fg_modules", "kraken_import_fg_module", "kraken_open_fg_module", "kraken_module_export",
  "kraken_character_import", "kraken_character_export", "kraken_open_adventure",
  "kraken_npc_import", "kraken_race_import", "kraken_item_import",
  "kraken_dice_packs", "kraken_art_packs", "kraken_sound_packs", "kraken_campaign_assets",
  "kraken_campaign_create", "kraken_campaign_ruleset", "kraken_host", "kraken_leave",
  "kraken_dice_settings", "kraken_decal", "kraken_tower", "kraken_death_markers",
  "kraken_windows", "kraken_sidebar", "kraken_quickslots",
]);
// Ruleset-specific tools included only when the hosted campaign uses that ruleset.
const RULESET_ONLY_TOOLS = {
  kraken_ironsworn: /ironsworn|starforged/i,
  kraken_forged: /forged|blades|scum/i,
  kraken_clocks: /forged|blades|scum/i,
  kraken_cairn: /cairn/i,
  kraken_fate: /fate/i,
  kraken_siege_check: /castles|crusades|siege/i,
  kraken_traveller_lifepath: /traveller|cepheus/i,
  kraken_starship: /traveller|cepheus/i,
  kraken_bastion: /5e|d&d|descending darkness/i,
};

function clipText(value, max) {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function compactSchema(node, maxDesc = 120) {
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map((item) => compactSchema(item, maxDesc));
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "description" && typeof v === "string") out[k] = clipText(v, maxDesc);
    else out[k] = compactSchema(v, maxDesc);
  }
  return out;
}

function activeRulesetOf(ctx) {
  try {
    const t = ctx?.table?.();
    return String(t?.agent?.ruleset?.() ?? t?.ruleset?.() ?? "");
  } catch {
    return "";
  }
}

function compactToolDescription(tool, ruleset, max = 320) {
  if (tool.name === "kraken_build_character") {
    const rs = ruleset || "the active ruleset";
    return `Build a playable character for ${rs} into the hosted campaign. Pass spec: { pregen: <record id or name of a pregen/archetype/pregencharsheet>, name?, released? } to instantiate an active book's sample/archetype character directly, OR pass a ruleset-specific creation spec (name, race/ancestry, class/framework, abilities, skills, gear, notes).`;
  }
  return clipText(tool.description, max);
}
// Nor does it read or write the GM's files by a path: what players write (a
// note, a backstory, chat) could ask it to. It works on the table's own records,
// books and libraries; the GM imports and exports files themself.
// The arguments that are a place on the GM's disk, tool by tool (elsewhere a path is a record's inside a
// book, a file a picture's in a book: those are the table's own and allowed).
const DISK_ARGS = {
  kraken_campaigns: ["path"],
  kraken_books: ["path"],
  kraken_campaign_assets: ["path"],
  kraken_character_import: ["path"],
  kraken_foundry_import: ["path"],
  kraken_character_export: ["path"],
  kraken_dice_packs: ["path"],
  kraken_open_adventure: ["path"],
  kraken_packs: ["path", "file", "folder", "modules"],
  kraken_tile: ["file"],
  kraken_map_studio: ["file", "folder"],
  kraken_decal: ["path"],
  kraken_tower: ["path"],
  kraken_encounter: ["picturePath"],
  kraken_studio: ["dungeondraftFolders", "packFolders", "foundryDataFolder"],
  kraken_folders: ["fgDataFolder", "foundryDataFolder"],
};
// Any value counts, not only a string: the tools read a list or an object as text too (["C:\\a.json"]).
const given = (value) => value != null && (typeof value === "object" || String(value).trim() !== "");
function touchesDisk(name, input) {
  for (const key of DISK_ARGS[name] ?? []) if (given(input?.[key])) return true;
  if (input?.module != null && (/[\\/:]/.test(String(input.module)) || /^\s*\./.test(String(input.module)))) return true;
  // A book is named after "@" in a record's path: a place on the disk there is a file read by a path.
  if (input?.path != null && /[\\/:]/.test(String(input.path).split("@").slice(1).join("@"))) return true;
  // A relative name there ("@..", "@.hidden") is a place on the disk too, never a book's name.
  if (input?.path != null && /^\s*\./.test(String(input.path).split("@").slice(1).join("@"))) return true;
  return false;
}
// One request at most runs this many tool rounds before it stops and says so.
const MAX_ROUNDS = 40;
const SKILL_FILE = path.join(__dirname, "..", "skills", "kraken-dm-assistant", "SKILL.md");

function skillText() {
  try {
    // The skill's body, without its front matter.
    return fs.readFileSync(SKILL_FILE, "utf8").replace(/^---[\s\S]*?---\s*/, "");
  } catch {
    return "You are the GM's assistant in Maelstrom VTT. Use the kraken_* tools to look things up and act at the table.";
  }
}

// A provider's key from the environment, or from .env.local (KEY=value lines).
function envKey(dir, provider = "anthropic") {
  const names = providerOf(provider).env;
  for (const name of names) if (process.env[name]) return { key: process.env[name], from: "environment" };
  try {
    const text = fs.readFileSync(path.join(dir, ".env.local"), "utf8");
    for (const name of names) {
      const line = text.split(/\r?\n/).find((item) => new RegExp(`^\\s*${name}\\s*=`).test(item));
      const key = line?.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
      if (key) return { key, from: ".env.local" };
    }
  } catch {
    /* no file */
  }
  return null;
}

// A key the GM typed in, kept encrypted in the app's data folder.
function cleanApiKey(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/^bearer\s+/i, "")
    .replace(/^["']+|["']+$/g, "")
    .replace(/[\r\n]+/g, "")
    .trim();
}

function keyStore(file, safeStorage) {
  return {
    get() {
      try {
        if (!fs.existsSync(file)) return null;
        const bytes = fs.readFileSync(file);
        const val = safeStorage?.isEncryptionAvailable() ? safeStorage.decryptString(bytes) : null;
        return val ? cleanApiKey(val) : null;
      } catch {
        return null;
      }
    },
    set(key) {
      const cleaned = cleanApiKey(key);
      if (!cleaned) {
        fs.rmSync(file, { force: true });
        return "";
      }
      if (!safeStorage?.isEncryptionAvailable()) throw new Error("This computer cannot keep the key encrypted; put it in .env.local instead.");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, safeStorage.encryptString(cleaned), { mode: 0o600, flush: true });
      fs.renameSync(tmp, file);
      return cleaned;
    },
  };
}
// Each provider's key file (Claude's keeps the name it always had).
const keyFileOf = (folder, provider) => path.join(folder, provider === "anthropic" ? "assistant-key.bin" : `assistant-key-${provider}.bin`);

// MCP tool results (text and images) as Anthropic's tool_result content.
function resultContent(result) {
  return (result.content ?? []).map((item) =>
    item.type === "image" ? { type: "image", source: { type: "base64", media_type: item.mimeType ?? "image/png", data: item.data } } : { type: "text", text: String(item.text ?? "") },
  );
}
// The same as plain text, for an OpenAI-style tool message (pictures are named, not sent).
// Cap very large tool payloads so one bulky book record never blows through a provider's TPM quota.
function resultText(result, maxChars = 18000) {
  const full = (result.content ?? []).map((item) => (item.type === "image" ? "[a picture]" : String(item.text ?? ""))).join("\n") || (result.isError ? "Failed." : "Done.");
  return full.length > maxChars ? `${full.slice(0, maxChars)}\n... [truncated ${full.length - maxChars} chars]` : full;
}

function summary(result) {
  const text = (result.content ?? []).find((item) => item.type === "text")?.text ?? "";
  return text.length > 240 ? `${text.slice(0, 240)}...` : text;
}

function parseProviderError(data, text, status) {
  const first = Array.isArray(data) ? data[0] : data;
  const raw = String(first?.error?.message ?? first?.message ?? text ?? `HTTP ${status}`);
  return raw.replace(/\s+/g, " ").trim().slice(0, 400);
}

// An OpenAI-style API: one request (fetchImpl: tests pass a stand-in).
async function openaiRequest(fetchImpl, base, key, route, body, { signal, timeoutMs = 120000 } = {}) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const onAbort = () => controller?.abort();
  if (signal && controller) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response;
  try {
    response = await fetchImpl(`${String(base).replace(/\/+$/, "")}${route}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err) {
    if (signal?.aborted) {
      const e = new Error("Stopped.");
      e.aborted = true;
      throw e;
    }
    if (controller?.signal?.aborted) throw new Error(`The AI provider took too long to reply (timed out after ${Math.round(timeoutMs / 1000)}s).`);
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && controller) signal.removeEventListener("abort", onAbort);
  }
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = parseProviderError(data, text, response.status);
    const error = new Error(message);
    error.status = response.status;
    const retryHeader = Number(response.headers?.get?.("retry-after"));
    const retryMatch = /retry in\s+(\d+(?:\.\d+)?)\s*s/i.exec(message);
    const waitSec = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : retryMatch ? Number(retryMatch[1]) : 0;
    if (waitSec > 0) error.retryAfterSec = Math.ceil(waitSec);
    throw error;
  }
  return data;
}

function waitAbortable(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const e = new Error("Stopped.");
      e.aborted = true;
      return reject(e);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const e = new Error("Stopped.");
      e.aborted = true;
      reject(e);
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

/**
 * ctx: the agent context (table, ui, window...). onEvent(event): what the
 * Assistant window shows as it happens. settings(): { provider, model, base }
 * (Claude when not given). key(provider): that provider's key, or null.
 * makeClient(key): an Anthropic client; fetchImpl: fetch for the OpenAI-style
 * providers (tests pass stand-ins for both).
 */
function createAssistant({ ctx, onEvent = () => {}, makeClient, key, settings = () => ({ provider: "anthropic" }), fetchImpl = globalThis.fetch }) {
  let messages = [];
  // Which provider the history is in (a conversation is in one API's shape: another provider starts afresh).
  let historyOf = "";
  let log = [];
  let busy = false;
  let stopped = false;
  let activeAbort = null;
  const emit = (event) => {
    log.push(event);
    if (log.length > 400) log = log.slice(-400);
    onEvent(event);
  };
  const toolList = () => {
    const ruleset = activeRulesetOf(ctx);
    return listTools().filter((tool) => {
      if (WITHHELD.has(tool.name) || PROMPT_OMIT.has(tool.name)) return false;
      const onlyFor = RULESET_ONLY_TOOLS[tool.name];
      if (onlyFor && ruleset && !onlyFor.test(ruleset)) return false;
      return true;
    });
  };
  const tools = () => {
    const ruleset = activeRulesetOf(ctx);
    return toolList().map((tool) => ({
      name: tool.name,
      description: compactToolDescription(tool, ruleset, 600),
      input_schema: compactSchema(tool.inputSchema, 160),
    }));
  };
  const current = () => {
    const chosen = settings() ?? {};
    const id = PROVIDERS[chosen.provider] ? chosen.provider : "anthropic";
    const provider = providerOf(id);
    return { id, provider, model: String(chosen.model || provider.model || ""), base: id === "custom" ? serviceBase(chosen.base) : provider.base };
  };
  const keyFor = (id) => {
    const found = key(id);
    if (!found && id !== "custom") throw new Error(`The assistant has no ${providerOf(id).name} API key yet. Add one in the Assistant window, or put ${providerOf(id).env[0]} in .env.local.`);
    return found ?? "";
  };

  // A tool the model asked for, with the assistant's own limits, as an MCP result.
  async function runTool(name, input) {
    emit({ kind: "tool", name, input });
    let result;
    if (WITHHELD.has(name)) result = { isError: true, content: [{ type: "text", text: `${name} is not available to the assistant.` }] };
    // Nor does it delete a campaign or restore one over what is there (players' words reach it): the GM's own.
    else if (name === "kraken_campaigns" && ["delete", "restore"].includes(input?.action)) result = { isError: true, content: [{ type: "text", text: "Deleting or restoring a campaign is the GM's own: use the campaign's menu on the start screen." }] };
    else if (touchesDisk(name, input)) result = { isError: true, content: [{ type: "text", text: "The assistant does not read or write files on this computer by a path: ask the GM to import or export it." }] };
    else
      try {
        result = await callTool(name, input && typeof input === "object" ? input : {}, ctx);
      } catch (error) {
        result = { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
      }
    emit({ kind: "tool-result", name, ok: !result.isError, text: summary(result) });
    return result;
  }

  // Claude, on Anthropic's own API.
  async function anthropicRounds(model) {
    const api = makeClient(keyFor("anthropic"));
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if (stopped) return emit({ kind: "note", text: "Stopped." });
      emit({ kind: "thinking" });
      const response = await api.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system: skillText(),
        tools: tools(),
        messages,
      });
      // The whole reply goes back next time, unchanged (thinking blocks too).
      messages.push({ role: "assistant", content: response.content });
      for (const block of response.content) if (block.type === "text" && block.text.trim()) emit({ kind: "assistant", text: block.text, at: Date.now() });
      const uses = response.content.filter((block) => block.type === "tool_use");
      // A reply cut off (or declined) with tools asked for: each gets a "not run" result, so the next request is valid.
      const unanswered = () => uses.length && messages.push({ role: "user", content: uses.map((use) => ({ type: "tool_result", tool_use_id: use.id, content: "Not run: the reply was cut off.", is_error: true })) });
      if (response.stop_reason === "refusal") {
        unanswered();
        return emit({ kind: "note", text: "The model declined that request." });
      }
      if (response.stop_reason === "max_tokens") {
        unanswered();
        return emit({ kind: "note", text: "The answer was cut off (too long)." });
      }
      if (response.stop_reason !== "tool_use" || uses.length === 0) return;
      // Every tool the reply asked for, in order (they act on one table), all results in one message.
      const results = [];
      for (const use of uses) {
        const result = await runTool(use.name, use.input);
        results.push({ type: "tool_result", tool_use_id: use.id, content: resultContent(result), ...(result.isError ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: results });
      if (round === MAX_ROUNDS - 1) emit({ kind: "note", text: `Stopped after ${MAX_ROUNDS} rounds of tools; ask it to carry on.` });
    }
  }

  // Any OpenAI-style API (OpenAI, Gemini, Grok, DeepSeek, OpenRouter, a local server).
  async function openaiRounds({ id, model, base }) {
    if (!base) throw new Error("Give the local AI's address (Ollama: 127.0.0.1:11434, or the IP:port of the computer running it).");
    if (!model) throw new Error("Choose a model for the assistant first.");
    const apiKey = keyFor(id);
    const ruleset = activeRulesetOf(ctx);
    const functions = toolList().map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: compactToolDescription(tool, ruleset, 220),
        parameters: compactSchema(tool.inputSchema, 70),
      },
    }));
    const signal = activeAbort?.signal;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if (stopped) return emit({ kind: "note", text: "Stopped." });
      emit({ kind: "thinking" });
      const payload = { model, messages: [{ role: "system", content: skillText() }, ...messages], tools: functions, tool_choice: "auto" };
      let data;
      try {
        data = await openaiRequest(fetchImpl, base, apiKey, "/chat/completions", payload, { signal });
      } catch (err) {
        if (err?.aborted || stopped) return emit({ kind: "note", text: "Stopped." });
        if (err?.status === 429 && err.retryAfterSec && err.retryAfterSec <= 25 && !stopped) {
          emit({ kind: "note", text: `Rate limit hit — retrying in ${err.retryAfterSec}s...` });
          await waitAbortable(err.retryAfterSec * 1000, signal);
          if (stopped) return emit({ kind: "note", text: "Stopped." });
          data = await openaiRequest(fetchImpl, base, apiKey, "/chat/completions", payload, { signal });
        } else {
          throw err;
        }
      }
      const choice = data?.choices?.[0];
      const reply = choice?.message ?? { role: "assistant", content: "" };
      messages.push({ role: "assistant", content: reply.content ?? "", ...(reply.tool_calls?.length ? { tool_calls: reply.tool_calls } : {}) });
      if (typeof reply.content === "string" && reply.content.trim()) emit({ kind: "assistant", text: reply.content, at: Date.now() });
      const calls = reply.tool_calls ?? [];
      // Cut off or declined with tools asked for: each gets a "not run" answer, so the next request is valid.
      const unanswered = () => calls.forEach((call) => messages.push({ role: "tool", tool_call_id: call.id, content: "Not run: the reply was cut off." }));
      if (choice?.finish_reason === "length") {
        unanswered();
        return emit({ kind: "note", text: "The answer was cut off (too long)." });
      }
      if (choice?.finish_reason === "content_filter") {
        unanswered();
        return emit({ kind: "note", text: "The model declined that request." });
      }
      if (!calls.length) return;
      for (const call of calls) {
        let input = {};
        try {
          input = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
        } catch {
          input = {};
        }
        const result = await runTool(call.function?.name ?? "", input);
        messages.push({ role: "tool", tool_call_id: call.id, content: resultText(result) });
      }
      if (round === MAX_ROUNDS - 1) emit({ kind: "note", text: `Stopped after ${MAX_ROUNDS} rounds of tools; ask it to carry on.` });
    }
  }

  // The GM's own message, answered with as many tool rounds as it needs.
  async function ask(text) {
    const said = String(text ?? "").trim();
    if (!said) throw new Error("Say something to the assistant.");
    if (busy) throw new Error("The assistant is still working on the last request.");
    busy = true;
    stopped = false;
    activeAbort = typeof AbortController === "function" ? new AbortController() : null;
    emit({ kind: "user", text: said, at: Date.now() });
    const now = current();
    if (historyOf && historyOf !== now.provider.kind) {
      messages = [];
      emit({ kind: "note", text: `A new conversation with ${now.provider.name}.` });
    }
    historyOf = now.provider.kind;
    messages.push({ role: "user", content: said });
    try {
      if (now.provider.kind === "anthropic") await anthropicRounds(now.model || MODEL);
      else await openaiRounds(now);
    } catch (error) {
      if (error?.aborted || stopped) {
        emit({ kind: "note", text: "Stopped." });
      } else {
        // The history stays as it is: every tool call already has its result,
        // so the next request carries on from here.
        const message = error instanceof Error ? error.message : String(error);
        emit({ kind: "error", text: error?.status === 401 || error?.status === 403 ? `The ${now.provider.name} API key was refused: ${message}` : message });
      }
    } finally {
      activeAbort = null;
      busy = false;
      emit({ kind: "done" });
    }
    return view();
  }

  // The models the chosen provider offers this key (its own list).
  async function models(choice = current()) {
    const id = choice.id ?? "anthropic";
    const provider = providerOf(id);
    const apiKey = keyFor(id);
    if (provider.kind === "anthropic") {
      const response = await fetchImpl("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" } });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(String(data?.error?.message ?? `HTTP ${response.status}`));
      return (data?.data ?? []).map((item) => item.id).filter(Boolean);
    }
    const base = id === "custom" ? serviceBase(choice.base) : provider.base;
    if (!base) throw new Error("Give the service's address first.");
    const data = await openaiRequest(fetchImpl, base, apiKey, "/models", null);
    return (data?.data ?? data?.models ?? []).map((item) => String(item.id ?? item.name ?? "").replace(/^models\//, "")).filter(Boolean).sort();
  }

  function view() {
    const now = current();
    return { busy, provider: now.id, model: now.model, base: now.base, log: log.filter((event) => event.kind !== "thinking" && event.kind !== "done") };
  }

  return {
    ask,
    view,
    models,
    // Stops immediately (aborts any in-flight HTTP request as well as the round loop).
    stop() {
      stopped = true;
      try { activeAbort?.abort(); } catch { /* ignore */ }
      return view();
    },
    // A fresh conversation.
    reset() {
      if (busy) throw new Error("The assistant is still working.");
      messages = [];
      log = [];
      onEvent({ kind: "reset" });
      return view();
    },
    tools,
  };
}

module.exports = { createAssistant, keyStore, keyFileOf, envKey, MODEL, PROVIDERS, WITHHELD, touchesDisk, serviceBase };
