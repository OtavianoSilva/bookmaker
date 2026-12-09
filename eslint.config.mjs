import tseslint from "typescript-eslint";

export default [
  { ignores: ["**/.next/**", "**/src/generated/**", "**/*.d.ts", "node_modules/**"] },
  ...tseslint.configs.recommended,
];
