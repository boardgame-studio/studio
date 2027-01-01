# AIDA

AIDA is the AI Design Assistant of the Studio.

## Who has it

**AI comes with the plan of your account.** Hobby and Designer have AIDA, the AI Design Assistant. With the plan Free, or without a sign-in, the Studio shows no AI, and all the rest works. It asks the platform for the plan, and keeps the last answer for when there is no internet.

**Use AI** in the settings turns it off for all games: AIDA stops, its page and all **Ask AIDA** are gone, and nothing goes to Anthropic. What AIDA changed waits until you turn it on again.

**AIDA uses the AI of your plan, or your own key.** Designer has some AI for each month, and you choose before the first use. Then the texts go through the platform, which sends them to Anthropic and stores only what they cost.

The page AIDA and the settings show what is left and when it renews. When little is left, AIDA begins nothing new, and finishes what it does. The Studio never changes to your key by itself.

## How it works on a game

**AIDA works on a copy of the game,** in a temporary folder. The changes are one line, which opens to a line for each file, and a file to its description and its lines. The game gets them when you accept, and you can undo that in the same conversation.

What AIDA reads goes to Anthropic, except files with secrets, such as `.env`. The build, the tests and simulations run code that AIDA wrote, so the app asks before.

**AIDA can suggest another package.** You say yes to each one. It is installed only after you accept the change and choose **Install the packages**.

**A guided start goes from an idea to a first game** in four steps: the design, the rules with a bot, a table to play on, and a playtest. AIDA asks questions, and reads rules that you add as a PDF or a text.

The design is `docs/DESIGN.md`, which you change and approve before there is code. The step is in `.bgs/guide.json`, so you go on where you were after you closed the app. You can leave the guide at any time.

## Conversations

**Conversations are kept,** with the changes that you have not decided yet, in the folder of the app and not in the game: a game from somebody else could otherwise bring a conversation that AIDA takes for yours.

A game opens with the last one, and **Conversations** has the earlier ones. An open change is left out when its file is another one by then.

**A message can refer to the things of a game.** Type `@` and choose, or press **Ask AIDA** where the thing is: a file, a line of code, a build, a result of a simulation or one of its matches, a playtest, a save, or a move of a replay.

The text is `@file:core/src/rules/index.ts#12`, `@sim:`, `@playtest:`, `@save:` or `@build:`. AIDA reads what you refer to with its tools.

## Another agent

**Continue in your own agent** on the page of AIDA goes on in any coding agent, with the designer's own plan, and needs no key here. The Studio copies the request for agents such as Codex, Cursor or Gemini, and new games have an `AGENTS.md`.

For Claude Code, it opens Claude Code in the folder of the game with `claude-cli://open` and a request, and the designer sends it there. The Studio itself never signs in to Claude.

Claude Code changes the real files, so the Studio offers to copy the game before, to the folder `Copies` where new games go, without packages, builds and files with secrets.

The [skills for Boardgame Studio](https://github.com/boardgame-studio/skills) tell an agent how games are made. They also move the step of the guided start, and the Studio follows.
