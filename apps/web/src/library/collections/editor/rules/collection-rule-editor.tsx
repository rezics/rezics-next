import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { VisitedPageNavigation } from '../../../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../../../search/visited-pages';
import { ResourceDetails } from '../../../../resource-details';
import { CopyPlatformPicker } from '../../../copy-edition-picker';
import { CheckCircle2Icon, LockKeyholeIcon } from 'lucide-react';
import { PersonalToolReturn, personalToolLink } from '../../../personal-tool-return';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { collectionTextIssue } from '../collection-text-input';
import { CollectionTextInputHelp, collectionTextInputAttributes } from '../collection-text-input-field';
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { FilterDocument, OwnerLeaf } from '@rezics/filter';
import type { GeoSearchCriteria } from '@rezics/geo-contract';
import { parseFilter } from '@rezics/filter';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Field, FieldLabel, FieldGroup, FieldDescription } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import type { SavedQueryConditionInput, SavedQueryOwnerExtension } from './saved-query-editor/presentation';
import { pickText } from '@rezics/composition';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { PageHeading } from '../../../../shell/page-heading';
import { LibraryPageStatus } from '../../../page-status';
import type { RuleChoicePage, RuleChoices, RuleMeaning, RulePage } from './collection-rule-read';
import type { RuleWrite, RuleWriteResult } from './collection-rule-actions';
import type { SavedQuerySource } from './saved-query-editor/selection';
import { CollectionRuleControls, CollectionRuleReturn } from './collection-rule-controls';
import { CollectionRulePreview, type ReadRulePreview } from './collection-rule-preview';
import { CollectionRuleWorkspace } from './collection-rule-workspace';
import { collectionRuleLabelPrefix } from './collection-rule-label-input';
import { ruleDraftSnapshot, useCollectionRuleDraftNavigation } from './collection-rule-draft-navigation';
import { DynamicRuleReview, ruleReviewReleaseFromChoices } from './dynamic-rule-review';

type AvailablePage = Extract<RulePage, { state: 'new' | 'ready' }>;
type CurrentRule = Extract<RulePage, { state: 'ready' }>;
function savedRuleMeaning(base: AvailablePage, choices: RuleChoices): RuleMeaning | undefined {
  if (base.state !== 'ready') return undefined;
  const matchingRelease = choices.release.state === 'ready' && choices.release.digest === base.rule.releaseDigest;
  return (
    base.accepted ?? {
      state: matchingRelease ? 'ready' : 'unavailable',
      digest: base.rule.releaseDigest,
      ...(matchingRelease
        ? {
            ...(choices.release.metadata ? { metadata: choices.release.metadata } : {}),
            profiles: choices.release.profiles,
          }
        : { profiles: [] }),
    }
  );
}

const presence: FilterDocument = { owner: { presence: true } };

export { RuleEditLink } from '../../reader/saved-query-results';

function TechnicalDetails({ label, children, id }: { label: string; children: ReactNode; id?: string }) {
  return (
    <ResourceDetails label={`${m.catalogue_technical_details()} · ${label}`} id={id} className="text-sm">
      <div className="flex min-w-0 flex-col gap-2 pt-2">{children}</div>
    </ResourceDetails>
  );
}

function Choice({
  label,
  value,
  choices,
  onChange,
  multiple = false,
  references = [],
  help,
}: {
  label: string;
  value: string | readonly string[];
  choices: { id: string; name: string }[];
  onChange(value: string[]): void;
  multiple?: boolean;
  references?: { label: string; value: string }[];
  help?: string | undefined;
}) {
  const fieldId = useId();
  const selected = typeof value === 'string' ? [value] : value;
  const retained = selected.filter((id) => id && !choices.some((choice) => choice.id === id));
  const unavailableName = (id: string) => m.library_rule_unavailable_choice({ number: retained.indexOf(id) + 1 });
  const hasDetails = selected.some(Boolean) || references.some(({ value }) => value);
  const options = [
    ...(!multiple ? [{ value: null, label: m.condition_choose_value() }] : []),
    ...retained.map((id) => ({ value: id, label: `${unavailableName(id)} · ${m.library_rule_retained()}` })),
    ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
  ];
  const popup = (
    <>
      <SelectTrigger
        id={fieldId}
        aria-labelledby={`${fieldId}-label`}
        aria-describedby={help || retained.length ? `${fieldId}-help` : undefined}
        aria-details={hasDetails ? `${fieldId}-details` : undefined}
        className="w-full min-w-0"
        style={multiple ? { height: 'auto' } : undefined}
      >
        <SelectValue placeholder={m.condition_choose_value()} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value ?? 'empty'} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </>
  );
  return (
    <Field className="min-w-0">
      <FieldLabel id={`${fieldId}-label`} htmlFor={fieldId}>
        {label}
      </FieldLabel>
      {multiple ? (
        <Select<string, true> multiple items={options} value={selected} onValueChange={onChange}>
          {popup}
        </Select>
      ) : (
        <Select<string, false>
          items={options}
          value={selected[0] ?? null}
          onValueChange={(next) => onChange(next === null ? [] : [next])}
        >
          {popup}
        </Select>
      )}
      {(help || retained.length > 0) && (
        <FieldDescription id={`${fieldId}-help`}>
          {help}
          {help && retained.length > 0 ? ' ' : null}
          {retained.length > 0 ? m.library_rule_retained_help() : null}
        </FieldDescription>
      )}
      {multiple && selected.some(Boolean) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm"
          aria-label={`${m.library_subject_clear()} · ${label}`}
          onClick={() => onChange([])}
        >
          {m.library_subject_clear()}
        </Button>
      )}
      {hasDetails && (
        <TechnicalDetails id={`${fieldId}-details`} label={label}>
          <dl className="flex min-w-0 flex-col gap-2">
            {references
              .filter(({ value }) => value)
              .map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="select-text break-all">
                    <code>{value}</code>
                  </dd>
                </div>
              ))}
            {selected.filter(Boolean).map((id) => (
              <div key={id}>
                <dt className="text-muted-foreground">
                  {choices.find((choice) => choice.id === id)?.name ?? unavailableName(id)}
                </dt>
                <dd className="select-text break-all">
                  <code>{id}</code>
                </dd>
              </div>
            ))}
          </dl>
        </TechnicalDetails>
      )}
    </Field>
  );
}

