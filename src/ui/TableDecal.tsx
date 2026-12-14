import type { Session } from "../session/useSession";
import { Emblem } from "./Emblem";
import { bundledPicture, useBundledArtwork } from "./bundledArtwork";
import { usePreviewed } from "./pickerPreview";

// The picture on the table's background, for every seat: FG's desktop decal.
// Extracted from DecalPicker so Desktop doesn't statically pull the full Settings/DecalPicker chunk.
export function TableDecal({ session }: { session: Session }) {
  const id = usePreviewed("decal", session.options.decal);
  const builtin = bundledPicture(session.role, "decal", id);
  useBundledArtwork("decal", builtin);
  if (id === "") return null;
  if (id === "kraken") return <Emblem />;
  const url = builtin || session.decalUrl(id);
  // FG's DECALPOS: in the middle, covering the table, or as large as fits (Maelstrom's emblem stays in the middle).
  return url ? <img key={id} className="emblem decal" data-fit={session.options.decalFit ?? "center"} src={url} alt="" draggable={false} /> : <Emblem />;
}
