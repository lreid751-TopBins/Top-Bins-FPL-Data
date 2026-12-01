/* =========================================================
   Shared UI primitives

   Everything in ui.js is FPL-specific - crests, fixture strips,
   sparklines, stat cards. That was right for a site made of eight data
   tabs. The accounts, membership, newsletter and community work adds
   roughly ten screens that are not data tabs, and they need the generic
   pieces the app has never had: dialogs, toasts, avatars, pending
   states, real form fields.

   Built as one set, before those screens exist, for the reason the chart
   refactor taught: five chart functions each grew their own canvas,
   padding and empty state, and the result could not be restyled because
   there was no single place to restyle it. Ten screens built ad hoc
   would go the same way, worse, because a screen is a flow and a chart
   is only a component.

   Everything here draws from the existing CSS variables, so a primitive
   dropped inside a .paper card picks up the matchday-programme surface
   and the same primitive on dark chrome picks that up instead. No
   component needs a light variant of its own.
   ========================================================= */
import { $, $$, esc } from "./ui.js";

const REDUCED_MOTION =
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;

let seq = 0;
const uid = (p) => `${p}-${(seq += 1)}`;

/* ---------------- Form field ----------------
   Label, control, hint and error as one unit, because they have to agree
   with each other: the label's `for`, the hint and error ids in
   aria-describedby, and aria-invalid all have to line up or a screen
   reader announces a field with no name or no error. Done by hand at ten
   call sites, they will not line up at all ten. */
export function field({
  id,
  label,
  type = "text",
  value = "",
  hint = "",
  error = "",
  required = false,
  placeholder = "",
  autocomplete = "",
  inputmode = "",
} = {}) {
  const hintId = hint ? `${id}-hint` : "";
  const errId = error ? `${id}-err` : "";
  const describedBy = [errId, hintId].filter(Boolean).join(" ");
  return `<div class="fld${error ? " has-error" : ""}">
    <label class="fld-label" for="${esc(id)}">${esc(label)}${
      required ? ` <span class="fld-req" aria-hidden="true">*</span>` : ""
    }</label>
    <input class="fld-input" id="${esc(id)}" name="${esc(id)}" type="${esc(type)}"
      value="${esc(value)}"
      ${placeholder ? `placeholder="${esc(placeholder)}"` : ""}
      ${autocomplete ? `autocomplete="${esc(autocomplete)}"` : ""}
      ${inputmode ? `inputmode="${esc(inputmode)}"` : ""}
      ${required ? "required" : ""}
      ${error ? 'aria-invalid="true"' : ""}
      ${describedBy ? `aria-describedby="${describedBy}"` : ""}>
    ${error ? `<p class="fld-err" id="${errId}" role="alert">${esc(error)}</p>` : ""}
    ${hint ? `<p class="fld-hint" id="${hintId}">${esc(hint)}</p>` : ""}
  </div>`;
}

/* ---------------- Avatar ----------------
   Initials on a deterministic fill, so the same person is the same
   colour everywhere without storing anything.

   Six fills, not a generated hue: a hash into the whole colour wheel
   produces unreadable combinations roughly as often as readable ones.
   These six all carry the light ink at 5.65:1 or better. They are also
   ringed in --line, because a dark fill on dark chrome measures only
   1.84:1 against the panel - the ring is what keeps the circle's edge
   visible on any surface, the same trick the chart marks use. */
const AVATAR_FILLS = ["#174663", "#a34224", "#1b6e48", "#7d5c03", "#6b4a8a", "#1f6f6f"];

export function avatarFill(name) {
  const s = String(name || "");
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_FILLS[h % AVATAR_FILLS.length];
}

export function initialsOf(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts.at(-1)[0]).toUpperCase();
}

export function avatar(name, { size = 28 } = {}) {
  const label = String(name || "Unknown");
  return `<span class="avatar" style="width:${size}px;height:${size}px;background:${avatarFill(label)};font-size:${Math.round(
    size * 0.4
  )}px" title="${esc(label)}">
    <span aria-hidden="true">${esc(initialsOf(label))}</span>
    <span class="sr-only">${esc(label)}</span>
  </span>`;
}

/* ---------------- Pending states ----------------
   A spinner says "something is happening"; a skeleton says "something of
   roughly this shape is happening", which stops the layout jumping when
   the content lands. */
export function skeleton({ lines = 3, width = "100%" } = {}) {
  return `<div class="skel" style="max-width:${esc(width)}" aria-hidden="true">
    ${Array.from({ length: lines }, (_, i) => `<span class="skel-line" style="width:${i === lines - 1 ? 62 : 100}%"></span>`).join("")}
  </div>`;
}

/** Puts a button into its pending state and blocks a second submit.
 *  aria-busy and disabled together, because a sighted user needs the
 *  spinner and everyone needs the double-click prevented. */
