/**
 * Waits until every task has finished, whether it succeeded or failed, then rejects with the first failure if any
 * task failed.
 *
 * Promise.all rejects as soon as one task fails, while the others are still running. At startup that would let the
 * app show the book list before the sample book has been added to the collection.
 */
export async function allFinished(tasks: Promise<unknown>[]): Promise<void> {
    for (const result of await Promise.allSettled(tasks)) {
        if (result.status === "rejected") throw result.reason;
    }
}
