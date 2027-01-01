/** Enter key = move to next field in bill/entry forms (POS, bulk, purchase,
 *  supplier bill, collection, masters...). Never submits the form, so a
 *  fast typist cannot save a half-filled bill by accident. */

const FOCUSABLE =
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([disabled]):not([readonly]),' +
  'select:not([disabled]),textarea:not([disabled]):not([readonly]),' +
  'button[aria-haspopup]:not([disabled]),[role="combobox"]:not([disabled])';

function isVisible(el: HTMLElement): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}

export function focusNextField(from: HTMLElement): boolean {
  const scope =
    from.closest("form") ||
    from.closest('[role="dialog"]') ||
    from.closest("main") ||
    document.body;
  const fields = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isVisible);
  const idx = fields.indexOf(from);
  const next = idx >= 0 ? fields[idx + 1] : fields[0];
  if (!next) {
    from.blur();
    return false;
  }
  next.focus();
  if (next instanceof HTMLInputElement && /^(text|number|tel|search|email|url)$/.test(next.type)) {
    next.select();
  }
  return true;
}

export function initEnterNavigation() {
  if (typeof window === "undefined") return;
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.defaultPrevented || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    // Textarea keeps Enter for a new line; buttons keep their click.
    if (target.tagName === "TEXTAREA" || target.tagName === "BUTTON") return;
    if (target.isContentEditable) return;
    const input = target as HTMLInputElement;
    if (target.tagName === "INPUT") {
      // Password/login keeps natural submit; toggles/files keep native keys.
      if (["password", "checkbox", "radio", "file", "submit", "button", "range", "color"].includes(input.type)) return;
    } else if (target.tagName !== "SELECT") {
      return;
    }
    // An open dropdown/popover owns Enter (select the highlighted option).
    if (target.getAttribute("aria-expanded") === "true") return;
    if (target.closest("[data-radix-popper-content-wrapper]")) return;
    event.preventDefault();
    focusNextField(target);
  });
}
