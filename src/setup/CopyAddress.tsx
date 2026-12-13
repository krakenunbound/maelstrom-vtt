import { useEffect, useRef, useState } from "react";

// Puts text on the clipboard: the page's own clipboard first, the app's
// (Electron's) when the page may not write it. True when it got there.
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The app's clipboard below.
  }
  try {
    if (!window.kraken?.copy) return false;
    return (await window.kraken.copy(text)) !== false;
  } catch {
    return false;
  }
}

// The link a player clicks (pasted into Discord or an email): it opens the table in their browser.
// IPv6 goes in brackets; a link-local one (fe80::) needs this computer's own zone and does not work as a link.
export function tableLink(address: string, port: number | string) {
  if (!address) return "";
  if (address.includes(":")) return /^fe80:/i.test(address) ? "" : `http://[${address}]:${port}/`;
  return `http://${address}:${port}/`;
}

export function CopyAddress({ label, value, port }: { label: string; value: string; port?: number | string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const isUrl = /^https?:\/\//i.test(value);
  const link = isUrl ? value : port ? tableLink(value, port) : "";
  const shown = link || value;
  const copy = async () => {
    const ok = await copyText(shown);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState(""), 1800);
  };
  return (
    <p className="addr">
      <span className="addr-label">{label}</span>
      {value ? (
        <>
          <span className="secret" data-link={link || undefined}>{shown}</span>
          <button type="button" className={state ? `addr-copy ${state}` : "addr-copy"} title={link ? "Copy the link: pasted into Discord or an email, a click opens the table in a browser" : undefined} aria-label={`Copy ${label} ${shown}`} aria-live="polite" onClick={() => void copy()}>
            {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}
          </button>
        </>
      ) : (
        <span className="hint">None</span>
      )}
    </p>
  );
}
