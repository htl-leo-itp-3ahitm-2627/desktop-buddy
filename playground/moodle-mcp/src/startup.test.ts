import { afterEach, expect, test, vi } from "vitest";
import { type StartupStep, startup } from "./startup.js";

afterEach(() => {
  vi.useRealTimers();
});

test("successful startup clears its timer", async () => {
  vi.useFakeTimers();
  await startup(async (step, signal) => {
    step("authenticating with Moodle");
    expect(signal.aborted).toBe(false);
  });
  expect(vi.getTimerCount()).toBe(0);
});

test("startup failures propagate immediately and clear the timer", async () => {
  vi.useFakeTimers();
  await expect(
    startup(async () => {
      throw new Error("Missing configuration");
    }),
  ).rejects.toThrow("Missing configuration");
  expect(vi.getTimerCount()).toBe(0);
});

test.each<StartupStep>([
  "reading configuration",
  "reading password from OS credential storage",
  "authenticating with Moodle",
  "connecting MCP transport",
])(
  "timeout identifies %s and aborts outstanding requests",
  async (pendingStep) => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const promise = startup(async (step, value) => {
      signal = value;
      step(pendingStep);
      await new Promise(() => {});
    });
    const rejection = expect(promise).rejects.toThrow(
      `Moodle MCP failed: timed out after 5s while ${pendingStep}.`,
    );
    await vi.advanceTimersByTimeAsync(4_999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await rejection;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("initial step identifies configuration reads that stall", async () => {
  vi.useFakeTimers();
  const promise = startup(async () => new Promise(() => {}));
  const rejection = expect(promise).rejects.toThrow("reading configuration");
  await vi.advanceTimersByTimeAsync(5_000);
  await rejection;
});
