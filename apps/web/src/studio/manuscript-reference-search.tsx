import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { sameHostedTarget } from './hosted-contract';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import type { DraftReturn } from './manuscript-find';
import { ManuscriptFind } from './manuscript-find-view';
import { referenceCopy } from './manuscript-reference-copy';
import { referencePassage } from './manuscript-reference-passage';
import type { Consultation } from './manuscript-reference-recent';
import { ReferenceText } from './manuscript-reference-text';

type Selection = NonNullable<DraftReturn['selection']>;
type Reading = {
  selection: Selection;
  result?: NonNullable<ReturnType<typeof referencePassage>> | 'unavailable';
};

/** Keep the exact search group while inspecting one hit. Back does no work on the network. */
export function ReferenceSearch({
  binding,
  catalogueId,
  writingId,
  current,
  remember,
  close,
  denied,
}: {
  binding: Pick<ManuscriptBinding, 'viewer' | 'locale'>;
  catalogueId: string;
  writingId: string | undefined;
  current: () => boolean;
  remember: (entry: Consultation) => void;
  close: () => void;
  denied: () => void;
}) {
  const { locale, viewer } = binding;
  const copy = referenceCopy[locale];
  const options = { locale };
  const [resume, setResume] = useState<DraftReturn>({ query: '' });
  const [reading, setReading] = useState<Reading>();
  const controller = useRef<AbortController>(null);
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => controller.current?.abort(), []);
  useLayoutEffect(() => {
    if (reading && !reading.result) back.current?.focus();
  }, [reading]);

  async function open(selection: Selection) {
    if (!current()) return;
    const { item, passage } = selection.hit;
    const query = selection.results.query;
    if (item.catalogueId !== catalogueId || item.documentId === catalogueId || item.documentId === writingId)
      return denied();
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const live = () => current() && !request.signal.aborted;
    setReading({ selection });
    const changed = () => {
      setResume({ query });
      setReading(undefined);
    };
    try {
      const response = await readWithin(
        (signal) =>
          manuscriptNative.readDocument(
            { catalogueId, documentId: item.documentId, expectedViewer: viewer, locale },
            signal,
          ),
        request.signal,
        20_000,
      );
      if (!live()) return;
      if (!response.ok) {
        const { kind } = response.error;
        if (kind === 'denied' || kind === 'withdrawn') return denied();
        if (kind === 'stale' || kind === 'invalid') return changed();
        return setReading({ selection, result: 'unavailable' });
      }
      const view = response.value;
      if (
        view.authorId !== viewer.accountId ||
        view.catalogueId !== catalogueId ||
        view.documentId !== item.documentId ||
        view.visibility !== 'draft'
      )
        return denied();
      if (!sameHostedTarget(view, item) || view.headRevisionId !== item.revisionId) return changed();
      const result = referencePassage(view.body, query, passage);
      if (!result) return changed();
      setReading({ selection, result });
    } catch {
      if (live()) setReading({ selection, result: 'unavailable' });
    }
  }

  if (!reading)
    return (
      <ManuscriptFind
        binding={binding}
        catalogueId={catalogueId}
        current={current}
        denied={denied}
        resume={resume}
        reference={{ writingId, help: copy.find }}
        close={close}
        open={open}
      />
    );

  const { selection, result } = reading;
  const { item } = selection.hit;
  const peers = selection.results.hits.map((hit) => hit.item.documentId);
  return (
    <>
      <div className="-ms-2 flex flex-wrap">
        <ToolbarButton
          ref={back}
          label={m.search_results({}, options)}
          icon={<ArrowLeft className="rtl:rotate-180" />}
          onClick={() => {
            controller.current?.abort();
            setResume({ query: selection.results.query, selection });
            setReading(undefined);
          }}
        />
        {result && result !== 'unavailable' && (
          <ToolbarButton label={copy.check} icon={<RefreshCw />} onClick={() => void open(selection)} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-2">
        <strong dir="auto" className="text-lg leading-tight wrap-anywhere">
          {item.title}
        </strong>
        <ResourceIdentifier
          label={m.knowledge_private_document_id({}, options)}
          value={item.documentId}
          peers={peers}
          locale={locale}
        />
      </div>
      {!result ? (
        <p role="status">{m.studio_workspace_reading_version({}, options)}</p>
      ) : result === 'unavailable' ? (
        <div role="alert" className="studio-stack">
          <p>{m.studio_book_chapter_unavailable({}, options)}</p>
          <Button className="ui-control" type="button" variant="outline" onClick={() => void open(selection)}>
            {m.studio_workspace_retry({}, options)}
          </Button>
        </div>
      ) : (
        <>
          <div className="studio-help flex flex-wrap items-center gap-x-2">
            {copy.current}
            <ResourceIdentifier label={m.studio_revision_id({}, options)} value={item.revisionId} locale={locale} />
          </div>
          <ReferenceText {...result} item={item} remember={remember} locale={locale} />
        </>
      )}
    </>
  );
}
