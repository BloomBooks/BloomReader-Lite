/**
 * Makes a function that runs the tasks given to it one at a time: each starts when the one before has ended, whether
 * that one succeeded or failed. Each call gives its own task's result, or its error, to its caller.
 */
export function serialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
    let last: Promise<unknown> = Promise.resolve();
    return (task) => {
        const result = last.then(task);
        // A task that fails must not stop the ones after it.
        last = result.catch(() => {});
        return result;
    };
}
