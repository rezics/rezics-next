import { Globe, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldSet, FieldLegend } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ContentItem, ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { contextChoiceInput, type ContextChoices } from './provider-context-contract';
import {
  providerContextLabel,
  type ProviderContextSource,
  type ProviderContextChoice,
  type ProviderContextLookup,
} from './provider-context-choice';
import { globalReviewContext } from './provider-queue';
import { providerAlwaysCurrent, useProviderVisit } from './provider-visit';
import { m } from '../../paraglide/messages.js';

export function ProviderContextChoiceField({
  source,
  locale,
  selected,
  editing,
  onEditingChange,
  initialLookup,
  remember,
  onChange,
  current = providerAlwaysCurrent,
}: {
  source: ProviderContextSource;
  locale: string;
  selected: ProviderContextChoice | null;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  initialLookup: ProviderContextLookup;
  remember: (lookup: ProviderContextLookup) => void;
  onChange: (choice: ProviderContextChoice | null) => void;
  current?: () => boolean;
}) {
  const id = useId();
  const visit = useProviderVisit(current, source);
  const [lookup, setLookup] = useState(initialLookup);
  const { query, pages } = lookup;
  const open = !selected || editing;
  const field = useRef<HTMLFieldSetElement>(null);
  const focus = useRef<'search' | 'change' | 'results' | null>(null);
  const [page, setPage] = useState<ContextChoices>();
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'denied' | 'unavailable' | 'query' | 'cursor'>(
    'idle',
  );
  const [resolving, setResolving] = useState(false);
  useLoadingFeedback(phase === 'loading');
  const sequence = useRef(0);
  const resolution = useRef(0);
  const generation = sequence.current;
  const selectionGeneration = resolution.current;
  const o = { locale: locale as never };
  useEffect(() => {
    if (!focus.current || !visit.live()) return;
    if (!field.current?.matches(':disabled'))
      field.current?.querySelector<HTMLElement>(`[data-choice-focus="${focus.current}"]`)?.focus();
    focus.current = null;
  });
  function save(next: ProviderContextLookup) {
    setLookup(next);
    remember(next);
  }
  function cancel() {
    if (!visit.live() || !selected || generation !== sequence.current) return;
    sequence.current++;
    resolution.current++;
    setPage(undefined);
    setPhase('idle');
    setResolving(false);
    onEditingChange(false);
    focus.current = 'change';
  }
  const message =
    phase === 'denied'
      ? selected
        ? m.setup_context_denied({}, o)
        : m.provider_scope_denied({}, o)
      : phase === 'query'
        ? m.provider_scope_query_invalid({}, o)
        : phase === 'cursor'
          ? m.provider_scope_cursor_invalid({}, o)
          : phase === 'loading'
            ? resolving
              ? m.rwqueuechoice_checking({}, o)
              : m.setup_context_searching({}, o)
            : phase === 'unavailable'
              ? m.rwqueuechoice_unavailable({}, o)
              : '';
  async function search(target: ProviderContextLookup['pages'] = [undefined], resume = false) {
    if (!visit.live() || generation !== sequence.current) return;
    const cursor = target.at(-1);
    const invalid = contextChoiceInput({ query, ...(cursor !== undefined ? { cursor } : {}) });
    resolution.current++;
    setResolving(false);
    const version = ++sequence.current;
    setPage(undefined);
    if (invalid) {
      save({ query, pages: [] });
      setPhase(invalid.field === 'cursor' ? 'cursor' : 'query');
      return;
    }
    setPhase('loading');
    try {
      const result = await source.search({ query, ...(cursor !== undefined ? { cursor } : {}) });
      if (!visit.live() || version !== sequence.current) return;
      if ('kind' in result) {
        if (result.kind !== 'unavailable') save({ query, pages: [] });
        setPhase(result.kind === 'invalid' ? (result.field === 'cursor' ? 'cursor' : 'query') : result.kind);
      } else {
        save({ query, pages: target });
        if (!resume) focus.current = 'results';
        setPage(result);
        setPhase('ready');
      }
    } catch {
      if (visit.live() && version === sequence.current) setPhase('unavailable');
    }
  }
  async function choose(target: string) {
    if (!visit.live() || generation !== sequence.current || selectionGeneration !== resolution.current) return;
    const version = ++resolution.current;
    sequence.current++;
    setPage(undefined);
    onChange(null); // Conceal the old queue before the independent exact read begins.
    setResolving(true);
    setPhase('loading');
    try {
      const result = await source.resolve(target);
      if (!visit.live() || version !== resolution.current) return;
      if ('kind' in result || result.context.id !== target || result.context.state !== 'active') {
        const denied = !('kind' in result) || result.kind === 'denied';
        focus.current = 'search';
        if (denied) save({ query, pages: [] });
        setPhase(denied ? 'denied' : 'unavailable');
      } else {
        const resolved = providerContextLabel(result, locale, m.prq_global({}, o));
        const choice = { ...resolved, label: resolved.label || m.provider_scope_unnamed({}, o) };
        focus.current = 'change';
        onChange({ ...choice, preview: reference(choice, true) });
        setPhase('idle');
      }
    } catch {
      if (visit.live() && version === resolution.current) {
        focus.current = 'search';
        setPhase('unavailable');
      }
    } finally {
      if (visit.live() && version === resolution.current) setResolving(false);
    }
  }
  const rows =
    page?.contexts.map((context) => ({
      id: context.id,
      label:
        context.id === globalReviewContext
          ? m.prq_global({}, o)
          : pickText(context.labels, locale).text || m.provider_scope_unnamed({}, o),
    })) ?? [];
  const visible = selected ? [...rows, selected] : rows;
  const groups = (options: ProviderContextChoice[]) =>
    identityPeers(
      options,
      (row) => row.id,
      (row) => [row.label],
    );
  const peers = groups(visible);
  function reference(choice: ProviderContextChoice, resolved = false) {
    if (choice.id === globalReviewContext) return;
    const matches = (resolved ? groups([...visible, choice]) : peers).get(choice.id);
    if (matches || choice.label === m.provider_scope_unnamed({}, o) || choice.label === m.prq_global({}, o)) {
      return identifierPreview(choice.id, matches ?? []);
    }
    return choice.preview;
  }
  return (
    <FieldSet
      ref={field}
      className="flex min-w-0 flex-col gap-2"
      aria-busy={resolving || phase === 'loading'}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && selected && open && !event.nativeEvent.isComposing) {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <FieldLegend className={selected ? 'sr-only' : 'flex min-h-8 items-center text-sm font-medium'}>
        {m.provider_scope_context({}, o)}
      </FieldLegend>
      {selected && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1 basis-44">
            <p className="text-sm font-medium wrap-anywhere" role="status">
              {m.provider_scope_selected({ label: selected.label }, o)}
            </p>
            {reference(selected) && (
              <ResourceIdentifier
                value={selected.id}
                preview={reference(selected)}
                label={m.prq_context({}, o)}
                locale={locale}
              />
            )}
          </div>
          {open ? (
            <Button className="ui-control" type="button" variant="ghost" onClick={cancel}>
              {m.prq_cancel({}, o)}
            </Button>
          ) : (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              data-choice-focus="change"
              onClick={() => {
                if (!visit.live() || generation !== sequence.current) return;
                focus.current = 'search';
                onEditingChange(true);
                if (pages.length) void search(pages, true);
              }}
            >
              {m.rwqueuechoice_change({}, o)}
            </Button>
          )}
        </div>
      )}
      {open && (
        <>
          <Button
            className="ui-control w-full"
            type="button"
            variant="outline"
            disabled={selected?.id === globalReviewContext}
            onClick={() => void choose(globalReviewContext)}
          >
            <Globe aria-hidden className="size-4" />
            {m.prq_global({}, o)}
          </Button>
          <div className="flex items-center gap-2">
            <Field className="min-w-0 flex-1 basis-40" data-invalid={phase === 'query'}>
              <FieldLabel className="sr-only" htmlFor={id}>
                {m.provider_scope_search({}, o)}
              </FieldLabel>
              <Input
                id={id}
                placeholder={m.provider_scope_search({}, o)}
                data-choice-focus="search"
                value={query}
                maxLength={256}
                aria-invalid={phase === 'query'}
                aria-describedby={`${id}-status`}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void search();
                  }
                }}
                onChange={(event) => {
                  if (!visit.live() || generation !== sequence.current) return;
                  sequence.current++;
                  resolution.current++;
                  setResolving(false);
                  save({ query: event.target.value, pages: [] });
                  setPage(undefined);
                  setPhase('idle');
                }}
              />
            </Field>
            <Button className="ui-control" type="button" variant="outline" onClick={() => void search()}>
              <Search aria-hidden className="size-4" />
              <span className="sr-only">{m.provider_scope_find({}, o)}</span>
            </Button>
          </div>
          {!selected && <p className="text-sm text-muted-foreground">{m.provider_scope_help({}, o)}</p>}
          {!page && pages.length > 0 && phase !== 'loading' && (
            <Button className="ui-control" type="button" variant="outline" onClick={() => void search(pages)}>
              {m.rwqueuechoice_resume({}, o)}
            </Button>
          )}
          <p
            className="empty:hidden"
            id={`${id}-status`}
            role={phase === 'query' || phase === 'cursor' ? 'alert' : 'status'}
          >
            {message}
          </p>
          {page && (
            <ContentItemFrame as="div" className="flex min-w-0 flex-col gap-2 border-t pt-3">
              <ContentItemHeading
                level={2}
                tabIndex={-1}
                className="scroll-mt-24 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
                data-choice-focus="results"
              >
                {rows.length ? m.setup_context_results_label({}, o) : m.provider_scope_empty({}, o)}
              </ContentItemHeading>
              <ul className="min-w-0 divide-y">
                {rows.map((context, index) => {
                  const preview = reference(context);
                  return (
                    <ContentItem
                      key={context.id}
                      title={context.label}
                      headingLevel={3}
                      aria-current={context.id === selected?.id ? 'true' : undefined}
                      metadata={
                        preview && (
                          <div id={`${id}-reference-${index}`} className="min-w-0">
                            <ResourceIdentifier
                              locale={locale}
                              value={context.id}
                              label={m.prq_context({}, o)}
                              preview={preview}
                            />
                          </div>
                        )
                      }
                      actions={
                        context.id === selected?.id ? (
                          <span className="text-sm font-medium">{m.setup_context_selected({}, o)}</span>
                        ) : (
                          <Button
                            className="ui-control"
                            type="button"
                            variant="outline"
                            aria-label={m.rwqueuechoice_choose({ label: context.label }, o)}
                            aria-describedby={!preview ? undefined : `${id}-reference-${index}`}
                            onClick={() => {
                              if (page.contexts.some((entry) => entry.id === context.id)) void choose(context.id);
                            }}
                          >
                            {m.provider_scope_choose({}, o)}
                          </Button>
                        )
                      }
                    />
                  );
                })}
              </ul>
              <div className="flex flex-wrap justify-between gap-2">
                {pages.length > 1 && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    onClick={() => void search(pages.slice(0, -1))}
                  >
                    {m.rwqueuechoice_previous({}, o)}
                  </Button>
                )}
                {page.next !== null && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control ms-auto"
                    onClick={() => void search([...pages.slice(-4), page.next!])}
                  >
                    {m.setup_context_next({}, o)}
                  </Button>
                )}
              </div>
            </ContentItemFrame>
          )}
        </>
      )}
    </FieldSet>
  );
}
