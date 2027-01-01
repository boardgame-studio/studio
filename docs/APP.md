# The app

How the window, the pages and the files of a game work.

## The window and the menu

**There is one window.** A game opens inside it, above the list, and goes on when you return to the list. **Stop** ends it there.

**A game has the menu of a project on the platform's site:** Code, Builds, Simulation Lab, Playtest, Replays, Analytics, AIDA and Settings. Analytics shows how the matches on the platform went, once you are signed in and the game has a release there. A match, a simulation, AIDA and what you have not saved go on while you look at another page.

Drag the border of the menu to change its width; past a point, or after a double click, only its icons are left. The menu is the same for all games and pages, and another game opens on the page that was shown.

## Games and their `bgs`

**Each game has a `bgs`, a session and a view of its own.** The app starts the `bgs` that is installed in the game, with `bgs serve` and the Node.js inside Electron.

It ends with the game, with the window, and also when the app crashes. `bgs` opens no port: the app holds one for each game, and passes the connections through a pipe.

**The app and the `bgs` of a game must have the same contract,** `CONTRACT_VERSION` of `@boardgame-studio/studio-protocol`.

**Everything that the app makes for a game is in its folder,** in `.bgs`, with a folder for each version.

## Code, builds and simulations

**Code changes the files in the folder of the game, and only when you save.** When another program changed a file in the meantime, the Studio says so and does not write over it.

A new, copied or deleted file changes the folder at once; deleted ones go to the trash. **Open in…** opens VS Code or Cursor.

**Builds and simulations are those of `bgs`,** which the app runs with the Node.js inside Electron. One runs at a time. Nothing goes to the platform until you choose **Upload**.

The app sends it itself, so no code of the game runs then, and none gets your key. It sends only files that the build lists, and follows no links.

Deleting a build moves all of its version to the trash of your computer: its playtests, saved matches and results too.

In the lists of builds, results, conversations, matches and saves, you can select several and delete them at once.

A simulation plays your files as they are now or an earlier build, in several threads, and shows how far each of them is. Its result has the quickest, the longest, the closest and the clearest match to watch again, and its charts can stand beside those of another result.

## The account and the keys

**Sign in to upload, and to see what is on the platform.** The Studio opens your browser, where you sign in with your account of the site, and gets a token for uploads, their status, and the numbers of your matches. With it, the Studio cannot release, change or delete anything there.

The token is encrypted like the keys, and gone when you sign out; where the system keeps no password, it lasts until the app ends.

Each build and result says whether it is there: a build is the same when its files are, and a result when it started at the same time. An upload key from the site still works without a sign-in.

**The settings of the designer are in the top bar,** beside the account: the sign-in, the AI and the keys, the same for all games. The page Settings in the menu has only what belongs to the game.

The app encrypts the keys for uploads and for Anthropic, with a password that the system keeps, such as in the keychain of macOS. macOS can ask once whether the app may use it. No page gets a key back.

`bgs` in a terminal has its own keys in `~/.boardgame-studio/.env`, as plain text; the app uses them when it has none, and **Encrypt it** moves one into the app. Where the system keeps no password, the keys go to that file too.
