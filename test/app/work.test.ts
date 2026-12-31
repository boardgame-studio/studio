import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { describe, expect, it, vi } from 'vitest';
import { startFakeAnthropic } from '../fake-anthropic.js';
import {
  closeSettings,
  createGame,
  getGameFrame,
  holdCommandKey,
  openGame,
  pressKeys,
  openSettings,
  runBgs,
  startStudio,
} from './studio.js';

const show = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages of Dice' }).getByRole('button', { name }).click();

const listFiles = (folder: string) => (existsSync(folder) ? readdirSync(folder) : []);

const simulate = (folder: string, matches: number) => {
  runBgs(folder, 'simulate', '--bots', 'Random,Random', '--matches', String(matches));
};

describe('the page Code', () => {
  it('saves by hand, and never over the change of another program', async () => {
    const folder = createGame();
    const file = path.join(folder, 'game.json');
    const original = readFileSync(file, 'utf8');
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    await show(page, 'Code');
    const editor = page.locator('.monaco-editor').first();
    await editor.getByText('"name"').first().waitFor();
    // The types of the packages are there, so the game has no problems.
    await page.getByText(/^None in \d+ files$/).waitFor();

    const save = page.getByRole('button', { name: 'Save', exact: true });
    const type = async (text: string) => {
      await editor.locator('.view-lines').click();
      await page.keyboard.press('ControlOrMeta+ArrowDown');
      await page.keyboard.insertText(text);
    };
    await type('\n\n');
    // What is not saved stays while another page shows.
    await show(page, 'Builds');
    expect(readFileSync(file, 'utf8')).toBe(original);
    await show(page, 'Code');
    await save.click();
    await page.getByText('Saved', { exact: true }).waitFor();
    const saved = readFileSync(file, 'utf8');
    expect(saved).not.toBe(original);

    await type('\n');
    writeFileSync(file, original);
    await save.click();
    await page.getByText(/^Another program changed a file/).waitFor();
    expect(readFileSync(file, 'utf8')).toBe(original);
    await page.getByRole('button', { name: 'Load it here' }).click();
    await page.getByRole('button', { name: 'Load it', exact: true }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    expect(readFileSync(file, 'utf8')).toBe(original);
  });
});

describe('the keyboard', () => {
  it('leads through the app, and closes a tab but not the Studio', async () => {
    const folder = createGame();
    const studio = await startStudio([folder]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    const press = (keys: string) => pressKeys(studio.app, keys);
    const heading = (name: string) => page.getByRole('heading', { name, exact: true });

    await press('CmdOrCtrl+3');
    await heading('Simulation Lab').waitFor();
    await press('CmdOrCtrl+1');
    const tab = (path: string) => page.getByRole('button', { name: `Close ${path}`, exact: true });
    const files = page.getByRole('navigation', { name: 'Files' });
    await tab('game.json').or(files).first().waitFor();
    // The editor has the focus, and would take some of the keys itself.
    await page.locator('.monaco-editor .view-lines').first().click();
    const tabs = page.getByRole('button', { name: /^Close .+\.\w+$/ });
    const before = await tabs.count();
    expect(before).toBeGreaterThan(0);
    await press('CmdOrCtrl+W');
    await expect.poll(() => tabs.count()).toBe(before - 1);
    // Without a tab, nothing closes.
    await press('CmdOrCtrl+W');
    await press('CmdOrCtrl+W');
    expect(
      await studio.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
    ).toBe(1);

    // Also from inside the game, whose page is not ours.
    await press('CmdOrCtrl+4');
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button').first().focus();
    await press('CmdOrCtrl+K');
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await dialog.waitFor();
    // Without AI there is no page for it.
    expect(await dialog.getByRole('button', { name: /AIDA/ }).count()).toBe(0);
    await dialog.getByRole('button', { name: /^Builds/ }).click();
    await heading('Builds').waitFor();
    await press('CmdOrCtrl+K');
    await dialog.waitFor();
    await press('CmdOrCtrl+K');
    await dialog.waitFor({ state: 'detached' });

    // The command key alone shows what goes with it, and another key hides it.
    const hints = page.getByRole('list', { name: 'Shortcuts' });
    expect(await page.getByTitle(/⌘|Ctrl/).count()).toBe(0);
    await holdCommandKey(studio.app, true);
    await hints.getByText('Your projects').waitFor();
    expect(await page.locator('.menu .keys').first().isVisible()).toBe(true);
    await holdCommandKey(studio.app, false);
    await hints.waitFor({ state: 'detached' });
    await holdCommandKey(studio.app, true);
    await hints.waitFor();
    await press('CmdOrCtrl+2');
    await hints.waitFor({ state: 'detached' });

    await press('CmdOrCtrl+B');
    await page.getByRole('button', { name: 'Open the menu' }).waitFor();
    await press('CmdOrCtrl+B');
    await page.getByRole('button', { name: 'Fold the menu' }).waitFor();
    await press('CmdOrCtrl+Shift+P');
    await studio.list.getByRole('heading', { name: 'Your projects' }).waitFor();
    await expect.poll(() => studio.list.evaluate(() => document.hasFocus())).toBe(true);
    await press('CmdOrCtrl+N');
    await studio.list.getByRole('dialog', { name: 'New game' }).waitFor();
  });
});

describe('the pages Builds and Simulation Lab', () => {
  it('make a build to playtest, and play many matches', async () => {
    const folder = createGame();
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    await show(page, 'Builds');
    await page.getByRole('button', { name: 'Build the game' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('0.1.1').waitFor();
    await dialog.getByRole('button', { name: 'Build 0.1.0' }).click();
    await page.getByText('Version 0.1.0 is ready').waitFor();
    expect(existsSync(path.join(folder, '.bgs/0.1.0/build'))).toBe(true);
    await page.getByRole('button', { name: 'Playtest 0.1.0' }).click();
    await page.locator('iframe[src*="-build-"]').waitFor();

    await show(page, 'Simulation Lab');
    await page.getByLabel('Matches', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Start the simulation' }).click();
    await page.getByRole('button', { name: 'Open the result' }).click();
    await page.getByRole('heading', { name: 'Wins by seat' }).waitFor();
    const results = path.join(folder, '.bgs/0.1.0/simulations');
    expect(listFiles(results)).toEqual([expect.stringMatching(/\.json$/)]);
    // The build plays again, whatever happened to the files meanwhile.
    await page.getByRole('button', { name: 'Simulation Lab', exact: true }).last().click();
    writeFileSync(path.join(folder, 'core/src/rules/index.ts'), 'This is no code.');
    await page.getByRole('combobox', { name: 'Build' }).click();
    await page.getByRole('option', { name: /^0\.1\.0/ }).click();
    await page.getByText('It plays the build 0.1.0').waitFor();
    // It first has to know who can play this build.
    const start = page.getByRole('button', { name: 'Start the simulation' });
    await expect.poll(() => start.getAttribute('aria-disabled')).not.toBe('true');
    await page.getByLabel('Matches', { exact: true }).fill('20');
    await start.click();
    await expect.poll(() => listFiles(results).length, { timeout: 15_000 }).toBe(2);

    const list = page.getByRole('listitem');
    await expect.poll(() => list.count()).toBe(2);
    await list
      .first()
      .getByRole('button', { name: /^Delete / })
      .click();
    await page.getByRole('button', { name: 'Delete it' }).click();
    await expect.poll(() => listFiles(results).length).toBe(1);
    await list
      .first()
      .getByRole('button', { name: /20 matches/ })
      .click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Delete it' }).click();
    await page.getByText('No result yet').waitFor();
    expect(listFiles(results)).toEqual([]);
  });
});

describe('the page Builds', () => {
  it('moves a build to the trash, with all of its version', async () => {
    const folder = createGame();
    runBgs(folder, 'simulate', '--bots', 'Random,Random', '--matches', '2');
    const studio = await startStudio([folder]);
    // Not the trash of whoever runs the tests.
    await studio.app.evaluate(({ shell }) => {
      shell.trashItem = (file) => {
        process.getBuiltinModule('fs').rmSync(file, { recursive: true });
        return Promise.resolve();
      };
    });
    const page = await openGame(studio, '');
    await getGameFrame(page);
    await show(page, 'Builds');
    await page.getByRole('button', { name: 'Playtest 0.1.0' }).click();
    await page.locator('iframe[src*="-build-"]').waitFor();

    await show(page, 'Builds');
    await page.getByRole('button', { name: 'Delete 0.1.0' }).click();
    await page.getByRole('button', { name: 'Delete it' }).click();
    await page.getByText('No build yet').waitFor();
    expect(existsSync(path.join(folder, '.bgs/0.1.0'))).toBe(false);
    expect(existsSync(path.join(folder, 'game.json'))).toBe(true);
    // The page Playtest does not look for a build that is gone.
    await show(page, 'Playtest');
    await page.locator('iframe:not([src*="-build-"])').waitFor();
    await getGameFrame(page);
  });
});

describe('a result of a simulation', () => {
  /** Makes results without the page, which is quicker. */
  it('shows its key matches on the page Replays, with a way back to the result', async () => {
    const folder = createGame();
    simulate(folder, 12);
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    expect(await page.locator('iframe[src*="-build-"]').count()).toBe(0);
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /12 matches/ }).click();
    await page.getByText('Longest').waitFor();
    await page.getByLabel('Another match, by its number').fill('13');
    await page.getByRole('button', { name: 'Watch it' }).click();
    await page.getByText('Choose a number from 1 to 12.').waitFor();
    await page
      .getByRole('button', { name: /^Watch match/ })
      .first()
      .click();
    await page.locator('iframe[src*="-build-"]').waitFor();
    await page.getByText('Replay with 0.1.0').waitFor();
    const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
    const current = menu.locator('[aria-current="page"]');
    expect(await current.locator('.name').textContent()).toBe('Replays');
    await page.getByRole('button', { name: 'Close replay' }).click();

    // The page has the matches of this simulation, and of the others.
    const replays = page.getByRole('region', { name: 'Replays' });
    await replays.getByRole('heading', { name: 'Key matches' }).waitFor();
    await replays
      .getByRole('combobox', { name: 'Simulation' })
      .getByText(/12 matches/)
      .waitFor();
    await replays.getByLabel('Another match, by its number').fill('5');
    await replays.getByRole('button', { name: 'Watch it' }).click();
    await page.getByRole('button', { name: 'Close replay' }).click();
    await replays.getByRole('button', { name: 'Playtests' }).click();
    await replays.getByText('Open a file as a replay').waitFor();
    await replays.getByRole('button', { name: 'Simulations' }).click();
    await replays.getByRole('button', { name: 'Open its result' }).click();
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    expect(await current.locator('.name').textContent()).toBe('Simulation Lab');
    await page.getByRole('button', { name: 'Give it a name' }).click();
    await page.getByRole('textbox', { name: 'Name of this result' }).fill('Before the new dice');
    await page.keyboard.press('Enter');
    await page.locator('.page').getByRole('button', { name: 'Simulation Lab' }).click();
    await page.getByRole('button', { name: /^Before the new dice/ }).waitFor();

    // The build goes back to the one from before, here the files as they are now.
    await show(page, 'Playtest');
    await page.locator('iframe:not([src*="-build-"])').waitFor();
    await getGameFrame(page);
  });

  it('and the replays let a playtest wait, which then goes on', async () => {
    const folder = createGame();
    simulate(folder, 4);
    const page = await openGame(await startStudio([folder]), '');
    const game = await getGameFrame(page);
    await page.getByText('Against yourself').click();
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    // They stay open while the match waits.
    await page.getByRole('button', { name: 'Open the tools' }).click();
    await page.getByText(/^Move 2:/).waitFor();

    // From the replays, back through the menu.
    await show(page, 'Replays');
    await page
      .getByRole('button', { name: /^Watch/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Close replay' }).waitFor();
    await show(page, 'Playtest');
    await page.getByText(/^Move 2:/).waitFor();

    // A match of a simulation has a page of its own, of its build.
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /4 matches/ }).click();
    await page
      .getByRole('button', { name: /^Watch match/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Close replay' }).click();
    await page.getByRole('heading', { name: 'Key matches' }).waitFor();
    await show(page, 'Playtest');
    await page.getByRole('button', { name: 'Leave match' }).waitFor();
    await page.getByText(/^Move 2:/).waitFor();
  });

  it('goes together with others that are selected', async () => {
    const folder = createGame();
    simulate(folder, 4);
    simulate(folder, 5);
    simulate(folder, 6);
    const results = path.join(folder, '.bgs/0.1.0/simulations');
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    await show(page, 'Simulation Lab');
    const row = (matches: number) =>
      page.getByRole('listitem').filter({ hasText: `${matches} matches` });
    await row(4).getByRole('checkbox').check();
    await row(6).getByRole('checkbox').check();
    await page.getByText('2 selected').waitFor();
    await page.getByRole('button', { name: 'Delete 2 results' }).click();
    await page.getByRole('button', { name: 'Delete them' }).click();
    await expect.poll(() => listFiles(results).length).toBe(1);
    await row(5).waitFor();
    await row(4).waitFor({ state: 'detached' });
    await page.getByRole('checkbox').waitFor();
  });

  it('keeps the charts of the game when its build lacks a metric', async () => {
    const folder = createGame();
    simulate(folder, 4);
    const sections = [{ title: 'My charts', show: ['game.newer', 'turns'] }];
    const json = JSON.stringify({ version: 1, sections, others: false });
    writeFileSync(path.join(folder, 'analytics.json'), json);
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /4 matches/ }).click();
    await page.getByText('This build does not measure: game.newer.').waitFor();
    await page.getByRole('heading', { name: 'My charts' }).waitFor();
    expect(await page.getByRole('heading', { name: 'Wins by seat' }).count()).toBe(0);
  });

  it('gets its name before it starts, and another one later', async () => {
    const folder = createGame();
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    await show(page, 'Simulation Lab');
    await page.getByLabel('Name', { exact: true }).fill('Slow dice');
    await page.getByLabel('Matches', { exact: true }).fill('4');
    await page.getByRole('button', { name: 'Start the simulation' }).click();
    // It gets the name also while the designer is somewhere else.
    await show(page, 'Builds');
    await show(page, 'Simulation Lab');
    const row = (name: RegExp) => page.getByRole('listitem').getByRole('button', { name });
    await row(/^Slow dice/).waitFor();
    expect(await page.getByLabel('Name', { exact: true }).inputValue()).toBe('');
    await row(/^Rename Slow dice/).click();
    const dialog = page.getByRole('dialog', { name: 'Rename this result' });
    await dialog.getByLabel('Name').fill('Fast dice');
    await dialog.getByRole('button', { name: 'Save the name' }).click();
    await row(/^Fast dice/).waitFor();
  });

  it('says why a match cannot be shown again', async () => {
    const folder = createGame();
    simulate(folder, 4);
    rmSync(path.join(folder, '.bgs/0.1.0/build'), { recursive: true });
    const page = await openGame(await startStudio([folder]), '');
    await getGameFrame(page);
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /4 matches/ }).click();
    await page
      .getByRole('button', { name: /^Watch match/ })
      .first()
      .click();
    await page.getByRole('alert').getByText('The build 0.1.0 is gone').waitFor();
  });

  it('has its charts beside those of another result', async () => {
    const folder = createGame();
    simulate(folder, 12);
    simulate(folder, 30);
    const studio = await startStudio([folder]);
    const page = await openGame(studio, '');
    await getGameFrame(page);
    // A tool that places windows can make it narrow, and then the charts are one below the other.
    await studio.app.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      window?.setMinimumSize(1360, 480);
      window?.setSize(1360, 860);
    });
    await expect.poll(() => page.evaluate('innerWidth')).toBeGreaterThan(1200);
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /12 matches/ }).click();
    await page.getByRole('combobox', { name: 'Compare this result with' }).click();
    await page.getByRole('option', { name: /30 matches/ }).click();
    // Only the page scrolls. If the window did, the top bar would go away.
    expect(await page.locator('.page').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    expect(await page.evaluate('document.documentElement.scrollHeight - innerHeight')).toBe(0);
    const pair = page.locator('.chart-pair').first();
    const [first, second] = [pair.locator('figure').nth(0), pair.locator('figure').nth(1)];
    await first.getByText('This result').waitFor();
    await first.getByText(/12 matches/).waitFor();
    await second.getByText(/30 matches/).waitFor();
    const [left, right] = [await first.boundingBox(), await second.boundingBox()];
    expect(right?.y).toBe(left?.y);
    expect(right?.x).toBeGreaterThan((left?.x ?? 0) + (left?.width ?? 0));
    // The other result comes first, and then this one again.
    const turn = page.getByRole('button', { name: 'Switch the order' });
    await turn.click();
    await first.getByText(/30 matches/).waitFor();
    await second.getByText(/12 matches/).waitFor();
    await turn.click();
    await first.getByText(/12 matches/).waitFor();
    // The comparison stays while another page is shown.
    await show(page, 'Builds');
    await second.waitFor({ state: 'detached' });
    await show(page, 'Simulation Lab');
    await second.getByText(/30 matches/).waitFor();
  });
});

