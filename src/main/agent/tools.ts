import { rm, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { z } from '@boardgame-studio/sdk';
import { findPackage, Problem } from '@boardgame-studio/studio-project';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { findBgs, findReport, findTests } from '../commands.js';
import { isText } from '../game-files.js';
import { findTypeChecks } from '../packages.js';
import { findSandboxProblem, type GameProgram } from '../sandbox.js';
import type { DesignQuestion } from '../../shared/work.js';
import type { GameCopy } from './game-copy.js';
import { listOutputs, readOutput } from './outputs.js';

/** How much one answer of a tool may have, in characters. */
const LONGEST_ANSWER = 60_000;
const MOST_FOUND = 200;
const MOST_LISTED = 50;

/** Runs a program with the packages of the game, and gives what it said. */
export type Run = (
  program: Omit<GameProgram, 'packagesOf'>,
  signal: AbortSignal,
) => Promise<{ readonly code: number | null; readonly log: string }>;

export interface ToolContext {
  readonly copy: GameCopy;
  /** The folder of the game itself, for the results of simulations. */
  readonly gameFolder: string;
  readonly run: Run;
  readonly signal: AbortSignal;
  /** Asks the designer. Throws when they say no. */
  readonly ask: (kind: 'run' | 'package', title: string, text: string) => Promise<void>;
  /** Gives the answers of the designer, in the order of the questions. */
  readonly askQuestions: (questions: readonly DesignQuestion[]) => Promise<readonly string[]>;
  readonly onChecked: (passed: boolean) => void;
  /** `summary` says what the change of the file does. */
  readonly onEdit: (path: string, summary: string) => void;
}

interface AgentTool<T> {
  readonly description: string;
  readonly input: z.ZodType<T>;
  /** What the conversation shows. */
  readonly title: (input: T) => string;
  readonly use: (input: T, context: ToolContext) => Promise<string>;
}

const define = <T>(tool: AgentTool<T>): AgentTool<T> => tool;
const file = z
  .string()
  .describe('The path from the folder of the game, such as core/src/rules/index.ts');

/** What the designer should know before the code of the agent runs. */
async function describeRisk(): Promise<string> {
  const problem = await findSandboxProblem();
  return problem === null
    ? 'It runs the code that AIDA wrote, in a sandbox: without internet, and without your other files.'
    : `It runs the code that AIDA wrote, with your permissions on this computer. You can read the changes below first. ${problem}`;
}

const summary = z
  .string()
  .min(1)
  .describe(
    'What all your changes of this file do for the game, in one short sentence for the designer, who may not be a programmer. It replaces what you said about this file before.',
  );
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const outputName = z.string().regex(/^[^/\\]+$/);

const question = z.string().min(1);
const choices = z
  .array(
    z.object({
      label: z.string().min(1).describe('A few words'),
      detail: z.string().describe('What it means for the game, in one short sentence'),
    }),
  )
  .min(2)
  .max(6);
const questionSchema: z.ZodType<DesignQuestion> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('one').describe('One of the choices'), question, choices }),
  z.object({ kind: z.literal('several').describe('Any of the choices'), question, choices }),
  z
    .object({
      kind: z.literal('number').describe('A slider'),
      question,
      min: z.number(),
      max: z.number(),
      step: z.number().positive(),
      unit: z.string().describe('What is counted, such as minutes'),
    })
    .refine(({ min, max }) => min < max, 'max must be more than min'),
  z.object({ kind: z.literal('text').describe('Only a box for a text'), question }),
]);

const GUIDES = {
  rules: 'GAME_SDK.md',
  game_folder: 'GAME_FOLDER.md',
  bots: 'BOTS.md',
  metrics: 'METRICS.md',
  teaching: 'TEACHING.md',
  testing: 'TESTING.md',
  clients: 'CLIENTS.md',
  accessibility: 'ACCESSIBILITY.md',
  plugins: 'PLUGINS.md',
};
type Guide = keyof typeof GUIDES;
const GUIDE_NAMES = Object.keys(GUIDES) as [Guide, ...Guide[]];
/** Until the core 0.1.0-next.57, the guide about rules had all of these. */
const ONCE_IN_RULES = new Set<Guide>(['bots', 'metrics', 'teaching', 'testing']);

