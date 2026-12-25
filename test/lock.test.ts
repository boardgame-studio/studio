import { describe, expect, it } from 'vitest';
import { mayLoad, readAddress } from '../src/main/lock.js';

const ORIGIN = 'http://localhost:41000';
const GAME = 'http://hearts.localhost:41000/bgs/game';
const STUDIO = `${ORIGIN}/bgs/studio/game.html`;

describe('the lock around a game', () => {
  it('knows the two places that exist', () => {
    expect(readAddress(STUDIO, ORIGIN)).toBe('studio');
    expect(readAddress(GAME, ORIGIN)).toBe('game');
    expect(readAddress('ws://hearts--2.localhost:41000/', ORIGIN)).toBe('game');
    for (const url of [
      'https://example.com/',
      'http://localhost:5432/',
      'http://127.0.0.1:41000/',
      'http://localhost/',
      'http://localhost.example.com:41000/',
      'http://a.b.localhost:41000/',
      'http://name:password@localhost:41000/',
      'https://localhost:41000/',
      'file:///etc/hosts',
      'nonsense',
    ]) {
      expect(readAddress(url, ORIGIN), url).toBeNull();
    }
  });

  it('keeps a game away from the Studio and from everything else', () => {
    expect(mayLoad(`${ORIGIN}/api/settings`, STUDIO, ORIGIN)).toBe(true);
    expect(mayLoad(GAME, STUDIO, ORIGIN)).toBe(true);
    expect(mayLoad(GAME, GAME, ORIGIN)).toBe(true);
    expect(mayLoad('data:image/png;base64,', GAME, ORIGIN)).toBe(true);
    expect(mayLoad(`${ORIGIN}/api/settings`, GAME, ORIGIN)).toBe(false);
    expect(mayLoad('https://example.com/', GAME, ORIGIN)).toBe(false);
    expect(mayLoad('https://example.com/', STUDIO, ORIGIN)).toBe(false);
    expect(mayLoad('http://127.0.0.1:5432/', GAME, ORIGIN)).toBe(false);
  });
});
