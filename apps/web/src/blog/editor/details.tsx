import type { ArticleDraft, ManagedPage } from '@rezics/blog';
import { isArticleSlug, isBlogLanguage, isBlogImage, blogImageId } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useId, useRef, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { searchSubjectChoices } from '../../subject/choice-search';
import { lookupSubjectPreviews } from '../../subject/preview-lookup';
import type { Images } from './images';
import { ArticleChoices } from '../fields';
import { fromLocal, localInput, type Address, type SavedDraft, type WorkingDraft } from './draft';

function LinkedSubjects({
  ids,
  change,
  disabled,
}: {
  ids: string[];
  change: (ids: string[]) => void;
  disabled: boolean;
}) {
  const inputId = useId();
  const [rows, setRows] = useState<EntityPickerSubject[]>([]);
  const [overLimit, setOverLimit] = useState(false);
  const missing = ids.filter((id) => !rows.some((row) => row.id === id)).join(',');
  useEffect(() => {
    if (!missing) return;
    const controller = new AbortController();
    const selected = missing.split(',');
    void (async () => {
      const records = await lookupSubjectPreviews(selected, controller.signal);
      if (controller.signal.aborted) return;
      const loaded = [...records].map(([id, record]) => ({ ...record, id, typeLabel: record.typeLabel ?? '' }));
      setRows((previous) => [...previous.filter((row) => ids.includes(row.id)), ...loaded]);
    })().catch(() => {
      /* An unreadable reference keeps its exact ID until explicitly removed. */
    });
    return () => controller.abort();
  }, [missing]);
  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={inputId}>{m.own_drafts_subjects()}</FieldLabel>
      <EntityPicker
        label={m.own_drafts_subjects()}
        inputId={inputId}
        disabled={disabled}
        src={coverSrc}
        search={searchSubjectChoices}
        multiple
        inlineResults
        value={ids.map(
          (id) => rows.find((row) => row.id === id) ?? { id, title: id, types: [], typeLabel: '', cover: null },
        )}
        onValueChange={(next) => {
          if (next.length > 64) return setOverLimit(true);
          setOverLimit(false);
          setRows(next);
          change(next.map((row) => row.id));
        }}
      />
      {overLimit && <p role="alert">{m.thread_discussion_subject_limit({ limit: 64 })}</p>}
    </Field>
  );
}

