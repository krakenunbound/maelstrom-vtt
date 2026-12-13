import { useEffect, useState, type ComponentType } from "react";

// The browser shares concurrent imports. Keep the resolved component so a
// reopened window renders immediately, without remounting on session updates.
// Suspense held even local first opens on its fallback for about 300 ms.
export function deferredPanel<P extends object>(load: () => Promise<ComponentType<P>>) {
  let cached: ComponentType<P> | undefined;
  return function DeferredPanel(props: P) {
    const [Panel, setPanel] = useState(() => cached);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Panel) return;
      let active = true;
      load().then(component => {
        cached = component;
        if (active) setPanel(() => component);
      }, error => {
        console.error("Could not load interface", error);
        if (active) setFailed(true);
      });
      return () => { active = false; };
    }, [Panel]);
    // Keep the other windows usable even if a panel download fails.
    if (failed) return <p className="hint" role="alert">Could not load this panel. Reopen it to try again.</p>;
    return Panel ? <Panel {...props} /> : <p className="hint" role="status">Loading…</p>;
  };
}
