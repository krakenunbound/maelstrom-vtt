import { useEffect, useRef } from "react";
import { APP_LICENSE, NON_AFFILIATION_NOTICE, OPEN_GAME_LICENSES, SOFTWARE_AND_FONTS } from "../../shared/licenses.mjs";
import { SettingsSection } from "./SettingsParts";

// Open-game SRD attributions, software license, and non-affiliation notice,
// rendered both inside Settings -> Licenses (for GM and players) and from
// the Start Screen's Licenses dialog so attributions are always one click away.

export function LicensesBody() {
  return (
    <div className="licenses-body" data-licenses>
      <div className="license-card">
        <div className="license-head">
          <strong>{APP_LICENSE.title}</strong>
          <a className="license-badge" href={APP_LICENSE.url} target="_blank" rel="noopener noreferrer">
            {APP_LICENSE.license}
          </a>
        </div>
        <p>{APP_LICENSE.summary}</p>
        <p className="license-disclaimer">{NON_AFFILIATION_NOTICE}</p>
      </div>

      {OPEN_GAME_LICENSES.map((entry) => (
        <article key={entry.id} className="license-card" data-license={entry.id}>
          <div className="license-head">
            <strong>{entry.title}</strong>
            <a className="license-badge" href={entry.licenseUrl} target="_blank" rel="noopener noreferrer">
              {entry.license}
            </a>
          </div>
          {entry.attributions.map((text, index) => (
            <blockquote key={index} className="license-quote">
              {text}
            </blockquote>
          ))}
          <p className="license-meta">
            <b>Bundled books:</b> {entry.books.join(", ")}.
          </p>
          <p className="license-notes">{entry.notes}</p>
        </article>
      ))}

      <div className="license-card">
        <div className="license-head">
          <strong>Bundled Fonts &amp; Open-Source Software</strong>
        </div>
        <ul className="license-list">
          {SOFTWARE_AND_FONTS.map((item) => (
            <li key={item.name}>
              <b>{item.name}</b> ({item.license}) — {item.detail}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function LicensesSection() {
  return (
    <SettingsSection title="Licenses & Open Game Attributions" setting="licenses" note="Legal notices for Maelstrom VTT and every open-licensed SRD game book bundled with the app.">
      <LicensesBody />
    </SettingsSection>
  );
}

export function LicensesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog ref={dialog} className="release-notes licenses-dialog glass" aria-labelledby="licenses-dialog-title" {...({ closedby: "any" } as object)} onClose={onClose} data-dialog="licenses">
      <header>
        <h2 id="licenses-dialog-title">Licenses &amp; Attributions</h2>
        <form method="dialog">
          <button type="submit" className="ghost" aria-label="Close licenses" autoFocus>
            ×
          </button>
        </form>
      </header>
      <div className="release-notes-list">
        <LicensesBody />
      </div>
      <footer>
        <span className="hint">Also included in LICENSE and THIRD-PARTY-LICENSES.md</span>
      </footer>
    </dialog>
  );
}
