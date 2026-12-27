import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../shell/origin';
import { downloadLocalBlob } from '../../shell/local-download';
import { KnowledgeCitation } from '../page';
import { KnowledgeDetails, knowledgeControl } from '../workspace';
import { researchHref, sourceHref, type Source } from './evidence';

// Project the reviewed public fields before any selection or formatting. Never serialize a Source.
export function reviewedCitations(sources: Source[]) {
  return sources.flatMap(({ document, request }, index) => {
    if (!document) return [];
    const { title, publishedAt, licence, revisionId } = document;
    return [{ number: index + 1, title, publishedAt, licence, revisionId, request, path: sourceHref(request) }];
  });
}

type Citation = ReturnType<typeof reviewedCitations>[number];

function locator(row: Citation) {
  return row.request.citation?.blockId ?? m.knowledge_reference_whole();
}

// Public titles and block names are text, even if they contain Markdown or line breaks.
function label(value: string) {
  return value.replace(/[\r\n\u2028\u2029]/g, ' ').replace(/[\\[\]<>!&*_`~|]/g, '\\$&');
}

function portableList(rows: Citation[], href: string | null) {
  const origin = browserPublicOrigin();
  const lines = ['# ' + m.research_list_title()];
  if (href) lines.push('[' + m.research_list_reopen() + '](' + origin + href + ')');
  for (const row of rows) {
    const title = label(row.title) + ' · ' + label(locator(row));
    const citation = '[' + title + '](' + origin + row.path + ')';
    const details = [citation, row.publishedAt.slice(0, 10), label(row.licence), '`' + row.revisionId + '`'];
    lines.push('- ' + details.join(' · '));
  }
  return lines.join('\n\n') + '\n';
}

function Delivery({
  rows,
  href,
  onCopied,
}: {
  rows: Citation[];
  href: string | null;
  onCopied: (() => void) | undefined;
}) {
  const [status, setStatus] = useState('');
  const text = portableList(rows, href);
  function download() {
    try {
      if (!('download' in HTMLAnchorElement.prototype)) throw new Error('No browser download');
      downloadLocalBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), 'rezics-citations.md');
      setStatus(m.knowledge_transfer_download_requested());
    } catch {
      setStatus(m.knowledge_transfer_save_failed());
    }
  }
  const action = (
    <Button type="button" className={knowledgeControl} onClick={download}>
      <Download aria-hidden /> {m.notes_export_download()} Markdown
    </Button>
  );
  return (
    <div className="min-w-0 space-y-2">
      {href ? (
        <KnowledgeCitation href={href} selection noteAction={() => action} onCopied={onCopied} />
      ) : (
        <>
          <p role="status" className="text-sm">
            {m.research_too_long()}
          </p>
          {action}
        </>
      )}
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <KnowledgeDetails label={m.research_list_view()}>
        <Textarea
          readOnly
          dir="ltr"
          rows={6}
          className="font-mono text-xs"
          aria-label={m.research_list_title()}
          value={text}
          onFocus={(event) => event.currentTarget.select()}
        />
      </KnowledgeDetails>
    </div>
  );
}

export function CitationList({
  rows,
  selected,
  onSelect,
  onCopied,
}: {
  rows: Citation[];
  selected: Citation[];
  onSelect: (paths: string[]) => void;
  onCopied: (() => void) | undefined;
}) {
  const href = researchHref(
    getLocale(),
    selected.map((row) => row.request),
  );
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' });
  const peers = rows.map((row) => row.revisionId);
  function toggle(row: Citation, checked: boolean) {
    const next = rows.filter((item) => (item === row ? checked : selected.includes(item)));
    onSelect(next.map((item) => item.path));
  }
  return (
    <section className="min-w-0 space-y-3 border-t border-border pt-5">
      <h2 className="font-semibold">
        {m.research_list_title()}{' '}
        <span className="text-sm font-normal tabular-nums text-muted-foreground">
          {selected.length} / {rows.length}
        </span>
      </h2>
      <p className="text-sm text-muted-foreground">{m.research_share()}</p>
      <fieldset className="grid min-w-0 gap-x-10 lg:grid-cols-2">
        <legend className="sr-only">{m.research_list_title()}</legend>
        {rows.map((row) => (
          <label key={row.path} className="ui-control flex min-w-0 cursor-pointer items-start gap-3 py-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={selected.includes(row)}
              onCheckedChange={(checked) => toggle(row, checked)}
            />
            <span className="min-w-0">
              <span className="block font-medium">
                [{row.number}] <bdi>{row.title}</bdi>
              </span>
              <span className="text-muted-foreground">
                <time dateTime={row.publishedAt}>{date.format(new Date(row.publishedAt))}</time> ·{' '}
                <bdi dir="ltr" className="font-mono text-xs">
                  {shortenIdentifier(row.revisionId, peers)}
                </bdi>{' '}
                · <bdi>{locator(row)}</bdi>
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {selected.length ? (
        <Delivery
          key={JSON.stringify(selected.map((item) => item.path))}
          rows={selected}
          href={href}
          onCopied={onCopied}
        />
      ) : (
        <p role="status" className="text-sm">
          {m.research_list_empty()}
        </p>
      )}
    </section>
  );
}
