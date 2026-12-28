import type { OpeningDefinition } from '@rezics/openings';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ChevronDown,
  Download,
  Film,
  FolderOpen,
  Paintbrush,
  Plus,
  Save,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccountSync, syncChanged, useSyncEnabled } from '../account-sync';
import { Confirm } from '../openings/confirm';
import { action, help, line, when } from '../openings/shared';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { Calendar } from './calendar';
import { Comparison } from './comparison';
import { example } from './examples';
import { GroupEditor, Groups } from './groups';
import { fileLimit, readScenario, simulation, supply, type Scenario } from './scenario';
import { scenarioLabels } from './scenario-labels';
import { scenarioKey, scenarioSummary, scenarioSync, tooLarge } from './scenario-sync';
import { SupplyEditor } from './supply-editor';

type Props = { onCreate: (definition: OpeningDefinition) => void; onClose: () => void };
type Editor = 'new' | 'supply' | number;
type Confirmation = 'save' | 'forget';

function download(scenario: Scenario) {
  const file = new Blob([JSON.stringify(scenario)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'scenario.rezics-opening.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function Studio({ onCreate, onClose }: Props) {
  const session = useSession();
  const owner = session.state === 'signed-in' ? session.subject : null;
  const adapter = useMemo(() => (owner ? scenarioSync(owner) : null), [owner]);
  const synced = useSyncEnabled(owner, 'opening-scenarios');
  const key = owner && scenarioKey(owner);
  const words = scenarioLabels[getLocale()];
  const [scenario, setScenario] = useState(() => example('cinema'));
  const oversized = useMemo(() => synced && tooLarge(JSON.stringify(scenario)), [scenario, synced]);
  const saveLabel = synced && !oversized ? words.save : m.opening_lab_save();
  const model = useMemo(() => simulation(scenario), [scenario]);
  const [revision, setRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<Editor>();
  const [edited, setEdited] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [saved, setSaved] = useState(() => {
    try {
      return key ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  });
  const info = useMemo(() => {
    if (saved === null) return;
    try {
      return { summary: scenarioSummary(readScenario(saved)), large: tooLarge(saved) };
    } catch {
      return;
    }
  }, [saved]);
  const last = useRef(saved);
  const [base, setBase] = useState<string | null>(null);
  const pending = dirty || (base !== null && base !== saved);
  const [confirm, setConfirm] = useState<{ command: Confirmation; previous: string; synced: boolean }>();
  const file = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const chosen = useRef<string | null>(null);
  const departure = useAuthoringDeparture(
    pending || edited,
    false,
    'opening-scenario-' + revision,
    restore,
    undefined,
    undefined,
    {
      title: m.opening_leave(),
      unsaved: m.opening_unsaved(),
      pending: m.opening_pending(),
      discardTitle: m.opening_lab_restore(),
      discardUnsaved: m.opening_unsaved(),
      discardAction: m.opening_lab_restore(),
    },
  );

  // A storage change only updates the saved slot. The author still owns the comparison
  // and any unfinished form, even when the other device deleted its starting point.
  function changed(current: string | null) {
    if (last.current === current) return;
    last.current = current;
    setSaved(current);
    setConfirm(undefined);
    setStatus(current === null ? words.deleted : words.changed);
  }
  function refreshed() {
    if (!key) return;
    try {
      changed(localStorage.getItem(key));
    } catch {
      setError(m.opening_lab_storage());
    }
  }
  useLayoutEffect(() => {
    const listen = (event: StorageEvent) => {
      if (event.key === null || event.key === key) refreshed();
    };
    window.addEventListener('storage', listen);
    refreshed();
    return () => window.removeEventListener('storage', listen);
  }, [key, words]);

  useLayoutEffect(() => {
    const target = opener.current?.isConnected && editing === undefined ? opener.current : top.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [editing, revision]);

  function resetFeedback() {
    setError('');
    setStatus('');
    setConfirm(undefined);
  }
  function edit(editor: Editor) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    resetFeedback();
    setEditing(editor);
  }
  function apply(next: Scenario) {
    opener.current = null;
    setDirty(true);
    setEdited(false);
    setScenario(next);
    setEditing(undefined);
    if (editing === 'new') setRevision((v) => v + 1);
  }
  function open(next: Scenario, source: string | null) {
    resetFeedback();
    opener.current = null;
    setBase(source);
    setScenario(next);
    setDirty(false);
    setRevision((v) => v + 1);
  }
  function replace(next: Scenario) {
    departure.requestNavigation(() => open(next, null));
  }
  function restore() {
    // A second update during the discard prompt needs a fresh choice.
    const expected = chosen.current;
    chosen.current = null;
    if (!key || !expected) return;
    try {
      const current = localStorage.getItem(key);
      if (current !== expected) return changed(current);
      open(readScenario(expected), expected);
    } catch {
      setError(m.opening_lab_invalid());
    }
  }
  function storage(command: 'restore' | Confirmation) {
    resetFeedback();
    if (!key || !owner) return setError(m.opening_lab_storage());
    try {
      const current = localStorage.getItem(key);
      if (current !== saved) return changed(current);
      if (command === 'restore') {
        if (!current) return setError(m.opening_lab_invalid());
        chosen.current = current;
        departure.requestDiscard(restore);
        return;
      }
      if (
        current !== null &&
        (confirm?.command !== command || confirm.previous !== current || confirm.synced !== synced)
      ) {
        setConfirm({ command, previous: current, synced });
        return;
      }
      if (command === 'save') {
        const text = JSON.stringify(scenario);
        readScenario(text);
        localStorage.setItem(key, text);
        last.current = text;
        setSaved(text);
        setBase(text);
        setDirty(false);
        setStatus(m.own_drafts_browser_source());
      } else {
        localStorage.removeItem(key);
        changed(null);
      }
      syncChanged(owner, 'opening-scenarios');
    } catch {
      setError(m.opening_lab_storage());
    }
  }
  async function load(input: File) {
    resetFeedback();
    if (input.size > fileLimit) return setError(m.opening_lab_invalid());
    setReading(true);
    try {
      replace(readScenario(await input.text()));
    } catch {
      setError(m.opening_lab_invalid());
    } finally {
      setReading(false);
    }
  }
  const controls = {
    changed: () => setEdited(true),
    apply: (next: Scenario) => {
      if (editing === 'new' && pending) departure.requestNavigation(() => apply(next));
      else apply(next);
    },
    cancel: () => {
      setEditing(undefined);
      setEdited(false);
    },
  };
  const groups = <Groups key={'groups-' + revision} scenario={scenario} edit={edit} />;
  return (
    <>
      <div className={line + ' justify-between'}>
        <PageHeading ref={top} tabIndex={-1} className="focus:outline-none">
          {m.opening_lab_title()}
        </PageHeading>
        <Button
          variant="ghost"
          size="icon"
          aria-label={m.conversation_close()}
          onClick={() => departure.requestNavigation(onClose)}
        >
          <X aria-hidden />
        </Button>
      </div>
      {editing !== undefined &&
        (typeof editing === 'number' ? (
          <GroupEditor scenario={scenario} index={editing} {...controls} />
        ) : (
          <SupplyEditor initial={editing === 'new' ? undefined : scenario} {...controls} />
        ))}
      <div hidden={editing !== undefined} inert={reading}>
        <div className="grid min-w-0 gap-5">
          <div className="grid min-w-0 gap-2">
            <div className={line + ' justify-between'}>
              <p className={help}>{m.opening_lab_private()}</p>
              {adapter && (
                <AccountSync key={adapter.owner} adapter={adapter} onApplied={refreshed} explain={words.scope} />
              )}
            </div>
            <div className={line + ' justify-between gap-x-2'}>
              <Menu
                title={m.opening_lab_scenario()}
                sheetDescription={scenario.title}
                trigger={
                  <Button variant="outline" className={action + ' px-2.5 font-semibold @xl:text-base'}>
                    {scenario.title}
                    <ChevronDown aria-hidden />
                  </Button>
                }
                entries={[
                  { type: 'item', label: m.opening_lab_new(), icon: <Plus />, onSelect: () => edit('new') },
                  {
                    type: 'item',
                    label: m.opening_lab_cinema(),
                    icon: <Film />,
                    onSelect: () => replace(example('cinema')),
                  },
                  {
                    type: 'item',
                    label: m.opening_lab_workshop(),
                    icon: <Paintbrush />,
                    onSelect: () => replace(example('workshop')),
                  },
                  { type: 'separator' },
                  { type: 'item', label: saveLabel, icon: <Save />, onSelect: () => storage('save') },
                  {
                    type: 'item',
                    label: m.opening_lab_restore(),
                    disabled: saved === null,
                    icon: <FolderOpen />,
                    onSelect: () => storage('restore'),
                  },
                  {
                    type: 'item',
                    label: m.opening_lab_import(),
                    icon: <Upload />,
                    onSelect: () => file.current?.click(),
                  },
                  {
                    type: 'item',
                    label: m.opening_lab_export(),
                    icon: <Download />,
                    onSelect: () => download(scenario),
                  },
                  {
                    type: 'destructive',
                    label: m.opening_lab_forget(),
                    disabled: saved === null,
                    onSelect: () => storage('forget'),
                  },
                ]}
              />
              <input
                ref={file}
                type="file"
                accept=".json,application/json"
                hidden
                aria-label={m.opening_lab_import()}
                onChange={(e) => {
                  const input = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (input) void load(input);
                }}
              />
              <Button className={action + ' px-2.5'} variant="outline" onClick={() => edit('supply')}>
                <SlidersHorizontal aria-hidden />
                {m.opening_lab_supply()}
              </Button>
            </div>
            {confirm && (
              <div className={line}>
                <p role="status">
                  {confirm.command === 'save'
                    ? synced && !oversized
                      ? words.replace
                      : m.opening_lab_replace()
                    : synced
                      ? words.remove
                      : m.opening_lab_forget()}
                </p>
                {info && <p className={help}>{info.summary}</p>}
                <Button
                  variant={confirm.command === 'save' ? 'default' : 'destructive'}
                  className={action}
                  onClick={() => storage(confirm.command)}
                >
                  {confirm.command === 'save' ? saveLabel : m.condition_remove()}
                </Button>
                <Button variant="outline" onClick={resetFeedback}>
                  {m.action_cancel()}
                </Button>
              </div>
            )}
            {status && <p role="status">{status}</p>}
            {synced && (oversized || info?.large) && <p role="alert">{words.large}</p>}
            {saved !== null && !info && <p role="alert">{m.opening_lab_invalid()}</p>}
            {pending && !confirm && (
              <div className={line}>
                <Button className={action} onClick={() => storage('save')}>
                  <Save aria-hidden />
                  {saveLabel}
                </Button>
                <span className={help}>{words.editing}</span>
              </div>
            )}
            {synced && !confirm && info && base !== saved && (
              <div className={line}>
                <Button variant="outline" className={action} onClick={() => storage('restore')}>
                  <FolderOpen aria-hidden />
                  {m.opening_lab_restore()}
                </Button>
                <span className={help + ' [overflow-wrap:anywhere]'}>{info.summary}</span>
              </div>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <p className={help + ' flex flex-wrap gap-x-3'}>
              <span>{[scenario.venue, scenario.region].filter(Boolean).join(' · ')}</span>
              <span>{m.opening_lab_at() + ' ' + when(scenario.at, scenario.timezone)}</span>
            </p>
          </div>
          {!scenario.groups.length && groups}
          <Comparison key={revision} model={model} />
          {scenario.windows.length > 1 && <Calendar key={'calendar-' + revision} model={model} />}
          <div className="grid min-w-0 items-center gap-3 @3xl:grid-cols-[1fr_auto]">
            <p className={help}>{m.opening_lab_handoff()}</p>
            <Confirm
              label={m.opening_lab_hand()}
              description={[scenario.title, scenario.venue, m.opening_lab_unlisted(), m.opening_lab_handoff()].join(
                '\n',
              )}
              disabled={reading}
              onConfirm={() => {
                // The host replaces this panel in place, preserving its scroll position.
                top.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
                departure.release();
                onCreate(supply(scenario));
              }}
            />
          </div>
          {scenario.groups.length > 0 && groups}
        </div>
      </div>
    </>
  );
}
