import { expect, test } from 'vitest';
import { hintText } from '../hints';
import { DEFAULT_BINDINGS } from '../settings';

test('the tips name the controls in use', () => {
  expect(hintText('winch', 'keys', DEFAULT_BINDINGS)).toContain('<kbd>F</kbd>');
  expect(hintText('winch', 'touch', DEFAULT_BINDINGS)).toContain('<b>Winch</b>');
  expect(hintText('winch', 'pad', DEFAULT_BINDINGS)).toContain('<kbd>X</kbd>');
  for (const id of ['climb', 'fly', 'winch', 'hose']) expect(hintText(id, 'touch', DEFAULT_BINDINGS)).not.toContain('<kbd>');
});

test('they show remapped keys, and a dash for a key that was cleared', () => {
  const own = { ...DEFAULT_BINDINGS, winch: ['', 'KeyG'], climb: [] };
  expect(hintText('winch', 'keys', own)).toContain('<kbd>G</kbd>');
  expect(hintText('climb', 'keys', own)).toBe('Hold <kbd>-</kbd> to climb');
});

test('a tip without controls reads the same everywhere', () => {
  expect(hintText('fuel', 'touch', DEFAULT_BINDINGS)).toBe(hintText('fuel', 'keys', DEFAULT_BINDINGS));
});
