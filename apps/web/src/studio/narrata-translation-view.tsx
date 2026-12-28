import { Languages } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { EditorExtensionTools } from '@rezics/editor';
import type { Condition, Effect } from '@rezics/narrata';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { hostedTargetId, sameHostedTarget } from './hosted-contract';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { authorCopy } from './narrata-author-copy';
import { chapterRuleVocabulary, describeRule, ruleLabel } from './narrata-rule-text';
import {
  ChapterPicker,
  DraftBody,
  PageActions,
  TitleRow,
  chapterTitle,
  useTitlePages,
  type StoryDraft,
} from './narrata-book-picker';
import { choiceCopy } from './narrata-choice-copy';
import { ChapterTransition } from './narrata-destination';
import type { ChoiceHost } from './narrata-choice-view';
import type { DraftChapter, DraftSource } from './narrata-draft';
import { applyTranslation, planTranslation, type TranslationField, type TranslationPlan } from './narrata-translation';

type Source = { host: ChoiceHost; source: DraftSource };
type Revision = NonNullable<ReturnType<EditorExtensionTools['prepareRevision']>>;

function LanguagePicker({
  host,
  source,
  chapter,
  choose,
}: Source & { chapter: DraftChapter; choose: (item: DraftChapter) => void }) {
  const { locale } = host;
  const read = useMemo(() => source.languages.bind(source, chapter), [source, chapter]);
  const pages = useTitlePages(read);
  const copy = authorCopy[locale];
  // A chapter can have translations without a declared default language. Only declared rows are paged.
  const listed = pages.items.some(
    (item) => item.language === chapter.language || sameHostedTarget(item.target, chapter.target),
  );
  const items = listed || pages.pending || pages.error ? pages.items : [chapter, ...pages.items];
  const others = items.filter((item) => hostedTargetId(item.target) !== host.documentId?.());
  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-muted-foreground">{copy.source}</p>
      {others.map((item) => (
        <TitleRow
          key={item.language ?? ''}
          label={item.title}
          detail={item.language ?? releaseSelectionCopy[locale].unlabelledLanguage}
          onClick={() => choose(item)}
        />
      ))}
      {!others.length && !pages.pending && !pages.error && !pages.more && !pages.cursor ? (
        <p>{copy.noLanguage}</p>
      ) : null}
      <PageActions locale={locale} pages={pages} more={copy.moreLanguages} />
    </div>
  );
}

function details(
  row: TranslationPlan['rows'][number],
  field: TranslationField,
  locale: ChoiceHost['locale'],
  vocabulary: ReturnType<typeof chapterRuleVocabulary>,
) {
  const words = authorCopy[locale];
  const { passage, differences } = row;
  const changed = differences.get(field.id) ?? [];
  const [id] = field.id.split('/');
  const options = passage.kind === 'choice' ? passage.choice.options.find((o) => o.id === id) : null;
  const alternative = passage.kind === 'variant' ? passage.variant.alternatives.find((a) => a.id === id) : null;
  const rule = (r: Condition | Effect) => describeRule(locale, r, vocabulary);
  const outcome = field.kind === 'label' && options ? options.outcome : undefined;
  const previous =
    changed.includes('outcome') && row.previous?.kind === 'choice'
      ? row.previous.choice.options.find((option) => option.id === id)?.outcome
      : undefined;
  const parts = changed
    .filter((key) => key !== 'outcome')
    .map((key) => {
      if (key === 'remember') return words.remember + ' · ' + (options?.remember ? words.yes : words.no);
      if (key === 'when') return words.conditionsChanged;
      if (key === 'visibleIf' || key === 'enabledIf' || key === 'effect') {
        const group = key === 'effect' ? 'effects' : key;
        const list = options?.[group];
        const label = ruleLabel(locale, group);
        return label + ' ' + (list?.length ? list.map(rule).join(', ') : '—');
      }
      return words[key];
    });
  return {
    changes: parts.join(' · '),
    when: alternative && words.when + ' ' + alternative.when.map(rule).join(', '),
    transition: outcome && (previous || 'occurrenceId' in outcome) ? { previous, outcome } : null,
  };
}

