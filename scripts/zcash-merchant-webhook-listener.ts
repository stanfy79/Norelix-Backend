import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const secret = process.env.ZCASH_TEST_MERCHANT_WEBHOOK_SECRET;
const port = Number(process.env.ZCASH_TEST_MERCHANT_WEBHOOK_PORT ?? "3002");
if (!secret) throw new Error("Merchant webhook listener secret is missing");

let verifiedEvents = 0;
const events: Array<{ event: string; intentId?: string; at: string }> = [];

const server = createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/shutdown") {
    response.writeHead(200).end('{"ok":true}');
    server.close();
    return;
  }
  if (request.method === "GET" && request.url === "/status") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ verifiedEvents, events }));
    return;
  }
  if (request.method !== "POST" || request.url !== "/webhook") {
    response.writeHead(404).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks);
  const signature = request.headers["x-norelix-signature"];
  const supplied = Array.isArray(signature) ? signature[0] : signature;
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  if (!supplied || !/^[0-9a-f]{64}$/i.test(supplied) || !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(supplied, "hex"))) {
    response.writeHead(401).end();
    return;
  }
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(raw.toString("utf8")) as Record<string, unknown>; }
  catch { response.writeHead(400).end(); return; }
  if (payload.event === "payment.completed") {
    verifiedEvents += 1;
    events.push({ event: String(payload.event), intentId: typeof payload.intentId === "string" ? payload.intentId : undefined, at: new Date().toISOString() });
  }
  response.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
});

server.listen(port, "127.0.0.1", () => console.log(`Signed merchant webhook listener ready on 127.0.0.1:${port}`));
