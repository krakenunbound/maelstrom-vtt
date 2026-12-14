// Cross-browser safe wrappers for the HTML Popover API (Chrome, Edge, Firefox, Safari/iOS).
// Prevents InvalidStateError or unsupported-selector throws on older WebKit/Firefox builds.

export function isPopoverOpen(element: Element | null | undefined): boolean {
  if (!element) return false;
  try {
    return element.matches(":popover-open");
  } catch {
    return false;
  }
}

export function showPopoverSafe(element: HTMLElement | null | undefined): void {
  if (!element || typeof element.showPopover !== "function") return;
  try {
    if (!isPopoverOpen(element)) element.showPopover();
  } catch {
    /* ignore unsupported or detached element */
  }
}

export function hidePopoverSafe(element: HTMLElement | null | undefined): void {
  if (!element || typeof element.hidePopover !== "function") return;
  try {
    if (isPopoverOpen(element)) element.hidePopover();
  } catch {
    /* ignore */
  }
}

export function hasOpenDialogOrMenuPopover(): boolean {
  if (document.querySelector("[data-quick-search], [data-shortcuts-modal], dialog[open]")) return true;
  try {
    return Boolean(document.querySelector('[role="menu"]:popover-open, [role="dialog"]:popover-open'));
  } catch {
    return false;
  }
}
