import { LibraryDisclosureSummary } from './disclosure-summary';
import { metaText } from '@rezics/ui/meta-line';
import { useId } from 'react';
import type { CopiesPageData } from './copies-read';
import { m } from '../paraglide/messages.js';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { copyConditionChoices, kindAdmitsCondition } from './copy-condition';
import { getLocale } from '../paraglide/runtime.js';
import { displayLibraryTitle } from './title';

const controlWrap = 'h-auto min-h-7 max-w-full whitespace-normal break-words';

/** Each ordinary form offers one advertised kind's statuses; the kernel still validates the current pair. */
export function CopiesFallback({ page, csrfToken }: { page: CopiesPageData; csrfToken?: string | null | undefined }) {
  const formId = useId();
  const selected = page.selectedSubject;
  const title = selected && selected.id === page.subjectId ? displayLibraryTitle(selected.label, getLocale()) : null;
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />;
  const identity = () => (
    <>
      {hidden('csrf_token', csrfToken ?? '')}
      {hidden('idempotencyKey', page.addKey)}
      {hidden('sendKind', String(page.sendKind ?? false))}
      {hidden('subjectId', page.subjectId ?? '')}
    </>
  );
  return (
    <div className="space-y-4">
      {!page.subjectId ? (
        <form method="get">
          <Field>
            <FieldLabel htmlFor="fallback-copy-subject">{m.library_copy_edition()}</FieldLabel>
            <Input id="fallback-copy-subject" name="subjectId" required />
          </Field>
          <Button type="submit" className={controlWrap}>
            {m.library_copy_add()}
          </Button>
        </form>
      ) : null}
      {page.profile?.kinds.length ? (
        <details className="space-y-4">
          <LibraryDisclosureSummary className="whitespace-normal break-words rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30">
            {m.library_copy_add()}
          </LibraryDisclosureSummary>
          {title ? <p lang={title.lang}>{title.text}</p> : null}
          {page.profile.kinds.map((kind, index) => {
            const kindId = `${formId}-kind-${index}`;
            const statusId = `${formId}-status-${index}`;
            const statusOptions = kind.statuses.map((status) => ({ value: status.id, label: status.label }));
            const mediaConditionOptions = [
              { value: null, label: m.library_copy_condition_omit() },
              ...copyConditionChoices().map((choice) => ({ value: choice.id, label: choice.label })),
            ];
            const packagingConditionOptions = [
              { value: null, label: m.library_copy_condition_omit() },
              ...copyConditionChoices().map((choice) => ({ value: choice.id, label: choice.label })),
            ];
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
                    {kind.label}
                  </FieldLegend>
                  <Field className="min-w-0">
                    <FieldLabel id={`${statusId}-label`} htmlFor={statusId}>
                      {metaText([kind.label, m.library_copy_status()])}
                    </FieldLabel>
                    <Select<string, false>
                      items={statusOptions}
                      name="status"
                      defaultValue={kind.statuses[0]?.id ?? null}
                    >
                      <SelectTrigger id={statusId} aria-labelledby={`${statusId}-label`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {statusOptions.map(({ value, label, ...itemProps }) => (
                            <SelectItem key={value ?? ''} value={value} {...itemProps}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  {kindAdmitsCondition(kind.condition) ? (
                    <>
                      <Field className="min-w-0">
                        <FieldLabel id={`${kindId}-media-label`} htmlFor={`${kindId}-media`}>
                          {m.library_copy_condition_media()}
                        </FieldLabel>
                        <Select<string, false> items={mediaConditionOptions} name="mediaCondition">
                          <SelectTrigger
                            id={`${kindId}-media`}
                            aria-labelledby={`${kindId}-media-label`}
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {mediaConditionOptions.map(({ value, label, ...itemProps }) => (
                                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field className="min-w-0">
                        <FieldLabel id={`${kindId}-packaging-label`} htmlFor={`${kindId}-packaging`}>
                          {m.library_copy_condition_packaging()}
                        </FieldLabel>
                        <Select<string, false> items={packagingConditionOptions} name="packagingCondition">
                          <SelectTrigger
                            id={`${kindId}-packaging`}
                            aria-labelledby={`${kindId}-packaging-label`}
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {packagingConditionOptions.map(({ value, label, ...itemProps }) => (
                                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    </>
                  ) : null}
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
