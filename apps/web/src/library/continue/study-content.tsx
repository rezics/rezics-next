import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import type { PassageKey, PassageResult } from './passage-directory-read';
import { schedule, type Decision, type StudyCard } from './study-deck';

export function studyReference(target: PassageKey, cards: Pick<StudyCard, 'target'>[]) {
  const peers = cards.filter(({ target: other }) => target.publicationRevisionId === other.publicationRevisionId);
  const reference = m.library_passage_release({
    ref: shortenIdentifier(
      target.publicationRevisionId,
      cards.map((item) => item.target.publicationRevisionId),
    ),
  });
  if (peers.length < 2) return reference;
  const bookmark = shortenIdentifier(
    target.id,
    peers.map(({ target }) => target.id),
  );
  const catalogues = peers.filter((card) => card.target.id === target.id).map((card) => card.target.catalogueId);
  return [
    reference,
    bookmark,
    ...(catalogues.length > 1 ? [shortenIdentifier(target.catalogueId, catalogues)] : []),
  ].join(' · ');
}

export function StudyQuestion({
  current,
  cards,
  practice,
  revealed,
}: {
  current: StudyCard;
  cards: StudyCard[];
  practice: boolean;
  revealed: boolean;
}) {
  const peers = cards.filter((item) => item.prompt === current.prompt);
  return (
    <div className="space-y-1">
      <h3 className="text-xl leading-snug font-semibold" dir="auto">
        {current.prompt}
      </h3>
      {!revealed && (practice || peers.length > 1) && (
        <p className="text-muted-foreground">{studyReference(current.target, cards)}</p>
      )}
    </div>
  );
}

export function StudySource({
  target,
  source,
  loading,
  cards,
  locale,
  reveal,
}: {
  target: PassageKey;
  source: PassageResult | undefined;
  loading: boolean;
  cards: StudyCard[];
  locale: Locale;
  reveal: (target: PassageKey) => Promise<void>;
}) {
  const answer = source?.state === 'answer' ? source : undefined;
  return answer ? (
    <figure className="space-y-1 border-s-2 border-primary ps-3">
      <blockquote
        dir="auto"
        tabIndex={answer.excerpt.length > 200 ? 0 : undefined}
        className="max-h-56 overflow-auto text-base leading-relaxed whitespace-pre-wrap"
        lang={answer.language}
      >
        {answer.excerpt}
      </blockquote>
      <figcaption className="text-sm text-muted-foreground">
        {answer.section && answer.section.total > Array.from(answer.excerpt).length && (
          <>
            {m.study_window_range({
              start: answer.section.start + 1,
              end: answer.section.start + Array.from(answer.excerpt).length,
            })}{' '}
            / {answer.section.total}
            <br />
          </>
        )}
        {answer.book && (
          <>
            {m.library_passage_current()} · <bdi>{answer.book}</bdi>
            <br />
          </>
        )}
        <bdi>{answer.title}</bdi>
        {answer.language && <> · {languageName(answer.language, locale) ?? answer.language}</>}
        {' · '}
        {studyReference(target, cards)}
      </figcaption>
    </figure>
  ) : loading ? (
    <p role="status">{m.library_passage_loading()}</p>
  ) : source ? (
    <div role="status" className="flex flex-wrap items-center gap-2">
      {source.state === 'missing'
        ? m.library_passage_missing()
        : source.state === 'stale'
          ? m.study_window_changed()
          : source.state === 'withheld'
            ? m.library_passage_notebook_target_unavailable()
            : m.library_passage_error()}
      <Button variant="outline" size="sm" onClick={() => void reveal(target)}>
        {m.library_progress_retry()}
      </Button>
    </div>
  ) : null;
}

export function gradeLabel(grade: Decision['grade']) {
  return grade === 'again' ? m.study_again() : grade === 'good' ? m.study_good() : m.study_easy();
}

export function StudyRatings({
  current,
  locale,
  disabled,
  grade,
}: {
  current: StudyCard;
  locale: Locale;
  disabled: boolean;
  grade: (result: { rated: StudyCard; decision: Decision }) => void;
}) {
  return (
    <>
      {schedule(current).map((choice) => (
        <Button
          key={choice.grade}
          variant={choice.grade === 'good' ? 'default' : 'outline'}
          disabled={disabled}
          onClick={() => grade(choice.apply())}
        >
          {gradeLabel(choice.grade)} ·{' '}
          {new Intl.NumberFormat(locale, {
            style: 'unit',
            unit: choice.days ? 'day' : 'minute',
            unitDisplay: 'short',
          }).format(choice.days || choice.delay / 60000)}
        </Button>
      ))}
    </>
  );
}
