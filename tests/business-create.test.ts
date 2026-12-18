import assert from "node:assert/strict";
import { test } from "node:test";
import { Business } from "../src/database/models/merchant/merchant.business";
import { CreateBusiness } from "../src/database/controllers/merchant/merchant.createBusiness";

test("create-business response includes the new business ID", async () => {
  const originalFindOne = Business.findOne;
  const originalCreate = Business.create;
  let responseBody: Record<string, unknown> | undefined;
  let responseStatus = 0;
  const created: Record<string, unknown>[] = [];

  (Business as any).findOne = async () => null;
  (Business as any).create = async (data: Record<string, unknown>) => {
    created.push(data);
    return data;
  };

  try {
    const response = {
      status(code: number) { responseStatus = code; return this; },
      json(body: Record<string, unknown>) { responseBody = body; return this; },
    };
    await CreateBusiness({ body: { ownerId: "owner-test", businessName: "Live Zcash Test" } } as any, response as any);
    assert.equal(responseStatus, 201);
    assert.equal(typeof created[0]?.id, "string");
    assert.equal(responseBody?.businessId, created[0]?.id);
    assert.equal(responseBody?.success, true);
    assert.equal(responseBody?.message, "Business created successfully!");
    assert.equal(typeof responseBody?.secretKey, "string");
    assert.ok(Object.prototype.hasOwnProperty.call(responseBody ?? {}, "webhookSecret"));
  } finally {
    (Business as any).findOne = originalFindOne;
    (Business as any).create = originalCreate;
  }
});
