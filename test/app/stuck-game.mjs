// Runs inside of the app, for studio.test.ts: a game gets stuck, and is loaded again. Playwright
// cannot do this. For it, the whole page has crashed when the process of one frame ends.
import { app, BrowserWindow, webContents } from 'electron';

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function waitFor(what, find) {
  for (let tries = 0; tries < 100; tries++) {
    const found = await find();
    if (found) return found;
    await wait(200);
  }
  throw new Error(`This did not happen: ${what}`);
}

const click = (contents, text) =>
  waitFor(`a button "${text}"`, () =>
    contents.executeJavaScript(`(() => {
      const button = [...document.querySelectorAll('button')].find(({ ariaLabel, textContent }) =>
        (ariaLabel ?? textContent).startsWith(${JSON.stringify(text)}));
      button?.click();
      return button !== undefined;
    })()`),
  );

async function test() {
  const window = await waitFor('the window', () => BrowserWindow.getAllWindows()[0]);
  const list = window.webContents;
  await click(list, 'Open ');
  await click(list, 'Trust and open');
  const page = await waitFor('the page around the game', () =>
    webContents.getAllWebContents().find((other) => other !== list),
  );
  const { mainFrame } = page;
  const findGame = (host) => mainFrame.framesInSubtree.find(({ url }) => url.includes(host));
  const game = await waitFor('the page of the game', () => findGame('.localhost'));
  await waitFor('a loaded game', () =>
    mainFrame.executeJavaScript(`document.body.innerText.includes('Start the playtest')`),
  );
  const { osProcessId } = game;
  game.executeJavaScript('setTimeout(() => { for (;;); })').catch(() => undefined);
  await click(page, 'Load the game again');
  const next = await waitFor('a new page', () => findGame('--2.localhost'));
  await click(page, 'Start the playtest');
  await waitFor('a match', () => next.executeJavaScript(`/roll/i.test(document.body.innerText)`));
  await waitFor('the end of the old process', () => {
    try {
      process.kill(osProcessId, 0);
      return false;
    } catch {
      return true;
    }
  });
}

app.whenReady().then(async () => {
  try {
    await test();
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
await import('../../dist/main/main.js');
