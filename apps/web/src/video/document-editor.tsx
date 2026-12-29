import { documentVersion, videoInterval, type DocumentSnapshot } from '@rezics/document/snapshot';
import type {
  DocumentVideoOccurrence,
  EditorExtensionTools,
  EditorVideoRenderer,
  RichTextEditorProps,
} from '@rezics/editor';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Clapperboard } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner } from '../reader/lifetime/index';
import { searchSubjectChoices } from '../subject/choice-search';
import { lookupSubjectPreviews } from '../subject/preview-lookup';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { passageReference, savedPassage, videoSource, videoTypes, type Passage } from './passage';
import { PassageFields } from './passage-fields';
import { hasVideoFragment, pastedVideoLink, videoLinkChoice, type VideoChoice } from './pasted-link';

type Change = Omit<DocumentVideoOccurrence, 'id'>;

function VideoForm({
  original,
  save,
  remove,
  trigger,
  close,
}: {
  original?: DocumentVideoOccurrence;
  save: (video: Change) => boolean;
  remove?: () => boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
}) {
  const [work, select] = useState<EntityPickerSubject>();
  const [validation, setValidation] = useState<string>();
  const id = original?.reference.subjectId ?? work?.id;
  const [caption, setCaption] = useState(original?.caption ?? '');
  const [conceal, setConceal] = useState(original?.conceal ?? false);
  const [pin, setPin] = useState<Passage | undefined>(() => original && savedPassage(original.reference));
  const [error, fail] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [owner] = useState(browserSessionOwner.getSnapshot);
  const current = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const reference = id && passageReference(id, pin);
  useEffect(() => () => request.current?.abort(), []);
  const [open, setOpen] = useState(true);
  function dismiss() {
    request.current?.abort();
    setOpen(false);
  }
  async function submit() {
    if (!reference || pending || owner !== browserSessionOwner.getSnapshot()) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    fail('');
    try {
      if (work) {
        // A search result can be stale or a redirect. Refuse a changed identity without inserting its replacement.
        const record = (await lookupSubjectPreviews([work.id], controller.signal)).get(work.id);
        if (controller.signal.aborted || owner !== browserSessionOwner.getSnapshot()) return;
        if (record?.id !== work.id || !record.types.some(videoSource)) {
          fail(m.document_video_unavailable());
          return;
        }
      }
      if (save({ reference, caption, conceal })) dismiss();
      else fail(m.document_video_stale());
    } catch {
      if (!controller.signal.aborted) fail(m.document_video_read_failed());
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }
  return (
    <ResponsiveDialog
      open={open && owner === current}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
      finalFocus={() => trigger.current ?? false}
      title={original ? m.document_video_edit() : m.document_video_insert()}
      description={null}
      closeLabel={m.action_cancel()}
    >
      {open && owner === current && (
        <fieldset
          disabled={pending}
          className="grid min-w-0 gap-3"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') event.stopPropagation();
          }}
        >
          {original ? (
            <bdi className="font-mono text-sm">{shortenIdentifier(original.reference.subjectId)}</bdi>
          ) : (
            <>
              <EntityPicker
                validationMessage={validation}
                canSearchAll={(text) => !hasVideoFragment(text) && searchSubjectChoices.canSearchAll(text)}
                searchPage={(text, signal, cursor) => searchSubjectChoices.page(text, signal, cursor, videoTypes)}
                search={async (text, signal) => {
                  setValidation(undefined);
                  const link = pastedVideoLink(text);
                  if (link === undefined) return searchSubjectChoices(text, signal, videoTypes);
                  if (link === null) {
                    setValidation(m.document_video_link_invalid());
                    return [];
                  }
                  const { subjectId } = link;
                  const record = (await lookupSubjectPreviews([subjectId], signal)).get(subjectId);
                  signal.throwIfAborted();
                  const choice = videoLinkChoice(record && { ...record, typeLabel: record.typeLabel ?? '' }, link);
                  if (choice) return [choice];
                  setValidation(m.document_video_unavailable());
                  return [];
                }}
                src={coverSrc}
                label={m.document_video_find()}
                placeholder={m.document_video_find()}
                value={work ? [work] : []}
                inlineResults
                onValueChange={([choice]: VideoChoice[]) => {
                  select(choice);
                  setPin(choice?.video && savedPassage(choice.video));
                  fail('');
                }}
              />
              {!work && (
                <a
                  className="ui-touch-target w-fit text-sm underline underline-offset-4"
                  href={`/${getLocale()}/catalogue/new?type=rezics%3AVideoWork`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {m.document_video_create()}
                  <span className="sr-only"> · {m.catalogue_context_new_tab()}</span>
                </a>
              )}
            </>
          )}
          {id && (
            <>
              <PassageFields key={id} subjectId={id} value={pin} use="embed" change={setPin} />
              <label className="grid gap-1 text-sm font-medium">
                {m.editor_media_media_caption()}
                <Input dir="auto" value={caption} onChange={(event) => setCaption(event.currentTarget.value)} />
              </label>
              <label className="ui-touch-target flex items-center gap-2 text-sm">
                <NativeCheckbox checked={conceal} onChange={(event) => setConceal(event.currentTarget.checked)} />
                {m.document_video_conceal()}
              </label>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap justify-between gap-2">
                {remove && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-control text-destructive"
                    onClick={() => {
                      if (!remove()) fail(m.document_video_stale());
                    }}
                  >
                    {m.library_remove()}
                  </Button>
                )}
                <Button
                  type="button"
                  className="ui-control ms-auto"
                  disabled={!reference || pending}
                  onClick={() => void submit()}
                >
                  {pending ? m.candidate_loading() : original ? m.editor_apply() : m.document_video_insert()}
                </Button>
              </div>
            </>
          )}
        </fieldset>
      )}
    </ResponsiveDialog>
  );
}

