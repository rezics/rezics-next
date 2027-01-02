import type { ArticleDraft, ManagedPage } from '@rezics/blog';
import { checkDocument, documentTextWithoutSpoilers } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { optionLabel } from '../fields/options';
import { openDraft, type EditorProps, type SavedDraft } from './draft';
import { Preview } from './preview';

function categories(page: ManagedPage, draft: ArticleDraft) {
  const labels = new Map(
    page.classification.fields.flatMap((field) =>
      field.options.map((option) => [option.id, field.name + ' · ' + optionLabel(field, option)] as const),
    ),
  );
  return draft.filing.choices.map((id) => labels.get(id) ?? id).join('\n');
}

function text(draft: ArticleDraft) {
  return checkDocument(draft.body) ? documentTextWithoutSpoilers(draft.body) : m.own_drafts_unavailable();
}

/** Stage the two texts locally. A full Page preview can fetch an external avatar or cover. */
export function DraftComparison({
  draft,
  original,
  page,
  selected,
  locale,
  subject,
}: { draft: ArticleDraft; original: ManagedPage; page: ManagedPage; selected: SavedDraft } & Pick<
  EditorProps,
  'locale' | 'subject'
>) {
  const [preview, show] = useState(false);
  const current = selected.draft;
  const changedBody = JSON.stringify(draft.body) !== JSON.stringify(current.body);
  const fields = [
    [m.thread_title_label(), draft.title, current.title],
    [m.blog_editor_summary(), draft.summary, current.summary],
    [m.blog_editor_byline(), draft.byline, current.byline],
    [m.blog_editor_cover(), draft.coverUrl, current.coverUrl],
    [m.blog_editor_original_date(), draft.originalDate, current.originalDate],
    [m.own_drafts_licence(), draft.licence, current.licence],
    [m.blog_webfields_title(), categories(original, draft), categories(page, current)],
    [m.own_drafts_subjects(), draft.subjectIds.join('\n'), current.subjectIds.join('\n')],
    [
      m.blog_editor_comments(),
      draft.commentsEnabled ? m.settings_notifications_on() : m.settings_notifications_off(),
      current.commentsEnabled ? m.settings_notifications_on() : m.settings_notifications_off(),
    ],
  ].filter(([, mine, saved], index) => !index || mine !== saved);
  if (changedBody) fields.push([m.knowledge_private_body(), text(draft), text(current)]);
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        {[m.thread_inspect_draft_title(), m.thread_edit_current_title()].map((heading, index) => (
          <section key={heading} className="min-w-0 border-t pt-3">
            <h2 className="font-semibold">{heading}</h2>
            <dl className="mt-2 space-y-3 text-sm">
              {fields.map(([label, ...values]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="whitespace-pre-wrap wrap-anywhere" dir="auto">
                    {values[index] || '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {changedBody && <p className="text-sm text-muted-foreground">{m.blog_editor_compare_text()}</p>}
      <Button
        type="button"
        variant="outline"
        className="ui-control"
        aria-expanded={preview}
        onClick={() => show(!preview)}
      >
        {preview ? m.studio_workspace_preview_close() : m.blog_editor_preview_current()}
      </Button>
      {preview && (
        <Preview
          subject={subject}
          locale={locale}
          page={page}
          work={openDraft(page, selected, selected.article.kind)}
          selected={selected}
        />
      )}
    </div>
  );
}