export function setButtonLoading(el, on, busyLabel = "Working…") {
  if (!el) return;
  if (on) {
    if (!el.dataset.idleLabel) el.dataset.idleLabel = el.textContent.trim();
    el.disabled = true;
    el.setAttribute("aria-busy", "true");
    el.classList.add("is-loading");
    el.textContent = busyLabel;
  } else {
    el.disabled = false;
    el.removeAttribute("aria-busy");
    el.classList.remove("is-loading");
    if (el.dataset.idleLabel) el.textContent = el.dataset.idleLabel;
  }
}

/* ---------------- Toast ----------------
   One live region reused for every message, created once. A fresh
   aria-live node per toast is the classic bug: screen readers only
   announce changes INSIDE a live region that already existed, so a
   region added at the same moment as its text is silent. */
const TOAST_MS = 4200;

function toastHost() {
  if (typeof document === "undefined") return null;
  let host = document.getElementById("toastHost");
  if (!host) {
    host = document.createElement("div");
    host.id = "toastHost";
    host.className = "toast-host";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    document.body.appendChild(host);
  }
  return host;
}

export function toast(message, { kind = "info", ms = TOAST_MS } = {}) {
  const host = toastHost();
  if (!host) return () => {};
  // An error interrupts; everything else waits its turn.
  host.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.textContent = String(message);
  host.appendChild(el);
  const remove = () => {
    if (!el.isConnected) return;
    el.classList.add("out");
    window.setTimeout(() => el.remove(), REDUCED_MOTION ? 0 : 160);
  };
  if (ms > 0) window.setTimeout(remove, ms);
  return remove;
}

/* ---------------- Dialog ----------------
   Native <dialog>, so the focus trap, the Escape key and the inert
   backdrop come from the browser rather than from code that has to be
   right on every screen.

   showModal() is feature-detected because jsdom 29 ships
   HTMLDialogElement without it, so the test harness takes the attribute
   path instead. Same shape as the requestAnimationFrame fallback in
   playerDetail.js. Where the fallback runs, Escape is wired by hand -
   browsers give it free with showModal, jsdom does not. */
let openEl = null;

export function closeDialog(result = null) {
  const el = openEl;
  if (!el) return;
  openEl = null;
  const restore = el._restoreFocus;
  const done = el._onClose;
  if (typeof el.close === "function") el.close();
  else el.removeAttribute("open");
  el.remove();
  // Focus goes back where it came from, or a keyboard user is dumped at
  // the top of the document with no idea where they were.
  if (restore && typeof restore.focus === "function") restore.focus();
  if (done) done(result);
}

export function openDialog({ title, body = "", actions = [], onClose = null, dismissible = true } = {}) {
  if (typeof document === "undefined") return;
  if (openEl) closeDialog(null);

  const titleId = uid("dlg-title");
  const el = document.createElement("dialog");
  el.className = "dlg";
  el.setAttribute("aria-labelledby", titleId);
  el.innerHTML = `
    <form method="dialog" class="dlg-inner">
      <h2 class="dlg-title" id="${titleId}">${esc(title)}</h2>
      <div class="dlg-body">${body}</div>
      <div class="dlg-actions">
        ${actions
          .map(
            (a, i) =>
              `<button type="button" class="btn ${esc(a.variant || "ghost")}" data-dlg-action="${i}">${esc(a.label)}</button>`
          )
          .join("")}
      </div>
    </form>`;
  document.body.appendChild(el);

  el._restoreFocus = document.activeElement;
  el._onClose = onClose;
  openEl = el;

  $$("[data-dlg-action]", el).forEach((b) => {
    b.onclick = () => {
      const a = actions[+b.dataset.dlgAction];
      if (a && typeof a.onClick === "function" && a.onClick() === false) return;
      closeDialog(a ? a.value ?? a.label : null);
    };
  });

  if (typeof el.showModal === "function") {
    el.showModal();
    if (dismissible) {
      // A click on the backdrop lands on the dialog element itself.
      el.addEventListener("click", (e) => { if (e.target === el) closeDialog(null); });
    }
    el.addEventListener("cancel", (e) => {
      if (!dismissible) { e.preventDefault(); return; }
      e.preventDefault();
      closeDialog(null);
    });
  } else {
    el.setAttribute("open", "");
    if (dismissible) {
      el._esc = (e) => { if (e.key === "Escape") closeDialog(null); };
      document.addEventListener("keydown", el._esc);
    }
  }

  const first = $(".dlg-actions .btn", el) || el;
  if (typeof first.focus === "function") first.focus();
  return el;
}

/** A dialog that answers a question, so callers can write
 *  `if (await confirmDialog({...}))` instead of threading callbacks. */
export function confirmDialog({
  title,
  body = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    openDialog({
      title,
      body,
      onClose: (v) => resolve(v === true),
      actions: [
        { label: cancelLabel, variant: "ghost", value: false },
        { label: confirmLabel, variant: danger ? "danger" : "primary", value: true },
      ],
    });
  });
}
