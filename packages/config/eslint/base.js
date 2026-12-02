// @ts-check
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Base flat config for all LeadGrep TypeScript packages.
 * Shared packages must stay framework-agnostic: importing Next.js or app code is forbidden.
 */
export const base = tseslint.config(
  {
    ignores: ["**/dist/**", "**/.next/**", "**/.turbo/**", "**/coverage/**", "**/node_modules/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  prettier,
);

/** Additional guardrails for reusable @leadgrep/* packages. */
export const library = tseslint.config(...base, {
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["next", "next/*", "react", "react-dom"],
            message: "Shared packages must not depend on Next.js/React.",
          },
          { group: ["**/apps/**"], message: "Packages must not import from apps." },
        ],
      },
    ],
  },
});

export default base;
