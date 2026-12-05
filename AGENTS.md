# Project instructions

## Git commits

Create a Git commit only after the user explicitly authorizes that commit.

## GitHub pull request reviews

OpenAI Codex Code Review (`chatgpt-codex-connector`) must review every pull request in depth. Before concluding the review:

1. Read the PR description and any linked issue or specification available to you. Inspect every changed file and trace behavior changes through affected callers, entry points, and tests. Check that the diff fulfills the stated requirements and preserves existing behavior outside the requested change.
2. Walk through relevant edge cases, failure paths, and compatibility risks. For Electron changes, check main, preload, and renderer contracts, IPC validation and permissions, and behavior on Linux, Windows, and macOS where affected. For production TypeScript changes, check that tests assert the changed behavior and that the coverage configuration still enforces the requirements below.
3. Report each actionable issue on the relevant changed line. Explain what triggers it, who or what is affected, and how to fix it or verify the fix. Prioritize findings by impact and state any material verification gaps in the review summary.

## Development

- Use electron-vite for development and builds, TypeScript for the Electron main process and React renderer, and Biome for linting and formatting.
- Use the latest stable Node.js and pnpm when updating the toolchain. Keep the root `pnpm-lock.yaml` in sync and document setup and platform prerequisites in the README.

## Verification

- From a clean checkout, run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm typecheck`, `pnpm test`, and `pnpm build` from the repository root.
- Use Vitest with V8 coverage. Mock Electron for main-process unit tests and use jsdom for renderer unit tests so the suite runs without a graphical session.
- Require `pnpm test` to run once and fail if any test fails or if statement, branch, function, or line coverage falls below 100%. Count all executable production TypeScript and TSX under the root app’s `src/`, including startup entry points and files no test imports. Exclude test files, tooling configuration, generated output, and other projects in the repository.
- For changes affecting native behavior, smoke-test both `pnpm dev` and `pnpm exec electron-vite preview` using the README checklist for Linux, Windows, and macOS. Record the OS, desktop session where relevant, and result for each run.
