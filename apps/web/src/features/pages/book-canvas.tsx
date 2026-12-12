import { createUsePuck } from '@puckeditor/core';
import type { CompositionRegistry } from '@rezics/composition';
import { useMemo, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { presentationMessageOptions } from './curate-view-editor-messages';
import {
  bookOrderLabels,
  bookSources,
  bookTabChoices,
  listOrderLabels,
  toComposition,
  type PageEditorData,
} from './editor-config';
import { isRecord, pageText } from './shared';

const useCanvas = createUsePuck();
type DraftBlock = { input: Record<string, unknown>; locale: string };

/** Only describe authored settings. A draft cannot promise any visitor a result or a working link. */
function Summary({ input, locale, kind, children }: DraftBlock & { kind: string; children: ReactNode }) {
  const title = pageText(input.title, locale);
  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-dashed border-border bg-muted/30 p-4 text-sm wrap-anywhere">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <strong lang={title.lang} dir="auto">
          {title.text.trim() || kind}
        </strong>
        {title.text.trim() && <span className="text-xs text-muted-foreground">{kind}</span>}
      </header>
      <dl className="space-y-1">{children}</dl>
    </div>
  );
}

function Setting({ label, value, missing }: { label: string; value?: ReactNode; missing?: string | undefined }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd dir="auto" className={missing ? 'font-medium text-destructive' : undefined}>
        {missing || value}
      </dd>
    </div>
  );
}

export function BookFeedDraft({ input, locale, registry }: DraftBlock & { registry: CompositionRegistry }) {
  // Subscribe to the page because moving or deleting a sibling can invalidate this feed without touching it.
  const data = useCanvas((state) => state.appState.data);
  const sources = useMemo(
    () => bookSources(registry, toComposition(data as PageEditorData, registry), locale),
    [registry, data, locale],
  );
  return <BookFeedSummary input={input} locale={locale} sources={sources} />;
}

export function BookFeedSummary({ input, locale, sources }: DraftBlock & { sources: ReturnType<typeof bookSources> }) {
  const options = presentationMessageOptions(locale);
  const source = sources.find(({ value }) => value === input.source);
  const orders = bookOrderLabels(locale);
  const order = orders[input.order as keyof typeof orders];
  return (
    <Summary input={input} locale={locale} kind={m.bd_canvas_feed({}, options)}>
      <Setting label={m.bd_order_sort({}, options)} value={order} />
      <Setting label={m.bd_order_limit({}, options)} value={String(input.limit ?? '')} />
      <Setting
        label={m.bd_order_source({}, options)}
        value={source?.label}
        missing={
          source
            ? undefined
            : sources.length
              ? m.bd_order_choose_source({}, options)
              : m.bd_order_add_source({}, options)
        }
      />
    </Summary>
  );
}

export function BookTabDraft({ input, locale, children }: DraftBlock & { children: ReactNode }) {
  const options = presentationMessageOptions(locale);
  // Puck replaces the children prop with a drop zone in the canvas. Read the actual children from the editor.
  const items = useCanvas((state) => {
    const id = String(input.id);
    return state.getSelectorForId(id) ? state.getItemById(id)?.props.children : undefined;
  });
  const tabs = bookTabChoices(items, locale);
  const active = tabs.find(({ value }) => value === input.active);
  return (
    <div className="min-w-0 space-y-3">
      <Summary input={input} locale={locale} kind={m.bd_canvas_tabs({}, options)}>
        <Setting
          label={m.bd_order_active({}, options)}
          value={active?.label}
          missing={
            active ? undefined : tabs.length ? m.bd_order_choose_tab({}, options) : m.bd_order_add_tab({}, options)
          }
        />
      </Summary>
      {children}
    </div>
  );
}

export function BookListDraft({ input, locale, fallback }: DraftBlock & { fallback: ReactNode }) {
  const options = presentationMessageOptions(locale);
  const row = Array.isArray(input.types) && input.types.length === 1 ? input.types[0] : undefined;
  const type = isRecord(row) ? row.value : row;
  if (type !== 'schema:Book' && type !== 'bf:Instance') return fallback;
  const sort = listOrderLabels(locale);
  const paged = input.paged === true;
  const limit = paged && typeof input.limit === 'number' ? Math.min(12, input.limit) : input.limit;
  return (
    <Summary
      input={input}
      locale={locale}
      kind={type === 'schema:Book' ? m.bd_list_book({}, options) : m.bd_list_edition({}, options)}
    >
      <Setting label={m.bd_order_sort({}, options)} value={sort[input.sort as keyof typeof sort]} />
      <Setting
        label={paged ? m.bd_canvas_page({}, options) : m.bd_order_limit({}, options)}
        value={String(limit ?? '')}
      />
      <Setting label={m.bd_canvas_id({}, options)} value={<bdi dir="ltr">{String(input.id ?? '')}</bdi>} />
    </Summary>
  );
}
