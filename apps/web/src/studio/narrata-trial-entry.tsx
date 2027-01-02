import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { FileInput, ListChecks, Play, ChevronDown, GitBranch, RotateCcw } from 'lucide-react';
import { createContext, lazy, Suspense, useContext, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { Locale } from '../paraglide/runtime.js';

import type { TrialBinding } from './narrata-trial-session';
import { trialMenuCopy } from './narrata-trial-menu';

const TrialPanel = lazy(() => import('./narrata-trial-panel').then(({ TrialPanel }) => ({ default: TrialPanel })));

export type TrialCommand =
  | { kind: 'play' | 'resume' | 'inspect' | 'audit' | 'replay' | 'report' }
  | { kind: 'simulate'; markerId: string };

const TrialContext = createContext<{
  locale: Locale;
  disabled: boolean;
  paused: boolean;
  recorded: boolean;
  launch: (command: TrialCommand) => void;
  outlineChanged: (revisionId: string) => void;
} | null>(null);

const ignore = () => {};
export function useTrialOutlineChanged() {
  return useContext(TrialContext)?.outlineChanged ?? ignore;
}

const label: Record<Locale, string> = {
  en: 'Try this choice',
  'zh-Hans': '试选此处',
  'zh-Hant': '試選此處',
  ja: 'この選択を試す',
  ko: '이 선택지 체험',
  de: 'Auswahl testen',
  fr: 'Essayer ce choix',
  es: 'Probar esta decisión',
};

export function TryChoice({ markerId }: { markerId: string }) {
  const trial = useContext(TrialContext);
  if (!trial) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="ui-control-sm"
      aria-haspopup="dialog"
      disabled={trial.disabled}
      onClick={() => trial.launch({ kind: 'simulate', markerId })}
    >
      <Play aria-hidden />
      {label[trial.locale]}
    </Button>
  );
}

export function useTrialMenu() {
  const trial = useContext(TrialContext);
  if (!trial) return null;
  const copy = trialMenuCopy(trial.locale);
  const { launch } = trial;
  const entries: MenuEntry[] = [];
  if (trial.paused)
    entries.push({ type: 'item', label: copy.resume, icon: <Play />, onSelect: () => launch({ kind: 'resume' }) });
  entries.push({ type: 'item', label: copy.play, icon: <Play />, onSelect: () => launch({ kind: 'play' }) });
  if (trial.recorded)
    entries.push({ type: 'item', label: copy.replay, icon: <RotateCcw />, onSelect: () => launch({ kind: 'replay' }) });
  entries.push({ type: 'item', label: copy.inspect, icon: <GitBranch />, onSelect: () => launch({ kind: 'inspect' }) });
  entries.push({ type: 'item', label: copy.audit, icon: <ListChecks />, onSelect: () => launch({ kind: 'audit' }) });
  entries.push({ type: 'item', label: copy.report, icon: <FileInput />, onSelect: () => launch({ kind: 'report' }) });
  return { label: copy.menu, disabled: trial.disabled, entries };
}

export function TrialActions({ compact = false }: { compact?: boolean }) {
  const menu = useTrialMenu();
  if (!menu) return null;
  return (
    <Menu
      title={menu.label}
      entries={menu.entries}
      trigger={
        compact ? (
          <ToolbarButton label={menu.label} icon={<Play />} disclosure compact disabled={menu.disabled} />
        ) : (
          <Button type="button" className="ui-control" variant="outline" disabled={menu.disabled}>
            <Play aria-hidden />
            {menu.label}
            <ChevronDown aria-hidden />
          </Button>
        )
      }
    />
  );
}

export type TrialEditor = {
  binding: TrialBinding;
  editor: RefObject<HTMLElement | null>;
  restore: () => void;
  bookHref?: string | undefined;
  opening?: string | null | undefined;
};

/** The editor stays mounted while the trial portal owns focus. Never key the editor on document changes. */
export function TrialHost({
  binding,
  editor,
  restore,
  bookHref,
  opening,
  disabled,
  children,
}: Omit<TrialEditor, 'binding'> & {
  binding: TrialBinding | null;
  disabled: boolean;
  children: ReactNode;
}) {
  const scope =
    binding &&
    JSON.stringify([binding.viewer, binding.outline.catalogueId, binding.local.occurrenceId, binding.local.language]);
  const [request, setRequest] = useState<{ command: TrialCommand; scope: string }>();
  const [changed, setChanged] = useState<{ revision: string; scope: string }>();
  const [available, setAvailable] = useState({ paused: false, recorded: false });
  const current = !!scope && request?.scope === scope;
  const value =
    binding && scope
      ? {
          locale: binding.locale,
          paused: current && available.paused,
          recorded: current && available.recorded,
          disabled,
          launch: (command: TrialCommand) => {
            if (!disabled && binding.current()) setRequest({ scope, command });
          },
          outlineChanged: (revision: string) => setChanged({ scope, revision }),
        }
      : null;
  return (
    <TrialContext.Provider value={value}>
      {children}
      {current && binding && request && (
        <Suspense fallback={null}>
          <TrialPanel
            key={scope}
            command={request.command}
            binding={
              changed?.scope === scope
                ? { ...binding, outline: { ...binding.outline, revision: changed.revision } }
                : binding
            }
            editor={editor}
            restore={restore}
            bookHref={bookHref}
            opening={opening}
            available={setAvailable}
          />
        </Suspense>
      )}
    </TrialContext.Provider>
  );
}
