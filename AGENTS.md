# Project instructions

## Git commits

Create a Git commit only after the user explicitly authorizes that commit.

## Development

- Use electron-vite for development and builds, TypeScript for the Electron main process and React renderer, and Biome for linting and formatting.
- Use the latest stable Node.js and pnpm when updating the toolchain. Keep the root `pnpm-lock.yaml` in sync and document setup and platform prerequisites in the README.

## Verification

- From a clean checkout, run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm typecheck`, `pnpm test`, and `pnpm build` from the repository root.
- Use Vitest with V8 coverage. Mock Electron for main-process unit tests and use jsdom for renderer unit tests so the suite runs without a graphical session.
- Require `pnpm test` to run once and fail if any test fails or if statement, branch, function, or line coverage falls below 100%. Count all executable production TypeScript and TSX under the root app’s `src/`, including startup entry points and files no test imports. Exclude test files, tooling configuration, generated output, and other projects in the repository.
- For changes affecting native behavior, smoke-test both `pnpm dev` and `pnpm exec electron-vite preview` using the README checklist for Linux, Windows, and macOS. Record the OS, desktop session where relevant, and result for each run.
