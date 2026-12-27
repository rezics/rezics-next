import { useId, useRef, useState, type FormEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ProgressPicker, type ProgressPickerSubject } from '../../library/activity/progress/progress-picker';
import { Exposure } from '../../kernel/exposure';
import { readerSessionSource } from '../../reader/lifetime';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { knowledgeDiscoveryExactHref } from '../discovery';
import { readKnowledgeDiscoveryPage } from '../discovery-read';
import { KnowledgeDiscoveryCaller } from '../discovery-panel';
import { publicPasteOrigin, referenceAddressLimit } from '../reference-paste';
import { KnowledgeDetails, knowledgeActionLink, knowledgeControl } from '../workspace';
import { knowledgeId, type KnowledgeReadRequest } from '../public-read';
import { publicSource, type Source } from './evidence';
import { externalPaper } from './paper-address';
import { PaperInspection } from './paper-inspection';

export function SourceLookup({
  onAdd,
  busy,
  comparison,
  action = comparison ? m.research_lookup_review() : m.research_add(),
}: {
  onAdd: (link: string, reject?: (message: string) => void) => boolean;
  busy: boolean;
  action?: string;
  comparison?: Source[];
}) {
  const [text, setText] = useState('');
  const documentId = comparison && knowledgeId(text);
  const [revision, setRevision] = useState('');
  const [external, setExternal] = useState<string | null>(null);
  const [inspection, setInspection] = useState<KnowledgeReadRequest | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [error, setError] = useState('');
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const revisionInput = useRef<HTMLInputElement>(null);
  const [subjects, setSubjects] = useState<ProgressPickerSubject[]>([]);
  const subjectId = subjects[0]?.id;
  const source = readerSessionSource(useQueryClient());
  const sessionRevision = source.snapshot();
  const session = useSession();
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const locale = getLocale();
  const current = () => source.snapshot() === sessionRevision && getLocale() === locale;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !current()) return;
    const raw = text.trim();
    if (comparison) {
      if (text.length > referenceAddressLimit) {
        setError(m.research_lookup_invalid());
        input.current?.focus();
        return;
      }
      const link = externalPaper(raw);
      if (link) {
        setExternal(link);
        return;
      }
      const request = documentId
        ? { documentId, revisionId: knowledgeId(revision), locale }
        : publicSource(raw, publicPasteOrigin(raw), locale);
      if (!request || (revision.trim() && !request.revisionId)) {
        setError(m.research_lookup_invalid());
        (documentId ? revisionInput : input).current?.focus();
        return;
      }
      opener.current = input.current;
      setInspection(request);
    } else if (onAdd(raw, setError)) {
      setError('');
      setText('');
    } else {
      input.current?.focus({ preventScroll: true });
      input.current?.scrollIntoView({ block: 'center' });
    }
  }

  return (
    <div className="space-y-2">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 grow basis-64 gap-1.5 text-sm font-medium">
          {comparison ? m.research_lookup_input() : m.research_paste()}
          <Input
            ref={input}
            aria-invalid={!!error && !documentId}
            aria-describedby={error ? errorId : undefined}
            dir="ltr"
            spellCheck={false}
            autoComplete="off"
            maxLength={referenceAddressLimit + (comparison ? 1 : 0)}
            onPaste={(event) => {
              if (!comparison) return;
              const pasted = event.clipboardData.getData('text');
              if (pasted.length <= referenceAddressLimit && !/[\r\n]/.test(pasted.trim())) return;
              event.preventDefault();
              setExternal(null);
              setError(m.research_lookup_invalid());
            }}
            value={text}
            onChange={(e) => {
              setError('');
              setRevision('');
              setExternal(null);
              setText(e.target.value);
            }}
          />
        </label>
        {documentId && (
          <label className="grid min-w-0 grow basis-64 gap-1.5 text-sm font-medium">
            {m.research_lookup_revision()}
            <Input
              ref={revisionInput}
              dir="ltr"
              spellCheck={false}
              autoComplete="off"
              maxLength={64}
              aria-invalid={!!error}
              aria-describedby={error ? errorId : undefined}
              value={revision}
              onChange={(event) => {
                setError('');
                setRevision(event.target.value);
              }}
            />
          </label>
        )}
        <Button className={knowledgeControl} type="submit" disabled={busy || !text.trim() || !!(comparison && error)}>
          {action}
        </Button>
      </form>
      {external && (
        <div className="max-w-xl text-sm" role="status">
          <p>{m.research_lookup_external()}</p>
          <a href={external} target="_blank" rel="noreferrer" className={knowledgeActionLink + ' gap-1'}>
            <bdi dir="ltr">{external}</bdi>
            <ExternalLink aria-hidden className="size-4 shrink-0" />
          </a>
        </div>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Exposure operation="subject.search">
        <KnowledgeDetails label={m.research_browse()}>
          <ProgressPicker
            label={m.search_label()}
            value={subjects}
            onValueChange={setSubjects}
            disabled={busy}
            isCurrent={current}
          />
          {subjectId && (
            <KnowledgeDiscoveryCaller
              key={subjectId}
              binding={{ subjectId, locale, sessionRevision, visitHref: '' }}
              returnTo=""
              current={current}
              read={(request) =>
                readKnowledgeDiscoveryPage({
                  data: request,
                  ...(csrfToken ? { headers: { 'X-CSRF-Token': csrfToken } } : {}),
                })
              }
              documentAction={(row) => (
                <Button
                  type="button"
                  disabled={busy}
                  variant="outline"
                  aria-haspopup={comparison ? 'dialog' : undefined}
                  className={knowledgeControl}
                  onClick={(event) => {
                    if (!current()) return;
                    const href = knowledgeDiscoveryExactHref(locale, row);
                    if (!comparison) return onAdd(href);
                    opener.current = event.currentTarget;
                    setInspection(publicSource(href, publicPasteOrigin(href), locale));
                  }}
                >
                  {action}
                  {comparison && <span className="sr-only"> · {row.title}</span>}
                </Button>
              )}
            />
          )}
        </KnowledgeDetails>
      </Exposure>
      {comparison && (
        <PaperInspection
          request={inspection}
          comparison={comparison}
          finalFocus={() => opener.current ?? false}
          close={() => setInspection(null)}
          add={(link) => {
            if (!current() || !onAdd(link)) return;
            if (opener.current === input.current) {
              setText('');
              setRevision('');
            }
            opener.current = null;
            setInspection(null);
          }}
        />
      )}
    </div>
  );
}
