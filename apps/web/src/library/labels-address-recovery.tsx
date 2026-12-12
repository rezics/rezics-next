import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import type { LabelsAddressIssue } from './labels-address';
import { LabelDirectoryWorkspace } from './label-directory-workspace';

const actionClass = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';

export function LabelsAddressRecovery({
  issue,
  query,
  rawQuery,
  rawCursor,
}: {
  issue: LabelsAddressIssue;
  query: string | null;
  rawQuery: string | null;
  rawCursor: string | null;
}) {
  const prefixIssue = issue === 'prefix';
  const locale = getLocale();
  const path = `/${locale}/library/labels`;
  return (
    <LabelDirectoryWorkspace
      locale={locale}
      heading={<PageHeading>{m.library_labels_heading()}</PageHeading>}
      state={
        <section className="space-y-4" aria-labelledby="labels-address-title">
          <h2 id="labels-address-title" className="text-lg font-medium">
            {prefixIssue ? m.library_labels_address_prefix_title() : m.library_labels_address_cursor_title()}
          </h2>
          <p id="labels-address-issue" role="alert" className="text-sm leading-relaxed">
            {prefixIssue
              ? m.library_labels_address_prefix_description()
              : m.library_labels_address_cursor_description()}
          </p>
          <form action={path} method="get" className="space-y-3">
            {!prefixIssue && query !== null ? <input type="hidden" name="q" value={query} /> : null}
            <Field>
              <FieldLabel htmlFor="labels-address-input">
                {prefixIssue ? m.library_labels_address_prefix_label() : m.library_labels_address_cursor_label()}
              </FieldLabel>
              <Input
                key={issue + (prefixIssue ? rawQuery : rawCursor)}
                id="labels-address-input"
                name={prefixIssue ? 'q' : 'cursor'}
                defaultValue={(prefixIssue ? rawQuery : rawCursor) ?? ''}
                aria-describedby="labels-address-issue"
                className="min-h-11"
              />
            </Field>
            <Button type="submit" className={actionClass}>
              {m.library_labels_address_continue()}
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            {!prefixIssue && query !== null ? (
              <form method="get" action={path}>
                <input type="hidden" name="q" value={query} />
                <Button type="submit" className={actionClass} variant="outline">
                  {m.library_collections_first_page()}
                </Button>
              </form>
            ) : null}
            <form method="get" action={path}>
              <Button type="submit" variant="ghost" className={actionClass}>
                {m.library_labels_address_clear()}
              </Button>
            </form>
          </div>
        </section>
      }
    />
  );
}
