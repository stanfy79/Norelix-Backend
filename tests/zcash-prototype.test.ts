import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { AddressInfo } from "node:net";
import { createServer, IncomingMessage, Server, ServerResponse } from "node:http";
import express from "express";
import { test } from "node:test";
import { health } from "../src/routes/health.routes";
type ZcashClientModule = typeof import("@nerdcash/zcash-payment-client");
const nativeImport = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<ZcashClientModule>;
import {
  createZcashPaymentService,
  formatZatoshis,
  ZcashIntentRecord,
  ZcashIntentRepository,
  zecToZatoshis,
} from "../src/modules/payment/services/payment.zcash";
import { createZcashPaymentControllers } from "../src/modules/payment/controllers/payment.zcash.controller";
import { createMerchantWebhookSender } from "../src/modules/webhook/webhook.sender";
import { encryptWebhookSecret } from "../src/utils/webhook-secret.crypto";

const testSecret = randomBytes(32).toString("hex");

class MemoryIntentRepository implements ZcashIntentRepository {
  private readonly intents = new Map<string, ZcashIntentRecord>();
  private readonly byAddress = new Map<string, string>();

  async businessExists(businessId: string) {
    return businessId === "business_test_1";
  }

  async createIntent(intent: ZcashIntentRecord) {
    this.intents.set(intent.intentId, { ...intent, processedScannerEventIds: [] });
    this.byAddress.set(intent.receivingWallet, intent.intentId);
    return this.intents.get(intent.intentId)!;
  }

  async findByIntentId(intentId: string) {
    const intent = this.intents.get(intentId) ?? null;
    return intent?.token === "ZEC" && intent.network === "zcashTestnet" ? intent : null;
  }

  setIntentNetwork(intentId: string, network: string) {
    const intent = this.intents.get(intentId);
    if (intent) (intent as unknown as { network: string }).network = network;
  }

  expireIntent(intentId: string) {
    const intent = this.intents.get(intentId);
    if (intent) intent.expiresAt = new Date(Date.now() - 1000);
  }

  async findByAddress(address: string) {
    const intentId = this.byAddress.get(address);
    return intentId ? this.findByIntentId(intentId) : null;
  }

  async recordObservation(address: string, eventId: string, receivedZatoshis: string) {
    const intent = await this.findByAddress(address);
    if (!intent || !["PENDING", "COMPLETED"].includes(intent.status)) return false;
    const eventIds = intent.processedScannerEventIds ?? [];
    if (eventIds.includes(eventId)) return false;
    eventIds.push(eventId);
    intent.processedScannerEventIds = eventIds;
    const current = BigInt(intent.receivedAmountZatoshis);
    const received = BigInt(receivedZatoshis);
    intent.receivedAmountZatoshis = (received > current ? received : current).toString();
    return true;
  }

  async completeIfPaid(address: string, completedAt: Date) {
    const intent = await this.findByAddress(address);
    if (!intent || intent.status !== "PENDING") return null;
    if (intent.expiresAt <= completedAt) return null;
    if (BigInt(intent.receivedAmountZatoshis) < BigInt(intent.expectedAmountZatoshis)) return null;
    intent.status = "COMPLETED";
    intent.completedAt = completedAt;
    return intent;
  }
}

