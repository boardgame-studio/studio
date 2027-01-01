# The sandbox

The code of a game, its packages and what AIDA writes are programs that nobody has checked. This is how the app keeps them from your computer.

## Opening a game

**Opening a game asks nothing where there is a sandbox.** Without one, the app asks once whether you trust its folder, because its code then runs with your permissions.

**The page of a game is locked in.** It has no internet, and reaches neither other programs on the computer nor the app.

## Programs

**Playtests, builds, tests and simulations run in a sandbox** on macOS and Linux, also those of AIDA. It is [`@anthropic-ai/sandbox-runtime`](https://github.com/anthropic-experimental/sandbox-runtime), and only `src/main/sandbox.ts` knows it.

A program reads the repository of its game, the installed packages and the system, but no `.env`, no `.git` and none of your other files. It has no internet, and writes only `.bgs`, `game.json` and the notes of the tests. So a test cannot write a new snapshot; run it once in a terminal.

Linux needs `bubblewrap`, `socat` and `ripgrep`. There, open the game again when another program replaced a file directly in its folder, such as `game.json`, instead of writing into it.

Where there is no sandbox, as on Windows, the log says so, and the programs run with your permissions. `STUDIO_SANDBOX=off` switches it off.

## Packages

**The app installs the packages of a game itself,** with the pnpm that it brings, so nobody needs a terminal. The installer runs in the sandbox too: it reaches only registry.npmjs.org, writes only the `node_modules` of the game and its own store, and runs no install script and no `.pnpmfile.cjs`.

The versions are those of `pnpm-lock.yaml`. When that file does not fit, the versions are chosen on a copy of the `package.json` files, and the app takes only the new lockfile back.

A package must be a day old, because most hacked ones are found by then; those of `@boardgame-studio` may be newer.

Private packages, packages from other websites, and games that use npm, Yarn or Bun need a terminal. `STUDIO_REGISTRY` names another registry.
