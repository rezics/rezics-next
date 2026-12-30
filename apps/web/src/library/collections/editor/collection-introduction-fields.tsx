import { aboutPostPath } from '@rezics/definitions/about-post';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { documentVersion, type DocumentSnapshot } from '@rezics/document/snapshot';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { lazy, Suspense, useRef, useState } from 'react';
import { editorLabels } from '../../../editor/labels';
import { m } from '../../../paraglide/messages.js';
import { getLocale, locales } from '../../../paraglide/runtime.js';
import { exactRevisionHref, revisionPath } from '../../../threads/exact-revision-href';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import type { IntroductionDraft, IntroductionReview } from './collection-introduction-draft';

const RichTextEditor = lazy(() =>
  import('../../../editor/preferred-rich-text-editor').then(({ PreferredRichTextEditor }) => ({
    default: PreferredRichTextEditor,
  })),
);

const empty: DocumentSnapshot = {
  version: documentVersion,
  profile: 'text',
  doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { id: 'description' } }] },
};

export function CollectionIntroductionFields({
  draft,
  review,
  unavailable,
  disabled,
  submitted,
  onChange,
}: {
  draft: IntroductionDraft;
  review: IntroductionReview;
  unavailable: boolean;
  disabled: boolean;
  submitted: boolean;
  onChange: (changes: Partial<IntroductionDraft>) => void;
}) {
  const [open, setOpen] = useState(false);
  const linkInput = useRef<HTMLInputElement>(null);
  // Keep the editor mounted after first use so folding the section cannot drop a pending snapshot.
  const [mounted, setMounted] = useState(false);
  const target = aboutPostPath(draft.link);
  const hidden = unavailable && !draft.removeUnavailable && !target;
  const linkError = submitted && review.invalidLink;
  const languageError = submitted && review.invalidLanguage;
  return (
    <details
      data-collection-introduction-editor
      className="min-w-0 border-t border-border"
      open={open || (submitted && review.invalid)}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (event.currentTarget.open) setMounted(true);
      }}
    >
      <LibraryDisclosureSummary className="scroll-mt-24 rounded-lg font-semibold">
        {m.collection_introduction()}
      </LibraryDisclosureSummary>
      <div className="min-w-0 space-y-6 py-4">
        <Field
          tabIndex={-1}
          aria-invalid={review.invalidDescription}
          aria-labelledby="collection-description-label"
          aria-describedby={review.invalidDescription ? 'collection-description-error' : 'collection-description-help'}
          className="min-w-0 scroll-mt-24 gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <FieldTitle className="text-base font-semibold" id="collection-description-label">
            {m.authored_summary()}
          </FieldTitle>
          <FieldDescription id="collection-description-help">{m.collection_description_help()}</FieldDescription>
          {mounted && (
            <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
              <RichTextEditor
                compact
                label={m.authored_summary()}
                labels={editorLabels()}
                disabled={disabled}
                value={draft.description ?? empty}
                onSnapshotPending={() => onChange({ snapshot: 'pending' })}
                onSnapshotError={() => onChange({ snapshot: 'invalid' })}
                onChange={(description) => onChange({ description, snapshot: 'ready' })}
              />
            </Suspense>
          )}
          {review.invalidDescription && (
            <FieldError id="collection-description-error">{m.collection_description_invalid()}</FieldError>
          )}
        </Field>
        <FieldSet className="min-w-0 gap-3">
          <FieldLegend className="mb-2 font-semibold">{m.collection_about_post()}</FieldLegend>
          {hidden && <p className="text-sm text-muted-foreground">{m.collection_about_unavailable()}</p>}
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="collection-about-link">{m.subject_about_link()}</FieldLabel>
            <Input
              id="collection-about-link"
              ref={linkInput}
              inputMode="url"
              dir="ltr"
              spellCheck={false}
              autoComplete="off"
              disabled={disabled}
              value={draft.link}
              aria-invalid={linkError}
              aria-describedby={linkError ? 'collection-about-link-error' : 'collection-about-link-help'}
              onChange={(event) => onChange({ link: revisionPath(event.target.value.trim(), window.location.origin) })}
            />
            {linkError ? (
              <FieldError id="collection-about-link-error">{m.collection_about_invalid()}</FieldError>
            ) : (
              <FieldDescription id="collection-about-link-help">{m.subject_about_copy()}</FieldDescription>
            )}
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="collection-about-language">{m.authored_language()}</FieldLabel>
            <Input
              id="collection-about-language"
              className="max-w-44"
              list="collection-about-languages"
              autoCapitalize="off"
              spellCheck={false}
              dir="ltr"
              disabled={disabled}
              value={draft.language}
              aria-invalid={languageError}
              aria-describedby={languageError ? 'collection-about-language-error' : 'collection-about-language-help'}
              onChange={(event) => onChange({ language: event.target.value })}
              onBlur={() => {
                const language = canonicalLanguageKey(draft.language.trim());
                if (language && language !== draft.language) onChange({ language });
              }}
            />
            <datalist id="collection-about-languages">
              {locales.map((locale) => (
                <option key={locale} value={locale} />
              ))}
            </datalist>
            {languageError ? (
              <FieldError id="collection-about-language-error">{m.editor_behavior_invalid_language()}</FieldError>
            ) : (
              <FieldDescription id="collection-about-language-help">{m.authored_language_hint()}</FieldDescription>
            )}
          </Field>
          {(draft.link || draft.language || hidden) && (
            <div className="flex min-w-0 flex-wrap items-center gap-3 text-sm">
              {target && (
                <a
                  className="underline underline-offset-4"
                  href={exactRevisionHref(target, getLocale())}
                  target="_blank"
                  rel="noopener"
                >
                  {m.edition_publication_open_revision()}
                </a>
              )}
              <Button
                type="button"
                variant="ghost"
                disabled={disabled}
                onClick={() => {
                  onChange({ link: '', language: '', removeUnavailable: true });
                  linkInput.current?.focus();
                }}
              >
                {m.collection_about_remove()}
              </Button>
            </div>
          )}
        </FieldSet>
      </div>
    </details>
  );
}
