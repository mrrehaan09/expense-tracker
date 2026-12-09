import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  getInitialTheme,
  persistTheme,
  applyThemeToDocument,
} from '../src/utils/themeHelpers.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
}

test('getInitialTheme defaults to light and reads valid persisted theme', () => {
  assert.equal(getInitialTheme(createMemoryStorage()), 'light');
  assert.equal(getInitialTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'dark' })), 'dark');
  assert.equal(getInitialTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'invalid' })), 'light');
});

test('persistTheme normalizes and stores theme in storage', () => {
  const storage = createMemoryStorage();
  assert.equal(persistTheme(storage, 'dark'), 'dark');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'dark');
  assert.equal(persistTheme(storage, 'anything'), 'light');
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'light');
});

test('applyThemeToDocument toggles dark class and dataset.theme', () => {
  const classes = new Set();
  const doc = {
    documentElement: {
      dataset: {},
      classList: {
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
      },
    },
  };

  applyThemeToDocument(doc, 'dark');
  assert.equal(classes.has('dark'), true);
  assert.equal(doc.documentElement.dataset.theme, 'dark');

  applyThemeToDocument(doc, 'light');
  assert.equal(classes.has('dark'), false);
  assert.equal(doc.documentElement.dataset.theme, 'light');
});
