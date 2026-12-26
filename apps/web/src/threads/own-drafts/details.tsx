import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { useSubjectLabels } from '../../subject/public-labels';
import { subjectHref } from '../../subject/subject-href';
import type { OwnDraftLocale } from './model';

type References = {
  subjectIds: readonly string[];
  revisionId: string;
  locale: OwnDraftLocale;
  mediaIds?: readonly string[];
  postId?: string;
  threadId?: string;
};

export function DraftDetails({ subjectIds, revisionId, locale, mediaIds = [], postId, threadId }: References) {
  const [open, setOpen] = useState(false);
  const labels = useSubjectLabels(open ? [...subjectIds] : []);
  const peers = identityPeers(
    subjectIds,
    (id) => id,
    (id) => [labels.get(id)],
  );
  const options = { locale };
  return (
    <details
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="min-w-0 border-t border-border text-sm text-muted-foreground [overflow-wrap:anywhere]"
    >
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center font-medium">
        {m.own_drafts_edit_context({}, options)}
      </NativeDisclosureSummary>
      <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-3 pb-2">
        {postId && (
          <div>
            <dt>{m.own_drafts_post({}, options)}</dt>
            <dd>
              <ResourceIdentifier value={postId} label={m.own_drafts_post({}, options)} locale={locale} />
            </dd>
          </div>
        )}
        {threadId && (
          <div>
            <dt>{m.own_drafts_thread({}, options)}</dt>
            <dd>
              <ResourceIdentifier value={threadId} label={m.own_drafts_thread({}, options)} locale={locale} />
            </dd>
          </div>
        )}
        <div>
          <dt>{m.own_drafts_revision({}, options)}</dt>
          <dd>
            <ResourceIdentifier value={revisionId} label={m.own_drafts_revision({}, options)} locale={locale} />
          </dd>
        </div>
        {subjectIds.length > 0 && (
          <div className="basis-full">
            <dt>{m.own_drafts_subjects({}, options)}</dt>
            {subjectIds.map((id) => {
              const label = labels.get(id);
              return (
                <dd key={id} className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <a
                    className="inline-flex min-h-10 min-w-0 items-center text-foreground underline underline-offset-4"
                    href={subjectHref({ id, label: '' }, locale).href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {label && <bdi>{label}</bdi>}
                    <span className={label ? 'sr-only' : undefined}>{m.own_drafts_inspect_subject({}, options)}</span>
                  </a>
                  {(!label || peers.has(id)) && (
                    <ResourceIdentifier
                      value={id}
                      peers={peers.get(id) ?? subjectIds}
                      label={m.own_drafts_subjects({}, options)}
                      locale={locale}
                    />
                  )}
                </dd>
              );
            })}
          </div>
        )}
        {mediaIds.length > 0 && (
          <div className="basis-full">
            <dt>{m.own_drafts_media({}, options)}</dt>
            <dd className="flex flex-wrap gap-x-3">
              {mediaIds.map((id) => (
                <ResourceIdentifier
                  key={id}
                  label={m.own_drafts_media({}, options)}
                  value={id}
                  peers={mediaIds}
                  locale={locale}
                />
              ))}
            </dd>
          </div>
        )}
      </dl>
    </details>
  );
}
