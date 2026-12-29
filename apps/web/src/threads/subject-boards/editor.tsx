import { useContext, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { BookOpen, ChevronDown, LayoutGrid, Map as MapIcon, FolderOpen } from 'lucide-react';
import type { DocumentExtensionOccurrence, EditorExtensionControls, EditorExtensionTools } from '@rezics/editor';
import type { SubjectBoard, SubjectMap, SubjectPreview } from '@rezics/document';
import { AtlasEdit, AtlasInsert } from '../../atlas/embed-editor';
import { PreferredRichTextEditor } from '../../editor/preferred-rich-text-editor';
import type { TemplateLaunch } from '../../templates/insert-launch';
import { useTemplateMode } from '../../templates/api';
import { m } from '../../paraglide/messages.js';
import { readAtlasInput, boardInput, boardNames, mapInput, readInput, subjectInput } from './editor-input';
import { pastedSubject } from './model';
import { Preview } from './preview';
import { PreviewScope, usePreviews, type PreviewUploader } from './preview-scope';
import { styleChange } from './preview-model';
import { actionSize, Settings, useBoardUpload } from './settings';
import { BoardLayout, createBoard } from './layout';
import { BoardFormats } from './layout-tools';
import { PickSubject } from './pick-subject';
import { MapReader } from './post-map-reader';
import { MapWorkshop } from './map-workshop';
import { Workshop, panel } from './workshop';
import { BoardFile, SavedBoards } from './rank-files';
import { RankInvitation } from './rank-invitation';

function Tools(props: { tools: EditorExtensionTools; upload: PreviewUploader }) {
  const invitation = useContext(RankInvitation);
  return <BoardTools key={invitation ? 'rank' : 'ordinary'} {...props} />;
}

function BoardTools({ tools, upload }: { tools: EditorExtensionTools; upload: PreviewUploader }) {
  const invitation = useContext(RankInvitation);
  const [picker, setPicker] = useState<'subject' | 'board' | 'map' | 'saved' | null>(() =>
    invitation && !invitation.board ? 'board' : null,
  );
  const [initial, start] = useState<SubjectBoard | null>(() => invitation?.board ?? null);
  const [error, fail] = useState(false);
  function dismiss() {
    invitation?.dismiss();
    setPicker(null);
    start(null);
    fail(false);
    tools.dismiss();
  }
  function begin(board: SubjectBoard) {
    fail(false);
    setPicker(null);
    start(board);
  }
  const subject = tools.shortcut === '[[' || tools.shortcut === '/subject' || picker === 'subject';
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        type="button"
        className={actionSize}
        title={m.board_preview_shortcut()}
        onClick={() => setPicker('subject')}
      >
        <BookOpen aria-hidden />
        {m.home_card_kind_subject()}
      </Button>
      <Button variant="ghost" size="sm" type="button" className={actionSize} onClick={() => setPicker('board')}>
        <LayoutGrid aria-hidden />
        {m.board_preview_board()}
      </Button>
      {upload ? (
        <Button variant="ghost" size="sm" type="button" className={actionSize} onClick={() => setPicker('map')}>
          <MapIcon aria-hidden />
          {m.subject_map_title()}
        </Button>
      ) : null}
      {picker === 'map' && upload ? (
        <MapWorkshop
          upload={upload}
          cancel={dismiss}
          save={(map) => {
            if (!tools.insert(mapInput(map))) return false;
            setPicker(null);
            return true;
          }}
        />
      ) : null}
      <Dialog
        open={subject || picker === 'board'}
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
      >
        <DialogContent className={panel} onKeyDown={(e) => e.stopPropagation()}>
          <DialogTitle className="pe-8">{subject ? m.search_label() : m.board_preview_board()}</DialogTitle>
          {invitation && !subject ? <p className="text-sm">{m.rank_picker_help()}</p> : null}
          {subject ? (
            <>
              <PickSubject
                choose={(subjectId) => {
                  if (tools.insert(subjectInput({ subjectId }))) {
                    setPicker(null);
                    fail(false);
                  } else fail(true);
                }}
              />
              <small className="text-muted-foreground">{m.board_preview_shortcut()}</small>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <BoardFormats choose={(kind) => begin(createBoard(kind))} />
              <div className="col-span-2 flex flex-wrap gap-2">
                <BoardFile onOpen={begin} />
                <Button type="button" variant="outline" className="ui-control" onClick={() => setPicker('saved')}>
                  <FolderOpen aria-hidden />
                  {m.rank_saved_boards()}
                </Button>
              </div>
            </div>
          )}
          {error ? <p role="alert">{m.authored_preview_unavailable()}</p> : null}
        </DialogContent>
      </Dialog>
      {picker === 'saved' ? <SavedBoards onOpen={(row) => begin(row.board)} close={() => setPicker('board')} /> : null}
      {initial ? (
        <Workshop
          initial={initial}
          fromRank={!!invitation}
          upload={upload}
          cancel={dismiss}
          save={(board) => {
            if (!tools.insert(boardInput(board))) return false;
            invitation?.dismiss();
            start(null);
            return true;
          }}
        />
      ) : null}
    </>
  );
}

