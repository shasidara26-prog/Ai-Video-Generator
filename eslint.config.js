import ts from "typescript-eslint";
export default [
  { ignores: ["**/.next/**", "**/next-env.d.ts"] },
  ...ts.configs.recommended,
];
