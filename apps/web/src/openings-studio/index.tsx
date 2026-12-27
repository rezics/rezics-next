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
import { Confirm } from '../openings/confirm';
import { action, help, line, when } from '../openings/shared';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { Calendar } from './calendar';
import { Comparison } from './comparison';
import { example } from './examples';
import { GroupEditor, Groups } from './groups';
import { fileLimit, readScenario, simulation, supply, type Scenario } from './scenario';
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
  const { subject } = useSession();
  const key = subject && 'rezics.openings.scenario.' + subject;
  const [scenario, setScenario] = useState(() => example('cinema'));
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
      return !!key && localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  });
  const [confirm, setConfirm] = useState<{ command: Confirmation; previous: string }>();
  const file = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const departure = useAuthoringDeparture(dirty || edited, false, 'opening-scenario-' + revision);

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
  function replace(next: Scenario) {
    departure.requestNavigation(() => {
      resetFeedback();
      opener.current = null;
      setScenario(next);
      setDirty(false);
      setRevision((v) => v + 1);
    });
  }
  function storage(command: 'restore' | Confirmation) {
    resetFeedback();
    if (!key) return setError(m.opening_lab_storage());
    try {
      const current = localStorage.getItem(key);
      setSaved(current !== null);
      if (command === 'restore') {
        if (!current) return setError(m.opening_lab_invalid());
        try {
          replace(readScenario(current));
        } catch {
          setError(m.opening_lab_invalid());
        }
      } else if (current !== null && (confirm?.command !== command || confirm.previous !== current)) {
        setConfirm({ command, previous: current });
      } else if (command === 'save') {
        localStorage.setItem(key, JSON.stringify(scenario));
        setDirty(false);
        setSaved(true);
        setStatus(m.collection_reading_saved());
      } else {
        localStorage.removeItem(key);
        setSaved(false);
        setStatus(m.atlas_progress_deleted());
      }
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
      if (editing === 'new' && dirty) departure.requestNavigation(() => apply(next));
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
            <p className={help}>{m.opening_lab_private()}</p>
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
                  { type: 'item', label: m.opening_lab_save(), icon: <Save />, onSelect: () => storage('save') },
                  {
                    type: 'item',
                    label: m.opening_lab_restore(),
                    disabled: !saved,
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
                    disabled: !saved,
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
                <p role="status">{confirm.command === 'save' ? m.opening_lab_replace() : m.opening_lab_forget()}</p>
                <Button
                  variant={confirm.command === 'save' ? 'default' : 'destructive'}
                  className={action}
                  onClick={() => storage(confirm.command)}
                >
                  {confirm.command === 'save' ? m.opening_lab_save() : m.condition_remove()}
                </Button>
                <Button variant="outline" onClick={resetFeedback}>
                  {m.action_cancel()}
                </Button>
              </div>
            )}
            {status && <p role="status">{status}</p>}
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
