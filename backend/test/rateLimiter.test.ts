import { expect, test } from "bun:test";
import { QueueFullError, RateLimiter } from "../src/airtable/rateLimiter";

test("never starts more than N jobs per second", async () => {
  const limiter = new RateLimiter(5, 100); // one slot every 200 ms
  const started: number[] = [];
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: 6 }, () => limiter.schedule(async () => started.push(performance.now() - t0))),
  );
  // 6 jobs at 5/s: the 6th can't start before ~1 second.
  expect(started.length).toBe(6);
  expect(started[5]!).toBeGreaterThanOrEqual(950);
  for (let i = 1; i < started.length; i++) expect(started[i]! - started[i - 1]!).toBeGreaterThanOrEqual(190);
});

test("refuses new jobs when the queue is full", async () => {
  const limiter = new RateLimiter(1, 2);
  limiter.pause(10_000); // nothing can run, so jobs stay queued
  void limiter.schedule(async () => 1).catch(() => {});
  void limiter.schedule(async () => 2).catch(() => {});
  await expect(limiter.schedule(async () => 3)).rejects.toBeInstanceOf(QueueFullError);
});
