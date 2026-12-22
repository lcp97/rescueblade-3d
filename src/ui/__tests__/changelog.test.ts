import { describe, expect, test } from 'vitest';
import { CHANGELOG, NewsEntry, newsDate, unseenNews } from '../changelog';

describe('the changelog', () => {
  test('every entry is complete, with an id of its own', () => {
    expect(new Set(CHANGELOG.map((e) => e.id)).size).toBe(CHANGELOG.length);
    for (const e of CHANGELOG) {
      expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(new Date(`${e.date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(e.date);
      expect(e.title.trim()).not.toBe('');
      expect(e.text.trim()).not.toBe('');
    }
  });

  test('the newest come first', () => {
    const dates = CHANGELOG.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  test('dates are written out, whatever the time zone', () => {
    expect(newsDate('2026-12-02')).toBe('2 December 2026');
  });
});

describe('news at the start', () => {
  const entry = (id: string, date: string): NewsEntry => ({ id, date, title: id, text: id });
  const all = [entry('c', '2026-12-22'), entry('b', '2026-12-22'), entry('a', '2026-12-20')];
  const ids = (seen: string[] | null, before: boolean) => unseenNews(seen, before, all).map((e) => e.id);

  test('only what this player has not read, even when it was merged out of order', () => {
    expect(ids(['a', 'b'], true)).toEqual(['c']);
    expect(ids(['a', 'c'], true)).toEqual(['b']);
    expect(ids(['a', 'b', 'c'], true)).toEqual([]);
  });

  test('a newcomer gets none; someone who played before the list existed, the latest day', () => {
    expect(ids(null, false)).toEqual([]);
    expect(ids(null, true)).toEqual(['c', 'b']);
  });
});
