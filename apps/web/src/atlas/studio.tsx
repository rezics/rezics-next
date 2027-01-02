import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import {
  isAtlasSource,
  type AtlasDefinition,
  type AtlasDetail,
  type AtlasDraft,
  type AtlasEvent,
  type AtlasSource,
  type AtlasReference,
} from '@rezics/document/atlas';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronLeft, ExternalLink, Eye, Save, Undo2 } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { productAnchor } from '../product-entry-navigation';
import { SubjectSelection } from '../templates/fields';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { SignInPrompt } from '../threads/write-prompts';
import { atlasHref, atlasListHref, atlasNewHref } from './address';
import { useAtlasSession } from './reader-session';
import { currentAtlasSession } from './session-snapshot';
import { useAtlasCommand, useAtlasDetail, useAtlasList } from './api';
import { AtlasFailure, AtlasPending, usePageWindow } from './gallery-parts';
import { CurrentComparison } from './publication';
import { SubjectChronology } from './studio-timeline';
import type { AtlasRecheck } from './studio-compare-model';
import { StudioPreview } from './studio-preview';
import type { StudioSelection } from './studio-events';
import { actionSize, CalendarFields, fieldStyle, sheetOptions } from './studio-fields';
import {
  draftCommand,
  newSheet,
  prepareDraft,
  startDraft,
  type StudioIssue,
  type StudioOrigin,
  studioDestination,
} from './studio-model';
import { StudioOutline } from './studio-outline';
import { undoSheetChange, type SheetChange } from './studio-sheet-change';
import { SheetEditor } from './studio-sheets';
import { PickSheets } from './studio-sources';

type Props = {
  view?: AtlasReference | undefined;
  copy?: boolean | undefined;
  realmId?: string | undefined;
  source?: AtlasSource | undefined;
};

function problemText({ reason }: StudioIssue) {
  const errors = {
    title: m.atlas_studio_need_title,
    empty: m.atlas_studio_need_sheet,
    calendar: m.atlas_studio_bad_calendar,
    sheet: m.atlas_studio_need_name,
    event: m.atlas_studio_bad_event,
    window: m.atlas_studio_bad_range,
    chapter: m.atlas_studio_bad_chapter,
    target: m.atlas_studio_bad_target,
    size: m.atlas_studio_size,
    invalid: m.atlas_studio_invalid,
    unreachable: m.atlas_studio_unreachable,
  };
  return errors[reason]();
}

