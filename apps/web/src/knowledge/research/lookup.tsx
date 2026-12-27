import { useId, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ProgressPicker, type ProgressPickerSubject } from '../../library/activity/progress/progress-picker';
import { readerSessionSource } from '../../reader/lifetime';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { knowledgeDiscoveryExactHref } from '../discovery';
import { readKnowledgeDiscoveryPage } from '../discovery-read';
import { KnowledgeDiscoveryCaller } from '../discovery-panel';
import { referenceAddressLimit } from '../reference-paste';
import { KnowledgeDetails, knowledgeControl } from '../workspace';

export function SourceLookup({
  onAdd,
  busy,
  action = m.research_add(),
}: {
  onAdd: (link: string, reject?: (message: string) => void) => boolean;
  busy: boolean;
  action?: string;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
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
    if (onAdd(text.trim(), setError)) {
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
          {m.research_paste()}
          <Input
            ref={input}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            dir="ltr"
            spellCheck={false}
            autoComplete="off"
            maxLength={referenceAddressLimit}
            value={text}
            onChange={(e) => {
              setError('');
              setText(e.target.value);
            }}
          />
        </label>
        <Button className={knowledgeControl} type="submit" disabled={busy || !text.trim()}>
          {action}
        </Button>
      </form>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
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
                className={knowledgeControl}
                onClick={() => onAdd(knowledgeDiscoveryExactHref(locale, row))}
              >
                {action}
              </Button>
            )}
          />
        )}
      </KnowledgeDetails>
    </div>
  );
}
