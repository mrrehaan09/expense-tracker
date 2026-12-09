import { useTheme } from '../context/ThemeContext';

export default function NightCursorGlow() {
  const { isDark } = useTheme();
  if (!isDark) return null;

  return <div aria-hidden="true" className="night-cursor-glow" />;
}
