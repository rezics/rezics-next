import {
  EntityPicker,
  entityPickerDistinction,
  type EntityPickerSearch,
  type EntityPickerSubject,
} from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import type { ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../../../kernel/read-deadline';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { csrfHeaders } from '../../../session/browser-state';
import { useSession } from '../../../session/query';
import { mapPicker } from '../../../search/picker-suggestions';
import { searchSubjectChoices } from '../../../subject/choice-search';
import { contentSubjectPreset } from '../../../threads/content-subject-search';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { candidateContext } from '../candidate-context';
import type { ValueAddress } from '../value-address';
import { distinguishTargets } from '../credit-fields';
import { comparisonHref, type ComparisonSearch } from './address';
import { loadComparison } from './query';
import { subjectId, type ComparisonAddress, type Pair } from './model';
import { ComparisonTable, type Evidence } from './table';

type Read = (address: ComparisonAddress, signal: AbortSignal) => Promise<Pair | null>;
const readPair: Read = (data, signal) =>
  readWithin((active) => loadComparison({ data, signal: active, headers: csrfHeaders() }), signal, searchReadTimeout);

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

export function Reload({ locale }: { locale: string }) {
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
  | { state: 'failed'; id: string; other: string };

type Reading = Pick<ComparisonProps, 'context' | 'realm' | 'reader' | 'locale' | 'read'> & {
  current: () => boolean;
  route?: ComparisonSearch;
  onAdmit?: (left: string, right: string) => Promise<void> | undefined;
};

export function useComparison({ locale, context, realm, reader, read = readPair, current, route, onAdmit }: Reading) {
  const o = { locale: locale as never };
  const input = useId();
  const [selection, setSelection] = useState<SelectionState>();
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<ValueAddress | 'control' | undefined>(undefined);
  const preview = useRef<ShortIdentifierProps['preview']>(undefined);
  const pending = useRef<{ id: string; other: string; controller: AbortController; suspended: boolean } | undefined>(
    undefined,
  );

  function clear() {
    pending.current?.controller.abort();
    pending.current = undefined;
    restore.current = undefined;
    preview.current = undefined;
    setSelection(undefined);
  }

  async function compare(id: string, other: string, origin?: ValueAddress | 'control', selected?: EntityPickerSubject) {
    if (!current()) return;
    pending.current?.controller.abort();
    const controller = new AbortController();
    pending.current = { id, other, controller, suspended: false };
    if (!origin) preview.current = entityPickerDistinction(selected)?.preview;
    restore.current = origin;
    setSelection({ state: 'loading', choice: selected });
    const result = await read({ id, other, context, realm, reader, locale }, controller.signal).catch(() => null);
    if (controller.signal.aborted || !current()) return;
    if (!result || result.left.id !== id || result.right.id !== other || id === other) {
      pending.current = undefined;
      preview.current = undefined;
      setSelection({ state: 'failed', id, other });
      return;
    }
    const next = contentSubjectPreset(other, result.right.title.text || m.subject_value_unlabelled({}, o));
    setSelection({ state: 'ready', pair: result, choice: next, returning: !!origin && origin !== 'control' });
    try {
      await onAdmit?.(id, other);
    } catch {
      if (!controller.signal.aborted && current()) {
        pending.current = undefined;
        setSelection({ state: 'failed', id, other });
      }
    }
  }

  const left = route?.left;
  const right = route?.right;
  const enter = useEffectEvent(() => {
    // A committed replacement already has the new pair. History entries have only coordinates.
    if (!left || !right || left === right) {
      if (selection) clear();
      return;
    }
    if (selection?.state === 'ready' && selection.pair.left.id === left && selection.pair.right.id === right) return;
    void compare(left, right);
  });
  useLayoutEffect(() => () => pending.current?.controller.abort(), [left, right]);
  useEffect(() => {
    if (route) enter();
  }, [left, right]);

  // Retire displayed data before suspension. A restored document must acquire both sides again.
  useReadingSuspension(
    () => {
      const attempt = pending.current;
      if (!attempt || attempt.suspended) return;
      attempt.suspended = true;
      attempt.controller.abort();
      preview.current = undefined;
      setSelection({ state: 'loading' });
    },
    () => {
      const attempt = pending.current;
      if (attempt?.suspended) void compare(attempt.id, attempt.other, restore.current);
    },
  );
  useLayoutEffect(() => {
    const origin = restore.current;
    if (selection?.state === 'loading' || !origin) return;
    if (selection?.state === 'ready' && route && (selection.pair.left.id !== left || selection.pair.right.id !== right))
      return;
    const trigger =
      origin !== 'control'
        ? panel.current?.querySelector<HTMLElement>(`[data-comparison-statement="${origin.id}.${origin.statement}"]`)
        : undefined;
    if (!document.activeElement || document.activeElement === document.body) {
      const destination =
        origin !== 'control' && trigger?.dataset.comparisonProperty === origin.property
          ? trigger
          : document.getElementById(input);
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    restore.current = undefined;
  }, [selection, input, left, right]);
  function remember(address: ValueAddress) {
    restore.current = address;
  }
  return { compare, clear, selection, panel, input, preview, remember };
}

export function useReadingSuspension(onSuspend: () => void, onResume: () => void) {
  const suspend = useEffectEvent(onSuspend);
  const resume = useEffectEvent(onResume);
  useEffect(() => {
    const visibility = () => (document.hidden ? suspend() : resume());
    const show = (event: PageTransitionEvent) => {
      if (event.persisted && !document.hidden) resume();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', show);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', show);
    };
  }, []);
}

export function comparisonChoices(
  current: () => boolean,
  exclude: string[],
  search: EntityPickerSearch = searchSubjectChoices,
): EntityPickerSearch {
  return mapPicker(search, (items) =>
    current() ? distinguishTargets(items.filter((item) => !exclude.includes(item.id) && subjectId.test(item.id))) : [],
  );
}

function Selection(props: ComparisonProps & { current: () => boolean }) {
  const { id, title, locale, context, realm, reader, search, current, evidence } = props;
  const o = { locale: locale as never };
  const { compare, clear, selection, panel, input, preview, remember } = useComparison(props);
  const label = m.subject_compare_choose({ title }, o);
  const choice = selection && selection.state !== 'failed' ? selection.choice : undefined;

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
          search={comparisonChoices(current, [id], search)}
          onValueChange={([next]) => (next ? void compare(id, next.id, undefined, next) : clear())}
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
          onClick={() => void compare(id, selection.other, 'control')}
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
          remember={remember}
          refresh={(origin) => void compare(id, selection.choice.id, origin)}
          tools={
            realm === undefined &&
            reader === null &&
            context === candidateContext && (
              <a
                href={comparisonHref(locale, { left: id, right: selection.choice.id })}
                className="ui-touch-target inline-flex items-center font-medium text-destination underline-offset-4 hover:underline focus-visible:underline"
              >
                {m.subject_compare_link({}, o)}
              </a>
            )
          }
          evidence={evidence}
        />
      )}
    </div>
  );
}
