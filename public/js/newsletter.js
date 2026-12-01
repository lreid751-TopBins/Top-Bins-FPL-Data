/* =========================================================
   Newsletter signup

   Deliberately posts straight to the email provider rather than to our
   own database. The provider already does double opt-in, consent
   records, unsubscribe links and the data-protection obligations that
   come with holding a list of real people's addresses. Taking all of
   that on ourselves, for a list that does not exist yet, would be a lot
   of responsibility bought for very little.

   If the list ever needs to live here - to gate the members-only
   edition against Stripe, say - that is a migration and an edge
   function route, and the form barely changes. It is a later decision,
   not a now one.

   WIRING IT UP: fill in ENDPOINT and FIELD below with the values from
   the provider's embed form, and the section appears. Until then it
   does not render at all, because a signup box that cannot sign anyone
   up is worse than no signup box.
   ========================================================= */
import { field, setButtonLoading, toast } from "./components.js";

/** The provider's public form-submit URL. Public by design - it only
 *  accepts subscribes, so it is safe in a static page. */
const ENDPOINT = "";
/** The field name that provider expects for the address. Kit uses
 *  "email_address", Buttondown and beehiiv use "email". */
const FIELD = "email";

const COPY = {
  eyebrow: "The weekly",
  heading: "One edition a week, before the deadline",
  body:
    "What the numbers actually say this gameweek, what we got wrong last time, and the decisions worth " +
    "thinking twice about. Written by us, not generated.",
  consent: "One email a week. Unsubscribe in one click, from any edition. We never sell or share your address.",
};

function markup() {
  return `<section class="mk-sec" id="newsletter">
    <div class="nl-box">
      <p class="mk-eyebrow">${COPY.eyebrow}</p>
      <h2 class="mk-h2">${COPY.heading}</h2>
      <p class="mk-body nl-body">${COPY.body}</p>
      <form class="nl-form" novalidate>
        ${field({
          id: "nl-email",
          label: "Email",
          type: "email",
          placeholder: "you@example.com",
          autocomplete: "email",
          inputmode: "email",
          required: true,
        })}
        <button class="btn primary nl-submit" type="submit">Get the weekly</button>
      </form>
      <p class="mk-note nl-consent">${COPY.consent}</p>
      <p class="nl-done" hidden role="status"></p>
    </div>
  </section>`;
}

/* Validation is deliberately loose. The only thing worth catching in the
   browser is an obvious typo - "no @ sign", "nothing after the dot".
   Anything stricter rejects real addresses (plus signs, new TLDs, long
   subdomains) and the provider verifies properly anyway. */
function looksLikeEmail(v) {
  const s = String(v || "").trim();
  return s.length > 3 && s.length < 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function setError(form, message) {
  const wrap = form.querySelector(".fld");
  const input = form.querySelector("#nl-email");
  let err = form.querySelector("#nl-email-err");
  if (message) {
    wrap.classList.add("has-error");
    input.setAttribute("aria-invalid", "true");
    if (!err) {
      err = document.createElement("p");
      err.className = "fld-err";
      err.id = "nl-email-err";
      err.setAttribute("role", "alert");
      input.insertAdjacentElement("afterend", err);
    }
    err.textContent = message;
    // The error has to be in aria-describedby or a screen reader reads
    // the field without ever hearing why it was rejected.
    const described = (input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
    if (!described.includes("nl-email-err")) {
      input.setAttribute("aria-describedby", ["nl-email-err", ...described].join(" "));
    }
  } else {
    wrap.classList.remove("has-error");
    input.removeAttribute("aria-invalid");
    err?.remove();
  }
}

export function mountNewsletter(host) {
  if (!ENDPOINT) return false; // not wired up yet - render nothing
  host.insertAdjacentHTML("beforeend", markup());

  const form = host.querySelector(".nl-form");
  const input = form.querySelector("#nl-email");
  const btn = form.querySelector(".nl-submit");
  const done = host.querySelector(".nl-done");

  input.addEventListener("input", () => setError(form, ""));

  form.onsubmit = async (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!looksLikeEmail(value)) {
      setError(form, "That does not look like an email address.");
      input.focus();
      return;
    }
    setError(form, "");
    setButtonLoading(btn, true, "Signing you up…");
    try {
      const body = new FormData();
      body.append(FIELD, value);
      await fetch(ENDPOINT, { method: "POST", body, mode: "no-cors" });
      // no-cors gives an opaque response, so a 4xx is indistinguishable
      // from a 200 here. The provider sends a confirmation email either
      // way, and that email is the real confirmation - saying "check
      // your inbox" is honest about what we actually know.
      form.hidden = true;
      done.hidden = false;
      done.textContent = "Check your inbox - there is a confirmation link waiting.";
    } catch {
      setButtonLoading(btn, false);
      toast("Could not reach the signup service. Try again in a moment.", { kind: "error" });
    }
  };
  return true;
}

const host = document.querySelector("[data-newsletter-host]");
if (host) mountNewsletter(host);
