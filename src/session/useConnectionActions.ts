import { useCallback } from "react";
import { type HostInput, type JoinInput, type HostInfo, type JoinMessage, savedSignIn, relayTarget, endpoint, cleanAddress, checkPort, plainError } from "./connection";

type ConnectionActions = {
  connect: (url: string, join: JoinMessage, label: string, origin: string) => Promise<void>;
  requireTable: () => Promise<void>;
  setConnecting: (connecting: boolean) => void;
  setError: (error: string | null) => void;
  setHostInfo: (info: HostInfo | null) => void;
};

export function useConnectionActions({ connect, requireTable, setConnecting, setError, setHostInfo }: ConnectionActions) {
  const host = useCallback(
    async (input: HostInput) => {
      setConnecting(true);
      setError(null);
      let started = false;
      try {
        if (!window.kraken) throw new Error("Hosting runs in the Maelstrom VTT app.");
        checkPort(input.port);
        if (!input.lan && !input.cloud) throw new Error("Turn on LAN or Internet.");
        // A missing interface must not start a headless campaign or claim a
        // player seat. Fail through the same path as other Play/Join errors.
        await requireTable();
        const password = input.password.trim();
        const info = await window.kraken.startHost({
          port: input.port,
          password,
          lan: input.lan,
          cloud: input.cloud,
          upnp: Boolean(input.upnp),
          listed: Boolean(input.listed),
          gmName: input.name,
          campaignId: input.campaignId,
        });
        started = true;
        setHostInfo({
          port: info.port,
          addresses: info.addresses,
          v6: info.v6 ?? [],
          externalV4: info.externalV4 ?? "",
          externalV6: info.externalV6 ?? "",
          password,
          publicGame: password.length === 0,
          lan: input.lan,
          cloud: input.cloud,
          campaignId: input.campaignId,
          upnp: info.upnp ?? null,
          invite: info.invite ?? null,
          listed: info.listed ?? null,
        });
        await connect(
          endpoint("127.0.0.1", info.port, "ws"),
          { name: input.name, password, hostToken: info.hostToken },
          `127.0.0.1:${info.port}`,
          endpoint("127.0.0.1", info.port, "http"),
        );
        return null;
      } catch (caught) {
        if (started) await window.kraken?.stopHost().catch(() => undefined);
        setHostInfo(null);
        const message = plainError(caught, "Could not host.");
        setError(message);
        return message;
      } finally {
        setConnecting(false);
      }
    },
    [connect, requireTable, setConnecting, setError, setHostInfo],
  );

  const join = useCallback(
    async (input: JoinInput) => {
      setConnecting(true);
      setError(null);
      try {
        const relay = relayTarget(input.address);
        const address = cleanAddress(input.address);
        if (!relay) checkPort(input.port);
        if (!address) throw new Error("Enter the DM's address.");
        await requireTable();
        const tableKey = relay ? relay.httpOrigin : `${address}:${input.port}`;
        // This browser's sign-in at that table, when it is the same name.
        const kept = savedSignIn(tableKey);
        const token = kept && kept.name.toLowerCase() === input.name.trim().toLowerCase() ? kept.token : "";
        const account = input.accountPassword || token ? { ...(input.accountPassword ? { password: input.accountPassword } : {}), ...(token ? { token } : {}) } : undefined;
        const hostToken = !relay && (address === "127.0.0.1" || address === "localhost") ? new URLSearchParams(window.location.search).get("hostToken") || undefined : undefined;
        await connect(
          endpoint(address, input.port, "ws"),
          { name: input.name, password: input.password, ...(hostToken ? { hostToken } : {}), ...(input.rejoin ? { rejoin: true } : {}), ...(input.reconnectToken ? { reconnectToken: input.reconnectToken } : {}), account },
          tableKey,
          endpoint(address, input.port, "http"),
        );
        return true;
      } catch (caught) {
        setError(plainError(caught, "Could not join."));
        return false;
      } finally {
        setConnecting(false);
      }
    },
    [connect, requireTable, setConnecting, setError, setHostInfo],
  );

  return { host, join };
}
