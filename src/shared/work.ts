// What the pages Code, Builds, Simulation Lab and AIDA ask of the main process.

import type { BuildNames, Chosen } from '@boardgame-studio/design-system/analytics';
import type { GameReports } from '@boardgame-studio/design-system/reports';
import type { ViewSection } from '@boardgame-studio/runtime-batch';
import type { SimulationProgress } from '@boardgame-studio/studio-protocol';

/** The most matches of one simulation. The core allows no more. */
export const MOST_MATCHES = 100_000;
/** The most threads that a page can ask for. */
export const MOST_THREADS = 64;

export type Reply<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly problem: string;
      /** Another program changed the file in the meantime. */
      readonly isConflict?: true;
    };

/** A file of a game. */
export interface GameFile {
  /** From the folder of the game, with `/`. */
  readonly path: string;
  /** Another one when the content changed. */
  readonly hash: string;
  /** In bytes. */
  readonly size: number;
}

export type Change = 'patch' | 'minor' | 'major' | 'keep';

/** The longest name of a result, in characters. */
export const LONGEST_TITLE = 80;

/** What `bgs` or the tests of the game can do for a page. */
export type TaskRequest =
  | { readonly kind: 'build'; readonly change: Change }
  | { readonly kind: 'test' }
  | {
      readonly kind: 'simulate';
      /** The version of a build that is there, or `null` for the files as they are now. */
      readonly build: string | null;
      /** What the designer calls the result, or `null`. */
      readonly title: string | null;
      readonly matches: number;
      /** One for each seat. */
      readonly bots: readonly string[];
      readonly seed: string | null;
      readonly rotate: boolean;
      /** How many matches run at the same time. */
      readonly threads: number;
    }
  /** Sends a build to the platform. */
  | { readonly kind: 'upload-build'; readonly version: string }
  /** Sends a result of the Simulation Lab to the platform. */
  | { readonly kind: 'upload-result'; readonly version: string; readonly name: string };

export interface Task {
  readonly id: number;
  readonly request: TaskRequest;
  readonly status: 'running' | 'complete' | 'cancelled' | 'failed';
  /** What it printed. */
  readonly log: string;
  /** How far a simulation is, in all and in each thread. */
  readonly progress: SimulationProgress | null;
  /** The build that it made, by its version. */
  readonly build: string | null;
  /** The result of a simulation that it wrote. */
  readonly result: { readonly version: string; readonly name: string } | null;
  /** The page on the platform, after an upload. */
  readonly page: string | null;
}

/** A line of a change. */
export interface DiffLine {
  readonly kind: 'same' | 'added' | 'removed' | 'gap';
  readonly text: string;
  /** Its number in the new file, or in the old one for a removed line. */
  readonly number: number | null;
}

export interface FileChange {
  readonly path: string;
  readonly kind: 'added' | 'changed' | 'deleted';
  readonly added: number;
  readonly removed: number;
  readonly lines: readonly DiffLine[];
  /** What the change does, in the words of the agent. */
  readonly summary: string | null;
}

/** What happened in the conversation, from the first to the last. */
export type AgentItem =
  | { readonly kind: 'you'; readonly text: string }
  | { readonly kind: 'agent'; readonly text: string }
  /** Something that the agent did, such as reading a file. */
  | { readonly kind: 'step'; readonly text: string; readonly failed: boolean }
  | {
      readonly kind: 'accepted';
      readonly id: number;
      readonly files: readonly Pick<FileChange, 'path' | 'summary'>[];
      readonly isUndone: boolean;
    }
  | { readonly kind: 'note'; readonly text: string; readonly failed: boolean };

/** The steps of a guided start, from an idea to a first game. */
export const GUIDE_STEPS = ['design', 'rules', 'table', 'play'] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

/** A file that the designer gives to the agent: a PDF, or a text. */
export interface AgentFile {
  readonly name: string;
  readonly data: Uint8Array;
}
/** How many files a message can have, and how large they can be together, in bytes. */
export const MOST_FILES = 5;
export const LARGEST_FILES = 20 * 1024 * 1024;

/** How long a request for Claude Code can be, in characters. Its own limit is 5,000. */
export const LONGEST_REQUEST = 4500;

/** What the designer needs to know before they go on in Claude Code. */
export interface ClaudeCodeInfo {
  /** Claude Code is on this computer, and somebody has used it. */
  readonly isInstalled: boolean;
  /** The project of the game has git. */
  readonly isInGit: boolean;
}

interface Choice {
  readonly label: string;
  readonly detail: string;
}

/** A question about the game. The designer can always answer in their own words instead. */
export type DesignQuestion = { readonly question: string } & (
  | { readonly kind: 'one' | 'several'; readonly choices: readonly Choice[] }
  | {
      readonly kind: 'number';
      readonly min: number;
      readonly max: number;
      readonly step: number;
      /** What is counted, such as `minutes`. */
      readonly unit: string;
    }
  | { readonly kind: 'text' }
);

/** An earlier conversation about the game. */
export interface ConversationInfo {
  readonly id: string;
  /** The first words of the designer. */
  readonly title: string;
  /** In milliseconds. */
  readonly savedAt: number;
}

