import { Store } from '../../ui/store.js';

/** What the other pages know about the editor. */
export interface CodeInfo {
  /** How many files have changes that are not saved. */
  readonly unsaved: number;
  /** Saves all of them. `false` when that did not work. */
  readonly save: () => Promise<boolean>;
  /** Closes the open tab. */
  readonly closeTab: () => void;
  /** Opens the next tab, or the one before with -1. After the last one comes the first. */
  readonly turnTab: (step: 1 | -1) => void;
}

export const code = new Store<CodeInfo>({
  unsaved: 0,
  save: () => Promise.resolve(true),
  closeTab: () => undefined,
  turnTab: () => undefined,
});

/** A file that another page wants to show, or a folder that ends with `/`. */
export const wantedPlace = new Store<{
  readonly path: string;
  readonly line: number | null;
} | null>(null);
