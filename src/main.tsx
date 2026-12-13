import { restoreUiScale } from "./ui/chatCommands";
// Each person's text size, less motion and colour-safe palette on the page root (Settings > You at the table).
import "./ui/accessibility";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
// These feature styles must precede the desktop overrides (for example the
// portrait hand badge), regardless of which table window is opened first.
import "./table/tokenFx.css";
import "./effects/effects.css";
import "./ui/session.css";
import "./cards/cards.css";
import "./core/frame/herald.css";
import "./bookkeeping/bookkeeping.css";
import "./theater/theater.css";
import "./styles.css";
import "./desktop.css";

// This screen's size (/scaleui), as it was left.
restoreUiScale();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
