import type { Command } from './shortcuts.js';
import type {
  KeyName,
  LibraryFolder,
  LocalSettings,
  SettingsInfo,
} from '@boardgame-studio/studio-protocol';
import type { PanelChoice, SoundChoice } from '@boardgame-studio/studio-pages';
import type { AccountInfo, AiSource, Balance } from './account.js';
import type { Reply, WorkBridge } from './work.js';

// What a page can ask of the main process. The preload scripts offer it as `window.studio`.

/** Why something did not work, for the designer. An error would lose its text on the way. */
export type Answer = { readonly ok: true } | { readonly ok: false; readonly problem: string };

export type OpenAnswer =
  | Answer
  /** Nothing has started, because there is no sandbox. Ask, and then open the game again with `trust`. */
  | { readonly ok: false; readonly asksTrust: true }
  /** Nothing has started. Install the packages first, or open the game again with `asItIs`. */
  | { readonly ok: false; readonly asksPackages: Exclude<PackagesState, 'ready'> };

/** The game asks for packages that are not installed, or for others than the installed ones. */
export type PackagesState = 'ready' | 'missing' | 'changed';

export interface InstalledPackage {
  readonly name: string;
  /** `null` when it is not installed. */
  readonly version: string | null;
}

export type ListAnswer =
  | {
      readonly ok: true;
      readonly folders: readonly LibraryFolder[];
      /** The folders of the games that run. */
      readonly running: readonly string[];
      /** The covers of the games by folder, as `data:` addresses. */
      readonly covers: Readonly<Record<string, string>>;
    }
  | { readonly ok: false; readonly problem: string };

/** The settings after what was asked. They say where each key comes from, and never contain one. */
export type SettingsAnswer =
  | { readonly ok: true; readonly info: SettingsInfo }
  | { readonly ok: false; readonly problem: string };

/** Where new games go, as a complete path. */
export type PlaceAnswer =
  { readonly ok: true; readonly place: string } | { readonly ok: false; readonly problem: string };

export type CreateAnswer =
  { readonly ok: true; readonly folder: string } | { readonly ok: false; readonly problem: string };

/** What every page can do for the designer, whichever game is open. */
export interface ProfileBridge {
  /** A shortcut or an entry of the menu of the app: see `shortcuts.ts`. */
  onCommand(listener: (id: Command) => void): () => void;
  /** Calls `listener` when the command key is held down alone, and when that ends. */
  onCommandKey(listener: (isHeld: boolean) => void): () => void;
  readSettings(): Promise<SettingsAnswer>;
  changeSettings(change: Partial<LocalSettings>): Promise<SettingsAnswer>;
  setKey(name: KeyName, key: string): Promise<SettingsAnswer>;
  removeKey(name: KeyName): Promise<SettingsAnswer>;
  /** Encrypts a key of the plain file, and takes it out of there. */
  moveKey(name: KeyName): Promise<SettingsAnswer>;
  readAccount(): Promise<Reply<AccountInfo>>;
  /** Asks the platform again, such as for another plan. */
  refreshAccount(): Promise<Reply<AccountInfo>>;
  /** Calls `listener` when somebody signed in or out, or the plan or the choice of AI is another. */
  onAccount(listener: (info: AccountInfo) => void): () => void;
  /** Shows and allows the AI of the plan, or hides it in all games. */
  setAi(wantsAi: boolean): Promise<Reply<AccountInfo>>;
  /** Uses the AI of the plan, or the designer's own key, in all games. */
  chooseAi(source: AiSource): Promise<Reply<AccountInfo>>;
  /** Asks the platform what is left of the AI of the plan. */
  readBalance(): Promise<Reply<Balance>>;
  /** Opens the browser, and answers when the designer has signed in there. */
  signIn(): Promise<Reply<AccountInfo>>;
  cancelSignIn(): Promise<Reply<null>>;
  signOut(): Promise<Reply<AccountInfo>>;
  /** Opens a website in the browser of the designer. */
  openWebsite(url: string): Promise<void>;
}

/** For the page with the list of games. */
export interface ListBridge extends ProfileBridge {
  readList(): Promise<ListAnswer>;
  /** Asks for a folder, and adds it. It is fine when the designer chooses none. */
  addFolder(): Promise<Answer>;
  readPlace(): Promise<PlaceAnswer>;
  /** Asks where new games go. It stays as it is when the designer chooses nothing. */
  choosePlace(): Promise<PlaceAnswer>;
  /**
   * Makes a small game to start from, in a new folder at that place, and adds it to the list. With
   * `isGuided`, AIDA leads the designer to a game of their own.
   */
  createGame(name: string, isGuided: boolean): Promise<CreateAnswer>;
  /** Forgets a folder. Its files stay as they are. */
  removeFolder(folder: string): Promise<Answer>;
  /** Moves the folder of a game to the trash, and takes it off the list. */
  trashGame(folder: string): Promise<Answer>;
  /**
   * Shows a game, and starts it first when it does not run. `trust` says that the designer trusts the
   * code of the game, and `asItIs` that they do not want to install packages now.
   */
  openGame(folder: string, trust: boolean, asItIs: boolean): Promise<OpenAnswer>;
  /** Installs the packages of a game from the internet. It ends the games that use them. */
  installPackages(folder: string): Promise<Answer>;
  cancelInstall(): Promise<Answer>;
  /** Calls `listener` with a short text when the installation is further. */
  onInstallProgress(listener: (text: string) => void): () => void;
  /** Calls `listener` when the designer chose this game in the menu of another one. */
  onOpenAsked(listener: (folder: string) => void): () => void;
  /** Calls `listener` when the page of a game asks to install its packages. */
  onInstallAsked(listener: (folder: string) => void): () => void;
  /** Ends a game that runs. A match in it is lost, unless it is saved. */
  stopGame(folder: string): Promise<Answer>;
  /** Calls `listener` each time the designer returns from a game. Returns how to end that. */
  onShown(listener: () => void): () => void;
}

/** What the menu of a game says about the list. */
export interface ListedGames {
  /** The name of the game itself. */
  readonly name: string;
  /** Its cover as a `data:` address, or `null`. */
  readonly cover: string | null;
  readonly others: readonly {
    readonly folder: string;
    readonly name: string;
    readonly cover: string | null;
  }[];
}

/** For the page around a game. The game itself does not get it. */
export interface GameBridge extends ProfileBridge {
  /** For the pages where the designer works on the game. */
  readonly work: WorkBridge;
  /** The volumes for all games, or `null` before the designer has changed them. */
  readSound(): Promise<Reply<SoundChoice | null>>;
  writeSound(choice: SoundChoice): Promise<Reply<null>>;
  /** The packages that the game asks for, with the installed versions. */
  readPackages(): Promise<Reply<readonly InstalledPackage[]>>;
  /** Ends the game, returns to the list, installs the packages there, and opens the game again. */
  installPackages(): Promise<Reply<null>>;
  /** The games of the list, for the menu of a game. */
  readGames(): Promise<Reply<ListedGames>>;
  /** Shows another game of the list, on the same page. This one goes on. */
  openOther(folder: string, page: string): Promise<Reply<null>>;
  /** Calls `listener` when the designer comes from that page of another game. */
  onPageAsked(listener: (page: string) => void): () => void;
  /** How the menu is, for all games. */
  readMenu(): Promise<Reply<PanelChoice>>;
  writeMenu(choice: PanelChoice): Promise<Reply<null>>;
  /** Returns to the list. The game goes on. */
  showList(): Promise<void>;
  /** Ends the page of a game that does not answer. An endless loop would continue without it. */
  endGamePage(): Promise<void>;
}
