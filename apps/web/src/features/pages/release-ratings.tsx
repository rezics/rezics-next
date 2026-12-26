import { useQuery } from '@tanstack/react-query';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useCallback, useContext, useState, type ContextType } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import type { RatingQuestion } from '../../ratings/question-contract';
import type { ReleaseRatingType } from '../../ratings/work-sources-config';
import { ResourceIdentifier } from '../../resource-identifier';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { readReviewRatingChoices } from '../../threads/review-vote-read';
import { readReleaseQuestions } from './release-question-options';
import { readSubjectRatingPopulations } from './subject-rating-populations-actions';
import { RatingControlContext } from './subject-ratings-view';
import { WorkQuestionAnswer } from './work-question-answer';
import { RealmQuestionFigure } from './work-ratings';
import { languageName } from '../../subject/language';
import { readingDateText, timePresentation } from '../../subject/time-presentation';
import { editionCitation, type EditionCitationInput } from '../catalogue/literary-reader/edition-citation';
import type { SoftwareFacts } from '../catalogue/software-releases/model';

export function editionRatingFacts(input: EditionCitationInput) {
  const cited = editionCitation(input);
  if (!cited) return '';
  return [
    cited.language && (languageName(cited.language, input.locale) ?? cited.language),
    cited.translator?.map((person) => person.literal).join(', '),
    cited.issued?.['date-parts'][0]?.[0],
    cited.ISBN && 'ISBN ' + cited.ISBN,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function softwareRatingFacts(fields: SoftwareFacts, locale: string) {
  const version = fields.version?.value;
  const date = fields.date?.value;
  const time = date?.type === 'value' && timePresentation(date.content, locale);
  return [
    fields.application?.label,
    version?.type === 'value' && typeof version.content === 'string' && version.content,
    time && time.state === 'supported' && readingDateText(time, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

type Target = { id: string; type: ReleaseRatingType; title: string; facts: string; realm?: string | undefined };
type Control = NonNullable<ContextType<typeof RatingControlContext>>;
type Visit = {
  control: Control;
  reader: string;
  credential: string;
  target: Target;
  locked: boolean;
  lock: (value: boolean) => void;
};

function meaningExcerpt(meaning: string) {
  const text = meaning.trim().replace(/\s+/gu, ' ');
  const characters = Array.from(text);
  return characters.length <= 80 ? text : characters.slice(0, 52).join('') + '…' + characters.slice(-24).join('');
}

function choices(rows: readonly { id: string; label: string; meaning?: string | undefined }[], empty: string) {
  const duplicates = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.label],
  );
  const options = rows.map(({ id, label, meaning }) => ({
    id,
    label: duplicates.has(id) && meaning && meaning !== label ? label + ' · ' + meaningExcerpt(meaning) : label,
  }));
  const peers = identityPeers(
    options,
    (row) => row.id,
    (row) => [row.label],
  );
  return [
    { value: '', label: empty },
    ...options.map(({ id, label }) => ({
      value: id,
      label: peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label,
    })),
  ];
}

/** Select a disclosed edition or software release by its original Subject, never a list index or title. */
export function ReleaseRatings({ target }: { target: Target }) {
  const control = useContext(RatingControlContext);
  const session = useSession();
  const admission = useOperationAdmission('rating.vote_get');
  if (!control || control.subjectId !== target.id) return null;
  const options = { locale: control.locale as never };
  const label =
    target.type === 'bf:Instance' ? m.release_rating_edition({}, options) : m.release_rating_software({}, options);
  if (session.state === 'signed-out' && control.session === 'signed-out')
    return (
      <a
        href={websiteSignInHref(control.returnTo)}
        className="ui-touch-target inline-flex items-center font-medium underline underline-offset-4"
      >
        {label}
      </a>
    );
  const binding = control.binding;
  if (
    session.state !== 'signed-in' ||
    !session.csrfToken ||
    control.session !== 'signed-in' ||
    admission !== 'available' ||
    !binding?.isCurrent() ||
    binding.subjectId !== target.id ||
    binding.reader !== session.subject ||
    binding.locale !== control.locale
  )
    return null;
  return (
    <ReleaseQuestionPicker
      key={JSON.stringify([binding.key, target.id, target.type, target.realm])}
      target={target}
      control={control}
      reader={binding.reader}
      credential={session.csrfToken}
      label={label}
    />
  );
}

function ReleaseQuestionPicker(props: Omit<Visit, 'lock' | 'locked'> & { label: string }) {
  const { control, target, label } = props;
  const [visited, setVisited] = useState(false);
  const [locked, lock] = useState(false);
  const [realm, setRealm] = useState('');
  const options = { locale: control.locale as never };
  const scopes = useReviewPage(
    visited && !target.realm,
    useCallback(
      (cursor, signal) =>
        readReviewRatingChoices({ data: { source: 'realms', ...(cursor ? { cursor } : {}) }, signal }),
      [],
    ),
  );
  const rows = scopes.pending || scopes.failed ? [] : (scopes.page?.rows ?? []);
  const selected = target.realm ?? (rows.some((row) => row.id === realm) ? realm : '');
  return (
    <details
      className="min-w-0 space-y-3 wrap-anywhere"
      data-slot="release-rating"
      data-subject={target.id}
      onToggle={(event) => {
        if (event.currentTarget.open) setVisited(true);
      }}
    >
      <NativeDisclosureSummary className="ui-touch-target w-fit cursor-pointer content-center font-semibold">
        {label}
      </NativeDisclosureSummary>
      {visited && (
        <div className="max-w-xl space-y-3 pb-2">
          <div className="space-y-1">
            <p className="font-medium">{target.title}</p>
            <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {target.facts && <span>{target.facts}</span>}
              <ResourceIdentifier
                value={target.id}
                label={m.draft_preview_subject_id({}, options)}
                locale={control.locale}
              />
            </div>
          </div>
          {!target.realm && (
            <>
              {rows.length > 0 && (
                <ChoiceField
                  wrap
                  label={m.review_rating_source({}, options)}
                  value={selected}
                  items={choices(rows, m.checkin_realm_choose({}, options))}
                  disabled={locked}
                  onValueChange={setRealm}
                />
              )}
              {!scopes.pending && !scopes.failed && !rows.length && (
                <p role="status" className="text-sm">
                  {m.release_rating_no_realms({}, options)}
                </p>
              )}
              {!locked && <ReviewPageControls {...scopes} label={m.review_rating_source({}, options)} />}
            </>
          )}
          {selected && <QuestionPicker key={selected} {...props} realm={selected} locked={locked} lock={lock} />}
        </div>
      )}
    </details>
  );
}

function QuestionPicker(props: Visit & { realm: string }) {
  const { reader, credential, realm, locked, control } = props;
  const [selected, setSelected] = useState('');
  const options = { locale: control.locale as never };
  const directory = useReviewPage(
    true,
    useCallback(
      async (cursor, signal) => {
        const page = await readReleaseQuestions({
          data: { realmId: realm, cursor, expectedReader: reader, expectedCredential: credential },
          headers: { 'X-CSRF-Token': credential },
          signal,
        });
        return { rows: page.rows.map((question) => ({ ...question, realmName: page.name })), next: page.next };
      },
      [realm, reader, credential],
    ),
  );
  const rows = directory.pending || directory.failed ? [] : (directory.page?.rows ?? []);
  const choice = rows.find((row) => row.id === selected);
  const label = m.home_question_label({}, options);
  return (
    <>
      {rows.length > 0 && (
        <>
          {props.target.realm && <p className="text-sm">{rows[0]!.realmName}</p>}
          <ChoiceField
            wrap
            label={label}
            value={choice ? choice.id : ''}
            onValueChange={setSelected}
            disabled={locked}
            items={choices(rows, m.release_rating_choose({}, options))}
          />
        </>
      )}
      {!directory.pending && !directory.failed && !rows.length && (
        <p role="status" className="text-sm">
          {m.release_rating_no_questions({}, options)}
        </p>
      )}
      {!locked && <ReviewPageControls {...directory} label={label} />}
      {choice && <SelectedQuestion key={choice.id} {...props} question={choice} />}
    </>
  );
}

function SelectedQuestion({
  control,
  target,
  reader,
  question,
  realm,
  lock,
}: Visit & { realm: string; question: RatingQuestion }) {
  const { locale } = control;
  const options = { locale: locale as never };
  const population = useQuery({
    queryKey: [
      'release-rating-source',
      control.binding!.key,
      target.id,
      realm,
      question.id,
      question.lifecycle?.revision,
    ],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await readSubjectRatingPopulations({
        data: { id: target.id, question: question.id, locale, expectedReader: reader, selected: [realm] },
        signal,
      });
      const item =
        result.result.kind === 'ready' ? result.result.value.items.find((row) => row.id === realm) : undefined;
      if (
        result.reader !== reader ||
        result.subject !== target.id ||
        result.question !== question.id ||
        item?.figure.kind !== 'ready' ||
        item.figure.value.population !== realm ||
        (item.figure.value.mean !== undefined &&
          (item.figure.value.mean < question.scale.min || item.figure.value.mean > question.scale.max)) ||
        !control.binding?.isCurrent()
      )
        throw new Error('Release rating population unavailable');
      return { id: realm, name: item.name, figure: item.figure.value, question, answerTarget: target.id };
    },
  });
  if (population.isPending) return <p role="status">{m.candidate_loading({}, options)}</p>;
  if (!population.isSuccess)
    return (
      <button type="button" className="ui-touch-target underline" onClick={() => void population.refetch()}>
        {m.subject_ratings_figure_unavailable({}, options)} {m.subject_section_retry({}, options)}
      </button>
    );
  const source = population.data;
  return (
    <div className="space-y-2 border-t pt-3">
      {question.meaning && question.meaning !== question.label && <p className="text-sm">{question.meaning}</p>}
      <RealmQuestionFigure source={source} population={source.name} locale={locale} />
      <WorkQuestionAnswer
        control={control}
        source={source}
        title={[target.title, target.facts].filter(Boolean).join(' · ')}
        population={source.name}
        release={{ type: target.type, onLock: lock, refresh: () => void population.refetch() }}
      />
    </div>
  );
}
