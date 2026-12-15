// Cursor-safe themed tooltips: replaces native OS `title` tooltips (which Windows/Chromium
// render underneath the cursor hotspot, getting hidden by oversized accessibility pointers)
// with a lightweight element-anchored tooltip placed to the LEFT (for right-sidebar tools)
// or ABOVE the hovered control so even the largest pointer never covers the label.

import { pageZoom } from "./pageZoom";

const SHOW_DELAY_MS = 200;
const GAP = 12;
const MARGIN = 8;

let tipEl: HTMLDivElement | null = null;
let activeEl: HTMLElement | null = null;
let stashedEl: HTMLElement | null = null;
let timer: number | undefined;
let installed = false;

function ensureTip(): HTMLDivElement {
  if (tipEl && tipEl.isConnected) return tipEl;
  const el = document.createElement("div");
  el.className = "maelstrom-tooltip";
  el.setAttribute("role", "tooltip");
  el.setAttribute("aria-hidden", "true");
  document.body.appendChild(el);
  tipEl = el;
  return el;
}

function restoreTitle(el: HTMLElement | null) {
  if (!el) return;
  const orig = el.dataset.msOrigTitle;
  if (orig !== undefined) {
    if (!el.getAttribute("title")) el.setAttribute("title", orig);
    delete el.dataset.msOrigTitle;
  }
  if (stashedEl === el) stashedEl = null;
}

function stashTitle(el: HTMLElement): string {
  if (stashedEl && stashedEl !== el) restoreTitle(stashedEl);
  const current = el.getAttribute("title");
  if (current) {
    el.dataset.msOrigTitle = current;
    el.removeAttribute("title");
    stashedEl = el;
    return current;
  }
  return el.dataset.msOrigTitle ?? "";
}

function hide() {
  if (timer !== undefined) {
    window.clearTimeout(timer);
    timer = undefined;
  }
  if (tipEl) {
    tipEl.classList.remove("show");
    tipEl.setAttribute("aria-hidden", "true");
  }
  restoreTitle(activeEl);
  activeEl = null;
}

function place(target: HTMLElement, text: string) {
  if (!target.isConnected) {
    hide();
    return;
  }
  const el = ensureTip();
  el.textContent = text;
  el.style.left = "-9999px";
  el.style.top = "-9999px";
  el.classList.add("show");
  el.setAttribute("aria-hidden", "false");

  const zoom = pageZoom();
  const rawRect = target.getBoundingClientRect();
  const rawTip = el.getBoundingClientRect();
  const rect = zoom === 1 ? rawRect : { left: rawRect.left / zoom, right: rawRect.right / zoom, top: rawRect.top / zoom, bottom: rawRect.bottom / zoom, width: rawRect.width / zoom, height: rawRect.height / zoom };
  const tip = zoom === 1 ? rawTip : { width: rawTip.width / zoom, height: rawTip.height / zoom };
  const vw = window.innerWidth / zoom;
  const vh = window.innerHeight / zoom;

  const inRightSidebar = Boolean(target.closest(".sidebar, .right-dock")) || rect.right >= vw - 260;

  let x = 0;
  let y = 0;

  if (inRightSidebar && rect.left - tip.width - GAP >= MARGIN) {
    // Place cleanly to the LEFT of right-sidebar buttons: pointers hang down/right, so left is always 100% clear.
    x = rect.left - tip.width - GAP;
    y = rect.top + (rect.height - tip.height) / 2;
  } else if (rect.top - tip.height - GAP >= MARGIN) {
    // Place cleanly ABOVE the button: pointers extend downward from the hotspot, so above is always clear.
    x = rect.left + (rect.width - tip.width) / 2;
    y = rect.top - tip.height - GAP;
  } else if (rect.left - tip.width - GAP >= MARGIN) {
    // Near the top edge: prefer left of the button.
    x = rect.left - tip.width - GAP;
    y = rect.top + (rect.height - tip.height) / 2;
  } else if (rect.right + tip.width + GAP + 44 <= vw) {
    // Top-left corner fallback: place to the right with extra clearance for oversized pointers.
    x = rect.right + GAP + 44;
    y = rect.top + (rect.height - tip.height) / 2;
  } else {
    // Last-resort below with generous vertical clearance for large pointers.
    x = rect.left + (rect.width - tip.width) / 2;
    y = rect.bottom + 44;
  }

  x = Math.max(MARGIN, Math.min(vw - tip.width - MARGIN, x));
  y = Math.max(MARGIN, Math.min(vh - tip.height - MARGIN, y));

  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
}

function findTitled(start: EventTarget | null): HTMLElement | null {
  let node = start instanceof HTMLElement ? start : start instanceof Node ? start.parentElement : null;
  while (node && node !== document.body) {
    if (node.getAttribute("title") || node.dataset.msOrigTitle) return node;
    node = node.parentElement;
  }
  return null;
}

export function hideSmartTooltip() {
  hide();
}

export function installSmartTooltips() {
  if (installed || typeof window === "undefined" || typeof document === "undefined") return;
  installed = true;

  const schedule = (target: HTMLElement, delay: number) => {
    const text = stashTitle(target).trim();
    if (!text) return;
    if (activeEl === target && tipEl?.classList.contains("show")) {
      place(target, text);
      return;
    }
    if (timer !== undefined) window.clearTimeout(timer);
    activeEl = target;
    if (delay <= 0) place(target, text);
    else timer = window.setTimeout(() => activeEl === target && place(target, text), delay);
  };

  document.addEventListener(
    "pointerover",
    (event) => {
      if (event.pointerType === "touch") return;
      const target = findTitled(event.target);
      if (!target) {
        if (activeEl) hide();
        return;
      }
      if (activeEl && activeEl !== target) {
        restoreTitle(activeEl);
        if (tipEl) {
          tipEl.classList.remove("show");
          tipEl.setAttribute("aria-hidden", "true");
        }
      }
      schedule(target, SHOW_DELAY_MS);
    },
    true,
  );

  document.addEventListener(
    "pointerout",
    (event) => {
      if (!activeEl) return;
      const related = event.relatedTarget as Node | null;
      if (related && activeEl.contains(related)) return;
      hide();
    },
    true,
  );

  document.addEventListener(
    "focusin",
    (event) => {
      const target = findTitled(event.target);
      if (target && target.matches(":focus-visible")) schedule(target, 120);
    },
    true,
  );

  document.addEventListener("focusout", () => hide(), true);
  document.addEventListener("pointerdown", () => hide(), true);
  document.addEventListener("scroll", () => hide(), true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
  window.addEventListener("blur", () => hide());
}
