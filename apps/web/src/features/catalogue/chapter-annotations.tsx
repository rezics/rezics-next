import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldTitle } from '@rezics/ui/shadcn/field';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { chapterAddress, ChapterJump } from '../../books/reader/catalogue-contents';
import { chapterMembership } from '../../books/reader/catalogue-chapters';
import { printedChapterPosition } from '../../books/reader/chapter-number';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { csrfHeaders } from '../../session/browser-state';
import type { CandidateWork } from '../../subject/candidate-lifetime';
import { subjectViewHref } from '../../subject/subject-href';
import { CandidateValue } from '../pages/scalar-value';
import { candidateContext } from './candidate-context';
import { readChapterEntries } from './chapter-annotation-actions';
import {
  chapterAppearance,
  chapterKind,
  chapterTag,
  currentKind,
  stageChapterChanges,
  type ChapterChange,
  type ChapterEntry,
  type ChapterReview,
} from './chapter-changes';
import {
  ChapterKindField,
  chapterSpoilers,
  ChapterSpoilerField,
  kindLabel,
  useChapterKinds,
} from './chapter-kind-field';
import { targetChoices, type ScopedTargetSearch } from './credit-fields';
import { editorRequest } from './editor-request';
import type { RelationTransport } from '../../subject/relation-candidates';
import { RelationEditor } from './relation-editor';
import { RelationEditorNavigation } from './relation-editor-navigation';
import { StatementReferenceGroups } from './statement-reference-groups';
import { orderingLimit, orderingUncertain, sendOrdering } from './work-parts-ordering';

type Page = { cursor: string | null; position?: string; rank?: number };
const first: Page = { cursor: null, rank: 1 };
const actionLink =
  'ui-touch-target inline-flex items-center gap-1.5 text-sm font-medium text-destination hover:underline';

function focusReview(node: HTMLHeadingElement) {
  node.focus();
}

function reviewLink(holder: { id: string; label: string }, row: ChapterReview, locale: string) {
  const command = row.command;
  if (!command?.slot.target) return;
  const { property, target, key } = command.slot;
  return subjectViewHref(
    property === chapterMembership ? holder : row.entry,
    locale,
    'relation-edit',
    new URLSearchParams({ property, target, ...(key ? { key } : {}) }).toString(),
  );
}

