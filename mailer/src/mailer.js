// Checks the booth password (/check) and, with it, sends one booth guest their photos over SMTP (/send). See ../README.md.
// Kept free of Cloudflare imports so tests can pass in their own connect().

const MAX_FILES = 4;
const MAX_CHARS = 14e6; // base64, all files together

const json = (status, body, origin) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin", ...(origin && { "Access-Control-Allow-Origin": origin }) },
});
const oneLine = (s, max) => String(s ?? "").replace(/[^\x20-\x7e]/g, "").slice(0, max);
export const validEmail = (s) => /^[^\s@<>(),;:"\\[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s) && /^[\x21-\x7e]+$/.test(s) && s.length <= 254;

async function sameSecret(a, b) {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = [await h(a), await h(b)];
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}

export async function handle(req, env, connect) {
  const origin = req.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGINS.split(",").includes(origin) ? origin : null;
  if (!allowed) return json(403, { error: "not allowed from this site" });
  const path = new URL(req.url).pathname;
  if (!["/check", "/test", "/send"].includes(path)) return json(404, { error: "not found" }, allowed);
  if (req.method !== "POST") return json(405, { error: "POST only" }, allowed);
  if (env.LIMIT && !(await env.LIMIT.limit({ key: `${path} ${req.headers.get("CF-Connecting-IP")}` })).success) {
    return json(429, { error: "Too many tries at once. Wait a minute and try again." }, allowed);
  }
  if (Number(req.headers.get("Content-Length") || 0) > MAX_CHARS * 1.1) return json(413, { error: "photos are too large" }, allowed);
  let form;
  try { form = await req.formData(); } catch { return json(400, { error: "bad request" }, allowed); }
  const plain = (s) => String(s ?? "").trim().toLowerCase(); // phones like to capitalise
  if (!env.BOOTH_PASSWORD || !(await sameSecret(plain(form.get("password")), plain(env.BOOTH_PASSWORD)))) {
    return json(401, { error: "That password isn't right." }, allowed);
  }
  if (path === "/check") return json(200, { ok: true }, allowed);
  if (path === "/test") { // signs in to the mail account without sending anything
    try { await smtp(connect, env); return json(200, { ok: true }, allowed); } catch (err) { return json(502, { error: reason(err) }, allowed); }
  }
  const to = String(form.get("to") ?? "").trim();
  if (!validEmail(to)) return json(400, { error: "That email address doesn't look right." }, allowed);
  const names = form.getAll("name"), datas = form.getAll("data");
  if (!datas.length || datas.length > MAX_FILES || names.length !== datas.length
    || datas.some((d) => typeof d !== "string" || !d.startsWith("/9j/") || !/^[A-Za-z0-9+/=\r\n]+$/.test(d)) // JPEGs only
    || datas.reduce((n, d) => n + d.length, 0) > MAX_CHARS) {
    return json(400, { error: "bad photos" }, allowed);
  }
  const files = datas.map((d, i) => ({ name: oneLine(names[i], 60).replace(/[^\w.-]/g, "_"), data: d }));
  try {
    await smtp(connect, env, to, message(env, to, oneLine(form.get("event"), 60) || "Roboflow", files));
  } catch (err) {
    console.error("send failed:", String(err.message).replaceAll(to, "<guest>"));
    return json(502, { error: `${reason(err)} You can still download your photos.` }, allowed);
  }
  return json(200, { ok: true }, allowed);
}

/** What went wrong, for staff: which step, and the mail server's status code. Never its full text. */
function reason(err) {
  const [step, rest = ""] = String(err.message).split(": ");
  const code = [rest.match(/^\d{3}/)?.[0], rest.match(/\b[45]\.\d+\.\d+\b/)?.[0]].filter(Boolean).join(" ");
  if (step === "sign-in") return `The sending account's sign-in was refused (${code}).`;
  if (step === "recipient") return `That address was refused (${code}).`;
  if (step === "setup") return `The mail server isn't set up: ${rest}.`;
  return `Couldn't send right now (${code || String(err.message).replace(/\S+@\S+/g, "…").slice(0, 80)}).`;
}

export function message(env, to, event, files) {
  const b = `booth-${crypto.randomUUID()}`;
  return [
    `From: Roboflow Photo Booth <${env.MAIL_FROM || env.SMTP_USER.trim()}>`,
    `To: <${to}>`,
    `Subject: Your ${event} photos`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${env.SMTP_USER.trim().split("@")[1]}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${b}"`,
    "",
    `--${b}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Thanks for stopping by the Roboflow photo booth! Your photos are attached.",
    "",
    "https://roboflow.com",
    "",
    ...files.flatMap((f) => [
      `--${b}`,
      `Content-Type: image/jpeg; name="${f.name}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${f.name}"`,
      "",
      f.data.replace(/\r?\n/g, "\r\n"),
    ]),
    `--${b}--`,
    "",
  ].join("\r\n");
}

/** One message over implicit TLS (port 465). Without `to`, only signs in. */
async function smtp(connect, env, to, msg) {
  const user = env.SMTP_USER?.trim();
  if (!validEmail(user ?? "")) throw new Error("setup: the sending address isn't a full email address");
  if (!env.SMTP_PASSWORD) throw new Error("setup: no App Password");
  const sock = connect({ hostname: env.SMTP_HOST, port: Number(env.SMTP_PORT) }, { secureTransport: "on", allowHalfOpen: false });
  const writer = sock.writable.getWriter(), reader = sock.readable.getReader();
  const enc = new TextEncoder(), dec = new TextDecoder();
  let buf = "";
  const expect = async (code, step) => {
    // a reply can span lines ("250-..."); the last one has a space after the code
    let m;
    while (!(m = buf.match(/^(?:\d{3}-.*\r\n)*(\d{3})(?: .*)?\r\n/))) {
      const { done, value } = await reader.read();
      if (done) throw new Error(`connection closed at ${step}`);
      buf += dec.decode(value, { stream: true });
    }
    buf = buf.slice(m[0].length);
    if (m[1] !== code) throw new Error(`${step}: ${m[0].trim()}`);
  };
  const say = async (line, code, step) => { await writer.write(enc.encode(line + "\r\n")); await expect(code, step); };
  try {
    await expect("220", "greeting");
    await say("EHLO booth.roboflow.com", "250", "EHLO");
    await say(`AUTH PLAIN ${btoa(`\0${user}\0${env.SMTP_PASSWORD.replace(/\s/g, "")}`)}`, "235", "sign-in");
    if (!to) return;
    await say(`MAIL FROM:<${user}>`, "250", "sender");
    await say(`RCPT TO:<${to}>`, "250", "recipient");
    await say("DATA", "354", "DATA");
    await say(msg.replace(/^\./gm, "..") + (msg.endsWith("\r\n") ? "." : "\r\n."), "250", "message");
    await writer.write(enc.encode("QUIT\r\n")).catch(() => {});
  } finally {
    await sock.close?.().catch?.(() => {});
  }
}
