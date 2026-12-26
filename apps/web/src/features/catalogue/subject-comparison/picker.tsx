import {
  EntityPicker,
  entityPickerDistinction,
  type EntityPickerSearch,
  type EntityPickerSubject,
} from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import type { ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { csrfHeaders } from '../../../session/browser-state';
import { useSession } from '../../../session/query';
import { searchSubjectChoices } from '../../../subject/choice-search';
import { contentSubjectPreset } from '../../../threads/content-subject-search';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { distinguishTargets } from '../credit-fields';
import { loadComparison } from './query';
import { subjectId, type ComparisonAddress, type Pair } from './model';
import { ComparisonTable, type Evidence } from './table';

type Read = (address: ComparisonAddress, signal: AbortSignal) => Promise<Pair | null>;
const readPair: Read = (data, signal) => loadComparison({ data, signal, headers: csrfHeaders() });

export type ComparisonProps = Omit<ComparisonAddress, 'other'> & {
  source: object;
  queryKey?: readonly unknown[] | undefined;
  title: string;
  search?: EntityPickerSearch;
  read?: Read;
  evidence?: Evidence;
};

export default function Picker(props: ComparisonProps) {
  const session = useSession();
  const { reader, locale } = props;
  const o = { locale: locale as never };
  if (session.state === 'unknown') return <p role="status">{m.candidate_loading({}, o)}</p>;
  if (
    session.state === 'unavailable' ||
    (session.state === 'signed-in' && !session.subject) ||
    (reader !== null && (session.state !== 'signed-in' || reader !== session.subject))
  )
    return <Reload locale={locale} />;
  return <Admitted {...props} viewer={session.state === 'signed-in' ? (session.subject ?? null) : null} />;
}

function Reload({ locale }: { locale: string }) {
  return (
    <Button type="button" variant="outline" className="ui-control" onClick={() => window.location.reload()}>
      {m.subject_summary_reload({}, { locale: locale as never })}
    </Button>
  );
}

function Admitted({ viewer, ...props }: ComparisonProps & { viewer: string | null }) {
  // Global overviews are anonymous, but picker suggestions and value inspections can be personal.
  const { source, id, context, realm, reader, locale } = props;
  const lifetime = useSubjectCommunityReading({
    source,
    queryKey: props.queryKey,
    reader: viewer,
    descriptor: JSON.stringify([id, context, realm, reader, locale]),
  });
  if (!lifetime.available) return <Reload locale={locale} />;
  return <Selection key={lifetime.key} {...props} current={lifetime.isCurrent} />;
}

type SelectionState =
  | { state: 'loading'; choice?: EntityPickerSubject | undefined }
  | { state: 'ready'; choice: EntityPickerSubject; pair: Pair; returning: boolean }
  | { state: 'failed'; other: string };

function Selection({
  id,
  title,
  locale,
  context,
  realm,
  reader,
  read = readPair,
  search = searchSubjectChoices,
  current,
  evidence,
}: ComparisonProps & { current: () => boolean }) {
  const o = { locale: locale as never };
  const input = useId();
  const [selection, setSelection] = useState<SelectionState>();
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<string | undefined>(undefined);
  const preview = useRef<ShortIdentifierProps['preview']>(undefined);
  const pending = useRef<AbortController | undefined>(undefined);
  const label = m.subject_compare_choose({ title }, o);
  const choice = selection && selection.state !== 'failed' ? selection.choice : undefined;

  function clear() {
    pending.current?.abort();
    restore.current = undefined;
    preview.current = undefined;
    setSelection(undefined);
  }

  async function compare(other: string, selected?: EntityPickerSubject, origin?: string) {
    if (!current()) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    if (selected) preview.current = entityPickerDistinction(selected)?.preview;
    restore.current = origin;
    setSelection({ state: 'loading', choice: selected });
    const result = await read({ id, other, context, realm, reader, locale }, controller.signal).catch(() => null);
    if (controller.signal.aborted || !current()) return;
    if (!result || result.left.id !== id || result.right.id !== other || id === other) {
      setSelection({ state: 'failed', other });
      return;
    }
    const next = contentSubjectPreset(other, result.right.title.text || m.subject_value_unlabelled({}, o));
    setSelection({ state: 'ready', pair: result, choice: next, returning: !!origin && origin !== 'retry' });
  }

  useLayoutEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (selection?.state !== 'ready') return;
    const resume = () => {
      if (document.visibilityState === 'visible') void compare(selection.choice.id);
    };
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [selection]);
  useLayoutEffect(() => {
    if (selection?.state === 'loading' || !restore.current) return;
    const trigger = panel.current?.querySelector<HTMLElement>(`[data-comparison-statement="${restore.current}"]`);
    if (!document.activeElement || document.activeElement === document.body) {
      const destination = trigger ?? document.getElementById(input);
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    restore.current = undefined;
  }, [selection, input]);

  return (
    <div className="min-w-0 space-y-3 wrap-anywhere" ref={panel}>
      <Field
        className="max-w-xl min-w-0 gap-1.5"
        onInputCapture={() => {
          if (selection && !choice) clear();
        }}
      >
        <FieldLabel htmlFor={input}>{label}</FieldLabel>
        <EntityPicker
          inputId={input}
          label={label}
          placeholder={m.subject_lookup_hint({}, o)}
          multiple={false}
          src={coverSrc}
          value={choice ? [choice] : []}
          search={async (text, signal) => {
            const items = await search(text, signal);
            return current()
              ? distinguishTargets(items.filter((item) => item.id !== id && subjectId.test(item.id)))
              : [];
          }}
          onValueChange={([next]) => (next ? void compare(next.id, next) : clear())}
        />
      </Field>
      <p role="status" className={selection?.state === 'ready' ? 'sr-only' : 'text-sm'}>
        {selection?.state === 'ready'
          ? m.subject_compare_ready({}, o)
          : selection?.state === 'failed'
            ? m.subject_compare_failed({}, o)
            : selection
              ? m.candidate_loading({}, o)
              : null}
      </p>
      {selection?.state === 'failed' && (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => void compare(selection.other, undefined, 'retry')}
        >
          {m.subject_section_retry({}, o)}
        </Button>
      )}
      {selection?.state === 'ready' && (
        <ComparisonTable
          pair={selection.pair}
          locale={locale}
          context={context}
          realm={realm}
          returning={selection.returning}
          preview={preview.current}
          refresh={(origin) => void compare(selection.choice.id, undefined, origin)}
          evidence={evidence}
        />
      )}
    </div>
  );
}
