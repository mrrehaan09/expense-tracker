export const THEME_STORAGE_KEY = 'fintrack_theme';

export function getInitialTheme(storage) {
  try {
    const saved = storage?.getItem?.(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

export function persistTheme(storage, theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  try {
    storage?.setItem?.(THEME_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage access errors
  }
  return normalized;
}

export function applyThemeToDocument(doc, theme) {
  if (!doc?.documentElement) return;
  const isDark = theme === 'dark';
  doc.documentElement.classList.toggle('dark', isDark);
  doc.documentElement.dataset.theme = isDark ? 'dark' : 'light';
}
