import type { ArticleRelease, ManagedPage, PageCommandFor } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { exactTime, fromLocal, openDraft, validateDraft, type SavedDraft } from './draft';

type Mode = 'now' | 'later' | 'withdraw' | 'cancelSchedule';
type ReleaseCommand = PageCommandFor<'publish' | 'withdraw' | 'cancelSchedule'>;
const audience = (value: ArticleRelease['visibility']) =>
  value === 'public' ? m.library_visibility_public() : m.library_visibility_unlisted();

export function ReleaseInfo({
  release,
  scheduled,
  locale,
}: {
  release: ArticleRelease;
  scheduled: boolean;
  locale: string;
}) {
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
      {scheduled ? m.access_scheduled() : m.knowledge_published()} · {audience(release.visibility)}
      <time dateTime={release.publishedAt}>{exactTime(release.publishedAt, locale)}</time>
      <ResourceIdentifier label={m.own_drafts_revision()} value={release.revisionId} />
    </span>
  );
}

export function Publication({
  page,
  saved,
  selected,
  locale,
  send,
}: {
  page: ManagedPage;
  saved: SavedDraft;
  selected: SavedDraft;
  locale: string;
  send: (command: ReleaseCommand) => void;
}) {
  const { articleId, pageId, versionId, current, scheduled, slug } = saved.article;
  const { revision, draft } = selected;
  const [mode, setMode] = useState<Mode>('now');
  const [time, setTime] = useState('');
  const [visibility, setVisibility] = useState<ArticleRelease['visibility']>(
    current?.visibility ?? scheduled?.visibility ?? 'public',
  );
  const [expired, setExpired] = useState(false);
  const id = useId();
  const publish = mode === 'now' || mode === 'later';
  const publishAt = mode === 'later' ? fromLocal(time) : null;
  const releaseTime = mode === 'now' ? Date.now() : publishAt ? Date.parse(publishAt) : null;
  const dateConflict = draft.originalDate && releaseTime !== null && Date.parse(draft.originalDate) > releaseTime;
  const problem = publish
    ? validateDraft(openDraft(page, selected, selected.article.kind), page, saved, true) ||
      (dateConflict ? m.blog_editor_late_original() : '')
    : '';
  const actions = {
    now: m.blog_editor_now(),
    later: m.blog_editor_schedule(),
    withdraw: m.realm_publication_withdraw(),
    cancelSchedule: m.blog_editor_cancel_schedule(),
  };

  function confirm() {
    const target = { articleId, pageId, expectedVersionId: versionId };
    if (mode === 'withdraw' || mode === 'cancelSchedule') return send({ op: mode, ...target });
    if (problem) return;
    if (mode === 'later' && (!publishAt || Date.parse(publishAt) <= Date.now())) return setExpired(true);
    send({
      op: 'publish',
      ...target,
      revisionId: revision.revisionId,
      visibility,
      ...(publishAt ? { publishAt } : {}),
    });
  }

  return (
    <div className="space-y-4 text-sm wrap-anywhere">
      <div className="space-y-1">
        <p>
          {page.name} · <bdi>/{slug}</bdi>
        </p>
        {current && (
          <div>
            <ReleaseInfo release={current} scheduled={false} locale={locale} />
          </div>
        )}
        {scheduled && (
          <div>
            <ReleaseInfo release={scheduled} scheduled locale={locale} />
          </div>
        )}
      </div>
      <ChoiceField<Mode>
        label={m.studio_release_region()}
        value={mode}
        onValueChange={setMode}
        items={[
          { value: 'now', label: actions.now },
          { value: 'later', label: actions.later },
          ...(scheduled ? [{ value: 'cancelSchedule' as const, label: actions.cancelSchedule }] : []),
          ...(current ? [{ value: 'withdraw' as const, label: actions.withdraw }] : []),
        ]}
      />
      {publish ? (
        <>
          <div>
            <h3 className="text-base font-semibold">
              <bdi>{draft.title}</bdi>
            </h3>
            <div className="flex flex-wrap items-center gap-x-2">
              {exactTime(revision.createdAt, locale)}
              <ResourceIdentifier label={m.own_drafts_revision()} value={revision.revisionId} />
            </div>
            <p>
              {draft.licence} ·{' '}
              {page.commentsEnabled && draft.commentsEnabled ? m.blog_editor_comments() : m.blog_editor_closed()}
            </p>
          </div>
          <ChoiceField<ArticleRelease['visibility']>
            label={m.library_collection_visibility()}
            value={visibility}
            onValueChange={setVisibility}
            items={[
              { value: 'public', label: audience('public') },
              { value: 'unlisted', label: audience('unlisted') },
            ]}
          />
          {visibility === 'unlisted' && <p>{m.blog_editor_unlisted()}</p>}
          {page.visibility === 'private' && <p>{m.blog_editor_private()}</p>}
          {mode === 'later' && (
            <Field className="gap-2">
              <FieldLabel htmlFor={id}>
                {m.blog_editor_schedule()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
              </FieldLabel>
              <Input
                id={id}
                type="datetime-local"
                dir="ltr"
                value={time}
                onChange={(e) => {
                  setTime(e.currentTarget.value);
                  setExpired(false);
                }}
              />
              {publishAt && <time dateTime={publishAt}>{exactTime(publishAt, locale)}</time>}
              {(expired || (!!time && (!publishAt || Date.parse(publishAt) <= Date.now()))) && (
                <p role="alert">{m.blog_editor_future()}</p>
              )}
            </Field>
          )}
          {current && <p>{m.blog_editor_replaces_live()}</p>}
          {scheduled && <p>{m.blog_editor_replaces_schedule()}</p>}
          {problem && (
            <p role="alert" className="text-destructive">
              {problem}
            </p>
          )}
        </>
      ) : (
        <p>{mode === 'withdraw' ? m.blog_editor_withdrawal() : m.blog_editor_cancellation()}</p>
      )}
      <Button
        className="ui-control"
        type="button"
        variant={mode === 'withdraw' ? 'destructive' : 'default'}
        disabled={!!problem || (mode === 'later' && (!publishAt || expired || Date.parse(publishAt) <= Date.now()))}
        onClick={confirm}
      >
        {actions[mode]}
      </Button>
    </div>
  );
}
