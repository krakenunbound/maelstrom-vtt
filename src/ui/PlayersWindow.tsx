import { askConfirm } from "./Ask";
import { Fragment, useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { InviteCard, seatState } from "./SessionTools";
import { type Session } from "../session/useSession";
import { Icon } from "./icons";
import { gmTitle } from "./gmTitle";

// launch: the button's data-launch when it is not the kind (the player's Characters button opening Character Selection).

// Everyone at the table, and how players connect (the GM's).
export function PlayersWindow({ session, onMenu }: { session: Session; onMenu?: (name: string, event: ReactMouseEvent) => void }) {
  const info = session.hostInfo;
  return (
    <div className="players-window">
      {info ? (
        <div className="share-card">
          <h3>Joining</h3>
          <p className="hint">Players open one of these in a browser.</p>
          <dl className="share-addresses">
            <dt>This computer</dt>
            <dd>
              <span className="secret">http://127.0.0.1:{info.port}</span>
            </dd>
            {info.lan
              ? info.addresses.map((address) => (
                  <Fragment key={address}>
                    <dt>Your network</dt>
                    <dd>
                      <span className="secret">http://{address}:{info.port}</span>
                    </dd>
                  </Fragment>
                ))
              : null}
            {info.cloud && info.externalV4 ? (
              <>
                <dt>Internet</dt>
                <dd>
                  <span className="secret">http://{info.externalV4}:{info.port}</span>
                </dd>
              </>
            ) : null}
            <dt>Password</dt>
            <dd>{info.publicGame ? <span className="hint">None: a public game, players leave it blank</span> : <span className="secret">{info.password}</span>}</dd>
          </dl>
          <InviteCard session={session} />
        </div>
      ) : null}
      <h3>At the table</h3>
      <ul className="roster-list">
        {session.players.map((seat) => {
          const token = session.map.tokens.find((item) => item.owner === seat.name);
          const state = seatState(seat);
          const controls = session.role === "dm" && seat.role === "player";
          return (
            <li key={seat.id} data-player={seat.id} data-player-name={seat.name} data-role={seat.role} data-state={state || undefined} className={state ? `seat-${state}` : undefined} onContextMenu={controls && onMenu ? (event) => onMenu(seat.name, event) : undefined}>
              <span className="seat-dot" style={{ background: token?.color ?? "#888" }} />
              <span>{seat.name}</span>
              {seat.hand ? <span className="seat-hand" title="Hand raised"><Icon name="raise" size={14} title="Hand raised" /></span> : null}
              {state ? <small className="seat-state">{state === "reconnecting" ? "reconnecting…" : state}</small> : null}
              <span className="seat-role">{seat.role === "dm" ? gmTitle() : "Player"}</span>
              {controls ? (
                <span className="seat-actions">
                  <button type="button" className="ghost icon-button" data-action="ring" aria-label={`Ring ${seat.name}'s bell`} title="Ring bell: a chime and a flash on their screen" disabled={seat.lost} onClick={() => session.ringPlayer(seat.name)}>
                    <Icon name="bell" size={15} />
                  </button>
                  {onMenu ? (
                    <button type="button" className="ghost icon-button" data-action="player-menu" aria-haspopup="menu" aria-label={`More for ${seat.name}`} title="More: View as, Mark away, Kick, Ban" onClick={(event) => onMenu(seat.name, event)}>
                      <Icon name="more" size={15} />
                    </button>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {session.role === "dm" && session.bans.length ? (
        <section className="bans-panel" data-panel="bans">
          <h3>Banned</h3>
          <ul className="accounts-list">
            {session.bans.map((ban) => (
              <li key={`${ban.name}|${ban.address}`} data-ban={ban.name}>
                <Icon name="ban" size={14} />
                <span className="account-name">{ban.name || "(no name)"}</span>
                <small className="hint">{ban.address ? `from ${ban.address} · ` : ""}since {new Date(ban.at).toLocaleDateString()}</small>
                <button type="button" className="ghost" data-action="unban" onClick={() => session.unbanPlayer(ban.name)}>
                  Unban
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {session.role === "dm" ? <AccountsPanel session={session} /> : null}
    </div>
  );
}

// Players' accounts (the GM's, kept by this app for all its campaigns): a
// player's name with an account needs its password to sit down, so no one
// else can take their characters. Make one ahead for a player, set a new
// password for one who forgot theirs (their browsers are signed out), remove one.
function AccountsPanel({ session }: { session: Session }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [makePassword, setMakePassword] = useState("");
  const seatedKey = session.players.map((seat) => seat.name).join("|");
  useEffect(() => session.accountAction({ action: "list" }), [seatedKey]);
  const when = (at: number | null) => (at ? new Date(at).toLocaleDateString() : "never");
  return (
    <section className="accounts-panel" data-panel="accounts">
      <h3>Accounts</h3>
      <p className="hint">A player chooses a password the first time they sit down; after that their name needs it, and their browser remembers them.</p>
      {session.accounts.note ? (
        <p className="hint" role="status">
          Done: {session.accounts.note}.
        </p>
      ) : null}
      {session.accounts.error ? (
        <p className="error-line" role="alert">
          {session.accounts.error}
        </p>
      ) : null}
      <ul className="accounts-list">
        {session.accounts.list.map((account) => (
          <li key={account.name} data-account={account.name}>
            <span className="seat-dot" style={{ background: account.seated ? "#7ccf8a" : "#555" }} title={account.seated ? "At the table" : "Away"} />
            <span className="account-name">{account.name}</span>
            <small className="hint">
              last seen {when(account.seenAt)} · {account.devices} browser{account.devices === 1 ? "" : "s"}
            </small>
            {editing === account.name ? (
              <form
                className="account-reset"
                onSubmit={(event) => {
                  event.preventDefault();
                  session.accountAction({ action: "password", name: account.name, password });
                  setPassword("");
                  setEditing(null);
                }}
              >
                <input type="password" aria-label={`New password for ${account.name}`} value={password} minLength={6} required onChange={(event) => setPassword(event.target.value)} placeholder="New password" />
                <button type="submit">Set</button>
                <button type="button" className="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <span className="account-actions">
                <button type="button" className="ghost" data-action="account-password" onClick={() => setEditing(account.name)} title="Set a new password (a player who forgot theirs); their browsers are signed out">
                  New password
                </button>
                <button
                  type="button"
                  className="ghost"
                  data-action="account-remove"
                  title="Remove the account (their characters keep their name; anyone could sit under it again)"
                  onClick={() => {
                    void askConfirm(`Remove ${account.name}'s account? Anyone could then sit down under that name.`, { ok: "Remove", danger: true }).then((ok) => {
 if (ok) void session.accountAction({ action: "remove", name: account.name });
});
                  }}
                >
                  Remove
                </button>
              </span>
            )}
          </li>
        ))}
        {session.accounts.list.length === 0 ? <li className="hint empty-state">No accounts yet. A player makes one the first time they sit down, or make one here.</li> : null}
      </ul>
      <form
        className="account-create"
        onSubmit={(event) => {
          event.preventDefault();
          session.accountAction({ action: "create", name, password: makePassword });
          setName("");
          setMakePassword("");
        }}
      >
        <input aria-label="New account name" placeholder="Player's name" value={name} maxLength={24} required onChange={(event) => setName(event.target.value)} />
        <input aria-label="New account password" type="password" placeholder="Password" value={makePassword} minLength={6} required onChange={(event) => setMakePassword(event.target.value)} />
        <button type="submit" data-action="account-create">
          Make account
        </button>
      </form>
    </section>
  );
}
