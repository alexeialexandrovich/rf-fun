// Emailing a guest their photos. Two routes:
//   1. The mail server (mailer/), on booth computers only: staff open the booth
//      once with #mail=<code> and that browser remembers it. The guest types an
//      address and the photos are sent for them.
//   2. Everywhere else, the device's own share sheet, with the photos attached.
// The code keeps the public site from being an open door to our mail account.
// The URL is fixed here, never read from a link, so a link can't redirect photos.

export const MAIL_URL = "https://booth-mailer.alexei-alexandrovich.workers.dev/send";
const KEY = "rf-booth-mail-code";

/** Remember a code passed as #mail=<code> (#mail=off forgets it) and drop it from the address bar. */
export function readMailCode() {
  const m = location.hash.match(/^#mail=([\w-]+)$/);
  try {
    if (m) {
      if (m[1] === "off") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, m[1]);
    }
    return localStorage.getItem(KEY) || "";
  } catch {
    return m && m[1] !== "off" ? m[1] : "";
  } finally {
    if (m) history.replaceState(null, "", location.pathname + location.search);
  }
}

export const validEmail = (s) => /^[^\s@<>(),;:"\\[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s) && s.length <= 254;

export function canShare(files) {
  return !!navigator.canShare?.({ files });
}

/** Base64 in 76-character lines, as email wants it (done here to spare the server). */
async function base64Lines(file) {
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  return url.slice(url.indexOf(",") + 1).match(/.{1,76}/g).join("\r\n");
}

export async function sendMail({ code, to, event, files }) {
  const body = new FormData();
  body.set("code", code);
  body.set("to", to);
  body.set("event", event);
  for (const f of files) {
    body.append("name", f.name);
    body.append("data", await base64Lines(f));
  }
  const res = await fetch(MAIL_URL, { method: "POST", body, signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `mail server error ${res.status}`);
}
