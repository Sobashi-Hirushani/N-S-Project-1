import { useEffect, useState } from 'react';

export const themes = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

type Theme = typeof themes[number]['value'];
export const appearanceKey = 'workspace.appearance.v1';

function loadTheme(): Theme {
  try {
    const stored = localStorage.getItem(appearanceKey);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // The default also works when browser storage is unavailable.
  }
  return 'system';
}

export function useTheme() {
  const [theme, setTheme] = useState(loadTheme);
  const [saved, setSaved] = useState<boolean | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function changeTheme(value: string) {
    const choice = themes.find((item) => item.value === value);
    if (!choice) return;
    setTheme(choice.value);
    try {
      localStorage.setItem(appearanceKey, choice.value);
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }

  return { theme, changeTheme, saved };
}