async function readRequestBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function sendJson(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server) {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function createHarness() {
  let sessionNumber = 0;
  const mockScanner = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/payment-session") {
      sendJson(response, 404, { error: "not found" });
      return;
    }
    const body = JSON.parse((await readRequestBody(request)).toString("utf8")) as {
      payment_source: string;
      memo: string;
      amount: string;
    };
    assert.equal(body.payment_source, "zcash");
    assert.match(body.memo, /^zec_/);
    sessionNumber += 1;
    const address = `utest1mock${sessionNumber}`;
    const query = new URLSearchParams({
      amount: body.amount,
      memo: Buffer.from(body.memo, "utf8").toString("base64url"),
    });
    sendJson(response, 200, {
      address,
      qr_text: `zcash:${address}?${query.toString()}`,
      payment_id: sessionNumber.toString(16).padStart(32, "0"),
    });
  });
  const scannerBaseUrl = await listen(mockScanner);
  const { createZcashPaymentClient } = await nativeImport("@nerdcash/zcash-payment-client");
  const scanner = createZcashPaymentClient({ baseUrl: scannerBaseUrl, webhookSecret: testSecret });
  const repository = new MemoryIntentRepository();
  const callbackKey = randomBytes(32).toString("hex");
  const callbackSecret = `sk_${randomBytes(32).toString("hex")}`;
  const sentMerchantWebhooks: Array<{ body: string; signature: string | undefined }> = [];
  const sendMerchantWebhook = createMerchantWebhookSender({
    findBusiness: async () => ({
      webhookUrl: "http://merchant.test/webhook",
      webhookSecretEncrypted: encryptWebhookSecret(callbackSecret, callbackKey),
    }),
    encryptionKey: () => callbackKey,
    wait: async () => undefined,
    fetchImpl: async (_input, init) => {
      sentMerchantWebhooks.push({
        body: String(init?.body),
        signature: new Headers(init?.headers).get("X-Norelix-Signature") ?? undefined,
      });
      return new Response(null, { status: 204 });
    },
  });
  const service = createZcashPaymentService({
    enabled: true,
    scanner,
    repository,
    uuid: (() => {
      let id = 0;
      return () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`;
    })(),
    sendMerchantWebhook,
  });
  const controllers = createZcashPaymentControllers(service);
  const api = express();
  api.use("/api/payment/zcash-webhook", express.raw({ type: "application/json" }));
  api.use(express.json());
  api.post("/api/payment/create-zcash", controllers.createZcashPaymentController);
  api.post("/api/payment/zcash-webhook", controllers.zcashWebhookController);
  api.get("/api/payment/zcash/:intentId", controllers.getZcashPaymentStatusController);
  const apiServer = api.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => apiServer.once("listening", resolve));
  const apiAddress = apiServer.address() as AddressInfo;
  const apiBaseUrl = `http://127.0.0.1:${apiAddress.port}`;

  return {
    apiBaseUrl,
    repository,
    sentMerchantWebhooks,
    callbackSecret,
    async dispose() {
      await Promise.all([close(mockScanner), close(apiServer)]);
    },
  };
}

async function createIntent(harness: Awaited<ReturnType<typeof createHarness>>) {
  const response = await fetch(`${harness.apiBaseUrl}/api/payment/create-zcash`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ amount: "0.01", orderId: "order-mock-1", businessId: "business_test_1" }),
  });
  const body = await response.json() as { intentId: string; address: string; paymentUri: string; amountZatoshis: string };
  assert.equal(response.status, 200);
  return body;
}

