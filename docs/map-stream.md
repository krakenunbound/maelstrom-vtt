# Live map updates

A client advertises `mapProtocol: 1` when it joins. A host without this feature can ignore that field and send full maps. A client that omits the field receives the original full maps.

## What each seat sees

The host constructs the seat's view before encoding it. Host-only fields, hidden tokens, the viewer's own asset URLs, fog, preview and scene visibility follow the existing map rules. Each socket owns a separate encoder. It never diffs against another seat's state.

- A full `map` with `mapSerial` starts a sequence. A full map without a serial clears the baseline.
- A `map-change` names the previous serial in `base` and the next serial in `seq`. Its `changed` object replaces complete top-level values. Each `replace` pair contains a token index and the complete replacement row. Removed private fields cannot survive through a partial merge.
- A scene change, a change in GM viewing mode, a removed top-level field or a change in token count triggers a full map. Large baselines fall back to complete maps. The encoder caps retained serialized values at 2,097,152 JavaScript string units per seat.
- The client's reader belongs to its socket. It consumes messages in order even when dice animation delays rendering. A gap or invalid row discards the baseline and requests one `map-resync`. The host coalesces requests and sends a fresh view to the affected sockets. If the map also changed, everyone receives the normal update.

## Checking a change

Run `npm run map-play`. The checks cover sight and fog, in-place edits, redactions, missing frames, a new viewer, resync, and simultaneous old and new clients. The wire test uses a synthetic 100-token map with one hidden token. It moves one visible token twenty times and counts the GM and four players. A legacy viewer provides an independent comparison. The check compares uncompressed map JSON bytes with the full views reconstructed from the same messages. It excludes the initial scene, unrelated messages, protocol headers and transport compression. It measures payload size only. The host still computes and filters each view.
