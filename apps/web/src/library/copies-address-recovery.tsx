import { useId } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { copiesSubjectId, type CopiesAddress } from './copies-query';
import { submitExactCopyLocation } from './copy-inventory-filters';

const controlWrap = 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]';

/** Read-only GET navigation: correction never submits or changes a copy command. */
export function CopiesAddressRecovery({ address, current }: { address: CopiesAddress; current: () => boolean }) {
  const field = useId();
  const subjectIssue = address.issue === 'subject';
  const kindIssue = address.issue === 'kind';
  const statusIssue = address.issue === 'status';
  const locationIssue = address.issue === 'location' || address.issue === 'platform';
  const filterIssue = kindIssue || statusIssue;
  const path = `/${address.locale}/library/copies`;
  const restart = new URLSearchParams();
  if (address.issue !== 'platform' && address.platformId) restart.set('platformId', address.platformId);
  if (!subjectIssue && address.subjectId) restart.set('subjectId', address.subjectId);
  if (!kindIssue && address.kind) restart.set('kind', address.kind);
  if (!statusIssue && address.status) restart.set('status', address.status);
  if (address.location !== undefined) restart.set('location', address.location);
  if (address.locationState) restart.set('locationState', address.locationState);
  const firstPage = path + (restart.size ? `?${restart}` : '');
  const fieldName = subjectIssue ? 'subjectId' : kindIssue ? 'kind' : statusIssue ? 'status' : 'cursor';
  const filterValue = kindIssue ? address.kind : address.status;
  const fieldValue = subjectIssue
    ? (address.subjectId?.length ?? 0) <= 128
      ? (address.subjectId ?? '')
      : ''
    : filterIssue && (filterValue?.length ?? 0) <= 128
      ? (filterValue ?? '')
      : '';
  const validFilter = (value: string) => /^[a-z][a-z0-9_.-]{0,63}(?![\s\S])/.test(value);
  return (
    <div className="max-w-4xl space-y-6 text-foreground">
      <PageHeading>{m.library_copy_heading()}</PageHeading>
      <p role="alert">
        {subjectIssue
          ? m.library_copies_address_subject_invalid()
          : filterIssue || locationIssue
            ? m.library_copies_address_filter_invalid()
            : m.library_copies_address_cursor_invalid()}
      </p>
      {!locationIssue ? (
        <form
          method="get"
          action={path}
          className="flex flex-col items-start gap-3"
          onSubmit={(event) => {
            if (!current()) {
              event.preventDefault();
              return;
            }
            if (address.location !== undefined) {
              event.preventDefault();
              submitExactCopyLocation(event.currentTarget, address.location);
            }
          }}
        >
          {!subjectIssue && address.subjectId ? (
            <input type="hidden" name="subjectId" value={address.subjectId} />
          ) : null}
          {address.platformId ? <input type="hidden" name="platformId" value={address.platformId} /> : null}
          {!kindIssue && address.kind ? <input type="hidden" name="kind" value={address.kind} /> : null}
          {!statusIssue && address.status ? <input type="hidden" name="status" value={address.status} /> : null}
          {address.location !== undefined ? <input type="hidden" name="location" value={address.location} /> : null}
          {address.locationState ? <input type="hidden" name="locationState" value={address.locationState} /> : null}
          <Field className="w-full min-w-0">
            <FieldLabel htmlFor={field}>
              {subjectIssue
                ? m.library_copies_address_subject_label()
                : filterIssue
                  ? m.library_copies_address_filter_label()
                  : m.library_copies_address_cursor_label()}
            </FieldLabel>
            <Input
              id={field}
              name={fieldName}
              defaultValue={fieldValue}
              required
              maxLength={subjectIssue ? 36 : filterIssue ? 64 : 2048}
              pattern={
                subjectIssue
                  ? '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}'
                  : filterIssue
                    ? '[a-z][a-z0-9_.-]{0,63}'
                    : undefined
              }
              autoComplete="off"
              onChange={(event) => {
                event.currentTarget.setCustomValidity(
                  subjectIssue
                    ? !copiesSubjectId(event.currentTarget.value)
                      ? m.library_copies_address_subject_invalid()
                      : ''
                    : filterIssue && !validFilter(event.currentTarget.value)
                      ? m.library_copies_address_filter_invalid()
                      : '',
                );
              }}
            />
          </Field>
          <Button type="submit" className={controlWrap}>
            {m.library_copies_address_correct()}
          </Button>
        </form>
      ) : null}
      <nav aria-label={m.library_copies_address_recovery()} className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          className={controlWrap}
          nativeButton={false}
          render={
            <a
              href={firstPage}
              onClick={(event) => {
                if (!current()) event.preventDefault();
              }}
            />
          }
        >
          {subjectIssue ? m.library_copies_address_clear() : m.library_copies_address_restart()}
        </Button>
      </nav>
    </div>
  );
}