const PACKAGE_NAME = /^(?:@[a-z\d][\w.-]*\/)?[a-z\d][\w.-]*$/;

const TOOLS = {
  list_files: define({
    description: 'Lists all files of the game with their size in bytes.',
    input: z.object({}),
    title: () => 'Looked at the list of files',
    use: async (_input, { copy }) =>
      (await copy.list()).map(({ path: name, size }) => `${name} (${size})`).join('\n'),
  }),
  read_file: define({
    description:
      'Reads a text file, with the number of each line in front. The numbers are not part of the file. Give the lines for a part of a long file.',
    input: z.object({
      path: file,
      from_line: z.int().min(1).optional(),
      to_line: z.int().min(1).optional(),
    }),
    title: (input) => `Read ${input.path}`,
    use: async ({ path: name, from_line: from = 1, to_line: to }, context) => {
      const lines = (await readText(context, name)).split('\n').slice(from - 1, to);
      return lines.map((line, index) => `${from + index}\t${line}`).join('\n');
    },
  }),
  search_files: define({
    description:
      'Finds a text in all text files, without a difference between large and small letters.',
    input: z.object({ text: z.string().min(1) }),
    title: ({ text }) => `Searched for "${text}"`,
    use: async ({ text }, { copy }) => {
      const wanted = text.toLowerCase();
      const found: string[] = [];
      for (const { path: name } of (await copy.list()).filter(isText)) {
        const lines = (await copy.files.read(name)).text.split('\n');
        lines.forEach((line, index) => {
          if (line.toLowerCase().includes(wanted)) {
            found.push(`${name}:${index + 1}: ${line.trim().slice(0, 300)}`);
          }
        });
      }
      if (found.length === 0) return 'Nothing has this text.';
      const more = found.length - MOST_FOUND;
      return found.slice(0, MOST_FOUND).join('\n') + (more > 0 ? `\nand ${more} more lines` : '');
    },
  }),
  edit_file: define({
    description:
      'Replaces a text in a file. `old_text` must be in the file exactly once, with the same spaces, and without line numbers.',
    input: z.object({ path: file, old_text: z.string().min(1), new_text: z.string(), summary }),
    title: (input) => `Changed ${input.path}`,
    use: async ({ path: name, old_text: before, new_text: after, summary }, context) => {
      const text = await readText(context, name);
      const count = text.split(before).length - 1;
      if (count !== 1) {
        throw new Problem(
          count === 0
            ? `${name} does not have this text. Read the file again.`
            : `${name} has this text ${count} times. Give more of the lines around it.`,
        );
      }
      await write(
        context,
        name,
        text.replace(before, () => after),
        summary,
      );
      return 'Done.';
    },
  }),
  write_file: define({
    description: 'Writes a complete text file, new or instead of the one that is there.',
    input: z.object({ path: file, content: z.string(), summary }),
    title: (input) => `Wrote ${input.path}`,
    use: async ({ path: name, content, summary }, context) => {
      await write(context, name, content, summary);
      return 'Done.';
    },
  }),
  delete_file: define({
    description: 'Deletes a text file.',
    input: z.object({ path: file, summary }),
    title: (input) => `Deleted ${input.path}`,
    use: async ({ path: name, summary }, context) => {
      // Only what can come back.
      await readText(context, name);
      await rm(context.copy.files.resolve(name));
      context.onEdit(name, summary);
      return 'Done.';
    },
  }),
  run_checks: define({
    description:
      'Builds the copy, plays a match with it, checks its types, and runs its tests, but not those that need a browser. The designer is asked first. Use it when a change is complete.',
    input: z.object({}),
    title: () => 'Ran the build and the tests',
    use: async (_input, context) => {
      await context.ask('run', 'Build and test the changes?', await describeRisk());
      const { folder } = context.copy.files;
      const build = await context.run(
        { folder, args: [findBgs(folder), 'build', '--keep'], cwd: folder },
        context.signal,
      );
      if (build.code !== 0) {
        context.onChecked(false);
        return `The build failed.\n${build.log}`;
      }
      const run = async (name: string, program: { cwd: string; args: readonly string[] }) => {
        const { code, log } = await context.run({ folder, ...program }, context.signal);
        const words = `${name} ${code === 0 ? 'passed' : 'failed'}.\n${log}`;
        return { passed: code === 0, words };
      };
      const results = await Promise.all([
        runTests(folder, (tests) => run('The tests', tests)),
        ...findTypeChecks(folder).map((check) => run(`The types of ${check.name}`, check)),
      ]);
      const passed = results.every((result) => result.passed);
      context.onChecked(passed);
      return ['The build works.', ...results.map(({ words }) => words)].join('\n').trim();
    },
  }),
  run_simulation: define({
    description:
      'Lets bots play many matches of the copy, and gives the numbers. The designer is asked first. Without `bots`, the first bot of the game plays every seat. The bot "Random" is always there.',
    input: z.object({
      matches: z.int().min(1).max(2000),
      bots: z
        .array(z.string().regex(/^[\w-]+$/))
        .optional()
        .describe('The ID of a bot for each seat'),
    }),
    title: ({ matches }) => `Played ${matches} matches with bots`,
    use: async ({ matches, bots }, context) => {
      await context.ask('run', `Play ${matches} matches with bots?`, await describeRisk());
      const { folder } = context.copy.files;
      const { log } = await context.run(
        {
          folder,
          args: [
            findBgs(folder),
            'simulate',
            `--matches=${matches}`,
            ...(bots === undefined ? [] : [`--bots=${bots.join(',')}`]),
          ],
          cwd: folder,
        },
        context.signal,
      );
      const report = findReport(log);
      if (report === null) return log;
      // The program said where it is, and the agent wrote the program.
      const results = path.join(folder, '.bgs') + path.sep;
      if (!existsSync(report) || !realpathSync(report).startsWith(results)) {
        throw new Problem('The simulation gave no result.');
      }
      return summarize(readFileSync(report, 'utf8'));
    },
  }),
  read_guide: define({
    description:
      'Reads a guide of Boardgame Studio, in the version that the game uses: "rules" about the rules, "game_folder" about game.json and the place of each part, "bots" about computer players, "metrics" about what is measured, simulations and their charts, "teaching" about the tutorial and the rules for the players, "testing" about tests of rules and clients, "clients" about what the player sees, "accessibility" about keyboards and screen readers, and "plugins" about packages with parts for games, such as playing cards. Read it before you write such code for the first time.',
    input: z.object({ guide: z.enum(GUIDE_NAMES) }),
    title: ({ guide }) => `Read the guide about ${guide.replace('_', ' ')}`,
    use: ({ guide }, { gameFolder }) => {
      const cli = findPackage(gameFolder, '@boardgame-studio/studio-cli');
      const names = [GUIDES[guide], ...(ONCE_IN_RULES.has(guide) ? [GUIDES.rules] : [])];
      const place = names
        .map((name) => cli && path.join(cli.folder, 'guides', name))
        .find((file) => file && existsSync(file));
      if (!place) {
        throw new Problem(
          'The packages of this game are older than the guides. Learn from the code that is there.',
        );
      }
      return Promise.resolve(readFileSync(place, 'utf8'));
    },
  }),
  ask_designer: define({
    description:
      'Asks the designer up to six questions about the game at once, in one form. They can also answer each in their own words, or leave it to you. Use it when the answers lead to different games, and never for technical details.',
    input: z.object({ questions: z.array(questionSchema).min(1).max(6) }),
    title: ({ questions }) =>
      questions.length === 1 ? 'Asked you a question' : `Asked you ${questions.length} questions`,
    use: async ({ questions }, context) => {
      const answers = await context.askQuestions(questions);
      return questions
        .map(({ question }, at) => `${question}\nAnswer: ${answers[at] ?? ''}`)
        .join('\n\n');
    },
  }),
  add_package: define({
    description:
      'Suggests another package from npm for the game, and writes it into a package.json when the designer agrees. It is there only after they accept the change and the Studio has installed it, so import it only in a later step. Suggest one only when it saves much work.',
    input: z.object({
      name: z.string().regex(PACKAGE_NAME),
      version: z
        .string()
        .regex(/^[\^~]?\d+\.\d+\.\d+(?:-[\w.]+)?$/)
        .optional()
        .describe('Needed for packages that are not from @boardgame-studio'),
      folder: z.string().describe('The folder of the package.json, such as core or client/dom'),
      reason: z.string().min(1).describe('Why it helps this game, for the designer'),
    }),
    title: ({ name }) => `Suggested the package ${name}`,
    use: async ({ name, version, folder, reason }, context) => {
      const place = path.posix.join(folder, 'package.json');
      const own = findPackage(context.gameFolder, '@boardgame-studio/studio-cli')?.version;
      const range = name.startsWith('@boardgame-studio/') && own ? `^${own}` : version;
      if (range === undefined) throw new Problem('Give a version of this package.');
      const parse = async () =>
        JSON.parse(await readText(context, place)) as { dependencies?: Record<string, string> };
      if ((await parse()).dependencies?.[name] !== undefined) {
        throw new Problem(`${place} has ${name} already.`);
      }
      await context.ask(
        'package',
        `Add the package ${name}?`,
        `${reason}\n\nIt is code of ${name.startsWith('@boardgame-studio/') ? 'Boardgame Studio' : 'other people, so add only what you trust'}. After you accept the change, the Studio gets ${range} from registry.npmjs.org when you say so.`,
      );
      const content = await parse();
      const dependencies = Object.entries({ ...content.dependencies, [name]: range });
      content.dependencies = Object.fromEntries(
        dependencies.sort(([one], [other]) => one.localeCompare(other)),
      );
      await write(
        context,
        place,
        `${JSON.stringify(content, null, 2)}\n`,
        `Adds the package ${name}. ${reason}`,
      );
      return `${place} has it now. It is not installed yet.`;
    },
  }),
  list_simulations: define({
    description:
      'Lists the results of simulations that the designer ran, the newest first, by version and name.',
    input: z.object({}),
    title: () => 'Looked at the results of the Simulation Lab',
    use: (_input, { gameFolder }) => {
      const results = listOutputs(gameFolder, 'simulations');
      return Promise.resolve(
        results.length === 0 ? 'There are none.' : JSON.stringify(results.slice(0, MOST_LISTED)),
      );
    },
  }),
  read_simulation: define({
    description:
      'Reads the numbers of one result from list_simulations, or those of a single match in it.',
    input: z.object({
      version,
      name: outputName,
      match: z.int().min(1).optional().describe('The number of a match, from 1'),
    }),
    title: ({ name, match }) =>
      match === undefined
        ? `Read the result "${name}"`
        : `Read match ${match} of the result "${name}"`,
    use: ({ version, name, match }, { gameFolder }) => {
      const data = readOutput(gameFolder, 'simulations', version, name);
      if (data === null) throw new Problem('There is no such result.');
      return Promise.resolve(match === undefined ? summarize(data) : findMatch(data, match));
    },
  }),
  list_matches: define({
    description:
      'Lists the matches that people played in the Studio, the newest first: each playtest, and the positions that the designer saved.',
    input: z.object({ kind: z.enum(['playtest', 'save']) }),
    title: ({ kind }) => `Looked at the list of ${kind === 'save' ? 'saved matches' : 'playtests'}`,
    use: ({ kind }, { gameFolder }) => {
      const matches = listOutputs(gameFolder, kind === 'save' ? 'saves' : 'playtests');
      return Promise.resolve(
        matches.length === 0 ? 'There are none.' : JSON.stringify(matches.slice(0, MOST_LISTED)),
      );
    },
  }),
  read_match: define({
    description:
      'Reads a match from list_matches: who played, each move with what happened, and the state after the last move. Give the moves for a part of a long match.',
    input: z.object({
      kind: z.enum(['playtest', 'save']),
      version,
      name: outputName,
      from_move: z.int().min(1).optional(),
      to_move: z.int().min(1).optional(),
    }),
    title: ({ kind, name }) => `Read the ${kind === 'save' ? 'saved match' : 'playtest'} "${name}"`,
    use: ({ kind, version, name, from_move: from = 1, to_move: to = Infinity }, { gameFolder }) => {
      const data = readOutput(gameFolder, kind === 'save' ? 'saves' : 'playtests', version, name);
      if (data === null) throw new Problem('There is no such match.');
      const { seats, options, revision, winners, state, history } = JSON.parse(data) as {
        readonly history?: readonly { readonly revision: number }[];
      } & Readonly<Record<string, unknown>>;
      const moves = history?.filter((entry) => entry.revision >= from && entry.revision <= to);
      return Promise.resolve(
        JSON.stringify({ seats, options, moves: revision, winners, state, history: moves }),
      );
    },
  }),
};