export function ChapterAnnotations({
  id,
  label,
  locale,
  search,
  work,
  transport,
  onSelected,
}: {
  id: string;
  label: string;
  locale: string;
  search: ScopedTargetSearch;
  work: CandidateWork;
  transport: (holder: string) => RelationTransport;
  onSelected: () => Promise<void>;
}) {
  const o = { locale: locale as Locale };
  const holder = { id, label };
  const kinds = useChapterKinds();
  const [pages, setPages] = useState<Page[]>([first]);
  const page = pages[pages.length - 1]!;
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof readChapterEntries>>>();
  const [selected, setSelected] = useState<ChapterEntry[]>([]);
  const [step, setStep] = useState<'choose' | 'edit' | 'review'>('choose');
  const [property, setProperty] = useState<ChapterChange['property']>(chapterKind);
  const [kind, setKind] = useState<string>();
  const [target, setTarget] = useState<EntityPickerSubject>();
  const [role, setRole] = useState<EntityPickerSubject>();
  const [spoiler, setSpoiler] = useState<string>();
  const [cited, setCited] = useState(false);
  const [review, setReview] = useState<ChapterReview[]>([]);
  const [busy, setBusy] = useState(false);
  const [inspecting, setInspecting] = useState<ChapterReview>();
  const heading = useRef<HTMLHeadingElement>(null);
  const running = useRef(false);
  const submitted = review.some((row) => !!row.result);
  const uncertain = review.some((row) => orderingUncertain(row.result));
  const tagSearch = useMemo(() => targetChoices(search, ['skos:Concept']), [search]);
  const characterSearch = useMemo(() => targetChoices(search, ['wd:Q95074']), [search]);
  const levels = chapterSpoilers(locale);
  const choices = [
    [chapterKind, m.chapter_edit_kind({}, o)],
    [chapterTag, m.chapter_edit_tag({}, o)],
    [chapterAppearance, m.chapter_edit_character({}, o)],
  ] as const;
  const change: ChapterChange | undefined =
    property === chapterKind
      ? kind !== undefined && kinds.data?.length && (!kind || kinds.data.some((value) => value.id === kind))
        ? { property, id: kind }
        : undefined
      : target && spoiler
        ? { property, id: target.id, spoiler, role: role?.id }
        : undefined;
  const choice = choices.find(([value]) => value === property)![1];
  const title =
    step === 'choose'
      ? m.chapter_edit_manage({}, o)
      : step === 'edit'
        ? m.chapter_edit_change({}, o)
        : m.facts_review_title({}, o);
  const show = (stage: typeof step) => {
    setStep(stage);
    requestAnimationFrame(() => {
      if (!work.live()) return;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    });
  };
  const turn = (next: Page[]) => {
    setLoaded(undefined);
    setPages(next);
  };
  useEffect(() => {
    const controller = new AbortController();
    if (!work.live()) return;
    const load = async () =>
      readChapterEntries({
        data: editorRequest({ id, cursor: page.cursor, ...(page.position ? { position: page.position } : {}) }, work),
        signal: controller.signal,
        headers: csrfHeaders(),
      });
    void load()
      .catch(() => null)
      .then((result) => {
        if (work.live() && !controller.signal.aborted) setLoaded(result);
      });
    return () => controller.abort();
  }, [id, page, work]);
  const clear = () => {
    setSelected([]);
    setReview([]);
    setCited(false);
    setKind(undefined);
    setTarget(undefined);
    setRole(undefined);
    setSpoiler(undefined);
    setProperty(chapterKind);
    if (submitted) turn([...pages.slice(0, -1), { ...page }]);
    show('choose');
  };
  async function submit() {
    if (!cited || !work.live() || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await sendOrdering(
        review,
        (command) => transport(command.id).propose(command),
        (key, result) => {
          if (work.live()) setReview((rows) => rows.map((row) => (row.key === key ? { ...row, result } : row)));
        },
      );
    } finally {
      running.current = false;
      if (work.live()) setBusy(false);
    }
  }
  if (inspecting?.command && inspecting.result?.ok) {
    const { command, result, entry } = inspecting;
    const relation = transport(command.id);
    return (
      <RelationEditor
        key={command.key}
        id={command.id}
        locale={locale}
        autoOpen
        search={search}
        composition={{
          statement: command.statement,
          slot: command.slot,
          reviewCandidate: result.candidate,
          positionEditable: false,
          session: result.session,
        }}
        transport={{
          ...relation,
          read: async (...input) => {
            const read = await relation.read(...input);
            if (!read.ok || read.authority?.disclosure !== 'available') return read;
            const related = { ...read.public.related };
            // Only the exact, freshly disclosed participants may reuse a label from this edit.
            if (command.slot.target === entry.id) related[entry.id] ??= { labels: { [locale]: entry.label } };
            else if (target && command.slot.target === target.id)
              related[target.id] ??= { labels: { [locale]: target.title } };
            for (const value of kinds.data ?? []) related[value.id] ??= { labels: value.labels };
            return { ...read, public: { ...read.public, related } };
          },
        }}
        navigation={(state) => <RelationEditorNavigation {...state} dirty={state.dirty || uncertain} />}
        onOpeningFocus={focusReview}
        onClose={() => {
          setInspecting(undefined);
          show('review');
        }}
        onSelected={async () => {
          turn([...pages.slice(0, -1), { ...page }]);
          await onSelected();
        }}
      />
    );
  }
  return (
    <section className="grid min-w-0 gap-4">
      <RelationEditorNavigation
        dirty={!!selected.length && (!submitted || uncertain)}
        pending={busy}
        isCurrent={work.live}
      />
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h1 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold">
          {title}
        </h1>
        {step === 'choose' ? (
          <a
            className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
            href={subjectViewHref(
              holder,
              locale,
              'relation-edit',
              new URLSearchParams({ property: chapterMembership }).toString(),
            )}
          >
            <Plus aria-hidden />
            {m.catalogue_part_add_chapter({}, o)}
          </a>
        ) : (
          <span className="text-sm text-muted-foreground">
            {m.facts_selection(
              {
                count: step === 'review' ? review.filter((row) => row.included).length : selected.length,
                limit: orderingLimit,
              },
              o,
            )}
          </span>
        )}
      </div>
      {step === 'choose' ? (
        <>
          <p className="text-sm text-muted-foreground">{m.chapter_edit_select({ limit: orderingLimit }, o)}</p>
          <NativeDisclosure label={m.book_catalogue_bind({}, o)} className="text-sm">
            <p className="max-w-prose text-muted-foreground">{m.chapter_edit_link({}, o)}</p>
          </NativeDisclosure>
          <ChapterJump
            locale={o.locale}
            active={!!page.position || !!page.cursor}
            requestedPosition={page.position}
            missing={
              !!page.position &&
              !!loaded &&
              loaded !== 'denied' &&
              printedChapterPosition(loaded.rows[0]?.position) !== page.position
            }
            jump={(position) => turn([position ? { cursor: null, position } : first])}
          />
          {loaded === undefined ? (
            <p role="status">{m.candidate_loading({}, o)}</p>
          ) : loaded === 'denied' ? (
            <p role="alert">{m.relation_actions_read_only({}, o)}</p>
          ) : loaded === null ? (
            <div role="alert" className="space-y-2">
              <p>{m.relation_actions_unavailable({}, o)}</p>
              <Button variant="outline" onClick={() => turn([...pages.slice(0, -1), { ...page }])}>
                {m.catalogue_create_retry({}, o)}
              </Button>
            </div>
          ) : (
            <>
              {!loaded.rows.length && !page.position && <p role="status">{m.book_catalogue_empty({}, o)}</p>}
              <ul className="min-w-0 divide-y border-y">
                {loaded.rows.map((entry) => {
                  const checked = selected.some((item) => item.statement === entry.statement);
                  const kind = currentKind(entry.draft);
                  const name = entry.label || m.subject_value_unlabelled({}, o);
                  return (
                    <li
                      key={entry.statement}
                      className={checked ? 'flex items-center gap-2 bg-muted/60 px-2' : 'flex items-center gap-2 px-2'}
                    >
                      <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-1 text-sm">
                        <Checkbox
                          checked={checked}
                          disabled={!checked && selected.length >= orderingLimit}
                          onCheckedChange={(value) =>
                            setSelected((rows) =>
                              value
                                ? rows.length < orderingLimit
                                  ? [...rows, entry]
                                  : rows
                                : rows.filter((item) => item.statement !== entry.statement),
                            )
                          }
                        />
                        <bdi className="min-w-9 text-end text-muted-foreground tabular-nums">{entry.position}</bdi>
                        <bdi className="min-w-0 flex-1 font-medium" lang={entry.lang}>
                          {name}
                        </bdi>
                        {kind && (
                          <span className="max-w-28 text-xs text-muted-foreground">
                            {kindLabel(kinds, kind, locale)}
                          </span>
                        )}
                      </label>
                      <a
                        target="_blank"
                        rel="noopener noreferrer"
                        className={actionLink}
                        href={chapterAddress(entry, holder, { id, locale, context: candidateContext, spoiler: 0 })}
                      >
                        <ArrowUpRight className="size-4" aria-hidden />
                        <span className="sr-only">
                          {m.chapter_edit_single({}, o)} · {name} · {m.guide_new_tab({}, o)}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              <VisitedPageNavigation
                locale={locale}
                section={title}
                current={page.cursor ?? undefined}
                offered={loaded.next}
                trail={{ page: page.rank ?? null, prior: pages.slice(0, -1).map(({ cursor }) => cursor ?? undefined) }}
                onSelect={(cursor, direction) => {
                  if (direction === 'next' && cursor)
                    turn([...pages.slice(-8), { cursor, ...(page.rank ? { rank: page.rank + 1 } : {}) }]);
                  else if (direction === 'first') turn([first]);
                  else {
                    const index = pages.findIndex((entry) => entry.cursor === (cursor ?? null));
                    if (index >= 0) turn(pages.slice(0, index + 1));
                  }
                  show('choose');
                }}
              />
            </>
          )}
          {selected.length > 0 && (
            <SelectionBar
              floating
              ariaLabel={title}
              count={selected.length}
              actions={null}
              cancelLabel={m.candidate_cancel({}, o)}
              moreLabel={m.disclosure_show_more({}, o)}
              onCancel={clear}
              label={(count) => m.facts_selection({ count, limit: orderingLimit }, o)}
              primaryAction={
                <Button className="ui-control max-w-full whitespace-normal" onClick={() => show('edit')}>
                  {m.chapter_edit_change({}, o)}
                </Button>
              }
            />
          )}
        </>
      ) : step === 'edit' ? (
        <>
          <div className="flex flex-wrap gap-2">
            {choices.map(([value, text]) => (
              <Button
                variant={value === property ? 'default' : 'outline'}
                key={value}
                className="ui-touch-target"
                aria-pressed={value === property}
                onClick={() => {
                  if (value === property) return;
                  setProperty(value);
                  setTarget(undefined);
                  setRole(undefined);
                  setSpoiler(undefined);
                }}
              >
                {text}
              </Button>
            ))}
          </div>
          {property === chapterKind ? (
            <ChapterKindField hideLegend value={kind} locale={locale} onChange={setKind} />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{m.chapter_edit_shared({}, o)}</p>
              <Field>
                <FieldTitle>{choice}</FieldTitle>
                <EntityPicker
                  key={property}
                  label={choice}
                  placeholder={m.classification_search({}, o)}
                  src={coverSrc}
                  value={target ? [target] : []}
                  onValueChange={(items) => setTarget(items[0])}
                  search={property === chapterTag ? tagSearch : characterSearch}
                />
              </Field>
              {property === chapterAppearance && (
                <Field>
                  <FieldTitle>{m.character_person_role({}, o)}</FieldTitle>
                  <EntityPicker
                    label={m.character_person_role({}, o)}
                    placeholder={m.classification_search({}, o)}
                    src={coverSrc}
                    value={role ? [role] : []}
                    onValueChange={(items) => setRole(items[0])}
                    search={tagSearch}
                  />
                </Field>
              )}
              <ChapterSpoilerField locale={locale} value={spoiler} onChange={setSpoiler} />
            </>
          )}
          <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => show('choose')}>
              {m.contribute_back({}, o)}
            </Button>
            <Button
              disabled={!change}
              onClick={() => {
                if (!change) return;
                setReview(stageChapterChanges(id, selected, change));
                setCited(false);
                show('review');
              }}
            >
              {m.facts_review_title({}, o)}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1">
            <h2 className="font-medium">
              {choice}
              {property !== chapterKind && (
                <>
                  {' '}
                  · <bdi>{target?.title}</bdi>
                </>
              )}
            </h2>
            {property !== chapterKind && (
              <p className="text-sm">{[role?.title, levels.get(spoiler!)].filter(Boolean).join(' · ')}</p>
            )}
            <p className="text-sm text-muted-foreground">
              {property === chapterKind ? m.chapter_edit_local({}, o) : m.chapter_edit_shared({}, o)}
            </p>
          </div>
          <ol className="min-w-0 divide-y border-y text-sm" aria-live="polite">
            {review.map((row) => {
              const { entry, result, command, skipped } = row;
              const href = reviewLink(holder, row, locale);
              return (
                <li key={row.key} className="min-w-0 space-y-1 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <bdi lang={entry.lang} className="font-medium">
                      {[entry.position, entry.label].filter(Boolean).join(' · ')}
                    </bdi>
                    {property === chapterKind && !skipped && (
                      <span>
                        {kindLabel(kinds, currentKind(entry.draft), locale)} → {kindLabel(kinds, kind!, locale)}
                      </span>
                    )}
                  </div>
                  {skipped ? (
                    <p className="text-muted-foreground">
                      {skipped === 'unchanged'
                        ? m.facts_unchanged({}, o)
                        : skipped === 'duplicate'
                          ? m.chapter_edit_duplicate({}, o)
                          : m.candidate_invalid({}, o)}
                    </p>
                  ) : result ? (
                    <div className="flex flex-wrap items-center justify-between gap-x-3">
                      <p>
                        {result.ok
                          ? m.facts_result_proposed({}, o)
                          : orderingUncertain(result)
                            ? m.work_parts_order_result_uncertain({}, o)
                            : result.reason === 'stale'
                              ? m.chapter_edit_changed({}, o)
                              : result.reason === 'denied'
                                ? m.candidate_denied({}, o)
                                : m.facts_result_refused({}, o)}
                      </p>
                      {result.ok ? (
                        <Button
                          variant="link"
                          className="ui-touch-target px-0"
                          disabled={busy}
                          onClick={() => setInspecting(row)}
                        >
                          {m.work_parts_order_review_candidate({}, o)}
                        </Button>
                      ) : (
                        href &&
                        result.reason === 'stale' && (
                          <a className={actionLink} href={href} target="_blank" rel="noopener noreferrer">
                            {m.work_parts_order_review_candidate({}, o)}
                            <ArrowUpRight aria-hidden className="size-4" />
                          </a>
                        )
                      )}
                    </div>
                  ) : (
                    command && (
                      <NativeDisclosure label={m.candidate_source({}, o)} className="min-w-0 text-muted-foreground">
                        <StatementReferenceGroups
                          locale={locale}
                          references={command.statement.references}
                          label={(property) => ({
                            text:
                              property === 'schema:url'
                                ? m.relation_citation({}, o)
                                : property === 'schema:citation'
                                  ? m.candidate_source({}, o)
                                  : property === 'rezics:chapterLocator'
                                    ? m.subject_contents({}, o)
                                    : property,
                          })}
                          showPropertyIds={false}
                          value={(part) =>
                            part.value.type === 'value' && part.value.content === id ? (
                              <bdi>{label}</bdi>
                            ) : (
                              <CandidateValue snak={part} related={{}} locale={locale} />
                            )
                          }
                        />
                      </NativeDisclosure>
                    )
                  )}
                </li>
              );
            })}
          </ol>
          <p className="text-sm text-muted-foreground">{m.facts_review_independent({}, o)}</p>
          {!review.some((row) => row.included) && <p role="status">{m.facts_review_none({}, o)}</p>}
          {!submitted && review.some((row) => row.included) && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <Checkbox checked={cited} disabled={busy} onCheckedChange={setCited} />
              {property === chapterKind ? m.catalogue_part_cite_contents({}, o) : m.chapter_edit_evidence({}, o)}
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!uncertain && (
              <Button variant="outline" disabled={busy} onClick={submitted ? clear : () => show('edit')}>
                {submitted ? m.library_selection_review_close({}, o) : m.contribute_back({}, o)}
              </Button>
            )}
            {review.some((row) => row.included) && (!submitted || uncertain || busy) && (
              <Button className="ui-control" disabled={busy || !cited} onClick={() => void submit()}>
                {busy
                  ? m.candidate_loading({}, o)
                  : uncertain
                    ? m.work_parts_order_retry({}, o)
                    : m.facts_submit({}, o)}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