export function StudioEditor({
  initial,
  resume,
  onSaved,
  reader,
  write,
}: {
  initial: StudioOrigin;
  resume?: StudioSelection | undefined;
  onSaved: (target: AtlasReference, resume?: StudioSelection) => void;
  reader: string;
  write: ReturnType<typeof useAtlasCommand>;
}) {
  const router = useRouter();
  // Retain the selected revision and the head version seen on entry, even after a background refresh.
  const [origin] = useState(initial);
  const { atlas, copy, view } = origin;
  const realmId = atlas ? atlas.realmId : origin.realmId;
  const [seed] = useState(() => startDraft(origin, m.correction_day()));
  const [draft, setDraft] = useState(seed);
  const [active, select] = useState<StudioSelection>(
    () =>
      resume ??
      (view?.sheet && seed.definition.sheets.some((item) => item.key === view.sheet)
        ? { sheet: view.sheet, marker: view.marker }
        : { sheet: seed.definition.sheets[0]?.key }),
  );
  const [leaving, setLeaving] = useState(false);
  const busy = write.busy || leaving;
  const current = !copy && !write.error && draft === seed && atlas && atlas.latest === atlas.revision ? atlas : null;
  const [kept, keep] = useState<AtlasRecheck>();
  const [preview, show] = useState<AtlasDetail | null>(null);
  const [timeline, inspect] = useState<AtlasDefinition | null>(null);
  const [problem, report] = useState<StudioIssue | null>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const repair = useRef<StudioSelection | undefined>(undefined);
  const editingPeer = useRef(false);
  const fields = useRef<HTMLFieldSetElement>(null);
  const failure = useRef<HTMLParagraphElement>(null);
  // The new sheet's fields only exist after the preview and selection commit together.
  useEffect(() => {
    if (preview || !returning.current) return;
    returning.current = false;
    const place = repair.current;
    repair.current = undefined;
    const target =
      place && !place.event
        ? fields.current?.querySelector<HTMLElement>(place.marker ? '[data-studio="marker"]' : '[data-studio="sheet"]')
        : undefined;
    if (target instanceof HTMLDetailsElement) target.open = true;
    const rule = target?.querySelector<HTMLDetailsElement>('details[data-window]');
    if (rule) rule.open = true;
    const input =
      place && !place.event
        ? (rule?.querySelector('summary') ??
          fields.current?.querySelector<HTMLElement>('[data-studio="sheet"] summary'))
        : fields.current?.querySelector<HTMLInputElement>('[data-studio="event"] input[aria-required]');
    if (input) {
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'center' });
    } else previewButton.current?.focus();
  }, [preview, active]);
  useEffect(() => {
    if (write.error) failure.current?.focus();
  }, [write.error]);
  useEffect(() => {
    if (resume?.event)
      fields.current?.querySelector<HTMLElement>('[data-studio="event"] input[aria-required]')?.focus();
  }, [resume]);
  const departure = useAuthoringDeparture(
    draft !== seed || write.busy || !!write.error,
    write.busy,
    JSON.stringify([reader, atlas?.id, atlas?.revision, copy, realmId, origin.source]),
    undefined,
    undefined,
    undefined,
    { title: m.atlas_studio_leave(), unsaved: m.atlas_studio_unsaved(), pending: m.thread_authoring_leave_pending() },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
  const { definition } = draft;
  const { sheets } = definition;
  const sheet = sheets.find((item) => item.key === active.sheet) ?? sheets[0];

  const [previous, remember] = useState<{ change: SheetChange; selection: StudioSelection }>();
  const recovered = useMemo(() => previous && undoSheetChange(previous.change, definition), [previous, definition]);
  const undo = useRef<HTMLButtonElement>(null);
  const changing = useRef(false);
  useEffect(() => {
    if (!changing.current) return;
    changing.current = false;
    const target = undo.current ?? fields.current?.querySelector<HTMLElement>('[data-studio="sheet"] summary');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }, [previous]);
  function apply(change: SheetChange, marker?: string) {
    if (busy || change.before !== definition || change.after === definition || change.conflicts.size) return;
    const index = sheets.indexOf(change.sheet);
    changing.current = true;
    remember({ change, selection: active });
    update(change.after);
    select({ sheet: change.key ?? (change.after.sheets[index] ?? change.after.sheets.at(-1))?.key, marker });
  }
  function restore() {
    if (!previous || !recovered || busy) return;
    changing.current = true;
    select(previous.selection);
    remember(undefined);
    if (
      recovered === seed.definition &&
      draft.title === seed.title &&
      draft.description === seed.description &&
      draft.subjectIds === seed.subjectIds
    )
      edit(seed);
    else update(recovered);
  }

  useEffect(() => {
    if (!problem || !fields.current) return;
    const section = problem.event ? 'event' : problem.marker ? 'marker' : problem.sheet ? 'sheet' : problem.reason;
    const group = fields.current.querySelector<HTMLElement>('[data-studio="' + section + '"]');
    if (!group) return;
    if (group instanceof HTMLDetailsElement) group.open = true;
    const disclosure =
      problem.reason === 'chapter' || problem.reason === 'window'
        ? group.querySelector<HTMLDetailsElement>('details[data-window]')
        : null;
    if (disclosure) disclosure.open = true;
    const area = disclosure ?? group;
    const field =
      area.querySelector<HTMLElement>('[aria-invalid="true"]') ?? area.querySelector<HTMLElement>('input,button');
    field?.focus({ preventScroll: true });
    (field ?? area).scrollIntoView({ block: 'center' });
  }, [problem]);

  function edit(next: AtlasDraft) {
    if (busy) return;
    report(null);
    setDraft(next);
  }
  function update(next: AtlasDefinition) {
    edit({ ...draft, definition: next });
  }
  function openEvent(event: AtlasEvent, returnEvent?: string) {
    returning.current = !timeline;
    editingPeer.current = !!timeline;
    select({ sheet: event.sheet, marker: event.marker, event: event.key, returnEvent });
    inspect(null);
  }
  async function review(action: 'chronology' | 'preview' | 'save' | 'stay' | 'copy') {
    if (busy) return;
    const result = prepareDraft(draft);
    if ('issue' in result) {
      if (result.issue.sheet && (!result.issue.event || result.issue.event !== active.event))
        select({ sheet: result.issue.sheet, marker: result.issue.marker, event: result.issue.event });
      report(result.issue);
      return;
    }
    report(null);
    if (action === 'chronology') {
      editingPeer.current = false;
      inspect(result.draft.definition);
      return;
    }
    if (action === 'preview') {
      show({
        ...result.draft,
        id: atlas?.id ?? 'preview',
        ownerId: reader,
        realmId: realmId ?? null,
        visibility: 'private',
        revision: atlas?.revision ?? 1,
        version: atlas?.version ?? 1,
        published: null,
        retired: false,
        editable: false,
        updatedAt: '',
        source: null,
        latest: atlas?.revision ?? 1,
        history: [],
        nextHistory: null,
      });
      return;
    }
    const saved = await write.submit(
      draftCommand(action === 'copy' ? { ...origin, copy: true } : origin, result.draft),
    );
    if (!saved) return;
    setLeaving(true);
    departure.release();
    const place = studioDestination(result.draft.definition, active, view);
    onSaved(
      { id: saved.id, revision: saved.revision, ...place },
      action === 'stay'
        ? { sheet: place.sheet, marker: place.marker, event: active.event, returnEvent: active.returnEvent }
        : undefined,
    );
  }

  return (
    <div className="grid min-w-0 gap-3">
      {atlas ? (
        <a
          className="inline-flex w-fit max-w-full items-center gap-1 text-sm underline underline-offset-4"
          href={atlasHref({ ...view, id: atlas.id, revision: atlas.revision })}
        >
          <ChevronLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
          <span className="min-w-0 wrap-anywhere">
            <bdi>{atlas.title}</bdi> · {m.changes_revision({ revision: atlas.revision })}
          </span>
        </a>
      ) : null}

      {resume && draft === seed ? (
        <p role="status" className="text-sm text-muted-foreground">
          {realmId ? m.atlas_gallery_updated() + ' ' + m.atlas_world_managers() : m.studio_workspace_saved()}
        </p>
      ) : null}
      <fieldset ref={fields} disabled={busy} className="grid min-w-0 gap-3">
        <label data-studio="title" className={fieldStyle}>
          {m.library_collection_title()} *
          <Input
            autoComplete="off"
            dir="auto"
            maxLength={100}
            aria-required
            value={draft.title}
            aria-invalid={problem?.reason === 'title'}
            onChange={(e) => edit({ ...draft, title: e.currentTarget.value })}
          />
        </label>
        <CalendarFields definition={definition} update={update} />
        <FormSection data-studio="empty" className="gap-3 sm:gap-3" aria-label={m.atlas_studio_sheets()}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            {sheet ? (
              <div className="min-w-0 flex-1 basis-32">
                <StudioOutline fields={fields} definition={definition} active={active} select={select} />
              </div>
            ) : (
              <h2 className="self-center text-base font-semibold">{m.atlas_studio_sheets()}</h2>
            )}
            <PickSheets
              sheets={sheets}
              choose={(source, marker) => {
                const next = newSheet(source);
                update({ ...definition, sheets: [...sheets, next] });
                select({ sheet: next.key, marker });
              }}
            />
          </div>
          {previous && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1 basis-52 wrap-anywhere" role="status">
                <p className="font-medium">
                  {previous.change.key ? m.atlas_change_replaced() : m.atlas_change_removed()} ·{' '}
                  <bdi>
                    {
                      sheetOptions(previous.change.before.sheets).find(
                        (item) => item.value === previous.change.sheet.key,
                      )?.label
                    }
                  </bdi>
                </p>
                <p className="text-muted-foreground">{recovered ? m.atlas_change_undo() : m.atlas_change_blocked()}</p>
              </div>
              <Button
                type="button"
                ref={undo}
                variant="outline"
                size="sm"
                className="ui-control-sm"
                disabled={!recovered}
                onClick={restore}
              >
                <Undo2 aria-hidden />
                {m.editor_undo()}
              </Button>
            </div>
          )}
          {sheet ? (
            <SheetEditor
              apply={apply}
              sheet={sheet}
              active={active}
              select={select}
              definition={definition}
              update={update}
              chronology={() => void review('chronology')}
              returnTo={openEvent}
            >
              {(markers) => (
                <SubjectChronology
                  definition={timeline}
                  markers={markers}
                  selected={active.event}
                  close={() => inspect(null)}
                  finalFocus={() => {
                    const selector = editingPeer.current
                      ? '[data-studio="event"] input[aria-required]'
                      : '[data-studio="chronology"]';
                    return fields.current?.querySelector<HTMLElement>(selector) ?? false;
                  }}
                  edit={(event) => openEvent(event, event.key === active.event ? active.returnEvent : active.event)}
                />
              )}
            </SheetEditor>
          ) : (
            <div className="grid min-w-0 gap-3 rounded-xl bg-muted/60 p-4 text-sm">
              <p>{m.atlas_visit_first_sheet()}</p>
              <a
                className="inline-flex w-fit max-w-full items-center gap-2 underline underline-offset-4"
                href={productAnchor(
                  router,
                  '/' + getLocale() + '/discussions/new/' + encodeURIComponent(realmId ?? PAGE_GLOBAL_CONTEXT),
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                {m.thread_new_heading()}
                <span className="sr-only">{m.books_catalogue_new_tab()}</span>
                <ExternalLink aria-hidden className="size-4 shrink-0" />
              </a>
            </div>
          )}
        </FormSection>
        <div className="min-w-0 divide-y border-b">
          <NativeDisclosure
            label={
              m.library_collection_description() +
              ' · ' +
              m.tpl_gallery_related() +
              ' ' +
              draft.subjectIds.length +
              '/16'
            }
          >
            <div className="grid min-w-0 gap-3">
              <label className={fieldStyle}>
                {m.library_collection_description()}
                <Textarea
                  dir="auto"
                  value={draft.description}
                  rows={3}
                  maxLength={2000}
                  onChange={(e) => edit({ ...draft, description: e.currentTarget.value })}
                />
              </label>
              <fieldset className="min-w-0">
                <legend className="mb-1">{m.tpl_gallery_related()}</legend>
                <SubjectSelection
                  ids={draft.subjectIds}
                  limit={16}
                  update={(subjectIds) => edit({ ...draft, subjectIds })}
                />
              </fieldset>
            </div>
          </NativeDisclosure>
        </div>
      </fieldset>
      {copy ? <p className="text-sm text-muted-foreground">{m.atlas_studio_copy_help()}</p> : null}
      <p className="text-sm text-muted-foreground">
        {realmId ? m.atlas_studio_realm_draft() : m.atlas_studio_personal_draft()}
      </p>
      {write.error ? (
        <div className="grid min-w-0 gap-2 text-sm">
          <p ref={failure} tabIndex={-1} role="alert" className="scroll-mt-20 scroll-mb-28 text-destructive">
            {write.error}
          </p>
          {atlas && !copy && write.compare?.action === 'edit' && write.compare.id === atlas.id ? (
            <CurrentComparison notice={failure} origin={atlas} draft={write.compare.draft} />
          ) : null}
          {atlas ? (
            <div className="flex flex-wrap items-center gap-3">
              <a className="underline" target="_blank" rel="noopener" href={atlasHref({ id: atlas.id })}>
                {m.tpl_gallery_latest()}
              </a>
              {!copy ? (
                <Button
                  type="button"
                  variant="outline"
                  className={actionSize}
                  disabled={write.busy}
                  onClick={() => void review('copy')}
                >
                  {m.atlas_studio_save_copy()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <FormActions className="sticky bottom-[var(--bottom-nav-height,0px)] z-10 justify-end gap-1 bg-background py-2 sm:gap-2">
        {!problem && draft !== seed ? (
          <p role="status" className="me-auto hidden text-sm text-muted-foreground md:block">
            {m.studio_workspace_unsaved()}
          </p>
        ) : null}
        {problem ? (
          <p className="me-auto min-w-0 flex-1 basis-full text-sm text-destructive sm:basis-52" role="alert">
            {problemText(problem)}
          </p>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          className={actionSize + ' max-sm:px-2'}
          disabled={busy}
          ref={previewButton}
          onClick={() => void review('preview')}
        >
          <Eye aria-hidden />
          <span className="max-sm:sr-only">{m.studio_workspace_preview()}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          className={actionSize + ' max-sm:px-2'}
          disabled={busy || !!current}
          onClick={() => void review('stay')}
        >
          {m.atlas_world_save_continue()}
        </Button>
        {current ? (
          <a
            className={buttonVariants({ className: actionSize })}
            href={atlasHref({
              ...studioDestination(current.definition, active, view),
              id: current.id,
              revision: current.revision,
            })}
          >
            {m.authored_review_step()}
          </a>
        ) : (
          <Button type="button" className={actionSize} disabled={busy} onClick={() => void review('save')}>
            <Save aria-hidden className="max-sm:hidden" />
            {busy ? m.studio_workspace_saving() : m.atlas_world_save_review()}
          </Button>
        )}
      </FormActions>
      {preview ? (
        <StudioPreview
          atlas={preview}
          kept={kept}
          keep={keep}
          active={active}
          entry={view}
          close={(next) => {
            returning.current = true;
            repair.current = next;
            if (next) select(next);
            show(null);
          }}
        />
      ) : null}
    </div>
  );
}

// One pending transition per router. Only keep the selected keys until the saved revision has been read.
const resumes = new WeakMap<AnyRouter, { identity: string; href: string; selection: StudioSelection }>();

function ConnectedEditor(props: { initial: StudioOrigin; reader: string }) {
  const write = useAtlasCommand();
  const router = useRouter();
  const [resume] = useState(() => {
    const next = resumes.get(router);
    const { view, copy, atlas } = props.initial;
    if (
      !next ||
      copy ||
      !view ||
      !atlas ||
      next.identity !== currentAtlasSession().identity ||
      next.href !== atlasHref(view, 'edit') ||
      atlas.revision !== view.revision
    )
      return;
    return next.selection;
  });
  useEffect(() => {
    resumes.delete(router);
  }, [router]);
  function onSaved(target: AtlasReference, selection?: StudioSelection) {
    if (!selection) return window.location.assign(atlasHref(target));
    const href = atlasHref(target, 'edit');
    const identity = currentAtlasSession().identity;
    resumes.set(router, { identity, href, selection });
    void router.navigate({ href, replace: true }).catch(() => {
      if (currentAtlasSession().identity === identity) window.location.replace(href);
    });
  }
  return <StudioEditor {...props} write={write} resume={resume} onSaved={onSaved} />;
}

function StudioVisit({ view, copy = false, source, realmId, reader }: Props & { reader: string }) {
  const { id, revision } = view ?? {};
  const detail = useAtlasDetail(id ? { id, ...(revision !== undefined ? { revision } : {}) } : null);
  const home = useAtlasList(!id && realmId ? { scope: 'realm', realmId } : null);
  const required = id ? detail : realmId ? home : null;
  const { page: atlas } = usePageWindow(detail.status, detail.data);
  const { page: realm } = usePageWindow(home.status, home.data);
  const page = id ? atlas : realm;
  const frame = (children: React.ReactNode) => (
    <StudioFrame view={view} copy={copy} realmId={atlas?.realmId ?? realmId}>
      {children}
    </StudioFrame>
  );
  if (required && !page && (required.status === 'idle' || required.status === 'loading')) {
    return frame(<AtlasPending />);
  }
  if (required && !page) {
    return frame(
      <div className="flex flex-wrap items-center gap-3">
        <AtlasFailure unavailable={required.status === 'unavailable'} retry={required.retry} />
        {id ? (
          <a className="underline" href={atlasHref({ id })}>
            {m.tpl_gallery_latest()}
          </a>
        ) : null}
      </div>,
    );
  }
  if (
    (id && (!atlas || atlas.id !== id || (revision !== undefined && revision !== atlas.revision))) ||
    (atlas && (atlas.retired || (!atlas.editable && (!copy || !!atlas.realmId)))) ||
    (!id && (copy || (realmId && !realm?.canManageRealm) || (source && !isAtlasSource(source))))
  )
    return frame(<p role="alert">{m.atlas_studio_denied()}</p>);
  return frame(
    <AuthoringDepartureBoundary>
      <PreviewScope>
        <ConnectedEditor initial={{ atlas, copy, source, realmId, view }} reader={reader} />
      </PreviewScope>
    </AuthoringDepartureBoundary>,
  );
}

export function AtlasStudio(props: Props) {
  const visit = useAtlasSession();
  const { view, copy, source, realmId } = props;
  const address = view ? atlasHref(view, copy ? 'copy' : 'edit') : atlasNewHref(source, realmId);
  if (visit.ready && visit.reader && visit.writable)
    return (
      <StudioVisit key={JSON.stringify([visit.identity, getLocale(), address])} {...props} reader={visit.reader} />
    );
  return (
    <StudioFrame {...props}>
      {!visit.ready ? (
        <AtlasPending />
      ) : !visit.reader ? (
        <SignInPrompt returnTo={address} />
      ) : (
        <p role="alert">{m.atlas_studio_denied()}</p>
      )}
    </StudioFrame>
  );
}
export function StudioFrame({ copy, view, realmId, children }: Props & { children: React.ReactNode }) {
  const heading = copy
    ? m.atlas_studio_copy()
    : view
      ? m.atlas_studio_edit()
      : realmId
        ? m.atlas_gallery_new_realm()
        : m.atlas_gallery_new();
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-5xl gap-2 px-3 py-2 sm:px-6">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{heading}</h1>
        <a
          className="inline-flex w-fit items-center gap-1 text-sm"
          href={atlasListHref(realmId ? { realmId, scope: 'realm' } : { scope: 'mine' })}
        >
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
          {realmId ? m.atlas_gallery_realm() : m.atlas_gallery_mine()}
        </a>
      </header>
      {children}
    </div>
  );
}