interface CheckResult {
  readonly passed: boolean;
  readonly words: string;
}

/** A game without tests is fine, and the agent gets to know it. */
async function runTests(
  folder: string,
  run: (tests: ReturnType<typeof findTests>) => Promise<CheckResult>,
): Promise<CheckResult> {
  let tests;
  try {
    tests = findTests(folder);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return { passed: true, words: error.message };
  }
  return run(tests);
}

async function readText({ copy }: ToolContext, name: string): Promise<string> {
  const known = (await copy.list()).find((other) => other.path === name);
  if (!known) throw new Problem(`There is no file ${name}.`);
  if (!isText(known)) throw new Problem(`${name} is not a text file.`);
  return (await copy.files.read(name)).text;
}

async function write(
  context: ToolContext,
  name: string,
  content: string,
  summary: string,
): Promise<void> {
  const { files } = context.copy;
  const target = files.resolve(name);
  // Otherwise the designer would not see it among the changes.
  if (!isText({ path: name, size: Buffer.byteLength(content) })) {
    throw new Problem(`${name} is not a kind of text file that the Studio shows.`);
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
  if (!(await context.copy.list()).some((other) => other.path === name)) {
    await rm(target);
    throw new Problem(`${name} can hold secrets, so it stays as it is.`);
  }
  context.onEdit(name, summary);
}

function findMatch(json: string, number: number): string {
  const { botNames, metrics, matches } = JSON.parse(json) as Record<string, unknown>;
  const match = (matches as { readonly index: number }[]).find(({ index }) => index === number - 1);
  if (!match) throw new Problem(`The result has no match ${number}.`);
  return JSON.stringify({ botNames, metrics, match });
}

/** The numbers of a report, without its single matches. */
function summarize(json: string): string {
  const { matches, ...rest } = JSON.parse(json) as Record<string, unknown>;
  const failed = (matches as { readonly failure: unknown }[]).filter(
    ({ failure }) => failure !== null,
  );
  return JSON.stringify({ ...rest, failedMatches: failed.slice(0, 5) });
}

/** The tools as the API takes them. The order stays the same, so that the cache holds. */
export const TOOL_LIST: Anthropic.Beta.BetaTool[] = Object.entries(TOOLS).map(
  ([name, { description, input }]) => ({
    name,
    description,
    input_schema: z.toJSONSchema(input) as Anthropic.Beta.BetaTool.InputSchema,
    // A whole file arrives while the model writes it. `useTool` checks each input.
    eager_input_streaming: true,
  }),
);

export interface ToolAnswer {
  /** For the conversation. */
  readonly title: string;
  readonly text: string;
  readonly failed: boolean;
}

/** Uses a tool. A mistake is an answer too, so that the model can correct it. */
export async function useTool(
  name: string,
  input: unknown,
  context: ToolContext,
): Promise<ToolAnswer> {
  const tool = Object.hasOwn(TOOLS, name)
    ? (TOOLS[name as keyof typeof TOOLS] as AgentTool<unknown>)
    : null;
  if (!tool) return { title: `Unknown tool ${name}`, text: 'There is no such tool.', failed: true };
  const parsed = tool.input.safeParse(input);
  if (!parsed.success) {
    return {
      title: `${name} without a complete input`,
      text: JSON.stringify({ INVALID_JSON: JSON.stringify(input) }),
      failed: true,
    };
  }
  const title = tool.title(parsed.data);
  try {
    return { title, text: shorten(await tool.use(parsed.data, context)), failed: false };
  } catch (error) {
    if (!(error instanceof Problem)) console.error(error);
    return { title, text: error instanceof Error ? error.message : String(error), failed: true };
  }
}

/** Keeps the start and the end, where programs say what is wrong. */
function shorten(text: string): string {
  if (text.length <= LONGEST_ANSWER) return text;
  const half = LONGEST_ANSWER / 2;
  return `${text.slice(0, half)}\n[${text.length - LONGEST_ANSWER} characters left out]\n${text.slice(-half)}`;
}
