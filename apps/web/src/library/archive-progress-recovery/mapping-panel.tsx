import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useState } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { IndependentMeasuresReadout } from '../independent-measures/editor';
import { measureValueKind } from '../independent-measures/contract';
import { EpisodeChecklistEditor } from '../episode-checklist/editor';
import { preparingVisit } from '../episode-checklist/controller';
import type { ProgressChoices } from '../activity/progress/progress-profile';

import { ProgressRecoveryJourney, type Snapshot } from './controller';
import type { ReviewInput } from './native';
import { EvidenceDetails, progressModeLabel } from './review';
import { Button } from '@rezics/ui/shadcn/button';
import { SubjectDestination } from '../subject-destination';

type Journey = ProgressRecoveryJourney<ProgressChoices>;
type View = Snapshot<ProgressChoices>;
const action = 'ui-control';
export function MappingPanel({ journey, snap }: { journey: Journey; snap: View }) {
  const profilePairSelectId = useId();
  const additionalMeasureSelectId = useId();
  const source = snap.selected!;
  const [subjectDraft, setSubject] = useState<string | null>(null);
  const subject = subjectDraft ?? snap.mappedSubject ?? '';
  const [pair, setPair] = useState('');
  const [additional, setAdditional] = useState<Record<string, string>>({});
  const [ids, setIds] = useState<string[]>([]);
  const locked = snap.busy || snap.pending;
  const mapped = subject !== '' && subject === snap.mappedSubject;
  const [attempted, setAttempted] = useState('');
  function loadProfile() {
    if (!subject || locked || mapped || snap.cancelled) return;
    setAttempted(subject);
    void journey.mapSubject(subject);
  }
  // SubjectDestination emits only an exact pasted address, ID or chosen search result.
  useVisibleRead(
    subject,
    subject && !locked && !mapped && !snap.cancelled && attempted !== subject ? 200 : null,
    loadProfile,
  );
  const pairs = mapped
    ? (snap.choices?.flatMap((choice) => choice.units.map((unit) => ({ mode: choice.mode, ...unit }))) ?? [])
    : [];
  const choice = pairs.find((item) => `${item.mode}:${item.id}` === pair);
  const body: ReviewInput | null =
    choice && snap.mappedSubject
      ? {
          sessionId: source.session_id,
          subjectId: snap.mappedSubject,
          mode: choice.mode,
          unit: choice.id,
          additionalMeasures:
            choice.mode === 'scalar_amount'
              ? Object.entries(additional)
                  .filter(([, unit]) => unit)
                  .map(([sourceUnit, unit]) => ({ sourceUnit, unit }))
              : [],
          unitIds: choice.mode === 'completed_units' ? ids : [],
        }
      : null;
  const episodeUnits = (snap.units?.units ?? []).filter(({ evidence }) => evidence.unit_kind === 'episode');
  const visit = preparingVisit(null);
  visit.kind = 'ready';
  visit.membership = 'admitted';
  visit.rows = episodeUnits.map(({ ordinal, evidence }) => {
    const admission = snap.unitSupport.find((unit) => unit.unitId === evidence.unit_id)?.admission;
    return {
      episodeSubjectId: evidence.unit_id,
      completed: false,
      membership: admission ?? 'unavailable',
      ordinal: null,
      label: m.library_archive_present_item({ number: ordinal + 1 }),
      source: 'inspect',
    };
  });
  visit.selection = { add: ids, remove: [] };
  const changed = () => journey.invalidateReview();
  const measures = [
    ...(source.mode === 'scalar_amount' ? [{ unit: source.unit, amount: source.amount, total: source.total }] : []),
    ...(source.additional_measures ?? []),
  ];
  const profilePairOptions = [
    { value: null, label: m.library_archive_progress_choose() },
    ...pairs.map((item) => ({
      value: `${item.mode}:${item.id}`,
      label: `${progressModeLabel(item.mode)} · ${item.label || m.library_progress_unit_unspecified()}`,
    })),
  ];
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{m.library_archive_progress_mapping()}</h2>
      <EvidenceDetails title={m.library_archive_progress_source()} value={source} />
      {measures.length ? (
        <IndependentMeasuresReadout
          revision={source.revision}
          measures={measures.map((item, index) => ({
            ...item,
            primary: index === 0 && source.mode === 'scalar_amount',
            label: item.unit || m.library_progress_unit_unspecified(),
            kind: measureValueKind(item.amount),
            meaning: 'unknown',
            recording: 'historical',
          }))}
        />
      ) : null}
      <div className="space-y-3">
        <SubjectDestination
          required
          disabled={locked}
          value={subject}
          label={m.library_copy_edition()}
          onChange={(next) => {
            setAttempted('');
            setSubject(next);
            setPair('');
            setAdditional({});
            setIds([]);
            journey.invalidateMapping();
          }}
        />
        {subject && !mapped && attempted === subject && !locked ? (
          <Button type="button" variant="outline" className={action} onClick={loadProfile}>
            {m.library_archive_progress_profile()}
          </Button>
        ) : null}
      </div>
      {mapped ? (
        <>
          {!pairs.length ? (
            <p>{m.library_archive_progress_unsupported()}</p>
          ) : (
            <Field className="block space-y-2">
              <FieldLabel id={`${profilePairSelectId}-label`} htmlFor={profilePairSelectId}>
                {m.library_archive_progress_pair()}
              </FieldLabel>
              <Select<string, false>
                items={profilePairOptions}
                disabled={locked}
                value={pair || null}
                onValueChange={(value) => {
                  setPair(value ?? '');
                  setAdditional({});
                  setIds([]);
                  changed();
                }}
              >
                <SelectTrigger
                  id={profilePairSelectId}
                  aria-labelledby={`${profilePairSelectId}-label`}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {profilePairOptions.map(({ value, label, ...itemProps }) => (
                      <SelectItem key={value ?? ''} value={value} {...itemProps}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </>
      ) : null}
      {choice?.mode === 'scalar_amount'
        ? (source.additional_measures ?? []).map((measure, index) => {
            const additionalMeasureOptions = [
              { value: null, label: m.library_archive_progress_omit() },
              ...pairs
                .filter(
                  (item) =>
                    item.mode === 'scalar_amount' &&
                    item.id !== choice.id &&
                    !Object.entries(additional).some(
                      ([sourceUnit, unit]) => sourceUnit !== measure.unit && unit === item.id,
                    ),
                )
                .map((item) => ({ value: item.id, label: item.label || m.library_progress_unit_unspecified() })),
            ];
            return (
              <Field key={measure.unit} className="block space-y-2">
                <FieldLabel
                  id={`${additionalMeasureSelectId}-${measure.unit}-label`}
                  htmlFor={`${additionalMeasureSelectId}-${measure.unit}`}
                >
                  {m.library_archive_present_item({ number: index + 1 })} · {measure.unit} ·{' '}
                  {measure.amount ?? m.library_progress_measure_absent()} /{' '}
                  {measure.total ?? m.library_progress_measure_absent()}
                </FieldLabel>
                <Select<string, false>
                  items={additionalMeasureOptions}
                  disabled={locked}
                  value={additional[measure.unit] || null}
                  onValueChange={(value) => {
                    setAdditional({ ...additional, [measure.unit]: value ?? '' });
                    changed();
                  }}
                >
                  <SelectTrigger
                    id={`${additionalMeasureSelectId}-${measure.unit}`}
                    aria-labelledby={`${additionalMeasureSelectId}-${measure.unit}-label`}
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {additionalMeasureOptions.map(({ value, label, ...itemProps }) => (
                        <SelectItem key={value ?? ''} value={value} {...itemProps}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            );
          })
        : null}
      <section className="space-y-3">
        <h3 className="font-semibold">{m.library_archive_progress_units()}</h3>
        <p>
          {m.library_archive_progress_local_count()}: {source.completed_unit_count}
        </p>
        {choice?.mode !== 'completed_units' || source.episode_completed_count === undefined ? (
          <p>
            {m.library_archive_progress_episode_count()}:{' '}
            {source.episode_completed_count ?? m.library_archive_progress_count_unknown()}
          </p>
        ) : null}
        {snap.units ? <EvidenceDetails value={snap.units} /> : null}
        {choice?.mode === 'completed_units' && body ? (
          <>
            {source.episode_completed_count === undefined ? (
              <p>{m.library_progress_units_meaning()}</p>
            ) : (
              <p>{m.library_archive_progress_unit_help({ count: source.episode_completed_count })}</p>
            )}
            <Button
              variant="outline"
              className={action}
              disabled={locked || !episodeUnits.length}
              onClick={() =>
                void journey.review({ ...body, unitIds: episodeUnits.map(({ evidence }) => evidence.unit_id) }, true)
              }
            >
              {m.library_archive_progress_membership()}
            </Button>
            <EpisodeChecklistEditor
              visit={visit}
              busy={locked}
              onToggle={(id) => {
                if (ids.includes(id)) setIds(ids.filter((value) => value !== id));
                else if (ids.length < 20) setIds([...ids, id]);
                changed();
              }}
              onClear={() => {
                setIds([]);
                changed();
              }}
              onReview={() => body && void journey.review(body)}
            />
            <p>{m.library_archive_progress_selected({ count: ids.length })}</p>
          </>
        ) : null}
        <Pager
          next={snap.units?.next}
          disabled={locked}
          section={m.library_archive_progress_units()}
          pages={snap.pages?.units}
          read={(after, pages) => void journey.page('units', after, pages)}
        />
      </section>
      <Button
        variant="outline"
        className={action}
        disabled={locked || !body}
        onClick={() => body && void journey.review(body)}
      >
        {m.library_archive_progress_review()}
      </Button>
    </section>
  );
}

export function Pager({
  section,
  pages = firstCursorPage(),
  next,
  disabled,
  read,
}: {
  section: string;
  pages?: CursorPage[] | undefined;
  next: number | null | undefined;
  disabled: boolean;
  read: (after: number, pages: CursorPage[]) => void;
}) {
  return (
    <VisitedPageNavigation
      section={section}
      busy={disabled}
      {...cursorPageNavigation(pages, next == null ? null : String(next), (target) => {
        const cursor = target.at(-1)?.cursor;
        read(cursor === undefined ? -1 : Number(cursor), target);
      })}
    />
  );
}
