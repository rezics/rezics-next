import { useEffect, useRef, useState } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import {
  isAtlasSource,
  type AtlasDefinition,
  type AtlasDetail,
  type AtlasDraft,
  type AtlasSource,
  type AtlasReference,
} from '@rezics/document/atlas';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronLeft, ExternalLink, Eye, Save } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { SubjectSelection } from '../templates/fields';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { SignInPrompt } from '../threads/write-prompts';
import {
  atlasHref,
  atlasListHref,
  atlasNewHref,
  useAtlasCommand,
  useAtlasDetail,
  useAtlasList,
  useAtlasSession,
} from './api';
import { AtlasFailure, AtlasPending, usePageWindow } from './gallery-parts';
import { AtlasReader } from './reader';
import type { StudioSelection } from './studio-events';
import { actionSize, CalendarFields, AtlasKeyField, sheetOptions, fieldStyle } from './studio-fields';
import {
  draftCommand,
  newSheet,
  prepareDraft,
  sheetLimit,
  startDraft,
  type StudioIssue,
  type StudioOrigin,
  studioDestination,
} from './studio-model';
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
  onSaved,
  reader,
  write,
}: {
  initial: StudioOrigin;
  onSaved: (target: AtlasReference) => void;
  reader: string;
  write: ReturnType<typeof useAtlasCommand>;
}) {
  // Retain the selected revision and the head version seen on entry, even after a background refresh.
  const [origin] = useState(initial);
  const { atlas, copy, view } = origin;
  const realmId = atlas ? atlas.realmId : origin.realmId;
  const [seed] = useState(() => startDraft(origin, m.correction_day()));
  const [draft, setDraft] = useState(seed);
  const [active, select] = useState<StudioSelection>(() =>
    view?.sheet && seed.definition.sheets.some((item) => item.key === view.sheet)
      ? { sheet: view.sheet, marker: view.marker }
      : { sheet: seed.definition.sheets[0]?.key },
  );
  const [preview, show] = useState<AtlasDetail | null>(null);
  const [problem, report] = useState<StudioIssue | null>(null);
  const fields = useRef<HTMLFieldSetElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (write.error) failure.current?.focus();
  }, [write.error]);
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
    if (write.busy) return;
    report(null);
    setDraft(next);
  }
  function update(next: AtlasDefinition) {
    edit({ ...draft, definition: next });
  }
  async function review(action: 'preview' | 'save' | 'copy') {
    if (write.busy) return;
    const result = prepareDraft(draft);
    if ('issue' in result) {
      if (result.issue.sheet)
        select({ sheet: result.issue.sheet, marker: result.issue.marker, event: result.issue.event });
      report(result.issue);
      return;
    }
    report(null);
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
    departure.release();
    onSaved({
      id: saved.id,
      revision: saved.revision,
      ...studioDestination(result.draft.definition, active, view),
    });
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

      <fieldset ref={fields} disabled={write.busy} className="grid min-w-0 gap-3">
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
        <FormSection data-studio="empty" className="gap-3 sm:gap-3" aria-label={m.atlas_studio_sheets()}>
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
            {sheet ? (
              <div className="min-w-0 flex-1 basis-32">
                <AtlasKeyField
                  label={m.atlas_studio_sheets() + ' · ' + sheets.length + '/' + sheetLimit}
                  options={sheetOptions(sheets)}
                  value={sheet.key}
                  change={(key) => select({ sheet: key })}
                />
              </div>
            ) : (
              <h2 className="self-center text-base font-semibold">{m.atlas_studio_sheets()}</h2>
            )}
            <PickSheets
              sheets={sheets}
              choose={(source) => {
                const next = newSheet(source);
                update({ ...definition, sheets: [...sheets, next] });
                select({ sheet: next.key });
              }}
            />
          </div>
          {sheet ? (
            <SheetEditor sheet={sheet} active={active} select={select} definition={definition} update={update} />
          ) : (
            <div className="grid min-w-0 gap-3 rounded-xl bg-muted/60 p-4 text-sm">
              <p>{m.atlas_studio_start_help()}</p>
              <a
                className="inline-flex w-fit max-w-full items-center gap-2 underline underline-offset-4"
                href={'/' + getLocale() + '/discussions/new/' + encodeURIComponent(realmId ?? PAGE_GLOBAL_CONTEXT)}
                target="_blank"
                rel="noopener"
              >
                {m.thread_new_heading()}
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
              {copy ? <p className="text-sm text-muted-foreground">{m.atlas_studio_copy_help()}</p> : null}
            </div>
          </NativeDisclosure>
          <CalendarFields definition={definition} update={update} />
        </div>
      </fieldset>
      {copy ? <p className="text-sm text-muted-foreground">{m.atlas_studio_copy_help()}</p> : null}
      <p className="text-sm text-muted-foreground">
        {realmId ? m.atlas_studio_realm_draft() : m.atlas_studio_personal_draft()}
      </p>
      {write.error ? (
        <div ref={failure} tabIndex={-1} role="alert" className="grid min-w-0 scroll-mb-28 gap-2 text-sm">
          <p className="text-destructive">{write.error}</p>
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
      <FormActions className="sticky bottom-[var(--bottom-nav-height,0px)] z-10 justify-end gap-2 bg-background py-3">
        {problem ? (
          <p className="me-auto min-w-0 flex-1 basis-full text-sm text-destructive sm:basis-52" role="alert">
            {problemText(problem)}
          </p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className={actionSize}
          disabled={write.busy}
          onClick={() => void review('preview')}
        >
          <Eye aria-hidden />
          {m.studio_workspace_preview()}
        </Button>
        <Button type="button" className={actionSize} disabled={write.busy} onClick={() => void review('save')}>
          <Save aria-hidden />
          {write.busy ? m.studio_workspace_saving() : m.studio_workspace_save()}
        </Button>
      </FormActions>
      {preview ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) show(null);
          }}
        >
          <DialogContent className="sm:max-w-5xl">
            <DialogTitle className="pe-7 wrap-anywhere">
              {m.studio_workspace_preview()} · <bdi>{preview.title}</bdi>
            </DialogTitle>
            <AtlasReader
              atlas={preview}
              preview
              view={{ id: preview.id, ...studioDestination(preview.definition, active, view) }}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function ConnectedEditor(props: { initial: StudioOrigin; reader: string }) {
  const write = useAtlasCommand();
  return <StudioEditor {...props} write={write} onSaved={(target) => window.location.assign(atlasHref(target))} />;
}

function StudioVisit({ view, copy = false, source, realmId, reader }: Props & { reader: string }) {
  const { id, revision } = view ?? {};
  const detail = useAtlasDetail(id ? { id, ...(revision !== undefined ? { revision } : {}) } : null);
  const home = useAtlasList(!id && realmId ? { scope: 'realm', realmId } : null);
  const required = id ? detail : realmId ? home : null;
  const { page: atlas } = usePageWindow(detail.status, detail.data);
  const { page: realm } = usePageWindow(home.status, home.data);
  const page = id ? atlas : realm;
  if (required && !page && (required.status === 'idle' || required.status === 'loading')) {
    return <AtlasPending />;
  }
  if (required && !page) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <AtlasFailure unavailable={required.status === 'unavailable'} retry={required.retry} />
        {id ? (
          <a className="underline" href={atlasHref({ id })}>
            {m.tpl_gallery_latest()}
          </a>
        ) : null}
      </div>
    );
  }
  if (
    (id && (!atlas || atlas.id !== id || (revision !== undefined && revision !== atlas.revision))) ||
    (atlas && (atlas.retired || (!atlas.editable && (!copy || !!atlas.realmId)))) ||
    (!id && (copy || (realmId && !realm?.canManageRealm) || (source && !isAtlasSource(source))))
  )
    return <p role="alert">{m.atlas_studio_denied()}</p>;
  return (
    <AuthoringDepartureBoundary>
      <PreviewScope>
        <ConnectedEditor initial={{ atlas, copy, source, realmId, view }} reader={reader} />
      </PreviewScope>
    </AuthoringDepartureBoundary>
  );
}

export function AtlasStudio(props: Props) {
  const visit = useAtlasSession();
  const { view, copy, source, realmId } = props;
  const address = view ? atlasHref(view, copy ? 'copy' : 'edit') : atlasNewHref(source, realmId);
  return (
    <StudioFrame {...props}>
      {!visit.ready ? (
        <AtlasPending />
      ) : !visit.reader ? (
        <SignInPrompt returnTo={address} />
      ) : !visit.writable ? (
        <p role="alert">{m.atlas_studio_denied()}</p>
      ) : (
        <StudioVisit key={JSON.stringify([visit.identity, getLocale(), address])} {...props} reader={visit.reader} />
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
    <div className="mx-auto grid w-full min-w-0 max-w-5xl gap-2 py-2 sm:px-6">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{heading}</h1>
        <a
          className="inline-flex w-fit items-center gap-1 text-sm"
          href={atlasListHref(realmId ? { realmId, scope: 'realm' } : {})}
        >
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
          {realmId ? m.atlas_gallery_realm() : m.atlas_gallery_title()}
        </a>
      </header>
      {children}
    </div>
  );
}
