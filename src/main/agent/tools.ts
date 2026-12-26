import { rm, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { z } from '@boardgame-studio/sdk';
import { listVersions, getVersionFolder, Problem } from '@boardgame-studio/studio-project';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { findBgs, findReport, findTests } from '../commands.js';
import { isText } from '../game-files.js';
import { findSandboxProblem, type GameProgram } from '../sandbox.js';
import type { GameCopy } from './game-copy.js';

/** How much one answer of a tool may have, in characters. */
const LONGEST_ANSWER = 60_000;
const MOST_FOUND = 200;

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
  readonly ask: (title: string, text: string) => Promise<void>;
  readonly onChecked: (passed: boolean) => void;
  readonly onEdit: () => void;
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
    ? 'It runs the code that the agent wrote, in a sandbox: without internet, and without your other files.'
    : `It runs the code that the agent wrote, with your permissions on this computer. You can read the changes below first. ${problem}`;
}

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
    input: z.object({ path: file, old_text: z.string().min(1), new_text: z.string() }),
    title: (input) => `Changed ${input.path}`,
    use: async ({ path: name, old_text: before, new_text: after }, context) => {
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
      );
      return 'Done.';
    },
  }),
  write_file: define({
    description: 'Writes a complete text file, new or instead of the one that is there.',
    input: z.object({ path: file, content: z.string() }),
    title: (input) => `Wrote ${input.path}`,
    use: async ({ path: name, content }, context) => {
      await write(context, name, content);
      return 'Done.';
    },
  }),
  delete_file: define({
    description: 'Deletes a text file.',
    input: z.object({ path: file }),
    title: (input) => `Deleted ${input.path}`,
    use: async ({ path: name }, context) => {
      // Only what can come back.
      await readText(context, name);
      await rm(context.copy.files.resolve(name));
      context.onEdit();
      return 'Done.';
    },
  }),
  run_checks: define({
    description:
      'Builds the copy, plays a match with it, and runs its tests. The designer is asked first. Use it when a change is complete.',
    input: z.object({}),
    title: () => 'Ran the build and the tests',
    use: async (_input, context) => {
      await context.ask('Build and test the changes?', await describeRisk());
      const { folder } = context.copy.files;
      const build = await context.run(
        { folder, args: [findBgs(folder), 'build', '--keep'], cwd: folder },
        context.signal,
      );
      if (build.code !== 0) {
        context.onChecked(false);
        return `The build failed.\n${build.log}`;
      }
      let tests;
      try {
        tests = findTests(folder);
      } catch (error) {
        if (!(error instanceof Problem)) throw error;
        context.onChecked(true);
        return `The build works. ${error.message}`;
      }
      const { code, log } = await context.run({ folder, ...tests }, context.signal);
      context.onChecked(code === 0);
      return `The build works. The tests ${code === 0 ? 'passed' : 'failed'}.\n${log}`;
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
      await context.ask(`Play ${matches} matches with bots?`, await describeRisk());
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
  list_simulations: define({
    description:
      'Lists the results of simulations that the designer ran, the newest first, by version and name.',
    input: z.object({}),
    title: () => 'Looked at the results of the Simulation Lab',
    use: (_input, { gameFolder }) => {
      const results = listVersions(gameFolder).flatMap((version) => {
        const folder = path.join(getVersionFolder(gameFolder, version), 'simulations');
        if (!existsSync(folder)) return [];
        return readdirSync(folder)
          .filter((name) => name.endsWith('.json'))
          .map((name) => ({
            version,
            name: name.replace(/\.json$/, ''),
            at: statSync(path.join(folder, name)).mtime.toISOString(),
          }));
      });
      results.sort((a, b) => b.at.localeCompare(a.at));
      return Promise.resolve(
        results.length === 0 ? 'There are none.' : JSON.stringify(results.slice(0, 50)),
      );
    },
  }),
  read_simulation: define({
    description: 'Reads the numbers of one result from list_simulations.',
    input: z.object({
      version: z.string().regex(/^\d+\.\d+\.\d+$/),
      name: z.string().regex(/^[^/\\]+$/),
    }),
    title: ({ name }) => `Read the result "${name}"`,
    use: ({ version, name }, { gameFolder }) => {
      const data = path.join(getVersionFolder(gameFolder, version), 'simulations', `${name}.json`);
      if (!existsSync(data)) throw new Problem('There is no such result.');
      return Promise.resolve(summarize(readFileSync(data, 'utf8')));
    },
  }),
};

async function readText({ copy }: ToolContext, name: string): Promise<string> {
  const known = (await copy.list()).find((other) => other.path === name);
  if (!known) throw new Problem(`There is no file ${name}.`);
  if (!isText(known)) throw new Problem(`${name} is not a text file.`);
  return (await copy.files.read(name)).text;
}

async function write(context: ToolContext, name: string, content: string): Promise<void> {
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
  context.onEdit();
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