async function sendScannerObservation(
  apiBaseUrl: string,
  observation: { event_id: string; payment_source: "zcash"; address: string; total_received: string; observed_at: string },
) {
  const rawBody = Buffer.from(JSON.stringify(observation), "utf8");
  const signature = createHmac("sha256", testSecret).update(rawBody).digest("hex");
  return fetch(`${apiBaseUrl}/api/payment/zcash-webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Signature": signature },
    body: rawBody,
  });
}

test("ZEC amount conversion uses exact integer zatoshis", () => {
  assert.equal(zecToZatoshis("0.01"), 1_000_000n);
  assert.equal(zecToZatoshis("1.00000001"), 100_000_001n);
  assert.equal(formatZatoshis(100_000_001n), "1.00000001");
  for (const amount of ["0", "-1", "1.000000001", "1e-8", 1]) {
    assert.throws(() => zecToZatoshis(amount));
  }
});

test("create-zcash returns the mock scanner's ZIP-321 payment URI", async (t) => {
  const harness = await createHarness();
  t.after(() => harness.dispose());

  const payment = await createIntent(harness);
  assert.equal(payment.amountZatoshis, "1000000");
  assert.match(payment.intentId, /^zec_/);
  assert.match(payment.paymentUri, /^zcash:utest1mock1\?/);
  const uriParams = new URLSearchParams(payment.paymentUri.split("?")[1]);
  assert.equal(uriParams.get("amount"), "0.01");
  assert.equal(Buffer.from(uriParams.get("memo")!, "base64url").toString("utf8"), payment.intentId);
  const stored = await harness.repository.findByIntentId(payment.intentId);
  assert.equal(stored?.status, "PENDING");
  assert.equal(stored?.memo, payment.intentId);
});

test("a signed underpayment updates received zatoshis and stays pending", async (t) => {
  const harness = await createHarness();
  t.after(() => harness.dispose());

  const payment = await createIntent(harness);
  const zeroResponse = await sendScannerObservation(harness.apiBaseUrl, {
    event_id: "event-zero-1",
    payment_source: "zcash",
    address: payment.address,
    total_received: "0",
    observed_at: new Date().toISOString(),
  });
  assert.equal(zeroResponse.status, 200);

  const response = await sendScannerObservation(harness.apiBaseUrl, {
    event_id: "event-underpaid-1",
    payment_source: "zcash",
    address: payment.address,
    total_received: "0.005",
    observed_at: new Date().toISOString(),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, duplicate: false, completed: false });
  const status = await fetch(`${harness.apiBaseUrl}/api/payment/zcash/${payment.intentId}`);
  const body = await status.json() as { status: string; receivedAmountZatoshis: string };
  assert.equal(body.status, "PENDING");
  assert.equal(body.receivedAmountZatoshis, "500000");
  assert.equal(harness.sentMerchantWebhooks.length, 0);
});

test("a signed full payment completes once and duplicate event is ignored", async (t) => {
  const harness = await createHarness();
  t.after(() => harness.dispose());

  const payment = await createIntent(harness);
  const observation = {
    event_id: "event-paid-1",
    payment_source: "zcash" as const,
    address: payment.address,
    total_received: "0.01",
    observed_at: new Date().toISOString(),
  };
  const first = await sendScannerObservation(harness.apiBaseUrl, observation);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { success: true, duplicate: false, completed: true });

  const duplicate = await sendScannerObservation(harness.apiBaseUrl, observation);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), { success: true, duplicate: true, completed: false });
  assert.equal(harness.sentMerchantWebhooks.length, 1);
  const callback = harness.sentMerchantWebhooks[0];
  assert.equal(
    callback.signature,
    createHmac("sha256", harness.callbackSecret).update(callback.body, "utf8").digest("hex"),
  );
  assert.equal(JSON.parse(callback.body).event, "payment.completed");

  const status = await fetch(`${harness.apiBaseUrl}/api/payment/zcash/${payment.intentId}`);
  const body = await status.json() as { status: string; receivedAmountZatoshis: string };
  assert.equal(body.status, "COMPLETED");
  assert.equal(body.receivedAmountZatoshis, "1000000");
});

test("a full payment observed after expiry does not complete", async (t) => {
  const harness = await createHarness();
  t.after(() => harness.dispose());

  const payment = await createIntent(harness);
  harness.repository.expireIntent(payment.intentId);
  const response = await sendScannerObservation(harness.apiBaseUrl, {
    event_id: "event-after-expiry-1",
    payment_source: "zcash",
    address: payment.address,
    total_received: "0.01",
    observed_at: new Date().toISOString(),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, duplicate: false, completed: false });
  assert.equal((await harness.repository.findByIntentId(payment.intentId))?.status, "PENDING");
  assert.equal(harness.sentMerchantWebhooks.length, 0);
});

test("status endpoint hides intents outside ZEC testnet", async (t) => {
  const harness = await createHarness();
  t.after(() => harness.dispose());

  const payment = await createIntent(harness);
  harness.repository.setIntentNetwork(payment.intentId, "arbitrumSepolia");
  const response = await fetch(`${harness.apiBaseUrl}/api/payment/zcash/${payment.intentId}`);
  assert.equal(response.status, 404);
});

test("scanner webhook rejects an invalid signature", async (t) => {
  const harness = await createHarness();
  t.after(() => harness.dispose());

  const payment = await createIntent(harness);
  const response = await fetch(`${harness.apiBaseUrl}/api/payment/zcash-webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Signature": "00".repeat(32) },
    body: JSON.stringify({
      event_id: "bad-signature-event",
      payment_source: "zcash",
      address: payment.address,
      total_received: "0.01",
      observed_at: new Date().toISOString(),
    }),
  });
  assert.equal(response.status, 401);
});

test("health route returns a successful response without booting the full app", async (t) => {
  const healthApp = express();
  healthApp.get("/api/health", health);
  const server = healthApp.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => close(server));
  const address = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { success: boolean }).success, true);
});
