import type { DocumentSnapshot } from '@rezics/document';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { useId, useState } from 'react';
import { DocumentBody } from '../document-body';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { ChapterChange, Side } from './chapter-edits';
import { chapterEditsCopy } from './chapter-edits-copy';
import type { ManuscriptPlacement } from './manuscript-editor-visit';
import type { ManuscriptView } from './manuscript-contract';
import { returnCopy } from './manuscript-return-copy';

function Passage({ value, body, locale }: { value: ChapterChange['base']; body: DocumentSnapshot; locale: Locale }) {
  if (typeof value === 'string') return <bdi className="font-semibold">{value}</bdi>;
  if (!value.content?.length) return <span>¶</span>;
  // Identical link labels can point to different destinations. Do not expose concealed links.
  const links = value.attrs?.conceal
    ? []
    : value.content.flatMap((run) =>
        run.marks?.some((mark) => mark.type === 'spoiler')
          ? []
          : (run.marks ?? []).flatMap((mark) =>
              mark.type === 'link' && typeof mark.attrs?.href === 'string' ? [mark.attrs.href] : [],
            ),
      );
  return (
    <>
      <DocumentBody
        className="mx-0! min-w-0 text-base!"
        document={{ ...body, doc: { ...body.doc, content: [value] } }}
        locale={locale}
      />
      {links.length > 0 && (
        <p className="text-xs text-muted-foreground wrap-anywhere">
          {m.thread_inspection_links_unit({}, { locale })} · <bdi>{links.join(' · ')}</bdi>
        </p>
      )}
    </>
  );
}

export function ChapterChanges({
  changes,
  placement,
  chapterNumber,
  base,
  latest,
  locale,
  disabled,
  apply,
  cancel,
}: {
  changes: ChapterChange[];
  placement: ManuscriptPlacement | undefined;
  chapterNumber?: number | undefined;
  base: ManuscriptView;
  latest: ManuscriptView;
  locale: Locale;
  disabled: boolean;
  cancel: () => void;
  apply: (choices: ReadonlyMap<number, Side>) => void;
}) {
  const copy = chapterEditsCopy(locale);
  const prefix = useId();
  const peers = [base.revisionId, latest.revisionId];
  const options = { locale };
  return (
    <section className="studio-stack wrap-anywhere" aria-labelledby={prefix}>
      <div>
        <h3 id={prefix} className="font-semibold">
          {copy.heading}
        </h3>
        <p className="text-sm">
          {chapterNumber
            ? m.atlas_reader_chapter({ chapter: chapterNumber.toLocaleString(locale) }, options) + ' · '
            : null}
          <bdi>{latest.title}</bdi>
          {placement?.language && (
            <>
              {' '}
              · <bdi>{placement.language}</bdi>
            </>
          )}{' '}
          ·{' '}
          <ResourceIdentifier
            value={latest.documentId}
            label={m.knowledge_private_document_id({}, options)}
            locale={locale}
          />
        </p>
        <div className="grid grid-cols-2 gap-x-2 text-sm text-muted-foreground sm:flex sm:flex-wrap sm:gap-x-4">
          {[copy.base, copy.latest].map((label, i) => (
            <div key={label} className="min-w-0">
              <span className="block sm:inline">{label}</span>{' '}
              <ResourceIdentifier value={peers[i]!} peers={peers} label={label} locale={locale} />
            </div>
          ))}
        </div>
      </div>
      <p className="text-sm">{copy.hint}</p>
      <DraftChanges
        changes={changes}
        locale={locale}
        base={base}
        disabled={disabled}
        apply={apply}
        cancel={cancel}
        action={returnCopy[locale].apply}
      />
    </section>
  );
}
export function DraftChanges({
  changes,
  locale,
  base,
  disabled,
  apply,
  cancel,
  action,
}: {
  changes: ChapterChange[];
  base: { body: DocumentSnapshot };
  locale: Locale;
  disabled: boolean;
  cancel: () => void;
  apply: (choices: ReadonlyMap<number, Side>) => void;
  action: string;
}) {
  const prefix = useId();
  const copy = chapterEditsCopy(locale);
  const options = { locale };
  const [answer, choose] = useState<{ changes: typeof changes; choices: Map<number, Side> }>();
  const choices = answer?.changes === changes ? answer.choices : new Map<number, Side>();
  const remaining = changes.filter((row) => !row.keep && !choices.has(row.index)).length;
  return (
    <>
      {changes.map((row) => {
        const id = prefix + row.index;
        const label = row.number
          ? m.studio_revision_block_number({ number: row.number.toLocaleString(locale) }, options)
          : m.studio_workspace_title({}, options);
        return (
          <div key={id} className="grid min-w-0 gap-1 border-t pt-2">
            <h4 className="text-sm font-semibold" id={id}>
              {label} · {row.keep ? copy[row.keep] : copy.choose}
            </h4>
            {row.keep ? (
              <Passage value={row[row.keep]} body={base.body} locale={locale} />
            ) : (
              <RadioGroup
                aria-labelledby={id}
                value={choices.get(row.index) ?? ''}
                disabled={disabled}
                onValueChange={(side) => {
                  if (side === 'local' || side === 'latest')
                    choose({ changes, choices: new Map(choices).set(row.index, side) });
                }}
                className="grid min-w-0 gap-2 md:grid-cols-2"
              >
                {(['local', 'latest'] as const).map((side) => (
                  <div
                    key={side}
                    className="min-w-0 rounded-md border px-3 pb-2 has-[[data-checked]]:border-foreground"
                  >
                    <FieldLabel htmlFor={id + side} className="flex min-h-11 w-full cursor-pointer items-center gap-2">
                      <RadioGroupItem id={id + side} aria-describedby={id + side + '-text'} value={side} />
                      {copy[side]}
                    </FieldLabel>
                    <div id={id + side + '-text'}>
                      <Passage value={row[side]} body={base.body} locale={locale} />
                    </div>
                  </div>
                ))}
              </RadioGroup>
            )}
            <NativeDisclosure label={copy.base}>
              <Passage value={row.base} body={base.body} locale={locale} />
            </NativeDisclosure>
          </div>
        );
      })}
      <div className="studio-action-row">
        <Button
          type="button"
          className="ui-control h-auto whitespace-normal"
          disabled={disabled || remaining > 0}
          onClick={() => apply(choices)}
        >
          {action}
        </Button>
        <Button type="button" variant="ghost" className="ui-control" onClick={cancel}>
          {m.action_cancel({}, options)}
        </Button>
        <span role="status" className="text-sm">
          {remaining > 0 && (
            <>
              {copy.remaining} · {remaining.toLocaleString(locale)}
            </>
          )}
        </span>
      </div>
    </>
  );
}
