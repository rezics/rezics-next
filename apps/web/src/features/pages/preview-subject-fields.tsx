import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { RealmPicker, type RealmChoice } from '../../community/realm-picker';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { searchSubjectChoices } from '../../subject/choice-search';
import { contentSubjectPreset } from '../../threads/content-subject-search';
import { siteLink } from '../../threads/post-link';
import { presentationMessageOptions } from './curate-view-editor-messages';
import type { SubjectPageData } from './page-model';
import { subjectPageTitle } from './subject-page-summary';

export type PreviewTargets = {
  subject: string;
  realm: string;
  exact: boolean;
  entry?: EntityPickerSubject | undefined;
  population?: RealmChoice | undefined;
};

export function previewTargets(locale: string, page?: SubjectPageData): PreviewTargets {
  const subject = page?.subject ?? '';
  const title = page && subject ? subjectPageTitle(page, locale) : '';
  const population = page?.context?.population;
  const selected =
    population?.kind === 'realm'
      ? { realmId: population.id, title: population.title, address: null, viewer: null }
      : undefined;
  return {
    subject,
    realm: selected?.realmId ?? '',
    exact: false,
    ...(title ? { entry: contentSubjectPreset(subject, title) } : {}),
    ...(selected ? { population: selected } : {}),
  };
}

const id = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
function pastedReference(value: string, kind: 'subject' | 'realm') {
  const path = siteLink(value, window.location.origin)?.parts;
  if (!path) return id.test(value.trim()) ? value.toLowerCase() : value;
  const [route, target] = path;
  const allowed = kind === 'subject' ? route === 'subjects' || route === 'id' : route === 'realms';
  return allowed && target && id.test(target) ? target.toLowerCase() : value;
}

/** Curators can also inspect a precise address absent from the directory, including a refused page. */
export function PreviewSubjectFields({
  locale,
  addressId,
  realmId,
  value,
  verifiedPage,
  change,
  onEditingChange,
  subjectError,
  realmError,
  required = false,
}: {
  locale: string;
  addressId: string;
  realmId: string;
  value: PreviewTargets;
  verifiedPage?: SubjectPageData | undefined;
  change: (value: PreviewTargets) => void;
  onEditingChange: (value: boolean) => void;
  subjectError?: string | null | undefined;
  realmError?: string | null | undefined;
  required?: boolean;
}) {
  const o = presentationMessageOptions(locale);
  const { subject, realm, exact } = value;
  const entry = subject.trim();
  const population = realm.trim();
  const verified = verifiedPage?.subject === entry ? previewTargets(locale, verifiedPage) : undefined;
  const selected =
    value.entry?.id === entry
      ? value.entry
      : (verified?.entry ?? (entry ? contentSubjectPreset(entry, shortenIdentifier(entry)) : undefined));
  const realmSelection =
    value.population?.realmId === population
      ? value.population
      : verified?.population?.realmId === population
        ? verified.population
        : population
          ? { realmId: population, title: '', address: null, viewer: null }
          : null;
  const subjectLabel = exact ? m.draft_preview_subject_id({}, o) : m.presentation_preview_subject({}, o);
  const realmLabel = m.presentation_preview_realm({}, o);
  return (
    <>
      <Field className="min-w-0" data-invalid={!!subjectError}>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <FieldLabel htmlFor={addressId}>{subjectLabel}</FieldLabel>
          <Button
            className="ui-control-sm"
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              onEditingChange(false);
              change({ ...value, exact: !exact });
            }}
          >
            {exact ? m.classification_search({}, o) : m.presentation_preview_exact({}, o)}
          </Button>
        </div>
        {exact ? (
          <>
            <Input
              id={addressId}
              value={subject}
              required={required}
              autoComplete="off"
              spellCheck={false}
              maxLength={2048}
              aria-invalid={!!subjectError}
              aria-describedby={addressId + '-help' + (subjectError ? ' ' + addressId + '-error' : '')}
              onChange={(event) =>
                change({ ...value, subject: pastedReference(event.currentTarget.value, 'subject'), entry: undefined })
              }
            />
            <p id={addressId + '-help'} className="text-sm text-muted-foreground wrap-anywhere">
              {m.draft_preview_subject_help({}, o)}
            </p>
          </>
        ) : (
          <EntityPicker
            inputId={addressId}
            errorId={subjectError ? addressId + '-error' : undefined}
            src={coverSrc}
            label={subjectLabel}
            placeholder={m.board_preview_search({}, o)}
            search={searchSubjectChoices}
            value={selected ? [selected] : []}
            onValueChange={([next]) => change({ ...value, subject: next?.id ?? '', entry: next })}
          />
        )}
        {subjectError && (
          <p id={addressId + '-error'} role="alert" className="text-sm text-destructive">
            {subjectError}
          </p>
        )}
      </Field>
      <Field className="min-w-0" data-invalid={!!realmError}>
        {exact ? (
          <>
            <FieldLabel htmlFor={realmId}>{realmLabel}</FieldLabel>
            <Input
              id={realmId}
              value={realm}
              autoComplete="off"
              maxLength={2048}
              spellCheck={false}
              aria-invalid={!!realmError}
              aria-describedby={realmId + '-help' + (realmError ? ' ' + realmId + '-error' : '')}
              onChange={(event) =>
                change({ ...value, realm: pastedReference(event.currentTarget.value, 'realm'), population: undefined })
              }
            />
          </>
        ) : (
          <RealmPicker
            label={realmLabel}
            viewer={null}
            value={realmSelection}
            onEditingChange={onEditingChange}
            emptyLabel={m.draft_preview_global_realm({}, o)}
            errorId={realmError ? realmId + '-error' : undefined}
            onValueChange={(next) => change({ ...value, realm: next?.realmId ?? '', population: next ?? undefined })}
          />
        )}
        {exact && (
          <p id={realmId + '-help'} className="text-sm text-muted-foreground wrap-anywhere">
            {m.presentation_preview_realm_help({}, o)}
          </p>
        )}
        {realmError && (
          <p id={realmId + '-error'} role="alert" className="text-sm text-destructive">
            {realmError}
          </p>
        )}
      </Field>
    </>
  );
}