/** Shared owner grammar only; profile/state/kind/status options come from the released registry. */
function OwnerFields({
  value,
  onChange,
  choices,
  locale,
}: {
  value: OwnerLeaf;
  onChange(value: FilterDocument): void;
  choices: RuleChoices;
  locale: string;
}) {
  const owner = value.owner;
  const label = (labels: Record<string, string>) => pickText(labels, locale).text;
  if ('presence' in owner) return null;
  if ('label' in owner)
    return (
      <Choice
        label={m.library_rule_label()}
        value={owner.label.id}
        choices={choices.labels.values}
        onChange={([id]) => onChange({ owner: { label: { id: id ?? '' } } })}
      />
    );
  const operand = 'state' in owner ? owner.state : 'session' in owner ? owner.session : owner.holding;
  const profile = choices.release.profiles.find(({ id }) => id === operand.profileId);
  return (
    <FieldGroup>
      <Choice
        label={m.library_rule_profile()}
        value={operand.profileId}
        choices={choices.release.profiles
          .filter((profile) =>
            'state' in owner ? !!profile.entryStateSet : 'session' in owner ? !!profile.progress : !!profile.copies,
          )
          .map(({ id }, index) => ({ id, name: m.library_rule_profile_option({ number: index + 1 }) }))}
        help={m.library_rule_profile_help()}
        onChange={([profileId]) => {
          const next = choices.release.profiles.find(({ id }) => id === profileId);
          if ('state' in owner)
            onChange({
              owner: { state: { profileId: profileId ?? '', stateSetId: next?.entryStateSet?.id ?? '', in: [] } },
            });
          else if ('session' in owner)
            onChange({ owner: { session: { ...owner.session, profileId: profileId ?? '' } } });
          else onChange({ owner: { holding: { profileId: profileId ?? '' } } });
        }}
      />
      {'state' in owner && (
        <Choice
          label={m.library_rule_state()}
          multiple
          value={owner.state.in}
          references={[{ label: m.library_rule_state_set(), value: owner.state.stateSetId }]}
          help={
            owner.state.stateSetId && profile?.entryStateSet?.id !== owner.state.stateSetId
              ? m.library_rule_state_set_unavailable()
              : undefined
          }
          choices={
            profile?.entryStateSet?.id === owner.state.stateSetId
              ? profile.entryStateSet.states.map(({ id, labels }) => ({ id, name: label(labels) }))
              : []
          }
          onChange={(selected) => onChange({ owner: { state: { ...owner.state, in: selected } } })}
        />
      )}
      {'session' in owner && (
        <Choice
          label={m.library_rule_session()}
          value={owner.session.lifecycle}
          choices={[
            { id: 'active', name: m.library_rule_active() },
            { id: 'completed', name: m.library_rule_completed() },
            { id: 'abandoned', name: m.library_rule_abandoned() },
          ]}
          onChange={([lifecycle]) => {
            if (lifecycle === 'active' || lifecycle === 'completed' || lifecycle === 'abandoned')
              onChange({ owner: { session: { ...owner.session, lifecycle } } });
          }}
        />
      )}
      {'holding' in owner && (
        <>
          <CopyPlatformPicker
            id={owner.holding.platformId}
            onChange={(platformId) => {
              const { platformId: _old, ...rest } = owner.holding;
              onChange({ owner: { holding: { ...rest, ...(platformId ? { platformId } : {}) } } });
            }}
          />
          <Choice
            label={m.library_rule_holding_kind()}
            value={owner.holding.kind ?? ''}
            choices={profile?.copies?.kinds.map(({ id, labels }) => ({ id, name: label(labels) })) ?? []}
            onChange={([kind]) =>
              onChange({
                owner: {
                  holding: {
                    profileId: owner.holding.profileId,
                    ...(owner.holding.platformId ? { platformId: owner.holding.platformId } : {}),
                    ...(kind ? { kind } : {}),
                  },
                },
              })
            }
          />
          <Choice
            label={m.library_rule_holding_status()}
            value={owner.holding.status ?? ''}
            choices={
              profile?.copies?.kinds
                .find(({ id }) => id === owner.holding.kind)
                ?.statuses.map(({ id, labels }) => ({ id, name: label(labels) })) ?? []
            }
            onChange={([status]) => {
              const { status: _old, ...rest } = owner.holding;
              onChange({ owner: { holding: { ...rest, ...(status ? { status } : {}) } } });
            }}
          />
        </>
      )}
    </FieldGroup>
  );
}

