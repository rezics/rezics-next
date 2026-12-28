import { useMemo } from 'react';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PassagePreview } from '../passage-preview';
import { sharedSourceLimit } from '../public-reference';
import { KnowledgeDetails } from '../workspace';
import { passages, sourceHref, type Source } from './evidence';
import { findingLabels } from './source';
import { relatedReading, canAddReading } from './working-addition';
import { additionLabels } from './addition-labels';
import { replacementLabels } from './replacement-labels';
import { workingLabels } from './working-labels';

export function WorkingChoices({
  rows,
  peers,
  local,
  selected,
  toggle,
  busy,
}: {
  rows: Source[];
  peers: string[];
  local?: Source[] | undefined;
  selected: number[];
  toggle: (index: number, checked: boolean) => void;
  busy: boolean;
}) {
  const locale = getLocale();
  const copy = additionLabels[locale];
  const labels = findingLabels();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const excerpts = useMemo(
    () =>
      local &&
      rows.map(({ document, request }) => {
        if (!document) return;
        const options = passages(document);
        const block = request.citation?.blockId;
        return block ? options.find((item) => item.id === block)?.text : options[0]?.text;
      }),
    [local, rows],
  );
  const count = (local?.length ?? 0) + selected.length;
  return (
    <>
      {local && (
        <div className="border-t border-border pt-3">
          <div className="flex flex-wrap justify-between gap-x-3">
            <h4 className="font-semibold">{copy.choose}</h4>
            <p role="status" className="tabular-nums">
              {replacementLabels[locale].active} · {count} / {sharedSourceLimit}
            </p>
          </div>
          <p className="text-muted-foreground">{count >= sharedSourceLimit ? copy.full : copy.keep}</p>
        </div>
      )}
      <ol className="divide-y divide-border">
        {rows.map((row, i) => {
          const { request, comment, previousFinding, document, failure } = row;
          const block = request.citation?.blockId;
          const match = local && relatedReading(local, row);
          const other = match && local[match.index]!;
          const checked = selected.includes(i);
          const title = (
            <span className="min-w-0 font-medium">
              [{i + 1}]{' '}
              {document && (
                <>
                  <bdi>{document.title}</bdi>
                  <br />
                  <time dateTime={document.publishedAt}>{date.format(new Date(document.publishedAt))}</time> ·{' '}
                </>
              )}
              <bdi className="font-mono" dir="ltr">
                {shortenIdentifier(request.revisionId!, peers)}
              </bdi>
              {' · '}
              <bdi>{block ?? m.knowledge_reference_whole()}</bdi>
            </span>
          );
          return (
            <li key={sourceHref(request)} className="space-y-1 py-2">
              {local && canAddReading(local, row) && local.length < sharedSourceLimit ? (
                <label className="ui-control flex min-w-0 cursor-pointer items-start gap-3 py-1">
                  <Checkbox
                    className="mt-0.5"
                    checked={checked}
                    disabled={busy || (!checked && count >= sharedSourceLimit)}
                    onCheckedChange={(value) => toggle(i, value)}
                  />
                  {title}
                </label>
              ) : (
                <p>{title}</p>
              )}
              {match && other && (
                <p className="font-medium">
                  {copy[match.kind]} [{match.index + 1}]
                  {match.kind === 'passage' && (
                    <>
                      {' '}
                      · <bdi>{other.request.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
                    </>
                  )}
                  {match.kind === 'revision' && other.request.revisionId && (
                    <>
                      {' '}
                      ·{' '}
                      <bdi className="font-mono" dir="ltr">
                        {shortenIdentifier(other.request.revisionId, peers)}
                      </bdi>
                    </>
                  )}
                  {other.document && other.finding && match.kind === 'duplicate' && <> · {labels[other.finding]}</>}
                </p>
              )}
              {failure && (
                <p className="font-medium">
                  {failure === 'missing' ? m.research_missing() : m.research_report_unchecked()}
                </p>
              )}
              <PassagePreview text={excerpts?.[i]} />
              {previousFinding && (
                <p>
                  {workingLabels[locale].previous} · {labels[previousFinding]}
                </p>
              )}
              {comment && (
                <p className="whitespace-pre-wrap" dir="auto">
                  {comment}
                </p>
              )}
              <KnowledgeDetails label={m.knowledge_reference_exact()}>
                <p className="select-all font-mono text-xs" dir="ltr">
                  {sourceHref(request)}
                </p>
              </KnowledgeDetails>
            </li>
          );
        })}
      </ol>
    </>
  );
}