function Review({
  source,
  host,
  revision,
  draft,
  close,
}: Source & { revision: Revision; draft: StoryDraft; close: () => void }) {
  const { locale, language } = host;
  const copy = authorCopy[locale];
  const choice = choiceCopy[locale];
  const [plan] = useState(() => {
    try {
      return planTranslation(draft.body, revision.body);
    } catch {
      return null;
    }
  });
  const [vocabulary] = useState(() => chapterRuleVocabulary(draft.body, draft.chapter.occurrenceId));
  const description = useId();
  const [edits, setEdits] = useState(new Map<string, string>());
  const [removal, confirm] = useState(false);
  const [checking, busy] = useState(false);
  const [error, fail] = useState<string>();
  const [active, select] = useState(() => {
    const missing = plan?.rows.findIndex((row) => row.fields.some((f) => f.required && !f.local)) ?? -1;
    return missing < 0 ? Math.max(0, plan?.rows.findIndex((row) => !!row.change) ?? 0) : missing;
  });
  const abort = useRef<AbortController | null>(null);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const value = (field: TranslationField) => edits.get(field.id) ?? field.local;
  const missing = (field: TranslationField) => field.required && !value(field).trim();
  if (!plan) return <p role="alert">{copy.unavailable}</p>;
  if (!plan.rows.length) return <p role="status">{copy.noBlocks}</p>;
  const current = plan.rows[active]!;
  const applyLabel = plan.rows.length > 1 ? copy.applyAll(plan.rows.length) : m.editor_apply({}, { locale });
  function open(index: number) {
    select(index);
    requestAnimationFrame(() => {
      const target = row.current?.querySelector<HTMLTextAreaElement>('textarea:invalid') ?? row.current;
      target?.focus();
      target?.scrollIntoView({ block: 'center' });
    });
  }
  async function apply(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!plan || checking || !host.current()) return;
    const incomplete = plan.rows.findIndex((r) => r.fields.some(missing));
    if (incomplete >= 0) {
      fail(copy.missing);
      open(incomplete);
      return;
    }
    const command = new AbortController();
    abort.current = command;
    busy(true);
    fail(undefined);
    try {
      const next = applyTranslation(plan, edits, removal);
      const check = await source.read(draft.chapter, command.signal, true);
      if (command.signal.aborted) return;
      if (!sameHostedTarget(check.target, draft.target) || !host.current() || !host.body() || !revision.apply(next)) {
        fail(copy.stale);
        return;
      }
      close();
    } catch {
      if (!command.signal.aborted) fail(copy.unavailable);
    } finally {
      if (!command.signal.aborted) busy(false);
    }
  }
  return (
    <form className="grid min-w-0 gap-3 text-sm [&_textarea]:scroll-mb-24" onSubmit={apply} inert={checking}>
      <ChoiceField
        aria-label={copy.sync}
        value={String(active)}
        wrap
        onValueChange={(value) => select(Number(value))}
        items={plan.rows.map(({ passage, change, fields }, index) => ({
          value: String(index),
          label: [
            index + 1 + ' / ' + plan.rows.length,
            passage.kind === 'choice' ? choice.title : copy.variant,
            index === active ? null : fields.some(missing) ? copy.missing : change && copy[change],
          ]
            .filter(Boolean)
            .join(' · '),
        }))}
      />
      <div role="status" className="flex min-w-0 flex-wrap items-center gap-x-2">
        {current.change ? <span className="font-medium">{copy[current.change]}</span> : null}
        {plan.rows.some((r) => r.fields.some(missing)) ? (
          <Button
            type="button"
            className="ui-control-sm px-0 underline underline-offset-4"
            variant="link"
            size="sm"
            onClick={() => open(plan.rows.findIndex((r) => r.fields.some(missing)))}
          >
            {copy.missing} · {plan.rows.reduce((count, row) => count + row.fields.filter(missing).length, 0)}
          </Button>
        ) : null}
      </div>
      <div key={current.marker} tabIndex={-1} ref={row} className="grid min-w-0 gap-4 outline-none">
        {current.fields.map((field, index) => {
          const { changes, when, transition } = details(current, field, locale, vocabulary);
          const contextId = when || transition ? description + index : undefined;
          const heading =
            field.kind === 'fallback' || field.kind === 'alternative' ? copy[field.kind] : choice[field.kind];
          const update = (text: string) => {
            setEdits(new Map(edits).set(field.id, text));
            fail(undefined);
          };
          return (
            <div className="grid min-w-0 gap-1" key={field.id}>
              <div className="flex items-center justify-between gap-2">
                <span id={contextId} className="min-w-0 font-medium text-pretty wrap-anywhere">
                  {transition ? (
                    <ChapterTransition source={host.source} {...transition} locale={locale} />
                  ) : (
                    when || heading
                  )}
                  {changes ? (
                    <span className="font-normal text-muted-foreground wrap-anywhere">
                      {' · '}
                      {changes}
                    </span>
                  ) : null}
                </span>
                {field.source && !value(field) ? (
                  <Button
                    type="button"
                    size="sm"
                    className="ui-control-sm h-auto max-w-1/2 px-0 whitespace-normal"
                    variant="link"
                    onClick={() => update(field.source)}
                  >
                    {copy.use}
                  </Button>
                ) : null}
              </div>
              {field.source ? (
                <p
                  className="whitespace-pre-wrap text-muted-foreground wrap-anywhere"
                  lang={draft.chapter.language ?? undefined}
                >
                  {field.source}
                </p>
              ) : null}
              <Textarea
                lang={language}
                aria-label={heading + ' · ' + language}
                aria-describedby={contextId}
                required={field.required}
                maxLength={field.limit}
                className="max-h-64 min-h-11"
                placeholder={missing(field) ? copy.missing : copy.target}
                value={value(field)}
                onChange={(e) => update(e.target.value)}
              />
            </div>
          );
        })}
      </div>
      {plan.removed.length ? (
        <div className="grid min-w-0 gap-2 border-t pt-3">
          <p>{copy.lost}</p>
          <ul className="max-h-44 list-disc overflow-y-auto ps-5 text-muted-foreground" lang={language}>
            {plan.removed.map((text, index) => (
              <li className="whitespace-pre-wrap wrap-anywhere" key={index}>
                {text}
              </li>
            ))}
          </ul>
          <label className="ui-touch-target flex items-center gap-2">
            <Checkbox checked={removal} onCheckedChange={(value) => confirm(!!value)} />
            {copy.confirm}
          </label>
        </div>
      ) : null}
      <div className="sticky -bottom-4 z-10 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background pt-2 pb-4 sm:-bottom-6 sm:-mb-6 sm:pb-6">
        {error ? (
          <p role="alert" className="me-auto text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="ui-control" disabled={checking || (!removal && !!plan.removed.length)}>
          {checking ? m.studio_draft_point_loading({}, { locale }) : applyLabel}
        </Button>
      </div>
    </form>
  );
}

function Translation({ host, source, tools, close }: Source & { tools: EditorExtensionTools; close: () => void }) {
  const [revision] = useState(() => tools.prepareRevision());
  const [chapter, setChapter] = useState<DraftChapter>();
  const [language, setLanguage] = useState<DraftChapter>();
  const { locale } = host;
  const copy = authorCopy[locale];
  return (
    <ResponsiveDialog
      open
      title={copy.sync}
      description={language ? copy.review : copy.translationHelp}
      closeLabel={m.editor_cancel({}, { locale })}
      className="sm:max-w-2xl"
      finalFocus={() => false}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <div className="grid min-w-0 gap-2 text-sm" data-private-writing>
        {!revision ? (
          <p role="alert">{choiceCopy[locale].changed}</p>
        ) : !chapter ? (
          <ChapterPicker source={source} occurrenceId={host.occurrenceId} locale={locale} choose={setChapter} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                className="ui-control h-auto min-w-0 px-0 text-start whitespace-normal wrap-anywhere"
                variant="link"
                onClick={() => {
                  setChapter(undefined);
                  setLanguage(undefined);
                }}
              >
                {chapterTitle(chapter)}
              </Button>
              {language ? (
                <Button
                  type="button"
                  className="ui-control h-auto min-w-0 px-0 whitespace-normal wrap-anywhere"
                  variant="link"
                  onClick={() => setLanguage(undefined)}
                >
                  {language.language ?? releaseSelectionCopy[locale].unlabelledLanguage} →{' '}
                  {host.occurrenceId ? host.language : copy.target}
                </Button>
              ) : null}
            </div>
            {!language ? (
              <LanguagePicker chapter={chapter} source={source} host={host} choose={setLanguage} />
            ) : (
              <DraftBody chapter={language} source={source} locale={locale}>
                {(draft) => <Review host={host} source={source} draft={draft} revision={revision} close={close} />}
              </DraftBody>
            )}
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}

export function TranslateChapter({ host, tools }: { host: ChoiceHost; tools: EditorExtensionTools }) {
  const [source, show] = useState<DraftSource>();
  const copy = authorCopy[host.locale];
  if (!host.draft) return null;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="ui-control-sm"
        aria-haspopup="dialog"
        title={copy.sync}
        onClick={() => show(host.draft?.())}
      >
        <Languages aria-hidden />
        {copy.translation}
      </Button>
      {source ? (
        <Translation
          host={host}
          source={source}
          tools={tools}
          close={() => {
            show(undefined);
            tools.dismiss();
          }}
        />
      ) : null}
    </>
  );
}
