// Load these together so the first shared map needs no second round trip.
// The launcher uses the camera and drag helpers directly, without the views.
export { WindowProvider } from "./Windows";
export { Desktop } from "./Desktop";
export { MapView } from "../table/MapView";
