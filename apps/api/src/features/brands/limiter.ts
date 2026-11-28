const MINUTE_MS = 60_000;

/**
 * Runs a task once the limiter has room for it.
 */
export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * Queues tasks so that at most `maxConcurrent` run at once and at most
 * `maxPerMinute` start within any 60 seconds (a sliding window). Tasks
 * start in the order they were queued.
 */
export function createLimiter({
    maxConcurrent,
    maxPerMinute,
}: {
    maxConcurrent: number;
    maxPerMinute: number;
}): Limiter {
    const queue: (() => void)[] = [];
    const starts: number[] = [];
    let running = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function pump() {
        while (queue.length > 0 && running < maxConcurrent) {
            const now = Date.now();
            while (starts.length > 0 && starts[0]! <= now - MINUTE_MS) {
                starts.shift();
            }
            if (starts.length >= maxPerMinute) {
                if (!timer) {
                    timer = setTimeout(
                        () => {
                            timer = undefined;
                            pump();
                        },
                        starts[0]! + MINUTE_MS - now,
                    );
                }
                return;
            }
            starts.push(now);
            running++;
            queue.shift()!();
        }
    }

    return <T>(task: () => Promise<T>) =>
        new Promise<T>((resolve, reject) => {
            queue.push(() => {
                new Promise<T>((run) => run(task()))
                    .then(resolve, reject)
                    .finally(() => {
                        running--;
                        pump();
                    });
            });
            pump();
        });
}
