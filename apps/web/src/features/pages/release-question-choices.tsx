import { ChoiceField } from '@rezics/ui/choice-field';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useCallback, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { RatingQuestion } from '../../ratings/question-contract';
import { meaningExcerpt } from '../../ratings/question-presentation';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { RatingSourceField, useRatingSources } from './rating-source-field';
import { readReleaseQuestions } from './release-question-options';
import { WorkQuestionSearch } from './work-question-search';

export type ReleaseChoice = RatingQuestion & { name: string; cursor: string | null };
export type ReadReleasePage = (
  cursor: string | null,
  signal: AbortSignal,
) => Promise<{ rows: ReleaseChoice[]; next: string | null }>;
type Props = {
  viewer: string;
  credential: string;
  realm?: string | undefined;
  locale: string;
  locked?: boolean;
  children: (question: ReleaseChoice, realm: string, read: ReadReleasePage) => ReactNode;
};

type Selected = Props & { realm: string; fixed: boolean };

/** A fixed Realm comes from the current page. Otherwise choose one of this reader's joined Realms. */
export function ReleaseQuestionChoices(props: Props) {
  const { viewer, locale, locked } = props;
  const source = useRatingSources(viewer, !props.realm);
  const realm = props.realm ?? source.realm;
  return (
    <>
      {!props.realm && (
        <RatingSourceField source={source} credential={props.credential} disabled={locked} locale={locale} />
      )}
      {realm && <Questions key={realm} {...props} fixed={!!props.realm} realm={realm} />}
    </>
  );
}

/** Each applied prefix owns its cursor, selection and any later verification of that selection. */
function Questions(props: Selected) {
  const [prefix, setPrefix] = useState('');
  return (
    <>
      <fieldset disabled={props.locked} className={props.fixed ? 'col-span-full min-w-0' : 'min-w-0 self-end'}>
        <WorkQuestionSearch value={prefix} submit={setPrefix} />
      </fieldset>
      <QuestionPage key={prefix} {...props} prefix={prefix} />
    </>
  );
}

function QuestionPage({
  viewer,
  credential,
  realm,
  locale,
  prefix,
  fixed,
  locked,
  children,
}: Selected & { prefix: string }) {
  const [selected, select] = useState('');
  const options = { locale: locale as never };
  const read = useCallback<ReadReleasePage>(
    async (cursor, signal) => {
      const page = await readReleaseQuestions({
        data: { expectedReader: viewer, expectedCredential: credential, realmId: realm, prefix, cursor },
        headers: { 'X-CSRF-Token': credential },
        signal,
      });
      return { rows: page.rows.map((question) => ({ ...question, cursor, name: page.name })), next: page.next };
    },
    [viewer, credential, realm, prefix],
  );
  const directory = useReviewPage(true, read);
  const rows = directory.failed || directory.pending ? [] : (directory.page?.rows ?? []);
  const choice = rows.find(({ id }) => id === selected);
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.label],
  );
  const paged = !!directory.next || !!directory.first;
  const label = m.home_question_label({}, options);
  return (
    <>
      <div className="col-span-full min-w-0 space-y-2">
        {fixed && !choice && rows[0] && (
          <p className="text-sm">{m.work_rating_members({ name: rows[0].name }, options)}</p>
        )}
        {rows.length ? (
          <ChoiceField
            wrap
            disabled={locked}
            label={label}
            value={choice?.id ?? ''}
            onValueChange={select}
            className="[&_.option-meaning]:hidden"
            items={[
              { value: '', label: m.release_rating_choose({}, options) },
              ...rows.map(({ id, label, meaning }) => ({
                value: id,
                label: (
                  <span>
                    <bdi>{label}</bdi>
                    {(paged || peers.has(id)) && (
                      <span className="whitespace-nowrap">
                        {' '}
                        · <bdi>{shortenIdentifier(id, peers.get(id))}</bdi>
                      </span>
                    )}
                    <span className="option-meaning block text-sm text-muted-foreground" dir="auto">
                      {meaningExcerpt(meaning!)}
                    </span>
                  </span>
                ),
              })),
            ]}
          />
        ) : (
          !directory.pending &&
          !directory.failed && (
            <p role="status" className="text-sm">
              {directory.next
                ? m.work_rating_directory_next({}, options)
                : prefix
                  ? m.rating_personal_no_match({}, options)
                  : m.release_rating_no_questions({}, options)}
            </p>
          )
        )}
        {!locked && <ReviewPageControls {...directory} label={label} />}
      </div>
      {choice && children(choice, realm, read)}
    </>
  );
}