type EditProps = { video: DocumentVideoOccurrence; controls: Parameters<EditorVideoRenderer>[1] };

function PostVideoEdit({ video, controls }: EditProps) {
  const id = video.reference.subjectId;
  const preview = usePreviews(video.conceal ? [] : [id]);
  const work = video.conceal ? null : preview.get(id);
  const title = work?.id === id && work.types.some(videoSource) ? work.title : null;
  return <VideoEdit video={video} controls={controls} title={title} />;
}

function VideoEdit({ video, controls, title }: EditProps & { title?: string | null }) {
  const [editing, edit] = useState(false);
  const id = video.reference.subjectId;
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="grid min-w-0 gap-1 rounded-xl border p-3 font-sans text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span data-drag-handle className="inline-flex min-w-0 items-center gap-2">
          <Clapperboard aria-hidden className="size-4 shrink-0" />
          <bdi className="wrap-anywhere">{title || m.subject_gallery_video()}</bdi>
          <bdi className="font-mono text-xs">{shortenIdentifier(id)}</bdi>
        </span>
        <bdi dir="ltr" className="tabular-nums">
          {videoInterval(video.reference)}
        </bdi>
        {video.reference.sourceId && (
          <span>
            {m.video_player_fixed()} ·{' '}
            <bdi className="font-mono text-xs">{shortenIdentifier(video.reference.sourceId)}</bdi>
          </span>
        )}
        {video.conceal && <span>{m.editor_behavior_spoiler()}</span>}
        {controls.editable && (
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm ms-auto"
            onClick={() => edit(true)}
          >
            {m.document_video_edit()}
          </Button>
        )}
      </div>
      {video.caption && <div className="whitespace-pre-wrap wrap-anywhere">{video.caption}</div>}
      {editing && (
        <VideoForm
          trigger={trigger}
          original={video}
          save={controls.update}
          remove={controls.remove}
          close={() => edit(false)}
        />
      )}
    </div>
  );
}

export const renderEditorVideo: EditorVideoRenderer = (video, controls) => (
  <PostVideoEdit video={video} controls={controls} />
);

/** Private writing can edit the supplied occurrence without sending its work ID for a title preview. */
export const videoDraftEditor = {
  extensionShortcuts: ['/video'],
  renderExtensionTools: (tools) => <VideoInsert tools={tools} />,
  renderVideo: (video, controls) => <VideoEdit video={video} controls={controls} />,
} satisfies Pick<RichTextEditorProps, 'extensionShortcuts' | 'renderExtensionTools' | 'renderVideo'>;

export function VideoInsert({ tools }: { tools: EditorExtensionTools }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [insert, setInsert] = useState<((document: DocumentSnapshot) => boolean) | null>(null);
  const [failed, fail] = useState(false);
  const shortcut = tools.shortcut === '/video' ? tools.request : null;
  function begin() {
    const apply = tools.prepareInsertion();
    fail(!apply);
    setInsert(() => apply);
  }
  useEffect(() => {
    if (shortcut !== null) begin();
  }, [shortcut]);
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        variant="ghost"
        size="sm"
        className="ui-control-sm"
        aria-haspopup="dialog"
        title={m.document_video_insert() + ' · /video'}
        onClick={begin}
      >
        <Clapperboard aria-hidden />
        {m.subject_gallery_video()}
      </Button>
      {failed && (
        <span role="alert" className="text-sm">
          {m.document_video_stale()}
        </span>
      )}
      {insert && (
        <VideoForm
          trigger={trigger}
          close={() => {
            setInsert(null);
            tools.dismiss();
          }}
          save={(video) =>
            insert({
              version: documentVersion,
              profile: 'blocks',
              doc: { type: 'doc', content: [{ type: 'video', attrs: { id: crypto.randomUUID(), ...video } }] },
            })
          }
        />
      )}
    </>
  );
}
