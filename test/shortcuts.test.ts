import { describe, expect, it } from 'vitest';
import {
  ariaOf,
  commandOf,
  SHORTCUTS,
  shortcutOf,
  textOf,
  type PressedKey,
} from '../src/shared/shortcuts.js';

const press = (key: string, more: Partial<PressedKey> = {}): PressedKey => ({
  key,
  code: `Key${key.toUpperCase()}`,
  control: false,
  meta: false,
  shift: false,
  alt: false,
  ...more,
});

describe('shortcuts', () => {
  it('have different keys', () => {
    for (const isMac of [true, false]) {
      const texts = SHORTCUTS.map((own) => textOf(own, isMac));
      expect(new Set(texts).size).toBe(texts.length);
    }
  });

  it('are written as on each system', () => {
    expect(textOf(shortcutOf('projects'), true)).toBe('⇧⌘P');
    expect(textOf(shortcutOf('projects'), false)).toBe('Ctrl+Shift+P');
    expect(textOf(shortcutOf('previous-tab'), true)).toBe('⌃⇧⇥');
    expect(ariaOf(shortcutOf('playtest'), true)).toBe('Meta+4');
    expect(ariaOf(shortcutOf('playtest'), false)).toBe('Control+4');
    expect(ariaOf(shortcutOf('next-tab'), true)).toBe('Control+Tab');
  });

  it('are found in the keys that are pressed', () => {
    expect(commandOf(press('w', { meta: true }), true)).toBe('close-tab');
    expect(commandOf(press('w', { control: true }), false)).toBe('close-tab');
    // On a Mac, these move the cursor in a text.
    expect(commandOf(press('p', { control: true }), true)).toBeNull();
    expect(commandOf(press('P', { meta: true, shift: true }), true)).toBe('projects');
    expect(commandOf(press('Tab', { code: 'Tab', control: true }), true)).toBe('next-tab');
    expect(commandOf(press('w'), true)).toBeNull();
    expect(commandOf(press('w', { meta: true, alt: true }), true)).toBeNull();
  });

  it('are also found on other keyboards', () => {
    expect(commandOf(press('в', { code: 'KeyW', meta: true }), true)).toBe('close-tab');
    expect(commandOf(press('&', { code: 'Digit1', meta: true }), true)).toBe('code');
    // The letters of Dvorak are Latin, so the letter counts and not its place.
    expect(commandOf(press(',', { code: 'KeyW', meta: true }), true)).toBe('studio-settings');
  });
});
