# Luna: Desktop Buddy

Luna is an agentic AI helper for students, optimized for HTL Leonding students, that can integrate in common school software.

![Status](https://img.shields.io/badge/Status-in%20work-orange?style=for-the-badge)
![Class](https://img.shields.io/badge/Class-3AHITM-blue?style=for-the-badge)
![School Year](https://img.shields.io/badge/School%20Year-2026%2F27-green?style=for-the-badge)
![Team Name](https://img.shields.io/badge/Team-Lunatics-red?style=for-the-badge)

## The Team

| Name              | GitHub                                                                   | Role / Focus                                  |
| ----------------- | ------------------------------------------------------------------------ | --------------------------------------------- |
| Benjamin Hartmann | [@BenjaminDerProgrammierer](https://github.com/BenjaminDerProgrammierer) | Project lead, AI-Chat, Integrations           |
| Bernhard Focke    | [@BernhardFocke](https://github.com/BernhardFocke)                       | Design, Integrations                          |
| Tamas Liptak      | [@tamasLiptak](https://github.com/tamasLiptak)                           | Character Design, Character Display, Database |


## What's this about?

### Problems we try to solve

* Different services for tasks like homework, learning for an exam, ... - To-Dos get unorganized
* AI Chat can't answer about specific subjects like a teacher would

### Target Group

Pupils and Students - optimized for HTL Leonding students

### Core Features

- AI Integration - connect ChatGPT, Claude, and more!
- App Integrations - connect Notion, Moodle, WebUntis, and more!
- Character On Desktop - always ready just for you!

### Our unique selling point

We combine different school-related programs and services into a single, always available companion.

### Not part of the project

* no server - we don't save anything about you!

### Goals and Milestones

See [issues](https://github.com/htl-leo-itp-3ahitm-2627/desktop-buddy/issues)

For the full feature list, see [Milestone v0.1](https://github.com/htl-leo-itp-3ahitm-2627/desktop-buddy/milestone/1)

## Planned Tech-Stack

| Area                 | Technology  | new for us? |
| -------------------- | ----------- | ----------- |
| Programming language | TypeScript  | no          |
| Frontend             | React       | no          |
| Desktop Integration  | Electron    | yes         |
| Database             | SQLite      | yes         |

## Getting Started

Install Node.js 26.14.0 (also pinned in `.node-version`) and pnpm 12.26.0. Check
your versions with `node --version` and `pnpm --version`. See the
[Node.js downloads](https://nodejs.org/en/download/) and
[pnpm installation guide](https://pnpm.io/installation).

- **Linux** requires a glibc-based distribution, a graphical Wayland or X11
  session, and Electron runtime libraries including GTK, NSS, and ALSA.
- **Windows** requires Windows 10 or later on x64 or ARM64.
- **macOS** requires macOS 13 or later on Intel or Apple Silicon.

Installation needs access to the npm registry and to GitHub Releases for the
Electron binary.
See the [Electron installation guide](https://www.electronjs.org/docs/latest/tutorial/installation)
and [platform support notes](https://www.electronjs.org/docs/latest/breaking-changes).

From the repository root, run these commands to install the locked dependencies
and launch Luna.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

### Smoke test

1. From a clean checkout, run `pnpm install --frozen-lockfile`, `pnpm check`,
   `pnpm typecheck`, `pnpm test`, and `pnpm build`. Confirm that all five
   commands pass. The unit test command runs once and requires 100% statement,
   branch, function, and line coverage of the Electron app’s TypeScript source.
2. Run `pnpm dev`. Confirm that a small window opens with a solid background,
   normal stacking, and a centered stick figure below the readable Luna label.
   Close the window using the platform's native window controls. On macOS, quit
   Luna after closing the window so you can start the next launch.
3. Run `pnpm exec electron-vite preview` to preview the compiled app. Repeat the
   window and close checks.
4. Record the OS version, desktop session where relevant, and the result for
   each launch.

| OS | Desktop session | Install and checks | Development | Preview |
| --- | --- | --- | --- | --- |
| Arch Linux x86_64 (kernel 7.3.6) | Openbox 3.6.1 on X11 (Xvfb) | Passed | Passed, native close button | Passed, native close button |
| Windows | Pending | Pending | Pending | Pending |
| macOS | Pending | Pending | Pending | Pending |

An additional development launch on Hyprland 0.57.2 (Wayland) rendered the
window in the compositor's tiled layout and closed through its close action.

### Agent Skills

Restore the project’s pinned agent skills from the repository root:

```sh
npx skills install --frozen-lockfile
```
