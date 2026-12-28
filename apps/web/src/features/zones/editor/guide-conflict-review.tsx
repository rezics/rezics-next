import type { ZonePage } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { GuideReview, PageSource } from './guide-conflict';
import { simplePageFields } from './simple-page';

function path(page: ZonePage) {
  return page.route ? '/' + page.route : m.zone_home();
}

function PageText({ page }: { page: ZonePage }) {
  const fields = simplePageFields(page.document);
  return (
    <div className="space-y-1 text-sm whitespace-pre-wrap wrap-anywhere select-text">
      {[fields?.heading, fields?.body].map((block) => {
        if (!block) return null;
        const value = block.props.text;
        return (
          <div key={block.type} className={block.type === 'Heading' ? 'font-semibold' : undefined}>
            {typeof value === 'string' ? (
              <p dir="auto">{value}</p>
            ) : (
              Object.entries(value as Record<string, string>).map(([lang, text]) => (
                <p key={lang} lang={lang} dir="auto">
                  <bdi className="me-2 text-muted-foreground">{lang}</bdi>
                  {text}
                </p>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DraftText({ pages }: { pages: ZonePage[] }) {
  return (
    <NativeDisclosure label={m.zone_editor_review_draft()} className="[&>div]:space-y-3">
      {pages.map((page) => (
        <div key={page.id}>
          <bdi className="font-semibold wrap-anywhere">{path(page)}</bdi>
          <PageText page={page} />
        </div>
      ))}
    </NativeDisclosure>
  );
}

type ReviewProps = {
  review: GuideReview;
  disabled: boolean;
  onApply: (choices: ReadonlyMap<string, PageSource>) => void;
};

export function GuideConflictReview(props: ReviewProps) {
  const { review, disabled } = props;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!review.added.length) return <PageChoices {...props} />;

  return (
    <>
      <div className="space-y-2 border-y py-3 text-sm wrap-anywhere">
        <p>
          <strong>{m.zone_editor_page_edited()}</strong> {review.pages.map(({ base }) => path(base)).join(' · ')}
        </p>
        <p>
          <strong>{m.zone_editor_page_added()}</strong> {review.added.map(path).join(' · ')}
        </p>
        <p>{m.zone_editor_append_keep()}</p>
      </div>
      <Button
        className="ui-control text-start"
        ref={trigger}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {m.zone_editor_append_review()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => (trigger.current?.isConnected ? trigger.current : false)}
        title={m.zone_editor_review_title()}
        closeLabel={m.zones_owner_cancel()}
        description={m.zone_editor_saved_head({ revision: review.latestRevision }) + ' · ' + m.zones_owner_private()}
      >
        {open && (
          <div className="min-w-0 space-y-3">
            <p className="text-sm">{m.zone_editor_append_keep()}</p>
            <ul className="space-y-3 text-sm wrap-anywhere">
              {review.added.map((page) => (
                <li key={page.id} className="space-y-1">
                  <bdi className="font-semibold">{path(page)}</bdi>
                  {page.document.content.length ? <PageText page={page} /> : <p>{m.rw_zones_empty_page()}</p>}
                </li>
              ))}
            </ul>
            <PageChoices {...props} />
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}

function PageChoices({ review, disabled, onApply }: ReviewProps) {
  const [choices, setChoices] = useState(new Map<string, PageSource>());
  const incomplete = review.pages.some(({ base, source }) => source === 'choose' && !choices.has(base.id));
  const labels = {
    draft: m.zone_editor_review_draft(),
    latest: m.zone_editor_review_latest(),
    same: m.zone_editor_review_same(),
  };
  return (
    <>
      <ul className="divide-y divide-border border-y text-sm wrap-anywhere">
        {review.pages.map(({ base, draft, latest, source }) => (
          <li className="space-y-1 py-3" key={base.id}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <bdi className="font-semibold">{path(base)}</bdi>
              {source !== 'choose' && <span>{labels[source]}</span>}
            </div>
            {source === 'choose' && (
              <>
                <p>{m.zone_editor_review_choose()}</p>
                <RadioGroup
                  disabled={disabled}
                  aria-label={path(base)}
                  value={choices.get(base.id) ?? ''}
                  onValueChange={(value) => {
                    if (value === 'draft' || value === 'latest') setChoices(new Map(choices).set(base.id, value));
                  }}
                >
                  {(['draft', 'latest'] as const).map((pick) => {
                    const id = 'zone-review-' + base.id + '-' + pick;
                    return (
                      <div key={pick}>
                        <Field orientation="horizontal">
                          <RadioGroupItem id={id} value={pick} />
                          <FieldLabel htmlFor={id} className="min-h-11 flex-1">
                            {labels[pick]}
                          </FieldLabel>
                        </Field>
                        <PageText page={pick === 'draft' ? draft : latest} />
                      </div>
                    );
                  })}
                </RadioGroup>
              </>
            )}
            <NativeDisclosure
              label={
                source === 'choose'
                  ? m.zone_editor_review_base({ revision: review.revision })
                  : m.zone_editor_review_compare()
              }
              className="[&>div]:space-y-2"
            >
              {source !== 'choose' && (
                <div>
                  <strong>{labels[source]}</strong>
                  <PageText page={source === 'draft' ? draft : latest} />
                </div>
              )}
              <div>
                {source !== 'choose' && <strong>{m.zone_editor_review_base({ revision: review.revision })}</strong>}
                <PageText page={base} />
              </div>
            </NativeDisclosure>
          </li>
        ))}
      </ul>
      <p className="text-sm">{m.zone_editor_review_hint()}</p>
      <Button className="ui-control text-start" disabled={disabled || incomplete} onClick={() => onApply(choices)}>
        {m.zone_editor_review_apply()}
      </Button>
    </>
  );
}
