import { logger } from "#/log.ts";

/**
 * Starts a task that outlives the request (the response doesn't wait for
 * it); `name` labels its failure in the log.
 */
export type RunInBackground = (name: string, task: () => Promise<void>) => void;

/**
 * Runs the task detached and logs its failure, which must never crash the
 * process.
 */
export const runDetached: RunInBackground = (name, task) => {
    Promise.resolve()
        .then(task)
        .catch((error: unknown) => {
            logger.error({ err: error }, `${name} failed`);
        });
};