export function Details({
  page,
  saved,
  images,
  work,
  disabled,
  change,
  address,
}: {
  page: ManagedPage;
  saved: SavedDraft | null;
  images: Images;
  work: WorkingDraft;
  disabled: boolean;
  change: (values: Partial<ArticleDraft>) => void;
  address: (values: Partial<Address>) => void;
}) {
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const { kind, slug, language, draft } = work;
  const article = m.blog_editor_article();
  const sitePage = m.blog_editor_page();
  return (
    <div className="min-w-0 space-y-5 text-sm">
      {saved ? (
        <p className="text-muted-foreground wrap-anywhere">
          {kind === 'article' ? article : sitePage} · {language} · <bdi>/{slug}</bdi>
        </p>
      ) : (
        <>
          <ChoiceField<Address['kind']>
            label={m.blog_editor_kind()}
            value={kind}
            disabled={disabled}
            items={[
              { value: 'article', label: article },
              { value: 'page', label: sitePage },
            ]}
            onValueChange={(kind) => address({ kind })}
          />
          <Field className="gap-2">
            <FieldLabel htmlFor={id + '-slug'}>{m.blog_editor_slug()}</FieldLabel>
            <Input
              id={id + '-slug'}
              dir="ltr"
              maxLength={120}
              value={slug}
              autoCapitalize="off"
              spellCheck={false}
              disabled={disabled}
              aria-invalid={!isArticleSlug(slug)}
              onChange={(e) => address({ slug: e.currentTarget.value })}
            />
            <FieldDescription>{m.blog_editor_immutable()}</FieldDescription>
            {!isArticleSlug(slug) && <p role="alert">{m.blog_editor_invalid_slug()}</p>}
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor={id + '-language'}>{m.own_drafts_language()}</FieldLabel>
            <Input
              id={id + '-language'}
              maxLength={35}
              dir="ltr"
              value={language}
              list={id + '-languages'}
              disabled={disabled}
              aria-invalid={!isBlogLanguage(language)}
              spellCheck={false}
              onChange={(e) => address({ language: e.currentTarget.value })}
            />
            <datalist id={id + '-languages'}>
              {locales.map((locale) => (
                <option key={locale} value={locale} />
              ))}
            </datalist>
            {!isBlogLanguage(language) && <p role="alert">{m.editor_behavior_invalid_language()}</p>}
          </Field>
        </>
      )}
      <Field className="gap-2">
        <FieldLabel htmlFor={id + '-summary'}>{m.blog_editor_summary()}</FieldLabel>
        <Textarea
          id={id + '-summary'}
          rows={3}
          maxLength={1024}
          value={draft.summary}
          dir="auto"
          disabled={disabled}
          onChange={(e) => change({ summary: e.currentTarget.value })}
        />
      </Field>
      <ArticleChoices
        kind={kind}
        policy={page.classification}
        value={draft.filing}
        previous={saved?.draft.filing.choices ?? []}
        manager={page.role === 'owner' || page.role === 'admin'}
        disabled={disabled}
        onChange={(filing) => change({ filing })}
      />
      <Field className="gap-2">
        <FieldLabel htmlFor={id + '-cover'}>{m.blog_editor_cover()}</FieldLabel>
        <Input
          id={id + '-cover'}
          inputMode="url"
          dir="ltr"
          maxLength={2048}
          value={draft.coverUrl ?? ''}
          placeholder="https://"
          disabled={disabled || images.cover === 'pending'}
          onChange={(e) => {
            images.cancel();
            change({ coverUrl: e.currentTarget.value });
          }}
        />
        {draft.coverUrl && !isBlogImage(draft.coverUrl.trim()) && <p role="alert">{m.blog_editor_invalid_cover()}</p>}
        {blogImageId(draft.coverUrl) && (
          <img src={draft.coverUrl} className="max-h-40 rounded-lg object-contain" alt="" />
        )}
        {images.upload ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={file}
              hidden
              accept="image/jpeg,image/png,image/avif,image/webp,image/gif"
              onChange={(e) => {
                const image = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (image && !disabled) void images.choose(image);
              }}
            />
            {images.cover === 'pending' ? (
              <>
                <span role="status">{m.editor_uploading()}</span>
                <Button type="button" variant="outline" className="ui-control" onClick={images.cancel}>
                  {m.action_cancel()}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={disabled}
                onClick={() => file.current?.click()}
              >
                {m.realm_appearance_upload()}
              </Button>
            )}
            {images.cover === 'failed' && <span role="alert">{m.editor_upload_unavailable()}</span>}
          </div>
        ) : (
          <FieldDescription>{m.blog_editor_upload_first()}</FieldDescription>
        )}
      </Field>
      <Field className="gap-2">
        <FieldLabel htmlFor={id + '-byline'}>{m.blog_editor_byline()}</FieldLabel>
        <Input
          id={id + '-byline'}
          maxLength={120}
          dir="auto"
          value={draft.byline ?? ''}
          disabled={disabled}
          onChange={(e) => change({ byline: e.currentTarget.value })}
        />
      </Field>
      <LinkedSubjects ids={draft.subjectIds} change={(subjectIds) => change({ subjectIds })} disabled={disabled} />
      <Field className="gap-2">
        <FieldLabel htmlFor={id + '-licence'}>{m.own_drafts_licence()}</FieldLabel>
        <Input
          id={id + '-licence'}
          dir="ltr"
          maxLength={128}
          value={draft.licence}
          disabled={disabled}
          onChange={(e) => change({ licence: e.currentTarget.value })}
        />
        <FieldDescription>{m.blog_editor_licence_hint()}</FieldDescription>
      </Field>
      <Field className="gap-2">
        <FieldLabel htmlFor={id + '-date'}>
          {m.blog_editor_original_date()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
        </FieldLabel>
        <Input
          id={id + '-date'}
          type="datetime-local"
          step="0.001"
          dir="ltr"
          disabled={disabled}
          value={draft.originalDate ? localInput(draft.originalDate) || draft.originalDate : ''}
          onChange={(e) => change({ originalDate: fromLocal(e.currentTarget.value) ?? e.currentTarget.value })}
        />
        {draft.originalDate && !localInput(draft.originalDate) && <p role="alert">{m.blog_editor_invalid_date()}</p>}
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id={id + '-comments'}
          checked={draft.commentsEnabled}
          disabled={disabled}
          onCheckedChange={(value) => change({ commentsEnabled: value === true })}
        />
        <FieldLabel htmlFor={id + '-comments'}>{m.blog_editor_comments()}</FieldLabel>
      </Field>
      {!page.commentsEnabled && <p className="text-muted-foreground">{m.blog_editor_comments_off()}</p>}
    </div>
  );
}
