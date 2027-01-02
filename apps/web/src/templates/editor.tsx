import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ActionBar } from '@rezics/ui/toolbar';
import { templateKind, templateProblem } from '@rezics/document/templates';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Eye, Save, X } from 'lucide-react';
import { useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { editorLabels } from '../editor/labels';
import { BoardEditor } from '../threads/subject-boards/editor';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { detailHref, languageCode } from './address';
import { CurrentVersion, changedTemplate } from './current-version';
import { kindNames } from './common';
import { distinctTags, draftCommand, metadataValid, startDraft, type DraftSource } from './draft';
import { FieldMenu, SubjectSelection, TemplateFields } from './fields';
import { TemplateStarters } from './starters';
import { TemplateFill } from './insert-fill';
import { PortableTools, problemMessage } from './portable-tools';
import { actionClass, TemplateBoundary, useTemplateVisit, useTemplateWrite } from './visit';

type Props = DraftSource & {
  starters?: boolean;
  onSaved?: (id: string) => void;
  cancel?: () => void;
  dismissRef?: RefObject<(() => void) | null> | undefined;
};

function Tags({ tags, update }: { tags: string[]; update: (tags: string[]) => void }) {
  const [next, input] = useState('');
  const append = (value: string) => {
    if (value.trim() && distinctTags([...tags, value])) {
      update([...tags, value.trim()]);
    }
    input('');
  };
  return (
    <div className="min-w-0 space-y-1.5">
      <label className="grid min-w-0 gap-1 text-sm">
        {m.subject_tags()} · {tags.length}/12
        <Input
          maxLength={48}
          disabled={tags.length >= 12}
          value={next}
          onChange={(e) => input(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              append(next);
            }
          }}
          onBlur={(e) => append(e.currentTarget.value)}
        />
      </label>
      {tags.length ? (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag, i) => (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              key={tag}
              className="ui-control-sm"
              onClick={() => update(tags.filter((_, n) => n !== i))}
              aria-label={m.library_remove() + ' ' + tag}
            >
              #{tag}
              <X aria-hidden />
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DraftEditor(props: Props) {
  const locale = getLocale();
  const visit = useTemplateVisit();
  const write = useTemplateWrite();
  // An intervening gallery refresh must not advance this draft's optimistic concurrency token.
  const [source, accept] = useState<DraftSource>(props);
  const [seed] = useState(() => startDraft(source, locale));
  const [draft, edit] = useState(seed);
  const [generation, replace] = useState(0);
  const [review, show] = useState(false);
  const [snapshot, report] = useState<'ready' | 'pending' | 'error'>('ready');
  const fresh = useRef(true);
  const { definition, language } = draft;
  const { card } = source;
  const problem = useMemo(() => templateProblem(definition), [definition]);
  const kind = templateKind(definition);
  const allowed = visit.capabilities.kinds.includes(kind);
  const disabled = write.busy || !visit.writable;
  const labels = useMemo(() => editorLabels(), [locale]);
  const canSave = !disabled && allowed && snapshot === 'ready' && !problem && metadataValid(draft);
  const changed = draft !== seed || snapshot !== 'ready' || write.busy;
  const departure = useAuthoringDeparture(
    changed,
    write.busy,
    JSON.stringify([visit.key, card?.id, generation]),
    props.cancel,
    undefined,
    undefined,
    {
      title: m.thread_authoring_discard_title(),
      unsaved: m.thread_authoring_discard_unsaved(),
      pending: m.thread_authoring_discard_pending(),
    },
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  function cancel() {
    if (write.busy || !props.cancel) return;
    if (changed) departure.requestDiscard(props.cancel);
    else props.cancel();
  }
  useImperativeHandle(props.dismissRef, () => cancel);
  const conflict = !!card && changedTemplate(write.failure);
  function save(target: DraftSource) {
    if (!canSave || !fresh.current || !visit.current()) return;
    accept(target);
    void write.send(draftCommand(target, draft), (result) => {
      departure.release();
      if (props.onSaved) props.onSaved(result.id);
      else window.location.assign(detailHref(locale, result.id, result.revision));
    });
  }
  return (
    <div className="grid min-w-0 gap-5">
      {props.starters &&
      !disabled &&
      !generation &&
      snapshot === 'ready' &&
      !definition.fields.length &&
      definition.body.doc.content?.length === 1 &&
      definition.body.doc.content[0]?.type === 'paragraph' &&
      !definition.body.doc.content[0]?.content?.length ? (
        <TemplateStarters
          kinds={visit.capabilities.kinds}
          choose={(next, title) => {
            if (!fresh.current || !visit.current()) return;
            show(false);
            edit((current) => ({ ...current, title: current.title.trim() ? current.title : title, definition: next }));
            replace((key) => key + 1);
          }}
        />
      ) : null}
      <fieldset disabled={disabled} className="grid min-w-0 gap-3">
        <label className="grid min-w-0 gap-1 text-sm">
          {m.library_collection_title()} *
          <Input
            autoComplete="off"
            value={draft.title}
            maxLength={120}
            aria-required
            onChange={(e) => edit({ ...draft, title: e.currentTarget.value })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {m.library_collection_description()}
          <Textarea
            value={draft.description}
            maxLength={2000}
            rows={2}
            onChange={(e) => edit({ ...draft, description: e.currentTarget.value })}
          />
        </label>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 content-start gap-1 text-sm">
            {m.catalogue_file_language()} *
            <Input
              autoCapitalize="off"
              spellCheck={false}
              value={language}
              maxLength={35}
              aria-required
              onChange={(e) => edit({ ...draft, language: e.currentTarget.value })}
            />
            {!languageCode.test(language) ? <span role="alert">{m.catalogue_create_validation_language()}</span> : null}
          </label>
          <Tags tags={draft.tags} update={(tags) => edit((current) => ({ ...current, tags }))} />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm">
            {m.tpl_gallery_related()} · {draft.subjectIds.length}/16
          </p>
          <SubjectSelection
            ids={draft.subjectIds}
            limit={16}
            update={(subjectIds) => edit((current) => ({ ...current, subjectIds }))}
          />
        </div>
      </fieldset>
      <fieldset disabled={disabled} className="min-w-0 border-t pt-4">
        <TemplateFields
          definition={definition}
          change={(fields) => {
            show(false);
            edit((current) => ({ ...current, definition: { ...current.definition, fields } }));
          }}
        />
      </fieldset>
      <section className="min-w-0 space-y-2 border-t pt-4">
        <h3 className="font-semibold">
          {m.knowledge_private_body()} · {kindNames()[kind]}
        </h3>
        <BoardEditor
          key={generation}
          value={definition.body}
          disabled={disabled}
          label={m.knowledge_private_body()}
          labels={labels}
          preset="writing"
          toolbar="always"
          lang={language}
          dir="auto"
          renderExtensionTools={(tools) => <FieldMenu tools={tools} definition={definition} />}
          onSnapshotPending={() => {
            fresh.current = false;
            report('pending');
            show(false);
          }}
          onSnapshotError={() => {
            fresh.current = false;
            report('error');
            show(false);
          }}
          onChange={(body) => {
            fresh.current = true;
            report('ready');
            edit((current) => ({ ...current, definition: { ...current.definition, body } }));
          }}
        />
        {snapshot === 'error' ? <p role="alert">{m.tpl_gallery_invalid()}</p> : null}
        {problem ? (
          <p role="status" className="text-sm text-destructive">
            {problemMessage(problem)}
          </p>
        ) : null}
        {!allowed ? <p role="status">{m.tpl_gallery_disabled()}</p> : null}
      </section>
      <div className="min-w-0 border-y py-2">
        <PortableTools
          definition={definition}
          language={language}
          pending={snapshot !== 'ready'}
          apply={
            disabled
              ? undefined
              : (next) => {
                  fresh.current = true;
                  report('ready');
                  show(false);
                  edit((current) => ({ ...current, definition: next }));
                  replace((key) => key + 1);
                }
          }
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {source.fork ? m.tpl_gallery_copy_note() : m.tpl_gallery_draft_note()}
      </p>
      {conflict && card && (
        <CurrentVersion
          source={card}
          save={(next) =>
            source.fork ? null : (
              <Button
                type="button"
                className={actionClass + ' h-auto whitespace-normal'}
                disabled={!canSave}
                onClick={() => save({ ...source, card: next })}
              >
                {m.tpl_gallery_save_after({ revision: next.revision })}
              </Button>
            )
          }
        />
      )}
      <ActionBar
        label={m.library_entry_actions({ title: draft.title.trim() || m.tpl_gallery_title() })}
        className="sticky bottom-[var(--bottom-nav-height,0px)] z-10 justify-end gap-2 border-t bg-background py-3"
        context={conflict ? null : write.notice}
        primary={
          !conflict && (
            <Button className={actionClass} type="button" disabled={!canSave} onClick={() => save(source)}>
              <Save aria-hidden />
              {m.studio_workspace_save()}
            </Button>
          )
        }
      >
        {props.cancel ? (
          <Button type="button" variant="ghost" className={actionClass} disabled={write.busy} onClick={cancel}>
            {m.action_cancel()}
          </Button>
        ) : null}
        <Dialog open={review} onOpenChange={show}>
          <DialogTrigger
            render={
              <Button
                className={actionClass}
                type="button"
                variant="outline"
                disabled={!!problem || snapshot !== 'ready'}
              />
            }
          >
            <Eye aria-hidden />
            {m.authored_preview_step()}
          </DialogTrigger>
          <DialogContent className="sm:max-w-3xl">
            <DialogTitle>{m.authored_preview_step()}</DialogTitle>
            {review && !problem && snapshot === 'ready' ? (
              <TemplateFill definition={definition} onChange={() => {}} />
            ) : null}
          </DialogContent>
        </Dialog>
      </ActionBar>
    </div>
  );
}

export function TemplateEditor(props: Props) {
  return (
    <TemplateBoundary scope="editor">
      <AuthoringDepartureBoundary>
        <PreviewScope>
          <DraftEditor {...props} />
        </PreviewScope>
      </AuthoringDepartureBoundary>
    </TemplateBoundary>
  );
}
