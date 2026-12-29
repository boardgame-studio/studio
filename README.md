# Boardgame Studio

The app to make board games with Boardgame Studio. It opens the game folders on your computer, and lets you play and examine them while you work.

It is in development, and there is no download yet. The engine, the command line and the packages for games are in [boardgame-studio/core](https://github.com/boardgame-studio/core), also [the decisions about this app](https://github.com/boardgame-studio/core/blob/main/docs/decisions/projects.md).

## Start it

It needs Node.js 24 (`.nvmrc`) and pnpm, for now.

```sh
pnpm install
pnpm start
```

The list shows the same games as `bgs studio`. **New game…** makes one from a small dice game, with the `bgs create` that the app brings, in a new folder of the place that you choose. It starts from that example, or the AI Design Agent leads you to a game of your own. **Add a folder…** adds a game, or a folder with several games. When a game has no packages yet, or asks for others, the Studio offers to install them. Its core must fit the Studio. If it does not, the Studio says what to update.

## How it works

- **There is one window.** A game opens inside it, above the list, and goes on when you return to the list. **Stop** ends it there.
- **A game has the menu of a project on the platform's site:** Code, Playtest, Replays, Builds, Simulation Lab, AI Design Agent and Settings. A match, a simulation, the agent and what you have not saved go on while you look at another page. Drag the border of the menu to change its width; past a point, or after a double click, only its icons are left.
- **Each game has a `bgs`, a session and a view of its own.** The app starts the `bgs` that is installed in the game, with `bgs serve` and the Node.js inside Electron. It ends with the game, with the window, and also when the app crashes. `bgs` opens no port: the app holds one for each game, and passes the connections through a pipe.
- **Code changes the files in the folder of the game, and only when you save.** When another program changed a file in the meantime, the Studio says so and does not write over it. A new, copied or deleted file changes the folder at once; deleted ones go to the trash. **Open in…** opens VS Code or Cursor.
- **Builds and simulations are those of `bgs`,** which the app runs with the Node.js inside Electron. One runs at a time. Nothing goes to the platform until you choose **Upload**. The app sends it itself, so no code of the game runs then, and none gets your key. It sends only files that the build lists, and follows no links. Deleting a build moves all of its version to the trash of your computer: its playtests, saved matches and results too. A simulation plays its matches in several threads, and shows how far each of them is. Its result has the quickest, the longest, the closest and the clearest match to watch again, and its charts can stand beside those of another result.
- **Sign in to upload, and to see what is on the platform.** The Studio opens your browser, where you sign in with your account of the site, and gets a token for uploads and their status. With it, the Studio cannot release, change or delete anything there. The token is encrypted like the keys, and gone when you sign out; where the system keeps no password, it lasts until the app ends. Each build and result says whether it is there: a build is the same when its files are, and a result when it started at the same time. An upload key from the site still works without a sign-in.
- **Settings are in the same menu.** The app encrypts the keys for uploads and for Anthropic, with a password that the system keeps, such as in the keychain of macOS. macOS can ask once whether the app may use it. No page gets a key back. `bgs` in a terminal has its own keys in `~/.boardgame-studio/.env`, as plain text; the app uses them when it has none, and **Encrypt it** moves one into the app. Where the system keeps no password, the keys go to that file too.
- **Everything that the app makes for a game is in its folder,** in `.bgs`, with a folder for each version.
- **Opening a game asks nothing where there is a sandbox.** Without one, the app asks once whether you trust its folder, because its code then runs with your permissions.
- **AI comes with the plan of your account.** Hobby and Designer have the AI Design Agent. With the plan Free, or without a sign-in, the Studio shows no AI, and all the rest works. It asks the platform for the plan, and keeps the last answer for when there is no internet. **Use AI** in the settings turns it off for all games: the agent stops, its page and all **Ask the agent** are gone, and nothing goes to Anthropic. What the agent changed waits until you turn it on again, or close the game.
- **The AI Design Agent works on a copy of the game,** in a temporary folder. Each changed file has a description, a click shows its lines, and the game gets it when you accept. You can undo that until you close the game or start a new conversation. What the agent reads goes to Anthropic, except files with secrets, such as `.env`. The build, the tests and simulations run code that the agent wrote, so the app asks before.
- **A guided start goes from an idea to a first game** in four steps: the design, the rules with a bot, a table to play on, and a playtest. The agent asks questions, and reads rules that you add as a PDF or a text. The design is `docs/DESIGN.md`, which you change and approve before there is code. The step is in `.bgs/guide.json`, so you go on where you were after you closed the app. The conversation is not kept. You can leave the guide at any time.
- **A message can refer to the things of a game.** Type `@` and choose, or press **Ask the agent** where the thing is: a file, a line of code, a build, a result of a simulation or one of its matches, a playtest, a save, or a move of a replay. The text is `@file:core/src/rules/index.ts#12`, `@sim:`, `@playtest:`, `@save:` or `@build:`. The agent reads what you refer to with its tools.
- **The agent uses the AI of your plan, or your own key.** Designer has some AI for each month, and you choose before the first use. Then the texts go through the platform, which sends them to Anthropic and stores only what they cost. The page of the agent and the settings show what is left and when it renews. When little is left, the agent begins nothing new, and finishes what it does. The Studio never changes to your key by itself.
- **Continue in Claude Code** on the page of the agent goes on with the designer's own Claude plan, and needs no key. The Studio opens Claude Code in the folder of the game with `claude-cli://open` and a request, and the designer sends it there. The Studio itself never signs in to Claude. Claude Code changes the real files, so the Studio offers to copy the game before, to the folder `Copies` where new games go, without packages, builds and files with secrets. The [skills for Boardgame Studio](https://github.com/boardgame-studio/skills) tell Claude how games are made. They also move the step of the guided start, and the Studio follows.
- **The agent can suggest another package.** You say yes to each one. It is installed only after you accept the change and choose **Install the packages**.
- **Playtests, builds, tests and simulations run in a sandbox** on macOS and Linux, also those of the agent. It is [`@anthropic-ai/sandbox-runtime`](https://github.com/anthropic-experimental/sandbox-runtime), and only `src/main/sandbox.ts` knows it. A program reads the repository of its game, the installed packages and the system, but no `.env`, no `.git` and none of your other files. It has no internet, and writes only `.bgs`, `game.json` and the notes of the tests. So a test cannot write a new snapshot; run it once in a terminal. Linux needs `bubblewrap`, `socat` and `ripgrep`. There, open the game again when another program replaced a file directly in its folder, such as `game.json`, instead of writing into it. Where there is no sandbox, as on Windows, the log says so, and the programs run with your permissions. `STUDIO_SANDBOX=off` switches it off.
- **The app installs the packages of a game itself,** with the pnpm that it brings, so nobody needs a terminal. The installer runs in the sandbox too: it reaches only registry.npmjs.org, writes only the `node_modules` of the game and its own store, and runs no install script and no `.pnpmfile.cjs`. The versions are those of `pnpm-lock.yaml`. When that file does not fit, the versions are chosen on a copy of the `package.json` files, and the app takes only the new lockfile back. A package must be a day old, because most hacked ones are found by then; those of `@boardgame-studio` may be newer. Private packages, packages from other websites, and games that use npm, Yarn or Bun need a terminal. `STUDIO_REGISTRY` names another registry.
- **The page of a game is locked in.** It has no internet, and reaches neither other programs on the computer nor the app.
- **The app and the `bgs` of a game must have the same contract,** `CONTRACT_VERSION` of `@boardgame-studio/studio-protocol`.

| Folder             | What it is                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `src/main`         | The main process: windows, the list, trust, `bgs`, the sandbox, and the lock                                   |
| `src/preload`      | What the pages may ask of the main process (`src/shared/bridge.ts`)                                            |
| `src/pages/list`   | The page with the list of games                                                                                |
| `src/main/agent`   | The AI Design Agent, its tools and its copy of a game                                                          |
| `src/pages/game`   | The page around a game, which is `@boardgame-studio/studio-pages` of the core, and the other pages of its menu |
| `src/pages/ui`     | The buttons, fields and colors of the platform's site                                                          |
| `test`, `test/app` | Tests without the app, and tests that start it                                                                 |

## Work on it

Run `pnpm check` before a merge. The CI runs the same, but only when somebody starts it. `pnpm test:app` starts the real app, so windows appear for a moment.

Every change starts with an issue. We do not accept code from outside the project yet, but bug reports and ideas are welcome.
