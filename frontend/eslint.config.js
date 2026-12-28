import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["dist", "coverage"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    // Changing page goes through the router: these ways reload the whole app.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.object.property.name='location'][callee.property.name=/^(assign|replace|reload)$/], CallExpression[callee.object.name='location'][callee.property.name=/^(assign|replace|reload)$/]",
          message: "Reloads the whole app: use useNavigate().",
        },
        {
          selector:
            "AssignmentExpression[left.property.name='location'], AssignmentExpression[left.property.name='href'][left.object.property.name='location'], AssignmentExpression[left.property.name='href'][left.object.name='location']",
          message: "Reloads the whole app: use useNavigate().",
        },
        {
          selector:
            "JSXOpeningElement[name.name='a'] > JSXAttribute[name.name='href'][value.value=/^\\x2F/]",
          message: "Reloads the whole app: use <Link>.",
        },
      ],
    },
  },
  {
    // shadcn files export helpers next to components: allowed in this folder only.
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: { "react-refresh/only-export-components": "off" },
  },
]);