/** The conversation with AIDA. It is kept on this computer. */
export interface AgentState {
  /** The `id` of the conversation, or `null` before its first message. */
  readonly conversation: string | null;
  readonly status: 'idle' | 'working' | 'asking';
  readonly items: readonly AgentItem[];
  /** What the agent says now, before the message is complete. */
  readonly writing: string;
  /** What the agent changed on its copy, and the designer has not decided yet. */
  readonly changes: readonly FileChange[];
  /** Whether the changes passed the build and the tests, as they are now. */
  readonly checks: 'none' | 'passed' | 'failed';
  /** What the agent wants to run or to add, while it waits for the answer. */
  readonly question: {
    readonly kind: 'run' | 'package';
    readonly title: string;
    readonly text: string;
  } | null;
  /** What the agent wants to know about the game, while it waits for the answers. */
  readonly questions: readonly DesignQuestion[] | null;
  /** The guided start, or `null` for a game without one. */
  readonly guide: {
    readonly step: GuideStep;
    /** The agent has begun with this step in this conversation. */
    readonly isStarted: boolean;
    /** The page with the design, as it is on the copy. */
    readonly design: string | null;
  } | null;
  /** The game asks for packages that are not installed. */
  readonly needsPackages: boolean;
  readonly model: string;
}

/** What of a game is on the platform. */
export interface Uploads {
  /** The page of the game there, or `null` when it has none. */
  readonly page: string | null;
  /** The game has a current release there. */
  readonly isReleased: boolean;
  /** By version. `other` means that another build has this version there. The others are not there. */
  readonly builds: Readonly<Record<string, 'uploaded' | 'released' | 'other'>>;
  /** By version and name, `0.1.0/2026-12-29 13-00-00`. */
  readonly results: Readonly<
    Record<
      string,
      {
        /** Its page there, or `null` when it is not there. */
        readonly page: string | null;
        /** The build that it is about is not there, and has to be first. */
        readonly needsBuild: boolean;
      }
    >
  >;
}

/** The numbers of a game on the platform, with the names of its builds by their numbers there. */
export type PlatformReports = GameReports<ViewSection> & { readonly names: BuildNames };

export interface WorkBridge {
  listFiles(): Promise<Reply<readonly GameFile[]>>;
  readFile(path: string): Promise<Reply<{ readonly text: string; readonly hash: string }>>;
  /** `hash` is the content that the change started from, or `null` for a new file. Gives the new one. */
  writeFile(path: string, text: string, hash: string | null): Promise<Reply<string>>;
  copyFile(from: string, to: string): Promise<Reply<null>>;
  /** Moves a file to the trash, or a folder when the path ends with `/`. */
  removeFile(path: string): Promise<Reply<null>>;
  /** The types of the packages that the game uses, by their address for the editor. */
  readTypes(): Promise<Reply<Readonly<Record<string, string>>>>;
  /** Opens the folder of the game, and one of its files, in another editor. */
  openEditor(editor: Editor, path: string | null): Promise<Reply<null>>;
  /** Says how many files have changes that are not saved, so that the app asks before it closes. */
  setUnsaved(count: number): Promise<Reply<null>>;
  showBuild(version: string): Promise<Reply<null>>;
  /** Moves the folder of a version to the trash: its build, playtests, saved matches and results. */
  removeVersion(version: string): Promise<Reply<null>>;

  /** What of the game is on the platform, or `null` when nobody is signed in. */
  readUploads(): Promise<Reply<Uploads | null>>;
  /** How the matches on the platform went, or `null` when nobody is signed in. */
  readReports(chosen: Pick<Chosen, 'build' | 'who'>): Promise<Reply<PlatformReports | null>>;

  readTask(): Promise<Reply<Task | null>>;
  startTask(request: TaskRequest): Promise<Reply<null>>;
  cancelTask(): Promise<Reply<null>>;
  onTask(listener: (task: Task) => void): () => void;

  readAgent(): Promise<Reply<AgentState>>;
  sendToAgent(text: string, files: readonly AgentFile[]): Promise<Reply<null>>;
  /** Lets the agent begin with the step of the guided start, after the design. */
  startGuideStep(): Promise<Reply<null>>;
  /** Goes to another step of the guided start, or ends it with `null`. */
  setGuideStep(step: GuideStep | null): Promise<Reply<null>>;
  /** Changes the page with the design, before it is approved. */
  writeDesign(text: string): Promise<Reply<null>>;
  /** Answers `questions`, in their order. */
  answerQuestions(answers: readonly string[]): Promise<Reply<null>>;
  stopAgent(): Promise<Reply<null>>;
  /** Answers `question`. `always` holds until the conversation ends. */
  answerAgent(isAllowed: boolean, always: boolean): Promise<Reply<null>>;
  acceptChanges(): Promise<Reply<null>>;
  discardChanges(): Promise<Reply<null>>;
  undoChanges(id: number): Promise<Reply<null>>;
  /** Starts a new conversation. The old one stays in the list, also with its open changes. */
  resetAgent(): Promise<Reply<null>>;
  /** The kept conversations about the game, the newest first. */
  listConversations(): Promise<Reply<readonly ConversationInfo[]>>;
  openConversation(id: string): Promise<Reply<null>>;
  removeConversation(id: string): Promise<Reply<null>>;
  onAgent(listener: (state: AgentState) => void): () => void;

  readClaudeCode(): Promise<Reply<ClaudeCodeInfo>>;
  /**
   * Opens Claude Code in the folder of the game, with a request that the designer sends there. Copies
   * the game before, if they want, and gives the folder of the copy.
   */
  openClaudeCode(request: string, withCopy: boolean): Promise<Reply<string | null>>;
  /** Shows the last copy in the file manager. */
  showGameCopy(): Promise<Reply<null>>;
}

export type Editor = 'vscode' | 'cursor';
