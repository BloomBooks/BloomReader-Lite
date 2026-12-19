/**
 * Simulates the API of C#'s System.IO.Path
 */
export class Path {
    /**
     * Concatenates an array of paths into a single path.
     */
    public static join(...paths: string[]) {
        if (paths.length === 0) {
            return "";
        }

        const ensureEndsWithDirectorySeparator = (path: string) =>
            path.endsWith("/") ? path : path + "/";

        return paths
            .map((path, index) => {
                if (index < paths.length - 1) {
                    // not the last element
                    return ensureEndsWithDirectorySeparator(path);
                } else {
                    // this is the last element
                    return path;
                }
            })
            .join("");
    }
}
