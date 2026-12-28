import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { metaText } from '@rezics/ui/meta-line';
import { useId } from 'react';
import type { CopiesPageData } from './copies-read';
import { m } from '../paraglide/messages.js';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { copyConditionChoices, kindAdmitsCondition } from './copy-condition';
import { copyPurchaseChoices } from './copy-purchase';
import { getLocale } from '../paraglide/runtime.js';
import { displayLibraryTitle } from './title';

const controlWrap = 'ui-control';

const fallbackSelect =
  'ui-control w-full min-w-0 max-w-full rounded-full border border-input bg-background px-3 text-sm';

/** Only rendered inside noscript. Each browser form submits a kind with its advertised statuses. */
export function CopiesFallback({ page, csrfToken }: { page: CopiesPageData; csrfToken?: string | null | undefined }) {
  const formId = useId();
  const kinds = page.subjectId ? page.profile?.kinds.filter((kind) => kind.statuses.length) : undefined;
  const works = new Map(
    page.copies.flatMap(({ subject }) =>
      subject ? [[subject.id, displayLibraryTitle(subject.label, getLocale()).text] as const] : [],
    ),
  );
  const choices = [...works];
  const peers = identityPeers(
    choices,
    ([id]) => id,
    ([, title]) => [title],
  );
  const selected = page.selectedSubject;
  const title = selected && selected.id === page.subjectId ? displayLibraryTitle(selected.label, getLocale()) : null;
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />;
  const identity = () => (
    <>
      {hidden('csrf_token', csrfToken ?? '')}
      {hidden('idempotencyKey', page.addKey)}
      {hidden('subjectId', page.subjectId ?? '')}
    </>
  );
  return (
    <div className="space-y-4">
      {!page.subjectId ? (
        <>
          {choices.length ? (
            <form method="get" className="space-y-2">
              <Field>
                <FieldLabel htmlFor="fallback-copy-work">{m.library_copy_edition()}</FieldLabel>
                <select className={fallbackSelect} id="fallback-copy-work" name="subjectId" required>
                  {choices.map(([id, label]) => (
                    <option key={id} value={id}>
                      {peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label}
                    </option>
                  ))}
                </select>
              </Field>
              <Button type="submit" className={controlWrap}>
                {m.library_copy_add()}
              </Button>
            </form>
          ) : null}
          <details open={!choices.length}>
            <LibraryDisclosureSummary>{m.library_copy_link()}</LibraryDisclosureSummary>
            <form method="get" className="space-y-2">
              <Field>
                <FieldLabel htmlFor="fallback-copy-subject">{m.library_copy_edition()}</FieldLabel>
                <Input id="fallback-copy-subject" name="work" required maxLength={2048} autoComplete="off" />
              </Field>
              <Button type="submit" className={controlWrap}>
                {m.library_copy_add()}
              </Button>
            </form>
          </details>
        </>
      ) : null}
      {kinds?.length ? (
        <details className="space-y-4">
          <LibraryDisclosureSummary className="whitespace-normal break-words rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30">
            {m.library_copy_add()}
          </LibraryDisclosureSummary>
          {title ? <p lang={title.lang}>{title.text}</p> : null}
          {kinds.map((kind, index) => {
            const kindId = `${formId}-kind-${index}`;
            const statusId = `${formId}-status-${index}`;
            return (
              <form
                key={kind.id}
                method="post"
                aria-labelledby={kindId}
                className="space-y-4 border-t border-border pt-4"
              >
                {identity()}
                {hidden('intent', 'create')}
                {hidden('kind', kind.id)}
                <FieldSet className="min-w-0">
                  <FieldLegend id={kindId} className="max-w-full whitespace-normal break-words">
                    <span lang={kind.labelLanguage}>{kind.label}</span>
                  </FieldLegend>
                  <Field className="min-w-0">
                    <FieldLabel htmlFor={statusId}>{metaText([kind.label, m.library_copy_status()])}</FieldLabel>
                    <select
                      id={statusId}
                      name="status"
                      className={fallbackSelect}
                      defaultValue={kind.statuses[0]!.id}
                      required
                    >
                      {kind.statuses.map((status) => (
                        <option key={status.id} value={status.id} lang={status.labelLanguage}>
                          {status.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {[
                    ['platformId', m.library_copy_platform()],
                    ['externalItemId', m.library_copy_item_id()],
                    ['platformAccount', m.library_copy_platform_account()],
                  ].map(([name, label]) => (
                    <Field key={name}>
                      <FieldLabel htmlFor={kindId + '-' + name}>{label}</FieldLabel>
                      <Input
                        id={kindId + '-' + name}
                        name={name}
                        autoComplete="off"
                        placeholder={name === 'platformId' ? m.library_copy_link() : undefined}
                        maxLength={name === 'platformId' ? 2048 : 200}
                      />
                    </Field>
                  ))}
                  <p className="text-sm text-muted-foreground">{m.library_copy_platform_private()}</p>
                  <Field>
                    <FieldLabel htmlFor={kindId + '-purchase'}>{m.library_copy_purchase()}</FieldLabel>
                    <select
                      className={fallbackSelect}
                      id={kindId + '-purchase'}
                      name="purchase"
                      defaultValue=""
                    >
                      {copyPurchaseChoices().map(({ id, label }) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {kindAdmitsCondition(kind.condition)
                    ? [
                        { name: 'mediaCondition', label: m.library_copy_condition_media() },
                        { name: 'packagingCondition', label: m.library_copy_condition_packaging() },
                      ].map(({ name, label }) => (
                        <Field key={name} className="min-w-0">
                          <FieldLabel htmlFor={`${kindId}-${name}`}>{label}</FieldLabel>
                          <select id={`${kindId}-${name}`} name={name} className={fallbackSelect} defaultValue="">
                            <option value="">{m.library_copy_condition_not_recorded()}</option>
                            {copyConditionChoices().map((choice) => (
                              <option key={choice.id} value={choice.id}>
                                {choice.label}
                              </option>
                            ))}
                          </select>
                        </Field>
                      ))
                    : null}
                  <Button type="submit" className={controlWrap}>
                    {m.library_copy_add_submit()}
                  </Button>
                </FieldSet>
              </form>
            );
          })}
        </details>
      ) : null}
    </div>
  );
}
