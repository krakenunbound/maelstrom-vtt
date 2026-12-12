import { useHostRolls as useSharedHostRolls } from "../hostRolls";
import type { Session } from "../../session/useSession";

// Waits for the host's answer to a roll this window asked for.
export function useHostRolls(session: Session) {
  return useSharedHostRolls(session, (label) => `[CHARGEN] ${label}`);
}
