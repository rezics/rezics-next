import { useLayoutEffect, useRef, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import { privateDocumentLink, referenceAddressLimit } from '../reference-paste';
import { useNoteAccess, type NoteAccess } from './note-access';
import { NotePicker } from './note-picker';
import { NoteIdentity, NoteReview, OtherRecords, liveNote, noteKind, reviewNote, type Review } from './note-review';
import type { RowReference, Study } from './records';
import type { TableCopy } from './copy';

type Props = { copy: TableCopy; row: Study; rows: Study[]; change: (note?: RowReference) => void };

export function RowNote(props: Props) {
  const { key, access } = useNoteAccess();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { reference } = props.row;
  if (!reference && !access) return null;
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        className={knowledgeControl + ' max-w-full whitespace-normal'}
        onClick={() => setOpen(true)}
      >
        <NotebookPen aria-hidden />
        {reference ? noteKind(reference) + ' · ' + shortenIdentifier(reference.target.documentId) : props.copy.note}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => trigger.current ?? false}
        closeLabel={m.editor_workbench_close()}
        title={props.copy.note + ' · #' + props.row.id}
        description={
          <span className="line-clamp-2 [overflow-wrap:anywhere]">
            <bdi>{props.row.title}</bdi>{' '}
            {props.row.source && (
              <>
                {' '}
                · <bdi>{props.row.source}</bdi>
              </>
            )}
          </span>
        }
      >
        {open && <Inspection key={key} {...props} access={access} close={() => setOpen(false)} />}
      </ResponsiveDialog>
    </>
  );
}

type Stage = 'start' | 'choose' | 'browse' | 'loading' | 'unavailable' | 'failed' | 'invalid' | Review;

function Inspection({
  row,
  rows,
  copy,
  access,
  close,
  change,
}: Props & { access: NoteAccess | null; close: () => void }) {
  const saved = row.reference;
  const field = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>(saved ? 'start' : 'choose');
  const [link, setLink] = useState('');
  const target = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (stage === 'loading' || (stage === 'choose' && field.current === document.activeElement)) return;
    target.current?.focus({ preventScroll: true });
    target.current?.scrollIntoView({ block: 'nearest' });
  }, [stage]);
  function apply(note?: RowReference) {
    change(note);
    close();
  }
  async function inspect(note: RowReference, suffix = '') {
    if (!access?.current()) return;
    setStage('loading');
    const result = await reviewNote(note, { ...access, current: () => mounted.current && access.current() }, suffix);
    if (mounted.current && access.current()) setStage(result ?? (saved === note ? 'unavailable' : 'failed'));
  }
  async function attach(note: RowReference) {
    if (!access?.current()) return;
    setStage('loading');
    const result = await access.inspect(note);
    if (!mounted.current || !access.current()) return;
    if (result.state === 'ready') apply(note);
    else setStage('failed');
  }
  function paste() {
    const address = privateDocumentLink(link.trim(), window.location.origin);
    if (!address) return setStage('invalid');
    void inspect({ notebookId: address.notebookId, target: { kind: 'document', documentId: address.documentId } });
  }
  const secondary = { type: 'button' as const, variant: 'outline' as const, className: knowledgeControl };
  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      <div ref={target} tabIndex={-1} className="space-y-3 outline-none">
        {stage === 'loading' ? (
          <p role="status">{m.knowledge_reference_loading()}</p>
        ) : typeof stage === 'object' ? (
          <>
            <NoteReview
              review={stage}
              copy={copy}
              saved={saved}
              save={attach}
              latest={() => void inspect(liveNote(stage.note))}
            />
            <OtherRecords rows={rows} row={row} note={stage.note} copy={copy} />
          </>
        ) : stage === 'browse' && access?.browse ? (
          <NotePicker browse={access.browse} current={access.current} choose={inspect} />
        ) : (
          <>
            {stage === 'unavailable' && <p role="alert">{m.knowledge_reference_unavailable()}</p>}
            {stage === 'failed' && <p role="alert">{m.knowledge_reference_localFailed()}</p>}
            {access ? (
              <p className="text-muted-foreground">{copy.readHint}</p>
            ) : (
              <p role="alert">{m.knowledge_navigation_denied()}</p>
            )}
            {saved && (stage === 'start' || stage === 'unavailable') ? (
              <>
                <p className="font-medium">
                  {noteKind(saved)} · {shortenIdentifier(saved.target.documentId)}
                </p>
                <NoteIdentity note={saved} />
                <OtherRecords rows={rows} row={row} note={saved} copy={copy} />
                <div className="flex flex-wrap gap-2">
                  {access && (
                    <Button type="button" className={knowledgeControl} onClick={() => void inspect(saved)}>
                      {copy.checkNote}
                    </Button>
                  )}
                  <Button {...secondary} onClick={() => apply()}>
                    {m.knowledge_reference_remove()}
                  </Button>
                </div>
              </>
            ) : (
              access && (
                <>
                  {access.browse && (
                    <Button {...secondary} onClick={() => setStage('browse')}>
                      {m.knowledge_private_choose_notebook()}
                    </Button>
                  )}
                  <label className="grid gap-1.5 font-medium">
                    {copy.pasteNote}
                    <Input
                      ref={field}
                      type="text"
                      value={link}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={referenceAddressLimit}
                      dir="ltr"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          paste();
                        }
                      }}
                      onChange={(event) => {
                        setLink(event.target.value);
                        setStage('choose');
                      }}
                    />
                  </label>
                  {stage === 'invalid' && <p role="alert">{m.knowledge_private_invalid()}</p>}
                  <Button type="button" className={knowledgeControl} disabled={!link.trim()} onClick={paste}>
                    {m.knowledge_reference_pasteFill()}
                  </Button>
                </>
              )
            )}
          </>
        )}
      </div>
      {access && (stage === 'start' || stage === 'browse' || typeof stage === 'object' || stage === 'unavailable') && (
        <div className="border-t border-border pt-2">
          <Button {...secondary} variant="ghost" onClick={() => setStage('choose')}>
            {m.knowledge_backlinks_other()}
          </Button>
        </div>
      )}
    </div>
  );
}
