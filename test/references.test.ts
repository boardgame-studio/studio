import { describe, expect, it } from 'vitest';
import { splitReferences, writeReference, type Reference } from '../src/shared/references.js';
import { findWord, suggest, type Suggestion } from '../src/pages/game/agent/suggest.js';

describe('references', () => {
  it('come out of a message as they went in', () => {
    const all: Reference[] = [
      { kind: 'file', target: 'core/src/rules.ts', at: 12 },
      { kind: 'file', target: 'docs/', at: null },
      { kind: 'playtest', target: '0.3.0/2026-12-28 13-43-25', at: 7 },
      { kind: 'save', target: '0.3.0/really?', at: null },
    ];
    const message = all.map(writeReference).join(' and ');
    expect(splitReferences(message).filter((part) => typeof part !== 'string')).toEqual(all);
  });

  it('end before the sentence does, and leave other words alone', () => {
    expect(splitReferences('Is @file:a.ts, or (@build:0.1.0)? me@file:x @other:y')).toEqual([
      'Is ',
      { kind: 'file', target: 'a.ts', at: null },
      ', or (',
      { kind: 'build', target: '0.1.0', at: null },
      ')? me@file:x @other:y',
    ]);
  });
});

describe('the menu below @', () => {
  const things: Suggestion[] = [
    { kind: 'file', text: '@file:core/deck.ts', title: 'deck.ts', detail: 'core/deck.ts' },
    { kind: 'sim', text: '@sim:0.1.0/a', title: '2 × Hard', detail: 'Version 0.1.0' },
  ];
  const wordOf = (text: string) => findWord(text, text.length)?.word ?? null;

  it('opens for a word that starts with it', () => {
    expect(wordOf('See @')).toBe('');
    expect(wordOf('See @file:de')).toBe('file:de');
    expect(wordOf('@playtest:"0.1.0/2026-12-28 13')).toBe('playtest:"0.1.0/2026-12-28 13');
    expect(wordOf('me@home')).toBeNull();
    expect(wordOf('@file:deck.ts ')).toBeNull();
    expect(wordOf('@playtest:"0.1.0/a b"')).toBeNull();
  });

  it('offers kinds first, and then what has the words', () => {
    const textsOf = (word: string) => suggest(word, things).map(({ text }) => text);
    expect(textsOf('')).toEqual(['@file:', '@sim:', '@playtest:', '@save:', '@build:']);
    expect(textsOf('s')).toContain('@sim:');
    expect(textsOf('deck')).toEqual(['@file:core/deck.ts']);
    expect(textsOf('sim:')).toEqual(['@sim:0.1.0/a']);
    expect(textsOf('sim:hard 0.1')).toEqual(['@sim:0.1.0/a']);
    expect(textsOf('file:hard')).toEqual([]);
  });
});
