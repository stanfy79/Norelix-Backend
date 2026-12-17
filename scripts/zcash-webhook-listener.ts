import "dotenv/config";
import { createServer } from "node:http";
type ZcashClientModule = typeof import("@nerdcash/zcash-payment-client");
const nativeImport = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<ZcashClientModule>;

const secret = process.env.ZCASH_WEBHOOK_SECRET;
if (!secret) throw new Error("Set ZCASH_WEBHOOK_SECRET in .env before starting the listener");

const port = Number(process.env.ZCASH_TEST_WEBHOOK_PORT ?? "3001");

async function start() {
  const { createZcashPaymentClient } = await nativeImport("@nerdcash/zcash-payment-client");
  const verifier = createZcashPaymentClient({
    baseUrl: process.env.ZCASH_SCANNER_BASE_URL ?? "http://127.0.0.1:8787",
    webhookSecret: secret,
  });

  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/webhook") {
      response.writeHead(404).end();
      return;
    }

    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of request) {
      const buffer = Buffer.from(chunk);
      length += buffer.length;
      if (length > 64 * 1024) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(buffer);
    }

    try {
      const signatureHeader = request.headers["x-signature"];
      const observation = verifier.verifyWebhook(
        Buffer.concat(chunks),
        Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader,
      );
      console.log(JSON.stringify({
        received: true,
        event_id: observation.event_id,
        payment_source: observation.payment_source,
        address: observation.address,
        total_received: observation.total_received,
        observed_at: observation.observed_at,
      }));
      response.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "";
      const status = errorName === "WebhookSignatureError" ? 401
        : errorName === "WebhookPayloadError" ? 400
        : 500;
      response.writeHead(status).end();
    }
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`Local Zcash webhook listener ready on port ${port}`);
  });
}

void start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Failed to start webhook listener");
  process.exitCode = 1;
});
