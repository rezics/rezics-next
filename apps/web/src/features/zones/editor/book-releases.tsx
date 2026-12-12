import { createUsePuck, useGetPuck } from '@puckeditor/core';
import {
  platformRegistry,
  UI_LOCALES,
  validateComposition,
  walkStructuralContent,
  type BookFeedRead,
  type CompositionDocument,
  type CompositionNode,
  type ZoneLanguage,
} from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useId, useMemo, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { bookOrderLabels, bookSources, toComposition, type PageEditorData } from '../../pages/editor-config';

const useEditor = createUsePuck();
const orders = ['latestChapters', 'updated', 'newSerials'] as const satisfies readonly BookFeedRead['order'][];
function localized(label: (locale: ZoneLanguage) => string) {
  return Object.fromEntries(UI_LOCALES.map((locale) => [locale, label(locale)]));
}

function existingReleaseGroup(document: CompositionDocument, source: string) {
  for (const { type, props } of walkStructuralContent(platformRegistry, document.content)) {
    if (type !== 'BookTabs' || !Array.isArray(props.children)) continue;
    const children = props.children;
    if (
      orders.every((order) =>
        children.some(
          (item) => item?.type === 'BookFeed' && item.props?.source === source && item.props?.order === order,
        ),
      )
    )
      return props.id;
  }
}

/** Reuse the exact Work list. Only the new blocks get IDs and translated starting titles. */
export function planReleaseTabs(document: CompositionDocument, source: string) {
  if (!bookSources(platformRegistry, document, 'en').some(({ value }) => value === source))
    return { kind: 'missing' } as const;
  const existing = existingReleaseGroup(document, source);
  if (existing) return { kind: 'existing', id: existing } as const;
  const children = orders.map((order) => ({
    type: 'BookFeed',
    props: {
      id: crypto.randomUUID(),
      title: localized((locale) => bookOrderLabels(locale)[order]),
      source,
      order,
      limit: 6,
    },
  }));
  const group = {
    type: 'BookTabs',
    props: {
      id: crypto.randomUUID(),
      title: localized((locale) => m.bd_quick_title({}, { locale })),
      active: children[0]!.props.id,
      children,
    },
  } satisfies CompositionNode;
  const issues = validateComposition(platformRegistry, { ...document, content: [...document.content, group] });
  if (issues.length) return { kind: issues.some(({ code }) => code === 'limit') ? 'limit' : 'invalid' } as const;
  return { kind: 'insert', group } as const;
}

export function BookReleases({ language, select }: { language: string; select: (id: string) => void }) {
  const locale = UI_LOCALES.find((value) => value === language) ?? 'en';
  const options = { locale };
  const id = useId();
  const getPuck = useGetPuck();
  const data = useEditor((state) => state.appState.data);
  const document = useMemo(() => toComposition(data as PageEditorData), [data]);
  const sources = useMemo(() => bookSources(platformRegistry, document, locale), [document, locale]);
  const [source, setSource] = useState('');
  const [notice, setNotice] = useState<{ message: string; page: typeof data } | null>(null);
  const selected = sources.some((item) => item.value === source);
  const existing = selected && existingReleaseGroup(document, source);
  const labels = bookOrderLabels(locale);
  const allowed = useEditor(
    (state) => state.getPermissions({ type: 'BookTabs' }).insert && state.getPermissions({ type: 'BookFeed' }).insert,
  );
  if (!allowed || (!sources.length && !source)) return null;

  function apply() {
    const editor = getPuck();
    if (!editor.getPermissions({ type: 'BookTabs' }).insert || !editor.getPermissions({ type: 'BookFeed' }).insert)
      return;
    const page = editor.appState.data;
    const plan = planReleaseTabs(toComposition(page as PageEditorData), source);
    if (plan.kind === 'existing') {
      select(plan.id);
      return;
    }
    if (plan.kind !== 'insert') {
      const message =
        plan.kind === 'missing'
          ? m.bd_order_choose_source({}, options)
          : plan.kind === 'limit'
            ? m.bd_quick_limit({}, options)
            : m.zone_recovery_composition({}, options);
      setNotice({ message, page });
      return;
    }
    // Append to Puck's own data. Round-tripping the whole draft would discard editor metadata and undo history.
    editor.dispatch({
      type: 'setData',
      data: (previous) => ({ content: [...previous.content, plan.group] }),
      recordHistory: true,
    });
    setNotice(null);
    select(plan.group.props.id);
  }

  return (
    <NativeDisclosure className="mb-3 border-b border-border" label={m.bd_quick_add({}, options)}>
      <div className="grid min-w-0 gap-3">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 ps-4 text-sm marker:text-muted-foreground">
          {orders.map((order) => (
            <li className="list-disc wrap-anywhere" key={order}>
              {labels[order]}
            </li>
          ))}
        </ul>
        {!existing && <p className="text-sm text-muted-foreground">{m.bd_quick_hint({}, options)}</p>}
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="grid min-w-0 max-w-full gap-1.5 text-sm">
            <label htmlFor={id}>{m.bd_order_source({}, options)}</label>
            <NativeSelect
              id={id}
              className="w-full min-w-0 max-w-full"
              value={selected ? source : ''}
              disabled={!sources.length}
              onChange={(event) => {
                setSource(event.currentTarget.value);
                setNotice(null);
              }}
            >
              <NativeSelectOption value="" disabled>
                {m.bd_order_choose_source({}, options)}
              </NativeSelectOption>
              {sources.map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={!selected}
            className="h-auto min-h-11 max-w-full whitespace-normal"
            onClick={apply}
          >
            {existing ? m.bd_quick_existing({}, options) : m.bd_quick_add({}, options)}
          </Button>
        </div>
        <p role="status" className="text-sm wrap-anywhere empty:hidden">
          {!sources.length
            ? m.bd_order_add_source({}, options)
            : source && !selected
              ? m.bd_order_choose_source({}, options)
              : existing
                ? m.bd_quick_present({}, options)
                : notice?.page === data
                  ? notice.message
                  : null}
        </p>
      </div>
    </NativeDisclosure>
  );
}