type EditProps = { controls: EditorExtensionControls; upload: PreviewUploader };
function EditSubject({
  entry,
  context,
  controls,
  upload,
}: EditProps & { entry: SubjectPreview; context: DocumentExtensionOccurrence['context'] }) {
  const [draft, edit] = useState<SubjectPreview | null>(null);
  const [error, fail] = useState(false);
  const files = useBoardUpload(upload);
  const batch = usePreviews([entry.subjectId]);
  const record = batch.get(entry.subjectId);
  const preview = (
    <Preview entry={entry} placement={context} record={record} localImage={files.image(entry.style?.upload)} />
  );
  function save(next: SubjectPreview) {
    if (next === entry || controls.update(next, subjectInput(next).fallback)) {
      files.retain(next.style?.upload);
      edit(null);
      fail(false);
    } else fail(true);
  }
  function attach(file: File) {
    if (!controls.editable || !files.enabled) return;
    edit(entry);
    void files.attach(file, (id) =>
      edit({
        ...entry,
        style: styleChange(entry.style ?? {}, {
          upload: id,
          artworkStatement: undefined,
          x: undefined,
          y: undefined,
          fit: undefined,
          zoom: undefined,
          ...(context === 'text' || entry.style?.mode === 'text' ? { mode: 'inline' } : {}),
        }),
      }),
    );
  }
  if (!controls.editable) return preview;
  return (
    <>
      <Button
        type="button"
        variant="link"
        className="inline h-auto max-w-full rounded-sm p-0 align-baseline whitespace-normal wrap-anywhere"
        aria-label={m.board_preview_edit({ name: record?.title ?? m.home_card_kind_subject() })}
        onDragOver={(e) => {
          if (files.enabled && e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={(e) => {
          const file = e.dataTransfer.files[0];
          if (file && files.enabled) {
            e.preventDefault();
            e.stopPropagation();
            attach(file);
          }
        }}
        onPaste={(e) => {
          const file = e.clipboardData.files[0];
          if (file && files.enabled) {
            e.preventDefault();
            e.stopPropagation();
            attach(file);
          }
        }}
        onClick={() => edit(entry)}
      >
        {preview}
      </Button>
      {draft ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !files.busy) {
              edit(null);
              fail(false);
            }
          }}
        >
          <DialogContent showCloseButton={!files.busy} className={panel} onKeyDown={(e) => e.stopPropagation()}>
            <DialogTitle className="pe-8">{m.board_preview_display()}</DialogTitle>
            {batch.error(entry.subjectId) ? (
              <Button className="ui-control" type="button" onClick={() => batch.retry()}>
                {m.document_image_retry()}
              </Button>
            ) : null}
            <Settings
              entry={draft}
              placement={context}
              record={record}
              files={files}
              style={draft.style ?? {}}
              changeEntry={(next) => edit({ ...draft, ...next, subjectId: entry.subjectId })}
              patch={(patch) => edit({ ...draft, style: styleChange(draft.style ?? {}, patch) })}
              reset={() => edit({ ...draft, style: {} })}
            />
            {error ? <p role="alert">{m.authored_preview_unavailable()}</p> : null}
            <div className="sticky bottom-0 flex justify-between bg-popover py-1">
              <Button
                type="button"
                disabled={files.busy}
                variant="ghost"
                className="ui-control text-destructive"
                onClick={() => {
                  if (!controls.remove()) fail(true);
                }}
              >
                {m.library_remove()}
              </Button>
              <Button className="ui-control" type="button" disabled={files.busy} onClick={() => save(draft)}>
                {m.editor_apply()}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function EditMap({ map, controls, upload }: EditProps & { map: SubjectMap }) {
  const [editing, edit] = useState(false);
  return (
    <div className="min-w-0 space-y-2">
      {controls.editable ? (
        <Button type="button" size="sm" className={actionSize} variant="outline" onClick={() => edit(true)}>
          <MapIcon aria-hidden />
          {m.board_preview_edit({ name: m.subject_map_title() })}
        </Button>
      ) : null}
      <MapReader key={JSON.stringify(map.layers.map((layer) => [layer.key, layer.spoiler]))} map={map} editing />
      {editing && controls.editable ? (
        <MapWorkshop
          initial={map}
          upload={upload}
          cancel={() => edit(false)}
          remove={controls.remove}
          save={(next) => {
            if (next !== map && !controls.update(next, mapInput(next).fallback)) return false;
            edit(false);
            return true;
          }}
        />
      ) : null}
    </div>
  );
}

function EditBoard({
  board,
  controls,
  upload,
  Launch,
}: EditProps & { board: SubjectBoard; Launch: typeof TemplateLaunch | undefined }) {
  const [editing, edit] = useState(false);
  const records = usePreviews(board.items.flatMap((i) => (i.subjectId ? [i.subjectId] : [])));
  return (
    <div className="min-w-0 space-y-2">
      {controls.editable ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" className={actionSize} onClick={() => edit(true)}>
            <LayoutGrid aria-hidden />
            {m.board_preview_edit({ name: boardNames()[board.kind] })}
          </Button>
          {Launch ? <Launch board={board} /> : null}
        </div>
      ) : null}
      <BoardLayout
        board={board}
        renderItem={(entry) => (
          <Preview entry={entry} placement={board.kind} defaults={board.style} record={records.get(entry.subjectId)} />
        )}
      />
      {editing && controls.editable ? (
        <Workshop
          initial={board}
          upload={upload}
          remove={controls.remove}
          cancel={() => edit(false)}
          save={(next) => {
            if (next !== board && !controls.update(next, boardInput(next).fallback)) return false;
            edit(false);
            return true;
          }}
        />
      ) : null}
    </div>
  );
}

// Keep shortcut listeners and their portalled pickers mounted even with the phone controls closed.
function PostInserts({ children }: { children: ReactNode }) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      className="relative min-w-0 flex-auto sm:contents"
      onKeyDown={(event) => {
        if (
          !expanded ||
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        opener.current?.focus();
      }}
      onBlur={(event) => {
        // A portalled picker still needs its initiating command on return.
        const next = event.relatedTarget;
        if (
          expanded &&
          next instanceof Element &&
          !event.currentTarget.contains(next) &&
          !next.closest('[role="dialog"]')
        )
          setExpanded(false);
      }}
    >
      <Button
        ref={opener}
        type="button"
        className="min-h-11 max-w-full whitespace-normal sm:hidden"
        variant="ghost"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
      >
        <BookOpen aria-hidden />
        {m.board_preview_tools()}
        <ChevronDown aria-hidden className={expanded ? 'rotate-180' : undefined} />
      </Button>
      <div
        id={id}
        className={
          expanded
            ? 'absolute inset-x-0 bottom-full z-30 mb-1 flex max-h-[50dvh] min-w-0 flex-wrap gap-1 overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-xl ring-1 ring-foreground/10 sm:contents [&>button]:whitespace-normal'
            : 'hidden sm:contents'
        }
      >
        {children}
      </div>
    </div>
  );
}

const shortcuts = ['[[', '/subject'];
// Template definitions also mount this editor, but only Posts support Atlas blocks.
const postShortcuts = [...shortcuts, '/atlas'];
const templateShortcuts = [...postShortcuts, '/template'];
const videoShortcuts = [...postShortcuts, '/video'];
const allShortcuts = [...templateShortcuts, '/video'];
export function BoardEditor({
  Launch,
  groupInserts = false,
  ...props
}: ComponentProps<typeof PreferredRichTextEditor> & { Launch?: typeof TemplateLaunch; groupInserts?: boolean }) {
  const mode = useTemplateMode();
  const enabledShortcuts = props.renderVideo
    ? mode === 'active'
      ? allShortcuts
      : videoShortcuts
    : mode === 'active'
      ? templateShortcuts
      : postShortcuts;
  return (
    <PreviewScope>
      <PreferredRichTextEditor
        {...props}
        extensionShortcuts={Launch ? enabledShortcuts : shortcuts}
        resolveExtensionPaste={pastedSubject}
        renderExtensionTools={(tools) => {
          const inserts = (
            <>
              <Tools tools={tools} upload={props.upload} />
              {Launch ? <AtlasInsert tools={tools} /> : null}
              {Launch ? <Launch tools={tools} /> : null}
              {props.renderExtensionTools?.(tools)}
            </>
          );
          return groupInserts ? <PostInserts>{inserts}</PostInserts> : inserts;
        }}
        renderExtension={(occurrence, controls) => {
          const atlas = Launch && readAtlasInput(occurrence);
          if (atlas) return <AtlasEdit view={atlas} controls={controls} />;
          const data = readInput(occurrence);
          if (!data) return null;
          if ('markers' in data) return <EditMap controls={controls} upload={props.upload} map={data} />;
          return 'items' in data ? (
            <EditBoard controls={controls} upload={props.upload} board={data} Launch={Launch} />
          ) : (
            <EditSubject controls={controls} upload={props.upload} entry={data} context={occurrence.context} />
          );
        }}
      />
    </PreviewScope>
  );
}
