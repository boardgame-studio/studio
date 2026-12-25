# Boardgame Studio

The app to make board games with Boardgame Studio. It opens the game folders on your computer, and lets you play and examine them while you work.

It is in development, and there is no download yet. The engine, the command line and the packages for games are in [boardgame-studio/core](https://github.com/boardgame-studio/core), also [the decisions about this app](https://github.com/boardgame-studio/core/blob/main/docs/decisions/projects.md).

## Start it

It needs Node.js 24 (`.nvmrc`) and pnpm, for now.

```sh
pnpm install
pnpm start
```

The list shows the same games as `bgs studio`. **Add a folder…** adds a game, or a folder with several games. The packages of a game must be installed, and its core must fit the Studio. If it does not, the Studio says what to update.

## How it works

- **There is one window.** A game opens inside it, above the list, and goes on when you return to the list. **Stop** ends it there.
- **A game has the menu of a project on the platform's site.** Playtest and Replays exist. The other pages say what they will do. A match goes on while you look at them.
- **Each game has a `bgs`, a session and a view of its own.** The app starts the `bgs` that is installed in the game, with `bgs serve` and the Node.js inside Electron. It ends with the game, with the window, and also when the app crashes.
- **The cog at the top right leads to the settings.** The key for uploads goes to `~/.boardgame-studio/.env`, where `bgs` reads it. No page gets it back.
- **Everything that the app makes for a game is in its folder,** in `.bgs`, with a folder for each version.
- **The app asks once for each game whether you trust its folder.** Opening a game runs its code and its packages with your permissions.
- **The page of a game is locked in.** It has no internet, and reaches neither other programs on the computer nor the app. This holds for the page only, not for `bgs` or the packages of the game.
- **The app and the `bgs` of a game must have the same contract,** `CONTRACT_VERSION` of `@boardgame-studio/studio-protocol`.

| Folder                   | What it is                                                                    |
| ------------------------ | ----------------------------------------------------------------------------- |
| `src/main`               | The main process: windows, the list, trust, `bgs`, and the lock               |
| `src/preload`            | What the pages may ask of the main process (`src/shared/bridge.ts`)           |
| `src/pages/list`         | The page with the list of games                                               |
| `src/pages/settings.tsx` | The settings, for both pages                                                  |
| `src/pages/game`         | The page around a game, which is `@boardgame-studio/studio-pages` of the core |
| `test`, `test/app`       | Tests without the app, and tests that start it                                |

## Work on it

`pnpm check` runs everything that CI runs. `pnpm test:app` starts the real app, so windows appear for a moment.

Every change starts with an issue. We do not accept code from outside the project yet, but bug reports and ideas are welcome.
