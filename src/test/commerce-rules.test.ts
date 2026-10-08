// @vitest-environment node
import { createHmac } from "crypto";
import { afterEach, describe, expect, it } from "vitest";
import { countsAsRevenue, effectiveOrderStatus, isValidTaxId, thaiFiscalYear } from "@/lib/commerce-rules";
import { processGatewayWebhook, verifySignature } from "@/lib/payment-gateway.server";

describe("commerce rules", () => {
  it("Thai fiscal year starts 1 October (Asia/Bangkok)", () => {
    expect(thaiFiscalYear(new Date("2026-09-30T16:59:00Z"))).toBe(2569); // 23:59 30 Sep ICT
    expect(thaiFiscalYear(new Date("2026-09-30T17:00:00Z"))).toBe(2570); // 00:00 1 Oct ICT
  });
  it("unpaid order past its deadline is expired", () => {
    const now = new Date("2026-10-08T00:00:00Z");
    expect(effectiveOrderStatus({ status: "pending_payment", expires_at: "2026-10-07T23:59:00Z" }, now)).toBe("expired");
    expect(effectiveOrderStatus({ status: "pending_payment", expires_at: "2026-10-08T00:10:00Z" }, now)).toBe("pending_payment");
  });
  it("only paid orders count as revenue", () => {
    expect(countsAsRevenue("pending_payment")).toBe(false);
    expect(countsAsRevenue("expired")).toBe(false);
    expect(countsAsRevenue("paid")).toBe(true);
  });
  it("tax id is empty or 13 digits", () => {
    expect(isValidTaxId("")).toBe(true);
    expect(isValidTaxId("0994000123456")).toBe(true);
    expect(isValidTaxId("12345")).toBe(false);
  });
});

describe("gateway webhook verification", () => {
  const prev = process.env["PAYMENT_DEMO_WEBHOOK_SECRET"];
  afterEach(() => { if (prev === undefined) delete process.env["PAYMENT_DEMO_WEBHOOK_SECRET"]; else process.env["PAYMENT_DEMO_WEBHOOK_SECRET"] = prev; });
  const raw = JSON.stringify({ id: "e1", type: "charge.succeeded", data: { order_no: "ORD000001", gateway_ref: "r1", amount: 100, currency: "THB" } });

  it("rejects a wrong signature", async () => {
    process.env["PAYMENT_DEMO_WEBHOOK_SECRET"] = "unit-test-secret";
    expect((await processGatewayWebhook("demo", raw, "bad")).status).toBe(401);
    expect((await processGatewayWebhook("demo", raw, null)).status).toBe(401);
  });
  it("rejects a tampered body with the original signature", async () => {
    process.env["PAYMENT_DEMO_WEBHOOK_SECRET"] = "unit-test-secret";
    const sig = createHmac("sha256", "unit-test-secret").update(raw).digest("hex");
    expect(verifySignature("unit-test-secret", raw, sig)).toBe(true);
    expect((await processGatewayWebhook("demo", raw.replace("100", "1"), sig)).status).toBe(401);
  });
  it("is disabled without a secret and for unknown gateways", async () => {
    delete process.env["PAYMENT_DEMO_WEBHOOK_SECRET"];
    expect((await processGatewayWebhook("demo", raw, "x")).status).toBe(503);
    expect((await processGatewayWebhook("omise", raw, "x")).status).toBe(404);
  });
  it("rejects a malformed payload even when signed", async () => {
    process.env["PAYMENT_DEMO_WEBHOOK_SECRET"] = "unit-test-secret";
    const bad = JSON.stringify({ id: "e2", type: "charge.succeeded", data: { order_no: "x", amount: -5 } });
    const sig = createHmac("sha256", "unit-test-secret").update(bad).digest("hex");
    expect((await processGatewayWebhook("demo", bad, sig)).status).toBe(400);
  });
});
