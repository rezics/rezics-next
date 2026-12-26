import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { PageAuthors } from '../identity/read';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { voteDisplayNumber } from '../ratings/question-contract';
import { Byline } from './byline';
import { ConversationContextBreadcrumb } from './conversation-context-breadcrumb';
import type { HistoryContext } from './post-history-context';
import type { HistoryRevisionContext } from './post-history-lifetime';
import { subjectHref } from '../subject/subject-href';
import { threadLocation } from './thread-href';

const link = 'inline-flex items-center underline underline-offset-4 [overflow-wrap:anywhere]';

/** Current presentation is admitted beside history; it never substitutes for a selected revision. */
export function HistoryCurrentContext({
  context,
  authors,
  now,
}: {
  context: HistoryContext;
  authors: PageAuthors;
  now: string;
}) {
  const locale = getLocale();
  const conversation = context.conversation;
  const failed = context.retry.state === 'same_cursor';
  return (
    <aside aria-label={m.post_history_current_context()} className="min-w-0 space-y-1 border-t pt-2 text-sm">
      <ConversationContextBreadcrumb
        items={[
          context.place.kind === 'global'
            ? { key: 'place', label: m.prq_global() }
            : {
                key: 'place',
                label: m.realm_resource_label() + ' · ' + shortenIdentifier(context.place.id),
                link: { href: `/${locale}/realms/${encodeURIComponent(context.place.id)}` },
              },
          {
            key: 'conversation',
            label: conversation.title ?? m.thread_history_heading(),
            link: { href: threadLocation(locale, conversation) },
          },
        ]}
      />
      <details>
        <NativeDisclosureSummary className="ui-touch-target text-muted-foreground">
          {m.post_history_current_context()}
        </NativeDisclosureSummary>
        <p>{conversation.kind === 'review' ? m.realm_board_purpose_reviews() : m.realm_board_purpose_discussion()}</p>
        <Byline
          historical
          publishedByDelegate={conversation.publishedByDelegate}
          author={authors?.[conversation.authorId]}
          createdAt={conversation.createdAt}
          now={now}
        />
      </details>
      {context.authors.state === 'current' && context.authors.items.some((item) => item.state === 'concealed') ? (
        <p>{m.post_history_author_concealed()}</p>
      ) : null}
      {failed ? <p role="status">{m.post_history_context_failed()}</p> : null}
    </aside>
  );
}

/** The exact recorded citation and its delivered question presentation have separate revision identities. */
export function HistoryNativeProvenance({ native, review }: { native: HistoryRevisionContext; review: boolean }) {
  const locale = getLocale();
  const score = native.score;
  const peers = native.subjects.flatMap((item) =>
    item.state === 'available' ? [item.id, item.summary.id] : [item.id],
  );
  const format = (value: number) => new Intl.NumberFormat(locale).format(value);
  return (
    <aside
      aria-label={m.post_history_recorded_context()}
      className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]"
    >
      {native.subjects.length === 0 ? (
        <p>{m.post_history_targets_absent()}</p>
      ) : (
        <div className="space-y-2">
          {native.subjectState === 'unavailable' ? <p>{m.post_history_targets_failed()}</p> : null}
          <ul>
            {native.subjects.map((item) => (
              <li key={item.id} className="space-y-1">
                {native.subjectState !== 'unavailable' && item.state === 'available' ? (
                  <div className="flex flex-wrap items-center gap-x-2">
                    {item.summary.id !== item.id && m.post_history_terminal_target()}
                    <a
                      className={link}
                      href={subjectHref({ id: item.summary.id, label: item.summary.label?.value ?? '' }, locale).href}
                    >
                      <bdi>{item.summary.label?.value || m.thread_provenance_subjects()}</bdi>
                    </a>
                    <ResourceIdentifier
                      value={item.summary.id}
                      peers={peers}
                      label={m.post_history_terminal_target()}
                    />
                  </div>
                ) : native.subjectState !== 'unavailable' ? (
                  <p>{m.post_history_target_concealed()}</p>
                ) : null}
                {(native.subjectState === 'unavailable' ||
                  item.state !== 'available' ||
                  item.id !== item.summary.id) && (
                  <p>
                    {m.post_history_original_target()}{' '}
                    <ResourceIdentifier label={m.post_history_original_target()} value={item.id} peers={peers} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {review ? (
        native.reviewState === 'unavailable' ? (
          <p>{m.post_history_score_failed()}</p>
        ) : score?.state === 'available' ? (
          <div className="space-y-4">
            {(score.citations ?? [score]).map((score) => {
              const display = voteDisplayNumber(locale, score.question);
              return (
                <dl key={score.citation.questionId} className="space-y-2">
                  <div>
                    <dt>{m.thread_provenance_rating()}</dt>
                    <dd>{display.value(score.citation.units)}</dd>
                  </div>
                  <div>
                    <dt>{m.post_history_question()}</dt>
                    <dd>{score.question.label}</dd>
                  </div>
                  <div>
                    <dt>{m.post_history_scale()}</dt>
                    <dd>
                      {m.post_history_scale_value({
                        min: display.min,
                        max: display.max,
                        step: display.step,
                      })}
                    </dd>
                  </div>
                  <div>
                    <dt>{m.post_history_citation_identity()}</dt>
                    <dd dir="ltr">
                      <ResourceIdentifier label={m.post_history_question()} value={score.citation.questionId} /> /{' '}
                      {format(score.citation.revision)}
                    </dd>
                  </div>
                  <div>
                    <dt>{m.post_history_question_presentation()}</dt>
                    <dd>{format(score.question.revision)}</dd>
                  </div>
                  {score.question.lifecycle?.state === 'retired' ? (
                    <div>
                      <dt>{m.post_history_question_retired()}</dt>
                      <dd>{format(score.question.lifecycle.revision)}</dd>
                    </div>
                  ) : null}
                </dl>
              );
            })}
          </div>
        ) : (
          <p>{m.post_history_score_concealed()}</p>
        )
      ) : null}
    </aside>
  );
}
