import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function ThemeControl({ value, onChange }: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const dark = value === 'dark' || (value === 'system' && systemDark);
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const Icon = dark ? Sun : Moon;
  return <button type="button" className="top-theme theme-circle" aria-label={label} title={label}
    onClick={() => onChange(dark ? 'light' : 'dark')}><Icon size={20} aria-hidden="true" /></button>;
}
