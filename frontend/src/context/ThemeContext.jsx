import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  applyThemeToDocument,
  getInitialTheme,
  persistTheme,
} from '../utils/themeHelpers';

const ThemeContext = createContext({
  theme: 'light',
  isDark: false,
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    if (typeof window === 'undefined') return 'light';
    return getInitialTheme(window.localStorage);
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      applyThemeToDocument(document, theme);
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme) => {
    const normalized = nextTheme === 'dark' ? 'dark' : 'light';
    if (typeof window !== 'undefined') {
      persistTheme(window.localStorage, normalized);
    }
    setThemeState(normalized);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        persistTheme(window.localStorage, next);
      }
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        toggleTheme,
        setTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
