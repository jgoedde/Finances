import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLimiter } from "#/features/brands/limiter.ts";

describe("createLimiter", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("runs at most `maxConcurrent` tasks at once", async () => {
        const limit = createLimiter({ maxConcurrent: 2, maxPerMinute: 100 });
        let running = 0;
        let peak = 0;
        const task = () =>
            limit(async () => {
                running++;
                peak = Math.max(peak, running);
                await new Promise((resolve) => setTimeout(resolve, 100));
                running--;
                return "done";
            });

        const results = Promise.all([task(), task(), task(), task(), task()]);
        await vi.runAllTimersAsync();

        expect(await results).toEqual(Array(5).fill("done"));
        expect(peak).toBe(2);
    });

    it("starts at most `maxPerMinute` tasks within a minute", async () => {
        const limit = createLimiter({ maxConcurrent: 10, maxPerMinute: 3 });
        const started: number[] = [];
        const tasks = Array.from({ length: 5 }, () =>
            limit(() => {
                started.push(Date.now());
                return Promise.resolve();
            }),
        );

        await vi.advanceTimersByTimeAsync(59_999);
        expect(started).toHaveLength(3);
        await vi.advanceTimersByTimeAsync(1);
        await Promise.all(tasks);
        expect(started).toHaveLength(5);
    });

    it("frees the slot when a task fails", async () => {
        const limit = createLimiter({ maxConcurrent: 1, maxPerMinute: 100 });
        const failing = limit(() => Promise.reject(new Error("boom")));
        const next = limit(() => Promise.resolve("next"));

        await expect(failing).rejects.toThrow("boom");
        await expect(next).resolves.toBe("next");
    });
});
