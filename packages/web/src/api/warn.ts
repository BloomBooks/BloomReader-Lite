/** A `catch` handler that logs the message and the error as a warning: `.catch(warn("Could not delete it."))`. */
export function warn(message: string): (error: unknown) => void {
    return (error) => console.warn(message, error);
}
