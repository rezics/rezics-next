import { useLayoutEffect, useRef, useState } from 'react';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { KnowledgePrivateAddress } from '../private-knowledge';
import { privateDocumentLink, referenceAddressLimit } from '../reference-paste';
import { RevisionLocation } from '../revision-destination';
import { tableCopy } from '../table/copy';
import { NotePicker } from '../table/note-picker';
import { knowledgeControl, knowledgeLink } from '../workspace';
import { checkSource, sourceHref, type Source } from './evidence';
import { findingLabels } from './source';
import { addResearchSection } from './section';
import type { ReviewedSection, SectionAccess } from './section-access';
import { sectionLabels } from './section-labels';

type Props = {
  access: SectionAccess;
  sources: Source[];
  claim: string;
  conclusion: string;
  verify: (fresh: Source[]) => boolean;
  append: (section: ReviewedSection) => void;
};

const control = knowledgeControl + ' max-w-full whitespace-normal';

export function SectionPicker(props: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const copy = sectionLabels[getLocale()];
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        variant="outline"
        className={control}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {copy.open}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={copy.open}
        description={copy.choose}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => trigger.current ?? false}
        className="md:max-w-2xl"
      >
        {open && <Review {...props} close={() => setOpen(false)} />}
      </ResponsiveDialog>
    </>
  );
}

function Review({ access, sources, claim, conclusion, append, verify, close }: Props & { close: () => void }) {
  const locale = getLocale();
  const copy = sectionLabels[locale];
  const labels = findingLabels();
  const [link, setLink] = useState('');
  const [proposal, setProposal] = useState<ReviewedSection>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const review = useRef<HTMLDivElement>(null);
  const current = () => mounted.current && access.current();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (busy) return;
    review.current?.focus({ preventScroll: true });
    review.current?.scrollIntoView({ block: 'start' });
  }, [busy, proposal, error]);

  function fail(message: string) {
    setProposal(undefined);
    setError(message);
  }
  async function inspect(address: KnowledgePrivateAddress | null) {
    if (!address) return fail(tableCopy[locale].pasteNote);
    if (busy || !current()) return;
    setBusy(true);
    setError('');
    try {
      const destination = await access.inspect(address);
      if (!current()) return;
      if (typeof destination === 'string')
        return fail(destination === 'shared' ? copy.shared : m.knowledge_private_unavailable());
      const writing = addResearchSection(
        destination.head,
        { sources, claim, conclusion },
        {
          ...labels,
          passage: m.knowledge_public_compare_passage(),
          whole: m.knowledge_reference_whole(),
        },
      );
      if (typeof writing === 'string')
        return fail(writing === 'invalid' ? m.knowledge_private_invalid() : copy[writing]);
      setProposal({ destination, writing, current: access.current });
    } catch {
      if (current()) fail(m.knowledge_private_unavailable());
    } finally {
      if (current()) setBusy(false);
    }
  }

  async function confirm() {
    if (!proposal || busy || !current()) return;
    setBusy(true);
    try {
      const { head, metadataRevisionId } = proposal.destination;
      const [fresh, metadata] = await Promise.all([
        Promise.all(sources.map(checkSource)),
        access.notebook(head.notebookId).catch(() => 'unavailable' as const),
      ]);
      if (!current() || !verify(fresh)) return;
      if (typeof metadata === 'string')
        return fail(metadata === 'shared' ? copy.shared : m.knowledge_private_unavailable());
      if (
        metadata.metadataRevisionId !== metadataRevisionId ||
        metadata.title !== head.placement.notebookTitle ||
        metadata.subjectId !== head.placement.notebookSubjectId
      )
        return fail(copy.changed);
      close();
      append(proposal);
    } finally {
      if (current()) setBusy(false);
    }
  }
  const head = proposal?.destination.head;
  const tail =
    head &&
    documentTextWithoutSpoilers(head.body)
      .trim()
      .slice(-250)
      .split('\n')
      .slice(-3)
      .join('\n')
      .replace(/^[\uDC00-\uDFFF]/u, '');
  const peers = sources.map((s) => s.request.revisionId!);
  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      <div ref={review} tabIndex={-1} className="space-y-3 outline-none">
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <p role="status">{m.knowledge_private_preparing()}</p>
        ) : head ? (
          <>
            <RevisionLocation locale={locale} target={{ head, title: head.title, subjectIds: head.subjectIds }} />
            {tail && (
              <p dir="auto" className="whitespace-pre-wrap text-muted-foreground">
                {tail}
              </p>
            )}
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-muted-foreground">{copy.end}</p>
              <h3 className="text-lg font-semibold" dir="auto">
                {claim.trim()}
              </h3>
              {sources.map(({ request, document, finding, comment }, i) => (
                <div key={sourceHref(request)} className="space-y-1">
                  <p className="whitespace-pre-wrap" dir="auto">
                    {labels[finding!]}
                    {comment.trim() && ' — ' + comment.trim()}
                  </p>
                  <a
                    href={sourceHref(request)}
                    target="_blank"
                    rel="noreferrer"
                    className={knowledgeLink + ' gap-1 text-sm'}
                  >
                    <span>
                      [{i + 1}] <bdi>{document!.title}</bdi> ·{' '}
                      <bdi dir="ltr">{shortenIdentifier(request.revisionId!, peers)}</bdi> ·{' '}
                      <bdi>{request.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
                    </span>
                  </a>
                </div>
              ))}
              <p className="whitespace-pre-wrap font-medium" dir="auto">
                {conclusion.trim()}
              </p>
            </div>
            <p className="text-muted-foreground">{copy.private}</p>
          </>
        ) : (
          <>
            {access.browse && (
              <NotePicker
                browse={access.browse}
                current={access.current}
                choose={({ notebookId, target }) => void inspect({ notebookId, documentId: target.documentId })}
              />
            )}
            <div className="space-y-2 border-t border-border pt-3">
              <label className="grid gap-2 font-medium">
                {tableCopy[locale].pasteNote}
                <Input
                  type="text"
                  value={link}
                  maxLength={referenceAddressLimit}
                  autoComplete="off"
                  onChange={(e) => setLink(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                      void inspect(privateDocumentLink(link.trim(), window.location.origin));
                  }}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                className={control}
                disabled={!link.trim()}
                onClick={() => void inspect(privateDocumentLink(link.trim(), window.location.origin))}
              >
                {m.knowledge_reference_pasteFill()}
              </Button>
            </div>
          </>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className={control} onClick={close}>
          {m.editor_cancel()}
        </Button>
        {head && !busy && (
          <>
            <Button type="button" variant="outline" className={control} onClick={() => setProposal(undefined)}>
              {m.knowledge_private_choose_notebook()}
            </Button>
            <Button type="button" className={control} onClick={() => void confirm()}>
              {copy.add}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
