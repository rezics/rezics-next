import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Switch } from '@rezics/ui/shadcn/switch';
import { createContext, useContext, useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { LibraryArt } from './library/shelf/library-art';
import { useWorkspacePreferences, WorkspacePreferences } from './workspaces';

const storageKey = 'rezics.launcher.appearance';
const themes = ['system', 'light', 'dark'] as const;
const sizes = ['small', 'standard', 'large'] as const;
type Appearance = {
  theme: (typeof themes)[number];
  coverSize: (typeof sizes)[number];
  reduceMotion: boolean;
};

const defaults: Appearance = { theme: 'system', coverSize: 'standard', reduceMotion: false };

function readAppearance(): Appearance {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null');
    if (saved && typeof saved === 'object') {
      return {
        theme: themes.find((value) => value === saved.theme) ?? defaults.theme,
        coverSize: sizes.find((value) => value === saved.coverSize) ?? defaults.coverSize,
        reduceMotion: saved.reduceMotion === true,
      };
    }
  } catch {
    // A broken or inaccessible device profile must still allow local play.
  }
  return defaults;
}

const Preferences = createContext<{
  appearance: Appearance;
  temporary: boolean;
  change: (patch: Partial<Appearance>) => void;
} | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState(readAppearance);
  const workspaces = useWorkspacePreferences();
  const theme = workspaces.active.theme === 'inherit' ? appearance.theme : workspaces.active.theme;
  const [temporary, setTemporary] = useState(false);

  useLayoutEffect(() => {
    const root = document.documentElement;
    // The shared UI follows the OS automatically when both classes are absent.
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.workspaceAccent = workspaces.active.accent;
    return () => {
      root.classList.remove('light', 'dark');
      delete root.dataset.workspaceAccent;
    };
  }, [theme, workspaces.active.accent]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.coverSize = appearance.coverSize;
    root.toggleAttribute('data-reduce-motion', appearance.reduceMotion);
    return () => {
      delete root.dataset.coverSize;
      root.removeAttribute('data-reduce-motion');
    };
  }, [appearance.coverSize, appearance.reduceMotion]);

  function change(patch: Partial<Appearance>) {
    const next = { ...appearance, ...patch };
    setAppearance(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  return (
    <WorkspacePreferences.Provider value={workspaces}>
      <Preferences.Provider value={{ appearance, temporary, change }}>{children}</Preferences.Provider>
    </WorkspacePreferences.Provider>
  );
}

function ThemeSample({ theme }: { theme: Appearance['theme'] }) {
  return (
    <span className="theme-sample" data-theme-preview={theme} aria-hidden="true">
      {(['collection', 'visual-novel', 'favorites'] as const).map((kind) => (
        <span key={kind}>
          <LibraryArt seed="preview" kind={kind} compact />
        </span>
      ))}
    </span>
  );
}

export function AppearanceSettings() {
  const id = useId();
  const preferences = useContext(Preferences);
  const active = useContext(WorkspacePreferences)?.active;
  if (!preferences) throw new Error('AppearanceSettings requires AppearanceProvider.');
  const { appearance, temporary, change } = preferences;
  return (
    <section className="appearance" aria-labelledby={id + '-heading'}>
      <h2 id={id + '-heading'}>Appearance</h2>
      <div className="appearance-row">
        <div>
          <h3 id={id + '-theme'}>Default theme</h3>
          <p>
            {active && active.theme !== 'inherit'
              ? 'This workspace has its own theme. Change it in Manage workspaces.'
              : 'System follows your device.'}
          </p>
        </div>
        <RadioGroup
          aria-labelledby={id + '-theme'}
          value={appearance.theme}
          onValueChange={(theme) => change({ theme })}
        >
          {themes.map((theme) => (
            <label key={theme}>
              <ThemeSample theme={theme} />
              <RadioGroupItem value={theme} />
              {theme === 'system' ? 'System' : theme === 'light' ? 'Light' : 'Dark'}
            </label>
          ))}
        </RadioGroup>
      </div>
      <div className="appearance-row">
        <div>
          <h3 id={id + '-size'}>Cover size</h3>
          <p>For game and collection grids.</p>
        </div>
        <RadioGroup
          aria-labelledby={id + '-size'}
          value={appearance.coverSize}
          onValueChange={(coverSize) => change({ coverSize })}
        >
          {sizes.map((size) => (
            <label key={size}>
              <RadioGroupItem value={size} />
              {size === 'small' ? 'Small' : size === 'standard' ? 'Standard' : 'Large'}
            </label>
          ))}
        </RadioGroup>
      </div>
      <Field orientation="horizontal" className="appearance-row">
        <div>
          <FieldLabel htmlFor={id + '-motion'}>Reduce cover motion</FieldLabel>
          <p id={id + '-hint'}>Keep covers still on hover.</p>
        </div>
        <Switch
          id={id + '-motion'}
          aria-describedby={id + '-hint'}
          checked={appearance.reduceMotion}
          onCheckedChange={(reduceMotion) => change({ reduceMotion })}
        />
      </Field>
      {temporary && (
        <p role="status">Couldn’t save appearance on this device. Changes apply until you close the launcher.</p>
      )}
    </section>
  );
}