describe('the page AIDA', () => {
  it('shows a change with its checks, and gives it to the game when the designer accepts', async () => {
    const folder = createGame();
    const file = path.join(folder, 'game.json');
    const original = readFileSync(file, 'utf8');
    const { name } = JSON.parse(original) as { readonly name: string };
    const { url, requests } = await startFakeAnthropic([
      [
        { type: 'text', text: 'I give it another name.' },
        {
          type: 'tool_use',
          name: 'edit_file',
          input: {
            path: 'game.json',
            old_text: `"${name}"`,
            new_text: '"Thunder"',
            summary: 'Has a new name.',
          },
        },
      ],
      [{ type: 'tool_use', name: 'run_checks', input: {} }],
      [{ type: 'text', text: 'It is **Thunder** now.\n\n- One\n- `two_words`' }],
    ]);
    const studio = await startStudio(
      [folder],
      { ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'test' },
      { hasAi: true },
    );
    const page = await openGame(studio, '');
    await getGameFrame(page);
    await show(page, 'AIDA');
    await page.getByLabel('Your message').fill('Find a better name');
    await page.getByRole('button', { name: 'Send' }).click();
    // The copy of the agent works like the game: it builds, and its tests run.
    await page.getByRole('button', { name: 'Run it' }).click();
    await page.locator('strong', { hasText: 'Thunder' }).waitFor();
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain('The build works.');
    const changes = page.getByRole('region', { name: 'Changes' });
    // One line at first, then one for each file, and then the lines of a file.
    expect(await changes.getByText('game.json').count()).toBe(0);
    await changes.getByRole('button', { name: 'Changes in 1 file' }).click();
    expect(await changes.getByText('Thunder').isVisible()).toBe(false);
    await changes.getByText('game.json').click();
    await changes.getByText('Has a new name.').waitFor();
    await changes.getByText('Thunder').waitFor();
    expect(readFileSync(file, 'utf8')).toBe(original);

    await changes.getByRole('button', { name: 'Accept' }).click();
    await page.getByText('In your game now: game.json').waitFor();
    expect(readFileSync(file, 'utf8')).toContain('"Thunder"');
    await page.getByRole('button', { name: 'Undo' }).last().click();
    await page.getByText('You undid the change of game.json.').waitFor();
    expect(readFileSync(file, 'utf8')).toBe(original);

    await page.getByRole('button', { name: 'New conversation' }).click();
    await page.getByText('Find a better name').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Conversations' }).click();
    await page.getByRole('button', { name: /^Find a better name/ }).click();
    await page.locator('strong', { hasText: 'Thunder' }).waitFor();
  });

  it('stops when the designer switches AI off', async () => {
    const { url, requests } = await startFakeAnthropic([
      [{ type: 'tool_use', name: 'run_checks', input: {} }],
      [{ type: 'text', text: 'This must not arrive.' }],
    ]);
    const studio = await startStudio(
      [createGame()],
      { ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'test' },
      { hasAi: true },
    );
    const page = await openGame(studio, '');
    await getGameFrame(page);
    await show(page, 'AIDA');
    await page.getByLabel('Your message').fill('Check it');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('button', { name: 'Run it' }).waitFor();
    await openSettings(page);
    const settings = page.getByRole('switch', { name: 'Use AI' });
    await settings.click();
    await page
      .getByRole('navigation', { name: 'Pages of Dice', includeHidden: true })
      .getByRole('button', { name: 'AIDA', includeHidden: true })
      .waitFor({ state: 'detached' });
    await settings.click();
    await closeSettings(page);
    await show(page, 'AIDA');
    await page.getByText('You stopped it.').waitFor();
    expect(requests).toHaveLength(1);
  });

  it('leads from an idea to a game that can be played', async () => {
    const folder = createGame();
    mkdirSync(path.join(folder, '.bgs'), { recursive: true });
    writeFileSync(path.join(folder, '.bgs/guide.json'), '{"step":"design"}');
    const design = path.join(folder, 'docs/DESIGN.md');
    const { url, requests } = await startFakeAnthropic([
      [
        { type: 'text', text: 'I have two questions.' },
        {
          type: 'tool_use',
          name: 'ask_designer',
          input: {
            questions: [
              {
                kind: 'one',
                question: 'How many players?',
                choices: [
                  { label: 'Two', detail: 'A duel, with much to plan' },
                  { label: 'Two to four', detail: 'More noise, and more waiting' },
                ],
              },
              {
                kind: 'several',
                question: 'What is hidden?',
                choices: [
                  { label: 'The hands', detail: 'You guess what the others have' },
                  { label: 'The deck', detail: 'Nobody can count' },
                ],
              },
              { kind: 'number', question: 'How long?', min: 10, max: 90, step: 5, unit: 'minutes' },
              { kind: 'text', question: 'What should it feel like?' },
              { kind: 'number', question: 'How many rounds?', min: 1, max: 9, step: 1, unit: '' },
            ],
          },
        },
      ],
      [
        {
          type: 'tool_use',
          name: 'write_file',
          input: {
            path: 'docs/DESIGN.md',
            content:
              '# Night Harbor\n\nShips meet **at night**.\n\n## A turn\n\n1. Choose a card.\n2. Show it.\n\n| What | Who sees it |\n| --- | --- |\n| Hand | You |\n',
            summary: 'The rules of the game',
          },
        },
      ],
      [{ type: 'text', text: 'This is the design.' }],
      [
        {
          type: 'tool_use',
          name: 'write_file',
          input: { path: 'docs/notes.md', content: 'Rules\n', summary: 'Some notes' },
        },
      ],
      [{ type: 'text', text: 'The rules are ready.' }],
    ]);
    const studio = await startStudio(
      [folder],
      { ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'test' },
      { hasAi: true },
    );
    const page = await openGame(studio, '');
    const guide = page.getByRole('region', { name: 'First version' });
    await guide.getByText('Describe your idea below').waitFor();
    await page.getByLabel('Your idea').fill('Ships at night');
    await page.getByLabel('Files for AIDA').setInputFiles({
      name: 'old rules.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7'),
    });
    await page.getByRole('button', { name: 'Remove old rules.pdf' }).waitFor();
    await page.getByRole('button', { name: 'Send' }).click();

    const questions = page.getByRole('region', { name: 'Questions of AIDA' });
    await questions.getByLabel('Two to four').check();
    await questions.getByLabel('The hands').check();
    await questions.getByLabel('The deck').check();
    await questions.getByLabel('In your own words: What is hidden?').fill('One card is open');
    await questions.getByRole('slider', { name: 'How long?' }).fill('45');
    await questions.getByLabel('In your own words: What should it feel like?').fill('Tense');
    await questions.getByRole('button', { name: 'Send all answers' }).click();
    const card = page.getByRole('region', { name: 'The design' });
    await card.getByRole('heading', { name: 'Night Harbor' }).waitFor();
    await page.getByText('This is the design.').waitFor();
    expect(JSON.stringify(requests[0])).toContain('application/pdf');
    const answers = JSON.stringify(requests[1]);
    for (const answer of [
      'Two to four',
      'The hands, The deck. One card is open',
      '45 minutes',
      'Tense',
      'You decide.',
    ]) {
      expect(answers).toContain(`Answer: ${answer}`);
    }

    await card.getByRole('button', { name: 'Change it' }).click();
    const text = card.getByLabel('The design, as Markdown');
    await text.fill((await text.inputValue()).replace('Night Harbor', 'Quiet Harbor'));
    await card.getByRole('button', { name: 'Save' }).click();
    await card.getByRole('heading', { name: 'Quiet Harbor' }).waitFor();
    await card.getByRole('button', { name: 'Approve the design' }).click();
    await page.getByRole('button', { name: 'Begin with this step' }).click();
    expect(readFileSync(design, 'utf8')).toContain('# Quiet Harbor');
    await page.getByText('The rules are ready.').waitFor();
    await page.getByRole('button', { name: 'Accept' }).click();
    await guide.getByText('AIDA makes a simple table').waitFor();
    // Each step can be left out, and the last one leads to the table.
    await guide.getByRole('button', { name: 'Play it' }).click();
    await page.getByRole('button', { name: 'Play your game' }).click();
    await page.getByRole('button', { name: 'Start the playtest' }).waitFor();
    expect(existsSync(path.join(folder, '.bgs/guide.json'))).toBe(false);
  });

  it('analyses a result and a comparison with one click', async () => {
    const folder = createGame();
    simulate(folder, 4);
    simulate(folder, 6);
    const { url, requests } = await startFakeAnthropic([
      [{ type: 'text', text: 'It is fair.' }],
      [{ type: 'text', text: 'The second one is longer.' }],
    ]);
    const studio = await startStudio(
      [folder],
      { ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'test' },
      { hasAi: true },
    );
    const page = await openGame(studio, '');
    await getGameFrame(page);
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /, 4 matches/ }).click();
    await page.getByRole('button', { name: 'Analyse this result with AIDA' }).click();
    await page.getByText('It is fair.').waitFor();
    expect(JSON.stringify(requests[0])).toContain('Analyse the simulation');
    // Its message box stays empty.
    expect(await page.getByLabel('Your message').inputValue()).toBe('');
    await show(page, 'Simulation Lab');
    await page.getByRole('combobox', { name: 'Compare this result with' }).click();
    await page.getByRole('option', { name: /6 matches/ }).click();
    await page.getByRole('button', { name: 'Analyse this comparison with AIDA' }).click();
    await page.getByText('The second one is longer.').waitFor();
    const last = JSON.stringify(requests.at(-1));
    expect(last).toContain('Compare the simulations');
    expect(last.match(/- The simulation /g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('talks about the things of the game', async () => {
    const folder = createGame();
    simulate(folder, 4);
    const { url, requests } = await startFakeAnthropic([
      [{ type: 'text', text: Array.from({ length: 60 }, (_, at) => `Line ${at}\n\n`).join('') }],
    ]);
    const studio = await startStudio(
      [folder],
      { ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'test' },
      { hasAi: true },
    );
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByText('Against yourself').click();
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    await page.getByRole('button', { name: 'Ask AIDA', exact: true }).click();
    const message = page.getByLabel('Your message');
    await vi.waitFor(async () => {
      expect(await message.inputValue()).toMatch(/^@playtest:"0\.1\.0\/.+"#1 $/);
    });

    await message.fill('');
    await show(page, 'Replays');
    const replays = page.getByRole('region', { name: 'Replays' });
    await replays.getByRole('button', { name: /^Ask AIDA about/ }).click();
    expect(await message.inputValue()).toMatch(/^@playtest:"0\.1\.0\/.+" $/);
    await message.fill('');
    await show(page, 'Replays');
    await replays.getByRole('button', { name: 'Simulations' }).click();
    await replays.getByLabel('Another match, by its number').fill('3');
    await replays.getByRole('button', { name: 'Watch it' }).click();
    await page.getByRole('button', { name: 'Ask AIDA', exact: true }).click();
    expect(await message.inputValue()).toMatch(/^@sim:.+#3 after move \d+ $/);

    // The message stays while the designer adds something from another page.
    await show(page, 'Simulation Lab');
    await page.getByRole('button', { name: /^Ask AIDA about/ }).click();
    expect(await message.inputValue()).toMatch(/#3 after move \d+ @sim:.+ $/);
    await message.pressSequentially('and @rules/ind');
    await page.getByRole('option', { name: /core\/src\/rules\/index\.ts/ }).waitFor();
    await message.press('Enter');
    expect(await message.inputValue()).toMatch(/and @file:core\/src\/rules\/index\.ts $/);
    await message.press('Enter');
    await page.getByText('Line 59').waitFor();
    expect(JSON.stringify(requests[0])).toContain('Use read_simulation.');

    // The box stays in view, wherever the designer reads.
    await page.getByRole('heading', { name: 'AIDA' }).scrollIntoViewIfNeeded();
    const box = await message.boundingBox();
    const height = await page.evaluate(() => window.innerHeight);
    expect(box && box.y + box.height).toBeLessThan(height);
    await page.getByRole('button', { name: 'index.ts' }).click();
    await page.getByRole('button', { name: 'Close core/src/rules/index.ts' }).waitFor();
  });
});
