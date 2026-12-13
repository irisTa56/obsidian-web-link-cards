// Lints with the `recommended` config of Obsidian's eslint-plugin-obsidianmd,
// as Obsidian's sample plugin does; it carries ESLint's and typescript-eslint's
// recommended sets as well. Biome only formats (biome.jsonc).
import obsidianmd from "eslint-plugin-obsidianmd";

export default [
  // ESLint reads no .gitignore: leave out the bundle and Claude Code's nested
  // worktrees, each a full copy of the repository.
  { ignores: ["main.js", ".claude/worktrees/"] },
  ...obsidianmd.configs.recommended,
  {
    // Several of its rules read TypeScript's types.
    files: ["**/*.{ts,mts,cts}"],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.json", "./tsconfig.test.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // node:test's test(), describe() and it() return promises that the runner
    // itself awaits and reports, so the rule against unawaited ones guards
    // nothing in a test file.
    files: ["**/*.test.ts"],
    rules: { "@typescript-eslint/no-floating-promises": "off" },
  },
];
