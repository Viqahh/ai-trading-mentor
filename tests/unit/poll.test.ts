import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_POLLS, startPolling } from "@/mentor/ui/poll";

const pending = [{ status: "PENDING" }];
const done = [{ status: "COMPLETED" }];

describe("PENDING polling flow (fake timers)", () => {
  afterEach(() => vi.useRealTimers());

  it("transient fetch failures keep polling; stops at terminal state", async () => {
    vi.useFakeTimers();
    const load = vi.fn<() => Promise<{ status: string }[]>>()
      .mockRejectedValueOnce(new Error("network"))
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(done);
    const giveUp = vi.fn();
    startPolling(load, giveUp, 2000);
    await vi.advanceTimersByTimeAsync(2000 * 10);
    expect(load).toHaveBeenCalledTimes(4);
    expect(giveUp).not.toHaveBeenCalled();
  });

  it("always failing: stops after MAX_POLLS and reports ERROR (not silent)", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => {
      throw new Error("down");
    });
    const giveUp = vi.fn();
    startPolling(load, giveUp, 2000);
    await vi.advanceTimersByTimeAsync(2000 * (MAX_POLLS + 5));
    expect(load).toHaveBeenCalledTimes(MAX_POLLS);
    expect(giveUp).toHaveBeenCalledExactlyOnceWith("ERROR");
  });

  it("still PENDING at the limit → LIMIT", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => pending);
    const giveUp = vi.fn();
    startPolling(load, giveUp, 2000);
    await vi.advanceTimersByTimeAsync(2000 * (MAX_POLLS + 5));
    expect(load).toHaveBeenCalledTimes(MAX_POLLS);
    expect(giveUp).toHaveBeenCalledExactlyOnceWith("LIMIT");
  });

  it("custom waiting predicate: keeps polling until a cancelled turn appears and is terminal", async () => {
    vi.useFakeTimers();
    const load = vi.fn<() => Promise<{ status: string; id?: string }[]>>()
      .mockResolvedValueOnce([]) // server has not created the turn yet
      .mockResolvedValueOnce([{ id: "t1", status: "PENDING" }])
      .mockResolvedValueOnce([{ id: "t1", status: "COMPLETED" }]);
    const giveUp = vi.fn();
    const waiting = (turns: { status: string; id?: string }[]) => !turns.some((t) => t.id === "t1" && t.status !== "PENDING");
    startPolling(load, giveUp, 2000, MAX_POLLS, waiting);
    await vi.advanceTimersByTimeAsync(2000 * 10);
    expect(load).toHaveBeenCalledTimes(3);
    expect(giveUp).not.toHaveBeenCalled();
  });

  it("stop (unmount) cancels further loads, also while a load is in flight", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const load = vi.fn(() => new Promise<{ status: string }[]>((r) => (release = () => r(pending))));
    const giveUp = vi.fn();
    const stop = startPolling(load, giveUp, 2000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(load).toHaveBeenCalledTimes(1);
    stop();
    release();
    await vi.advanceTimersByTimeAsync(2000 * 10);
    expect(load).toHaveBeenCalledTimes(1);
    expect(giveUp).not.toHaveBeenCalled();
  });
});
