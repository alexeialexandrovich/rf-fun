import { connect } from "cloudflare:sockets";
import { handle } from "./mailer.js";

export default { fetch: (req, env) => handle(req, env, connect) };
