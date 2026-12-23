import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/healthz and /api/readyz", () => {
  it("returns 200 OK with security/privacy headers on /api/healthz", async () => {
    const app = createApp();
    const res = await request(app).get("/api/healthz");

    expect(res.status).toBe(200);
    expect(res.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.body).toMatchObject({
      ok: true,
      service: "branchnook-api",
    });
    expect(typeof res.body.timestamp).toBe("string");
  });

  it("returns 503 when MongoDB is disconnected and 200 when connected on /api/readyz", async () => {
    const app = createApp();
    const disconnectedRes = await request(app).get("/api/readyz");
    expect(disconnectedRes.status).toBe(503);
    expect(disconnectedRes.headers["cache-control"]).toBe("no-store, private");
    expect(disconnectedRes.body).toEqual({ ok: false, db: "down" });

    vi.spyOn(mongoose.connection, "readyState", "get").mockReturnValue(1);
    const connectedRes = await request(app).get("/api/readyz");
    expect(connectedRes.status).toBe(200);
    expect(connectedRes.body).toEqual({ ok: true, db: "up" });
  });
});