function focusRuleSection(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
    return;
  const target = event.currentTarget.ownerDocument.getElementById(event.currentTarget.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

const alwaysCurrent = () => true;

type EditorProps = {
  ConditionInput: SavedQueryConditionInput;
  page: RulePage;
  viewerId: string | null;
  collectionId: string | null;
  admitted: readonly string[] | undefined;
  save(input: RuleWrite, csrfToken: string): Promise<RuleWriteResult>;
  preview?: ReadRulePreview | undefined;
  captureSave?: () => EditorProps['save'] | null;
  reload(): Promise<RulePage>;
  labels?: ((q: string, cursor?: string) => Promise<RuleChoicePage | null>) | undefined;
  csrfToken: string;
  isCurrent?: (() => boolean) | undefined;
  currentCsrf?: (() => string | null) | undefined;
  isOwnerCurrent?: (() => boolean) | undefined;
  canLabelCurrent?: (() => boolean) | undefined;
  requireProvenance?: boolean | undefined;
  navigate?: ((id: string) => void) | undefined;
  resultsHref?: string | undefined;
  seed?: FilterDocument | undefined;
  seedSource?: SavedQuerySource | undefined;
  seedGeo?: GeoSearchCriteria | undefined;
  seedSort?: 'id' | 'distance' | undefined;
  locale?: string | undefined;
};

const pageIdentity = (page: RulePage) =>
  page.state === 'ready' || page.state === 'new' ? JSON.stringify([page.viewerId, page.intent]) : null;

/** Scope changes retire private state synchronously; a cached page needs a fresh private read to return. */
export function CollectionRuleEditor(props: EditorProps) {
  const { page, viewerId, collectionId, admitted } = props;
  const hasCredential = !!(props.currentCsrf ? props.currentCsrf() : props.csrfToken);
  const canRead =
    !!viewerId && !!admitted?.includes(collectionId === null ? 'collection.create' : 'collection_rule.get');
  const canSave =
    hasCredential && !!admitted?.includes(collectionId === null ? 'collection.create' : 'collection_rule.update');
  const canLabel = !!admitted?.includes('library_label.list');
  const scope = JSON.stringify(
    props.isOwnerCurrent
      ? [viewerId, collectionId]
      : [viewerId, collectionId, hasCredential, canRead, canSave, canLabel],
  );
  const latest = useRef({ page, scope });
  if (latest.current.page !== page || latest.current.scope !== scope) latest.current = { page, scope };
  const origin = latest.current;
  const sourceCurrent = () => latest.current === origin && (props.isCurrent?.() ?? true);
  const owned =
    hasCredential &&
    canRead &&
    canSave &&
    (page.state === 'new' || page.state === 'ready') &&
    page.viewerId === viewerId &&
    (page.state === 'ready' ? page.id === collectionId : collectionId === null);
  const identity = pageIdentity(page);
  let [boundary, setBoundary] = useState(() => ({
    scope,
    source: page,
    epoch: 0,
    retired: new Set<string>(),
    seen: new Set(owned && identity ? [identity] : []),
  }));
  if (boundary.scope !== scope || boundary.source !== page) {
    const retired = new Set(boundary.retired);
    const changedScope = boundary.scope !== scope;
    if (changedScope) for (const previous of boundary.seen) retired.add(previous);
    const seen = changedScope ? new Set<string>() : new Set(boundary.seen);
    if (owned && identity && !retired.has(identity)) seen.add(identity);
    boundary = { scope, source: page, epoch: boundary.epoch + (changedScope ? 1 : 0), retired, seen };
    setBoundary(boundary);
  }
  return (
    <RuleLifetime
      key={scope}
      {...props}
      isCurrent={sourceCurrent}
      epoch={boundary.epoch}
      retired={boundary.retired}
      seen={boundary.seen}
      authorized={canRead}
      canLabel={canLabel}
    />
  );
}

// A synchronous lock and a mounted generation belong to this page, never to replacement IO.
function useRuleWork(epoch: number, isCurrent = alwaysCurrent, owns = isCurrent) {
  const work = useRef({ active: true, locked: false });
  const [pending, setPending] = useState(false);
  const previousEpoch = useRef(epoch);
  if (previousEpoch.current !== epoch) {
    work.current.active = false;
    work.current = { active: true, locked: false };
    previousEpoch.current = epoch;
  }
  useLayoutEffect(() => {
    const current = { active: true, locked: false };
    work.current = current;
    setPending(false);
    return () => {
      current.active = false;
    };
  }, [epoch]);
  function start(settles = isCurrent) {
    const current = work.current;
    if (!current.active || !isCurrent() || current.locked) return null;
    current.locked = true;
    setPending(true);
    return {
      current: () => current.active && settles(),
      finish: () => {
        if (!current.active || !owns()) return;
        current.locked = false;
        setPending(false);
      },
    };
  }
  return { pending, start };
}

function RuleLifetime({
  page,
  viewerId,
  collectionId,
  authorized,
  canLabel,
  epoch,
  retired,
  seen,
  ...actions
}: EditorProps & { authorized: boolean; canLabel: boolean; epoch: number; retired: Set<string>; seen: Set<string> }) {
  const [retried, setRetried] = useState<{ source: RulePage; page: RulePage } | null>(null);
  const current = retried?.source === page ? retried.page : page;
  const work = useRuleWork(epoch, actions.isCurrent, actions.isOwnerCurrent);
  function belongs(value: RulePage): value is AvailablePage {
    return (
      (value.state === 'ready' || value.state === 'new') &&
      value.viewerId === viewerId &&
      !retired.has(pageIdentity(value)!) &&
      (value.state === 'ready' ? value.id === collectionId : collectionId === null) &&
      (!actions.requireProvenance || value.address?.collectionId === collectionId)
    );
  }
  function accepts(value: RulePage): value is AvailablePage {
    return authorized && (actions.isCurrent?.() ?? true) && belongs(value);
  }
  function remember(value: AvailablePage) {
    seen.add(pageIdentity(value)!);
    setRetried({ source: page, page: value });
  }
  async function retry() {
    if (!authorized) return;
    const operation = work.start();
    if (!operation) return;
    try {
      if (!operation.current()) return;
      const result = await actions.reload();
      if (!operation.current()) return;
      if (accepts(result)) remember(result);
      setRetried({
        source: page,
        page: accepts(result) ? result : { state: result.state === 'unavailable' ? 'unavailable' : 'denied' },
      });
    } catch {
      if (operation.current()) setRetried({ source: page, page: { state: 'unavailable' } });
    } finally {
      operation.finish();
    }
  }
  const retained = useRef<AvailablePage | null>(null);
  if (belongs(current)) retained.current = current;
  const formPage = belongs(current) ? current : actions.isOwnerCurrent ? retained.current : null;
  return formPage && (actions.isOwnerCurrent || accepts(current)) ? (
    <RuleForm
      page={formPage}
      sourceAvailable={belongs(current)}
      viewerId={viewerId!}
      collectionId={collectionId}
      epoch={epoch}
      canLabel={canLabel}
      accepts={accepts}
      remember={remember}
      {...actions}
    />
  ) : (
    <LibraryPageStatus title={collectionId ? m.library_rule_edit() : m.library_rule_new()}>
      <div role="alert" className="space-y-3">
        <p>{current.state === 'unavailable' ? m.library_rule_unavailable() : m.library_rule_denied()}</p>
        <Button
          className="ui-control"
          type="button"
          disabled={!authorized || work.pending}
          onClick={() => void retry()}
        >
          {m.library_follow_retry()}
        </Button>
      </div>
    </LibraryPageStatus>
  );
}

function RuleForm({
  page,
  sourceAvailable,
  ConditionInput,
  save,
  captureSave,
  preview,
  reload,
  labels,
  csrfToken,
  navigate,
  resultsHref,
  viewerId,
  locale = getLocale(),
  epoch,
  canLabel,
  isCurrent: ownerCurrent = alwaysCurrent,
  currentCsrf,
  isOwnerCurrent,
  canLabelCurrent,
  requireProvenance,
  seed,
  seedSource,
  seedGeo,
  seedSort,
  accepts,
  remember,
}: Omit<EditorProps, 'page' | 'admitted'> & {
  page: AvailablePage;
  sourceAvailable: boolean;
  epoch: number;
  canLabel: boolean;
  accepts(value: RulePage): value is AvailablePage;
  remember(value: AvailablePage): void;
}) {
  const metadataId = useId();
  const sourceActive = useRef(true);
  const available = useRef(sourceAvailable);
  available.current = sourceAvailable;
  const isCurrent = () => sourceActive.current && available.current && ownerCurrent();
  function refuseSource() {
    sourceActive.current = false;
    setFeedback(m.library_rule_denied());
  }
  const [base, setBase] = useState(page);
  const [title, setTitle] = useState(page.state === 'ready' ? page.title : '');
  const [description, setDescription] = useState('');
  const [textSubmitted, setTextSubmitted] = useState(false);
  const [filter, setFilter] = useState<FilterDocument | undefined>(
    page.state === 'ready' ? page.rule.filter : (seed ?? (seedGeo ? undefined : { and: [presence] })),
  );
  const [undone, setUndone] = useState<{ draft: FilterDocument | undefined } | null>(null);
  const [geo] = useState(page.state === 'ready' ? page.rule.geo : seedGeo);
  const [sort] = useState(page.state === 'ready' ? page.rule.sort : (seedSort ?? 'id'));
  const [source] = useState<SavedQuerySource>(() =>
    page.state === 'ready' ? (page.rule.source ?? { kind: 'owner' }) : (seedSource ?? { kind: 'owner' }),
  );
  const [choices, setChoices] = useState(page.choices);
  const [labelPages, setLabelPages] = useState(() => firstCursorPage());
  const [query, setQuery] = useState('');
  const prefix = collectionRuleLabelPrefix(query);
  const prefixError = prefix.ok
    ? null
    : prefix.issue === 'transport'
      ? m.library_rule_label_input_transport()
      : m.library_rule_label_input_correction();
  const { pending, start } = useRuleWork(epoch, ownerCurrent, isOwnerCurrent);
  const [feedback, setFeedback] = useState('');
  const [conflict, setConflict] = useState(false);
  const [intent, setIntent] = useState<RuleWrite | null>(null);
  const [submittedReview, setSubmittedReview] = useState<{ choices: RuleChoices; accepted?: RuleMeaning } | null>(null);
  const captured = useRef<RuleWrite | null>(null);
  const request = useRef<{ csrf: string; send: typeof save } | null>(null);
  const attempted = useRef(false);
  const choiceAddress = useRef({ raw: '', q: '', cursor: undefined as string | undefined, generation: 0 });
  const choiceContext = useRef({ q: '', next: page.choices.labels.next, generation: 0 });
  const labelContext = choiceContext.current;
  const [savedId, setSavedId] = useState<string | null>(null);
  const commands = useRef<HTMLElement>(null);
  const followCommand = useRef(false);
  useLayoutEffect(() => {
    if (pending || !followCommand.current) return;
    followCommand.current = false;
    const region = commands.current;
    if (!region || (!feedback && !savedId && !intent)) return;
    // A status changes the sticky controls back into a normal section below the review.
    // Leave a reader who moved elsewhere during the request at their chosen control.
    const doc = region.ownerDocument;
    if (doc.activeElement !== doc.body && !region.contains(doc.activeElement)) return;
    region.focus({ preventScroll: true });
    region.scrollIntoView?.({ block: 'center' });
  }, [pending, feedback, savedId, intent]);
  const [currentRuleRead, setCurrentRuleRead] = useState<CurrentRule | null>(null);
  const [reading, setReading] = useState(false);
  const [observation, setObservation] = useState<{ current: () => boolean } | null>(null);
  useVisibleRead(observation, observation && !pending ? 0 : null, () => {
    setObservation(null);
    if (observation?.current() && isCurrent()) void refresh(true);
  });
  const [reviewCurrentRule, setReviewCurrentRule] = useState(false);
  const currentReviewOpener = useRef<HTMLButtonElement>(null);
  const currentReviewPanel = useRef<HTMLDivElement>(null);
  const confirmed = useRef(false);
  const snapshot = ruleDraftSnapshot({ filter, title, description, source });
  const baseline = useRef(snapshot);
  const editingChoices = intent && submittedReview ? submittedReview.choices : choices;
  const navigation = useCollectionRuleDraftNavigation({
    dirty: !savedId && (snapshot !== baseline.current || !!intent),
    isCurrent: () => isCurrent() && !confirmed.current,
    focus: () => (document.activeElement instanceof HTMLElement ? document.activeElement : null),
  });
  const extension: SavedQueryOwnerExtension = {
    choices: [
      { label: m.library_rule_presence(), value: presence },
      { label: m.library_rule_state(), value: { owner: { state: { profileId: '', stateSetId: '', in: [] } } } },
      { label: m.library_rule_label(), value: { owner: { label: { id: '' } } } },
      { label: m.library_rule_session(), value: { owner: { session: { profileId: '', lifecycle: 'active' } } } },
      { label: m.library_rule_holding(), value: { owner: { holding: { profileId: '' } } } },
    ],
    label: (value) => {
      if (!('owner' in value)) return;
      if ('presence' in value.owner) return m.library_rule_presence();
      if ('state' in value.owner) return m.library_rule_state();
      if ('session' in value.owner) return m.library_rule_session();
      if ('holding' in value.owner) return m.library_rule_holding();
      return m.library_rule_label();
    },
    render: (value, onChange, context): ReactNode =>
      'owner' in value ? (
        <OwnerFields
          value={value}
          locale={context?.locale ?? locale}
          onChange={(next) => {
            if (isCurrent() && !captured.current) onChange(next);
          }}
          choices={
            canLabel && (canLabelCurrent?.() ?? true)
              ? editingChoices
              : { ...editingChoices, labels: { state: 'unavailable', values: [], next: null } }
          }
        />
      ) : null,
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    const csrf = currentCsrf ? currentCsrf() : csrfToken;
    if (!isCurrent() || !csrf || conflict || (!filter && !geo) || savedId) return;
    if (!captured.current && base.state === 'new') {
      setTextSubmitted(true);
      const invalid = collectionTextIssue('title', title)
        ? 'title'
        : collectionTextIssue('description', description)
          ? 'description'
          : null;
      if (invalid) {
        document.getElementById(`${metadataId}-${invalid}`)?.focus();
        return;
      }
    }
    const operation = start(isOwnerCurrent ?? isCurrent);
    if (!operation) return;
    setObservation(null);
    setReading(false);
    const observeExisting = () => {
      if (base.state === 'ready' && operation.current() && isCurrent())
        setObservation({ current: () => operation.current() && isCurrent() });
    };
    followCommand.current = true;
    let parsed: FilterDocument | undefined;
    try {
      parsed = filter ? parseFilter(filter) : undefined;
    } catch {
      setFeedback(m.condition_invalid());
      operation.finish();
      return;
    }
    const draft = {
      ...(parsed ? { filter: parsed } : {}),
      ...(geo ? { geo } : {}),
      sort,
      ...(source.kind === 'catalogue' ? { source } : {}),
      ...(base.state === 'ready' ? { id: base.id, revision: base.rule.revision } : { title, description }),
    };
    const input = captured.current ?? {
      ...draft,
      idempotencyKey: attempted.current ? crypto.randomUUID() : base.intent,
    };
    const send = request.current?.send ?? (captureSave ? captureSave() : save);
    if (!send) {
      operation.finish();
      return;
    }
    attempted.current = true;
    if (!captured.current) {
      setSubmittedReview({ choices: visibleChoices, ...(reviewMeaning ? { accepted: reviewMeaning } : {}) });
    }
    captured.current = input;
    request.current ??= { csrf, send };
    const original = request.current;
    setIntent(input);
    setCurrentRuleRead(null);
    setReviewCurrentRule(false);
    setFeedback('');
    try {
      if (!isCurrent() || !operation.current()) return;
      const result = await original.send(input, original.csrf);
      if (!operation.current()) return;
      // An update acknowledges the addressed saved identity. A mismatched response cannot redirect the draft
      // or release an uncertain command's original revision, key, credential and operands.
      if (result.ok && base.state === 'ready' && result.id !== base.id) {
        setFeedback(m.library_rule_unavailable());
        observeExisting();
        return;
      }
      if (result.ok || result.reason !== 'unavailable') {
        captured.current = null;
        request.current = null;
        setIntent(null);
        setSubmittedReview(null);
      }
      if (result.ok) {
        confirmed.current = true;
        baseline.current = snapshot;
        setSavedId(result.id);
        if (operation.current()) navigate?.(result.id);
      } else {
        setConflict(result.reason === 'conflict');
        if (!result.deferRead && (result.reason === 'conflict' || result.reason === 'unavailable')) observeExisting();
        setFeedback(
          result.reason === 'conflict'
            ? m.library_rule_conflict()
            : result.reason === 'unavailable'
              ? m.library_rule_unavailable()
              : result.reason === 'closed'
                ? m.platform_closed_message()
                : result.reason === 'forbidden' || result.reason === 'unauthorized'
                  ? m.library_rule_denied()
                  : m.condition_invalid(),
        );
      }
    } catch {
      if (operation.current()) {
        setFeedback(m.library_rule_unavailable());
        observeExisting();
      }
    } finally {
      operation.finish();
    }
  }
  async function refresh(automatic = false) {
    // Reloading the new-rule address cannot read the Collection just created. Keep its confirmation
    // until navigation: clearing it would reenable POST and create a second Collection from this draft.
    if (base.state === 'new' && savedId) return;
    setObservation(null);
    const choiceOrigin = choiceAddress.current;
    const operation = start();
    if (!operation) return;
    setReading(base.state === 'ready');
    followCommand.current = true;
    try {
      if (!operation.current()) return;
      const current = await reload();
      if (!operation.current()) return;
      if (accepts(current)) {
        const comparison = current.state === 'ready' && (conflict || !!captured.current) ? current : null;
        sourceActive.current = true;
        remember(current);
        // An uncertain command retains its exact revision, filter, metadata and key across reads.
        if (!captured.current) {
          setBase(current);
          setUndone(null);
        }
        if (choiceAddress.current === choiceOrigin && !(automatic && (choiceOrigin.raw || choiceOrigin.cursor))) {
          choiceAddress.current = { raw: '', q: '', cursor: undefined, generation: choiceOrigin.generation + 1 };
          choiceContext.current = {
            q: '',
            next: current.choices.labels.next,
            generation: choiceAddress.current.generation,
          };
          setQuery('');
          setLabelPages(firstCursorPage());
          setChoices(current.choices);
        }
        setConflict(false);
        setCurrentRuleRead(comparison);
        setReviewCurrentRule(!!comparison);
        confirmed.current = false;
        setSavedId(null);
        setFeedback(
          captured.current
            ? ''
            : current.state === 'new'
              ? m.library_rule_choices_updated()
              : m.library_rule_reloaded(),
        );
        // The draft remains intact. Only an explicit subsequent save uses this captured current rule revision.
      } else if (current.state === 'unavailable') setFeedback(m.library_rule_unavailable());
      else refuseSource();
    } catch {
      if (operation.current()) setFeedback(m.library_rule_unavailable());
    } finally {
      if (operation.current()) setReading(false);
      operation.finish();
    }
  }
  async function labelPage(pages: CursorPage[] = firstCursorPage(), context = choiceContext.current) {
    const cursor = pages.at(-1)?.cursor;
    if (
      !isCurrent() ||
      !labels ||
      !canLabel ||
      !(canLabelCurrent?.() ?? true) ||
      captured.current ||
      !prefix.ok ||
      query !== choiceAddress.current.raw ||
      context !== choiceContext.current ||
      (cursor !== undefined &&
        (prefix.query !== choiceContext.current.q ||
          choiceAddress.current.generation !== choiceContext.current.generation ||
          (cursor !== choiceContext.current.next && !labelPages.slice(0, -1).some((at) => at.cursor === cursor))))
    )
      return;
    const operation = start();
    if (!operation) return;
    const requested = { ...choiceAddress.current, q: prefix.query, cursor };
    choiceAddress.current = requested;
    try {
      if (!operation.current()) return;
      const result = await labels(requested.q, requested.cursor);
      if (!operation.current()) return;
      if (choiceAddress.current !== requested || !(canLabelCurrent?.() ?? true)) return;
      if (requireProvenance && (!result || result.viewerId !== viewerId || !result.address)) {
        setFeedback(m.library_rule_labels_unavailable());
        return;
      }
      if (
        result?.viewerId === viewerId &&
        result.address?.q === requested.q &&
        result.address.cursor === (requested.cursor ?? null)
      ) {
        choiceContext.current = { q: requested.q, next: result.choices.labels.next, generation: requested.generation };
        setLabelPages(pages);
        setChoices(result.choices);
      } else setFeedback(m.library_rule_unavailable());
    } catch {
      if (operation.current() && choiceAddress.current === requested) setFeedback(m.library_rule_unavailable());
    } finally {
      operation.finish();
    }
  }
  const visibleChoices = useMemo(
    () =>
      canLabel && (canLabelCurrent?.() ?? true)
        ? editingChoices
        : { ...editingChoices, labels: { state: 'unavailable' as const, values: [], next: null } },
    [canLabel, canLabelCurrent, editingChoices],
  );
  const currentMeaning = useMemo(() => ruleReviewReleaseFromChoices(choices), [choices]);
  const filterMatchesSaved =
    base.state === 'ready' &&
    ruleDraftSnapshot({ filter, geo, sort }) ===
      ruleDraftSnapshot({ filter: base.rule.filter, geo: base.rule.geo, sort: base.rule.sort });
  const comparable =
    base.state === 'ready' &&
    !geo &&
    !base.rule.geo &&
    source.kind === (base.rule.source?.kind ?? 'owner') &&
    sort === base.rule.sort;
  const reviewFilter = intent ? intent.filter : filter;
  const reviewStage = intent ? 'submitted' : savedId ? 'confirmed' : filterMatchesSaved ? 'saved' : 'draft';
  const savedMeaning = useMemo(() => savedRuleMeaning(base, choices), [base, choices]);
  const comparedMeaning = useMemo(
    () => (currentRuleRead ? savedRuleMeaning(currentRuleRead, currentRuleRead.choices) : undefined),
    [currentRuleRead],
  );
  const reviewUsesSavedMeaning = filterMatchesSaved && base.state === 'ready' && !savedId;
  const reviewMeaning =
    intent && submittedReview ? submittedReview.accepted : reviewUsesSavedMeaning ? savedMeaning : undefined;
  const reviewProfiles = reviewMeaning?.profiles ?? editingChoices.release.profiles;
  const reviewProfileState = reviewMeaning?.state ?? editingChoices.release.state;
  function toggleCurrentRuleReview() {
    const next = !reviewCurrentRule;
    if (!next && currentReviewPanel.current?.contains(document.activeElement)) currentReviewOpener.current?.focus();
    setReviewCurrentRule(next);
  }
  // Keep this intent mounted while authority is unavailable, without retaining private UI in the DOM.
  if (!isCurrent())
    return (
      <LibraryPageStatus title={base.state === 'new' ? m.library_rule_new() : m.library_rule_edit()}>
        <div role="alert" className="space-y-3">
          <p>{m.library_rule_denied()}</p>
          <Button
            className="ui-control"
            type="button"
            disabled={!ownerCurrent() || pending}
            onClick={() => void refresh()}
          >
            {m.library_collection_reload()}
          </Button>
        </div>
      </LibraryPageStatus>
    );
  return (
    <article
      className={
        base.state === 'new'
          ? 'mx-auto flex min-w-0 max-w-5xl flex-col gap-3 text-foreground wrap-anywhere'
          : 'mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-3 text-foreground wrap-anywhere sm:gap-4'
      }
    >
      {navigation.boundary}
      {base.state === 'new' ? (
        <div>
          <PersonalToolReturn locale={locale} />
        </div>
      ) : !savedId ? (
        <div>
          <CollectionRuleReturn id={base.id} resultsHref={resultsHref} />
        </div>
      ) : null}
      <PageHeading>{base.state === 'new' ? m.library_rule_new() : m.library_rule_edit()}</PageHeading>
      <form method="post" noValidate onSubmit={(event) => void submit(event)} className="min-w-0">
        <CollectionRuleWorkspace
          context={
            base.state === 'new' ? (
              <header className="space-y-1 border-b pb-2">
                <p className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                  <LockKeyholeIcon aria-hidden="true" className="mt-1 size-4 shrink-0" />
                  {geo ? m.library_rule_geo_private() : m.library_rule_private()}
                </p>
                <div className="flex flex-wrap gap-x-5">
                  <a href="#rule-conditions" onClick={focusRuleSection} className={personalToolLink}>
                    {m.library_rule_conditions()}
                  </a>
                  <a href="#rule-draft-review" onClick={focusRuleSection} className={personalToolLink}>
                    {m.library_rule_review_heading()}
                  </a>
                </div>
              </header>
            ) : (
              <header className="min-w-0 space-y-1 border-b pb-3">
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <h2 className="break-words text-lg font-semibold">{base.title}</h2>
                  <ResourceDetails label={m.library_rule_details()} className="text-sm">
                    <p className="text-muted-foreground">{m.library_rule_edit_help()}</p>
                    <p className="text-muted-foreground">{m.library_rule_edit_release_help()}</p>
                  </ResourceDetails>
                </div>
                <p className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
                  <LockKeyholeIcon aria-hidden="true" className="mt-1 size-4 shrink-0" />
                  {geo
                    ? m.library_rule_geo_private()
                    : source.kind === 'catalogue'
                      ? m.library_rule_private()
                      : m.library_rule_privacy_help()}
                </p>
              </header>
            )
          }
          editing={
            <fieldset disabled={pending || !!intent || !!savedId} className="min-w-0">
              <div className="min-w-0 space-y-4">
                {base.state === 'new' && (
                  <section className="min-w-0 border-b pb-5" aria-label={m.library_collection_create()}>
                    <FieldGroup>
                      <Field>
                        <FieldLabel htmlFor={`${metadataId}-title`}>{m.library_collection_title()}</FieldLabel>
                        <Input
                          id={`${metadataId}-title`}
                          {...collectionTextInputAttributes({
                            id: `${metadataId}-title`,
                            field: 'title',
                            value: title,
                            submitted: textSubmitted,
                          })}
                          required
                          value={title}
                          onChange={(event) => {
                            if (isCurrent() && !captured.current) setTitle(event.currentTarget.value);
                          }}
                        />
                        <CollectionTextInputHelp
                          id={`${metadataId}-title`}
                          field="title"
                          value={title}
                          submitted={textSubmitted}
                        />
                      </Field>
                    </FieldGroup>
                  </section>
                )}
                <section
                  {...(base.state === 'new' ? { id: 'rule-conditions', tabIndex: -1 } : {})}
                  className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-4"
                  aria-labelledby={`${metadataId}-conditions-heading`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3">
                      <h2 id={`${metadataId}-conditions-heading`} className="text-lg font-semibold">
                        {m.library_rule_conditions()}
                      </h2>
                      {comparable && !intent && !savedId && !conflict && (undone || !filterMatchesSaved) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="ui-control-sm"
                          onClick={() => {
                            if (!isCurrent() || captured.current) return;
                            setFilter(undone ? undone.draft : base.rule.filter);
                            setUndone(undone ? null : { draft: filter });
                            setFeedback('');
                          }}
                        >
                          {undone ? m.library_rule_redo_edit() : m.library_rule_undo_edit()}
                        </Button>
                      )}
                    </div>
                    {source.kind === 'catalogue' && (
                      <p className="max-w-prose text-sm text-muted-foreground">{m.library_rule_catalogue_scope()}</p>
                    )}
                    {base.state === 'new' && !seed && !seedGeo ? (
                      <p role="status" className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                        {m.library_saved_query_reloaded()}
                      </p>
                    ) : null}
                  </div>
                  <FieldGroup className="gap-3">
                    {choices.release.state !== 'ready' && (
                      <p role="status">
                        {choices.release.state === 'preparing'
                          ? m.library_rule_preparing()
                          : m.condition_metadata_unavailable()}
                      </p>
                    )}
                    <ConditionInput
                      value={filter}
                      onChange={(value) => {
                        if (!isCurrent() || captured.current) return;
                        setUndone(null);
                        setFilter(value);
                      }}
                      locale={locale}
                      metadata={editingChoices.release.metadata ?? { types: {}, properties: {} }}
                      extension={extension}
                    />
                    {visibleChoices.labels.state !== 'ready' && (
                      <p role="status" className="text-sm text-muted-foreground">
                        {visibleChoices.labels.state === 'preparing'
                          ? m.library_rule_preparing()
                          : m.library_rule_labels_unavailable()}
                      </p>
                    )}
                    {labels && canLabel && (
                      <section
                        className="min-w-0 space-y-3 border-t border-border pt-3"
                        aria-label={m.library_rule_label_search()}
                      >
                        <Field>
                          <FieldLabel htmlFor={`${metadataId}-label-search`}>
                            {m.library_rule_label_search()}
                          </FieldLabel>
                          <Input
                            id={`${metadataId}-label-search`}
                            aria-describedby={`${metadataId}-${prefixError ? 'label-error' : 'label-limit'}`}
                            aria-invalid={!!prefixError}
                            value={query}
                            maxLength={1000}
                            onChange={(event) => {
                              if (!isCurrent() || !(canLabelCurrent?.() ?? true) || captured.current) return;
                              const raw = event.currentTarget.value;
                              const next = collectionRuleLabelPrefix(raw);
                              choiceAddress.current = {
                                raw,
                                q: next.ok ? next.query : '',
                                cursor: undefined,
                                generation: choiceAddress.current.generation + 1,
                              };
                              // A raw edit retires even equal normalized queries and their continuation positions.
                              choiceContext.current = { q: '', next: null, generation: -1 };
                              setLabelPages(firstCursorPage());
                              setChoices((current) => ({
                                ...current,
                                labels: { state: 'ready', values: [], next: null },
                              }));
                              setQuery(raw);
                            }}
                          />
                          <FieldDescription id={`${metadataId}-label-limit`}>
                            {m.library_rule_label_input_help()}
                          </FieldDescription>
                          {prefixError && (
                            <FieldDescription id={`${metadataId}-label-error`} role="alert">
                              {prefixError}
                            </FieldDescription>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              className="ui-control"
                              type="button"
                              variant="outline"
                              disabled={!prefix.ok}
                              onClick={() => void labelPage()}
                            >
                              {m.search_apply()}
                            </Button>
                            {prefix.ok &&
                              choiceContext.current.q === prefix.query &&
                              choiceContext.current.generation === choiceAddress.current.generation && (
                                <VisitedPageNavigation
                                  section={m.library_labels_heading()}
                                  busy={pending}
                                  {...cursorPageNavigation(
                                    labelPages,
                                    choices.labels.next,
                                    (pages) => void labelPage(pages, labelContext),
                                  )}
                                />
                              )}
                          </div>
                        </Field>
                      </section>
                    )}
                    <details className="text-sm">
                      <LibraryDisclosureSummary className="rounded-md text-muted-foreground">
                        {m.search_reader_condition_limits_title()}
                      </LibraryDisclosureSummary>
                      <p className="text-muted-foreground">{m.library_rule_hint()}</p>
                      <p className="text-muted-foreground">{m.search_reader_condition_limits()}</p>
                    </details>
                  </FieldGroup>
                </section>
                {base.state === 'new' && (
                  <Field>
                    <FieldLabel htmlFor={`${metadataId}-description`}>{m.library_collection_description()}</FieldLabel>
                    <Textarea
                      id={`${metadataId}-description`}
                      {...collectionTextInputAttributes({
                        id: `${metadataId}-description`,
                        field: 'description',
                        value: description,
                        submitted: textSubmitted,
                      })}
                      value={description}
                      rows={3}
                      onChange={(event) => {
                        if (isCurrent() && !captured.current) setDescription(event.currentTarget.value);
                      }}
                    />
                    <CollectionTextInputHelp
                      id={`${metadataId}-description`}
                      field="description"
                      value={description}
                      submitted={textSubmitted}
                    />
                  </Field>
                )}
              </div>
            </fieldset>
          }
          commandActions={
            <section
              className="min-w-0 space-y-2 border-t border-border bg-background py-3"
              ref={commands}
              tabIndex={-1}
              aria-label={m.library_collection_save()}
            >
              {feedback && <p role="alert">{feedback}</p>}
              {intent && !pending && <p role="status">{m.library_rule_uncertain()}</p>}
              {savedId && (
                <p role="status" className="flex items-start gap-2 text-sm">
                  <CheckCircle2Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span>
                    <strong>{m.library_rule_saved()}</strong> {title}
                  </span>
                </p>
              )}
              <CollectionRuleControls
                preview={
                  preview &&
                  filter &&
                  source.kind === 'owner' &&
                  !geo &&
                  sort === 'id' &&
                  sourceAvailable &&
                  !conflict &&
                  !pending &&
                  !intent &&
                  !savedId && (
                    <CollectionRulePreview
                      key={ruleDraftSnapshot([epoch, base.intent, filter, choices.release.digest])}
                      read={preview}
                      draft={filter}
                      loaded={comparable && !filterMatchesSaved ? base.rule.filter : undefined}
                      differentRelease={
                        base.state === 'ready' &&
                        (choices.release.state !== 'ready' || base.rule.releaseDigest !== choices.release.digest)
                      }
                    />
                  )
                }
                creating={base.state === 'new'}
                pending={pending}
                conflict={conflict}
                uncertain={!!intent}
                comparing={!!currentRuleRead}
                reading={reading && pending}
                hasFilter={!!(filter || geo) && !!(currentCsrf ? currentCsrf() : csrfToken)}
                savedId={savedId}
                resultsHref={resultsHref}
                navigateAfterSave={!!navigate}
                refresh={() => void refresh()}
              />
            </section>
          }
          meaningReview={
            <div
              {...(base.state === 'new' ? { id: 'rule-draft-review', tabIndex: -1 } : {})}
              className={
                base.state === 'new'
                  ? 'min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-4 border-t pt-5 lg:border-t-0 lg:border-s lg:ps-5 lg:pt-0'
                  : 'min-w-0 space-y-4'
              }
            >
              {intent && 'title' in intent && (
                <section className="min-w-0 space-y-3" aria-label={m.library_rule_submitted_metadata()}>
                  <h2 className="font-semibold">{m.library_rule_submitted_metadata()}</h2>
                  <dl className="space-y-2">
                    <div>
                      <dt className="text-sm text-muted-foreground">{m.library_collection_title()}</dt>
                      <dd className="break-words">{intent.title}</dd>
                    </div>
                    {intent.description && (
                      <div>
                        <dt className="text-sm text-muted-foreground">{m.library_collection_description()}</dt>
                        <dd className="whitespace-pre-wrap break-words">{intent.description}</dd>
                      </div>
                    )}
                  </dl>
                </section>
              )}
              <DynamicRuleReview
                filter={reviewFilter}
                geo={intent ? intent.geo : geo}
                sort={intent?.sort ?? sort}
                stage={reviewStage}
                current={currentMeaning}
                accepted={
                  reviewMeaning ??
                  (intent && submittedReview ? ruleReviewReleaseFromChoices(submittedReview.choices) : undefined)
                }
                choices={visibleChoices}
                profiles={reviewProfiles}
                profileState={reviewProfileState}
                basis={base.state === 'ready' && reviewStage !== 'confirmed' ? base.rule : undefined}
                basisKind={intent ? 'original' : 'loaded'}
                collectionId={base.state === 'ready' ? base.id : (savedId ?? undefined)}
                returnedId={savedId ?? undefined}
                locale={locale}
                ownerCurrent={isOwnerCurrent?.() ?? ownerCurrent()}
              />
              {currentRuleRead ? (
                <div className="min-w-0 space-y-3 border-t pt-4">
                  <p>{m.library_rule_review_current_prompt()}</p>
                  <Button
                    className="ui-control"
                    ref={currentReviewOpener}
                    type="button"
                    variant="outline"
                    aria-expanded={reviewCurrentRule}
                    aria-controls={`${metadataId}-current-review-panel`}
                    onClick={toggleCurrentRuleReview}
                  >
                    {reviewCurrentRule ? m.library_rule_review_current_close() : m.library_rule_review_current_button()}
                  </Button>
                  <div
                    id={`${metadataId}-current-review-panel`}
                    ref={currentReviewPanel}
                    hidden={!reviewCurrentRule}
                    className="min-w-0"
                  >
                    {reviewCurrentRule ? (
                      <DynamicRuleReview
                        filter={currentRuleRead.rule.filter}
                        geo={currentRuleRead.rule.geo}
                        sort={currentRuleRead.rule.sort}
                        stage="current"
                        current={ruleReviewReleaseFromChoices(currentRuleRead.choices)}
                        accepted={comparedMeaning}
                        choices={
                          canLabel && (canLabelCurrent?.() ?? true)
                            ? currentRuleRead.choices
                            : { ...currentRuleRead.choices, labels: { state: 'unavailable', values: [], next: null } }
                        }
                        profiles={comparedMeaning?.profiles ?? currentRuleRead.choices.release.profiles}
                        profileState={comparedMeaning?.state ?? currentRuleRead.choices.release.state}
                        basis={currentRuleRead.rule}
                        basisKind="loaded"
                        collectionId={currentRuleRead.id}
                        locale={locale}
                        ownerCurrent={isOwnerCurrent?.() ?? ownerCurrent()}
                      />
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          }
        />
      </form>
    </article>
  );
}
