import type { SubjectRead } from '@rezics/client';
import { useQuery } from '@tanstack/react-query';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useState, type ContextType } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import type { RatingQuestion } from '../../ratings/question-contract';
import type { ReleaseRatingType } from '../../ratings/work-sources-config';
import { ResourceIdentifier } from '../../resource-identifier';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { ReleaseQuestionChoices } from './release-question-choices';
import { readSubjectRatingPopulations } from './subject-rating-populations-actions';
import { RatingControlContext } from './rating-control-context';
import { WorkQuestionAnswer } from './work-question-answer';
import { RealmQuestionFigure } from './work-ratings';
import { languageName } from '../../subject/language';
import { readingDateText, timePresentation } from '../../subject/time-presentation';
import { editionCitation, type EditionCitationInput } from '../catalogue/literary-reader/edition-citation';
import { selectedStatements } from '../catalogue/release-fidelity/model';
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

function versionFacts(
  version: Pick<NonNullable<SoftwareFacts['version']>, 'value'> | undefined,
  date: Pick<NonNullable<SoftwareFacts['date']>, 'value'> | undefined,
  locale: string,
  application?: string,
) {
  const value = version?.value;
  const issued = date?.value;
  const time = issued?.type === 'value' && timePresentation(issued.content, locale);
  return [
    application,
    value?.type === 'value' && typeof value.content === 'string' && value.content,
    time && time.state === 'supported' && readingDateText(time, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function softwareRatingFacts(fields: SoftwareFacts, locale: string) {
  return versionFacts(fields.version, fields.date, locale, fields.application?.label);
}

/** Use only a single unqualified value on this exact release. Never borrow a parent date or version. */
export function gameRatingFacts(subject: SubjectRead['subject'], locale: string) {
  const current = (property: string, datatype: string) => {
    const rows = selectedStatements(subject.statements[property]);
    const row = rows.length === 1 && rows[0];
    if (!row || row.property.id !== property || row.property.data_type !== datatype || row.qualifiers.length) return;
    return row;
  };
  return versionFacts(
    subject.type === 'wd:Q20631656' ? current('schema:softwareVersion', 'string') : undefined,
    current('schema:datePublished', 'time'),
    locale,
  );
}

type Target = { id: string; type: ReleaseRatingType; title: string; facts: string; realm?: string | undefined };
type Control = NonNullable<ContextType<typeof RatingControlContext>>;
type Visit = {
  control: Control;
  reader: string;
  credential: string;
  target: Target;
  lock: (value: boolean) => void;
};

/** Select a disclosed edition or release by its original Subject, never a list index or title. */
export function ReleaseRatings({ target }: { target: Target }) {
  const control = useContext(RatingControlContext);
  const session = useSession();
  const admission = useOperationAdmission('rating.vote_get');
  if (!control || control.subjectId !== target.id) return null;
  const options = { locale: control.locale as never };
  const label =
    target.type === 'bf:Instance' || target.type === 'rezics:GameEdition'
      ? m.release_rating_edition({}, options)
      : m.release_rating_software({}, options);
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

function ReleaseQuestionPicker(props: Omit<Visit, 'lock'> & { label: string }) {
  const { control, target, label } = props;
  const [visited, setVisited] = useState(false);
  const [locked, lock] = useState(false);
  const options = { locale: control.locale as never };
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
          <ReleaseQuestionChoices
            viewer={props.reader}
            credential={props.credential}
            locale={control.locale}
            realm={target.realm}
            locked={locked}
          >
            {(question, realm) => (
              <SelectedQuestion key={question.id} {...props} realm={realm} question={question} lock={lock} />
            )}
          </ReleaseQuestionChoices>
        </div>
      )}
    </details>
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
