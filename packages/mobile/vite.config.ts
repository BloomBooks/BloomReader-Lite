import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

// Used only by the tests. Metro builds the app, and resolves @shared through tsconfig.json.
export default defineConfig({
    resolve: {
        alias: {
            "@shared": fileURLToPath(new URL("../shared/src", import.meta.url)),
        },
    },
});
