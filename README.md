# Boardgame Studio

The app to make board games with Boardgame Studio. It opens the game folders on your computer, and lets you play and examine them while you work.

It is in development, and there is no download yet. The engine, the command line and the packages for games are in [boardgame-studio/core](https://github.com/boardgame-studio/core), also [the decisions about this app](https://github.com/boardgame-studio/core/blob/main/docs/decisions/projects.md).

## Start it

It needs Node.js 24 (`.nvmrc`) and pnpm, for now.

```sh
pnpm install
pnpm start
```

The list shows the same games as `bgs studio`. **New game…** makes one from a small dice game, with the `bgs create` that the app brings, in a new folder of the place that you choose. It starts from that example, or AIDA leads you to a game of your own. The list can be a board or a list, with a search, filters and an order, and looks like the projects on the site. **Remove** takes a game off the list, and can also move its files to the trash. **Add a folder…** adds a game, or a folder with several games. When a game has no packages yet, or asks for others, the Studio offers to install them. Its core must fit the Studio. If it does not, the Studio says what to update.

## How it works

There is one window. A game opens inside it, with a menu like that of a project on the website: Code, Builds, Simulation Lab, Playtest, Replays, Analytics, AIDA and Settings. The app runs the `bgs` that is installed in the game, so each game keeps its own version of the core. What it makes is in the folder of the game, in `.bgs`.

- [The app](docs/APP.md): the window, games and their `bgs`, builds, the account and the keys
- [AIDA](docs/AIDA.md): the AI Design Assistant, the guided start, and other agents
- [The sandbox](docs/SANDBOX.md): what the code of a game may do, and how packages are installed

## Where things are

| Folder                   | What it is                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `src/main`               | The main process: windows, the list, trust, `bgs`, the sandbox, and the lock                                     |
| `src/preload`            | What the pages may ask of the main process (`src/shared/bridge.ts`)                                              |
| `src/pages/list`         | The page with the list of games                                                                                  |
| `src/main/agent`         | AIDA, its tools, its conversations and its copy of a game                                                        |
| `packages/design-system` | The look and the parts that the app, the core and the website share ([README](packages/design-system/README.md)) |
| `src/pages/game`         | The page around a game, which is `@boardgame-studio/studio-pages` of the core, and the other pages of its menu   |
| `src/pages/profile`      | The account, the AI and the settings, on both pages                                                              |
| `src/pages/ui`           | The buttons, fields and colors of the platform's site                                                            |
| `test`, `test/app`       | Tests without the app, and tests that start it                                                                   |

## Work on it

Run `pnpm check` before a merge. The CI runs the same, but only when somebody starts it. `pnpm test:app` starts the real app in the background, so you can go on working. `pnpm test:app:show` shows its windows.

Every change starts with an issue. We do not accept code from outside the project yet, but bug reports and ideas are welcome.

For a security problem, see [SECURITY.md](SECURITY.md).
