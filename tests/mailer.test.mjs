import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { Readable, Writable } from "node:stream";
import { handle, validEmail } from "../mailer/src/mailer.js";

const ORIGIN = "https://fun.roboflow.com";
const env = { ALLOWED_ORIGINS: ORIGIN, SMTP_HOST: "127.0.0.1", SMTP_PORT: "0", SMTP_USER: "booth@example.com", SMTP_PASSWORD: "abcd efgh", BOOTH_PASSWORD: "s3cret" };
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);

function req(over = {}, origin = ORIGIN, path = "send") {
  const f = new FormData();
  for (const [k, v] of Object.entries({ password: "s3cret", to: "guest@example.org", event: "NeurIPS\r\nBcc: x@y.z", name: "strip.jpg", data: jpeg.toString("base64").match(/.{1,76}/g).join("\r\n"), ...over })) f.set(k, v);
  return new Request(`https://mailer.test/${path}`, { method: "POST", body: f, headers: { Origin: origin } });
}
const connect = ({ hostname, port }) => {
  const s = net.connect(port, hostname);
  return { readable: Readable.toWeb(s), writable: Writable.toWeb(s), close: async () => s.destroy() };
};
/** A tiny SMTP server; `reject` answers that command with an error. */
async function server(reject) {
  const log = [];
  let body = "", data = false;
  const srv = net.createServer((s) => {
    let buf = "";
    s.on("error", () => {});
    s.write("220 hi\r\n");
    s.on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\r\n")) >= 0;) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (data) {
          if (line === ".") { data = false; s.write("250 ok\r\n"); } else body += line + "\r\n";
          continue;
        }
        log.push(line);
        if (reject && line.startsWith(reject)) s.write("550 no\r\n");
        else if (line.startsWith("EHLO")) s.write("250-hello\r\n250 AUTH PLAIN\r\n");
        else if (line.startsWith("AUTH")) s.write("235 ok\r\n");
        else if (line === "DATA") { data = true; s.write("354 go\r\n"); } else s.write("250 ok\r\n");
      }
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { log, body: () => body, env: { ...env, SMTP_PORT: String(srv.address().port) }, close: () => srv.close() };
}

test("sends the photos to the guest, and only the guest", async () => {
  const s = await server();
  const res = await handle(req(), s.env, connect);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual(s.log.filter((l) => l.startsWith("RCPT")), ["RCPT TO:<guest@example.org>"]);
  assert.equal(Buffer.from(s.log.find((l) => l.startsWith("AUTH")).split(" ")[2], "base64").toString(), "\0booth@example.com\0abcdefgh");
  assert.doesNotMatch(s.body(), /^Bcc:/m, "header injection");
  assert.match(s.body(), /^From: Roboflow Photo Booth <booth@example.com>\r$/m);
  const b64 = s.body().match(/filename="strip.jpg"\r\n\r\n([\s\S]+?)\r\n--/)[1];
  assert.deepEqual(Buffer.from(b64, "base64"), jpeg);
  s.close();
});

test("MAIL_FROM is what the guest sees; the account still signs in as itself", async () => {
  const s = await server();
  assert.equal((await handle(req(), { ...s.env, MAIL_FROM: "events@example.com" }, connect)).status, 200);
  assert.match(s.body(), /^From: Roboflow Photo Booth <events@example.com>\r$/m);
  assert.match(Buffer.from(s.log.find((l) => l.startsWith("AUTH")).split(" ")[2], "base64").toString(), /booth@example.com/);
  s.close();
});

test("refuses wrong codes, other sites, bad addresses and non-photos without connecting", async () => {
  const never = () => assert.fail("connected");
  for (const [r, status] of [
    [req({ password: "nope" }), 401], [req({}, "https://evil.example"), 403], [req({ to: "not an email" }), 400],
    [req({ to: "a@b.co\r\nRCPT TO:<x@y.z>" }), 400], [req({ data: "PGh0bWw+" }), 400],
  ]) assert.equal((await handle(r, env, never)).status, status);
  assert.equal((await handle(req({ password: "" }), { ...env, BOOTH_PASSWORD: "" }, never)).status, 401);
  const limited = { ...env, LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await handle(req(), limited, never)).status, 429);
});

test("a mail failure is reported, not swallowed", async () => {
  const s = await server("RCPT");
  assert.equal((await handle(req(), s.env, connect)).status, 502);
  s.close();
});

test("addresses", () => {
  for (const ok of ["a@b.co", "first.last+tag@sub.example.com.au"]) assert.ok(validEmail(ok), ok);
  for (const bad of ["", "a@b", "a b@c.co", "a@b.co,c@d.co", "<a@b.co>"]) assert.ok(!validEmail(bad), bad);
});

test("/check answers for the password and never sends", async () => {
  const never = () => assert.fail("connected");
  const check = async (password, path = "check") => (await handle(req({ password }, ORIGIN, path), env, never)).status;
  assert.equal(await check("s3cret"), 200);
  assert.equal(await check(" S3cret "), 200, "phones capitalise");
  assert.equal(await check("wrong"), 401);
  assert.equal(await check("s3cret", "other"), 404);
});

test("/test signs in without sending, and names a bad setup", async () => {
  const run = async (e, c = connect) => { const r = await handle(req({}, ORIGIN, "test"), e, c); return [r.status, await r.json()]; };
  const ok = await server();
  assert.equal((await run(ok.env))[0], 200);
  assert.ok(!ok.log.some((l) => /^(MAIL|RCPT|DATA)/.test(l)));
  ok.close();
  const refused = await server("AUTH");
  const [status, body] = await run(refused.env);
  assert.equal(status, 502);
  assert.match(body.error, /sign-in was refused \(550\)/);
  refused.close();
  assert.match((await run({ ...env, SMTP_USER: "booth" }, () => assert.fail("connected")))[1].error, /isn't a full email address/);
});
