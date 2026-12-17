import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
    globalIgnores(["dist", "public", "mock-data"]),
    {
        files: ["**/*.{ts,tsx,mts}"],
        extends: [
            js.configs.recommended,
            tseslint.configs.recommended,
            reactHooks.configs.flat.recommended,
            reactRefresh.configs.vite(),
        ],
        languageOptions: { globals: globals.browser },
        rules: {
            "no-var": "warn",
            "prefer-const": "warn",
            "no-useless-escape": "off",
            "no-warning-comments": [
                "warn",
                { terms: ["nocommit"], location: "anywhere" },
            ],
            // Downgraded from error to warnings
            "@typescript-eslint/no-empty-function": "warn",
            "@typescript-eslint/no-explicit-any": "warn",
            "@typescript-eslint/no-unused-vars": [
                "warn",
                { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
            ],
            "no-case-declarations": "warn",
            "prefer-rest-params": "warn",
            "prefer-spread": "warn",
        },
    },
]);
