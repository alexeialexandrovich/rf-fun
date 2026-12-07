// The event password, and emailing a guest their photos.
//   Themes with `locked` ask for the password before the booth opens. The mail
//   server (mailer/) checks it, so it is not in this public code. It's asked
//   for on every visit, and kept only until the tab closes. With it, guests type an address and the server emails them.
//   Other themes use the device's own share sheet, with the photos attached.
// The password is what stops strangers sending mail from our account: the server
// wants it with every email, so getting past the screen alone isn't enough.

const SERVER = "https://booth-mailer.alexei-alexandrovich.workers.dev";
const KEY = "rf-booth-password";
try { localStorage.removeItem(KEY); } catch { /* it used to be remembered here for good */ }

export function savedPassword() {
  try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; }
}

export function savePassword(pw) {
  try { pw ? sessionStorage.setItem(KEY, pw) : sessionStorage.removeItem(KEY); } catch { /* private mode: asks again on reload */ }
}

const post = (path, body, s) => fetch(SERVER + path, { method: "POST", body, signal: AbortSignal.timeout(s * 1000) });
const problem = async (res) => (await res.json().catch(() => null))?.error || `mail server error ${res.status}`;

/** Resolves if the password is right, else throws with a message for the person. */
export async function checkPassword(pw) {
  const body = new FormData();
  body.set("password", pw);
  const res = await post("/check", body, 15);
  if (!res.ok) throw new Error(await problem(res));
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

export async function sendMail({ password, to, event, files }) {
  const body = new FormData();
  body.set("password", password);
  body.set("to", to);
  body.set("event", event);
  for (const f of files) {
    body.append("name", f.name);
    body.append("data", await base64Lines(f));
  }
  const res = await post("/send", body, 45);
  if (res.status === 401) savePassword(""); // it changed: ask again on reload
  if (!res.ok) throw new Error(await problem(res));
}
