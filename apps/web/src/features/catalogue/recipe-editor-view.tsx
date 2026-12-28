import { mapPicker } from '../../search/picker-suggestions';
import { CatalogueNameFields } from './catalogue-name-fields';
import { CorrectionEntry } from './correction-entry';
import { CreateSubjectActions } from './create-subject-layout';
import { candidateContext } from '../pages/visit-host-port';
import {
  recipeCurrentReturnHref,
  recipeSourceHref,
  recipeCorrectionHref,
  type RecipeOccurrence,
  type RecipeReturnFocus,
  type RecipeVisit,
} from './recipe-current-visit';
import { locales } from '../../paraglide/runtime.js';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { WorkIdentity } from './work-identity';
import { WorkSections, workSectionTarget } from './work-sections';
import { StatementReferenceGroups } from './statement-reference-groups';
import { ShoppingWorkspace } from './recipe-shopping-departure';
import { IngredientName, RecipeCookingList } from './recipe-cooking-list';
import { materialPreviewComplete, materialProperty, withRecipeMaterials, type RetiredRecipe } from './recipe-materials';
import { RecipeVisitNotice } from './recipe-current-visit-view';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { hasDocumentContent } from '@rezics/document';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { PreferredRichTextEditor as RichTextEditor } from '../../editor/preferred-rich-text-editor';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { CreateSubjectLanguageRemove } from './create-subject-language-remove';
import { useSpecialistLanguageAddFocus } from './specialist-language-add-focus';
import { editorLabels } from '../../editor/labels';
import { PageHeading } from '../../shell/page-heading';
import { CandidateReview } from '../../subject/candidate-review';
import type { CandidateTransport } from '../../subject/candidates';
import type { CandidateSlot } from '../../subject/candidate-contract';
import { candidateSlotForStatement } from '../../subject/relation-candidates';
import { subjectHref } from '../../subject/subject-href';
import { CandidateValue } from '../pages/scalar-value';
import { spoilerLevel } from '../pages/shared';
import { SpoilerBlur } from '../pages/values';
import { defaultReader } from '../../subject/reader';
import { newAuthoredField, authoredFieldValue, type AuthoredField } from './authored-field';
import { catalogueEntries } from './catalogue-entry';
import type { CreateFailure, CreateResult, InitialSubject } from './create-subject';
import { isAllowedCreateAuthority, observedCreateAuthority, type CreateAuthority } from './identity-intake';
import { CreateAuthorityStatus } from './identity-intake-view';
import {
  recipeDraft,
  recipeEvidence,
  recipeEvidenceGroup,
  recipePropertyCompatible,
  recipeTarget,
  type RecipeCommand,
  type RecipeProperty,
  type RecipeTransport,
  type RecipeRead,
} from './recipe-editor';
import { RecipeCorrectionReview, RecipeCreateReview } from './recipe-editor-review';
import {
  correctionProposalAvailability,
  statementInput,
  type ProposalCommand,
  type ProposalResult,
  type SnakInput,
  type StatementInput,
} from './statement-editor';
import { statementDraftChanged } from './statement-editor-navigation';
import { EditorFailure, StatementFields, statementHolderKey, type StatementFieldsRead } from './statement-editor-view';
import { controlId, type StatementFeedback } from './statement-validation-presentation';
import {
  focusRecipeCorrection,
  recipeCorrections,
  recipeInvalid,
  recipeRowId,
  type RecipeCorrection,
} from './recipe-validation-presentation';

type Ready = Extract<RecipeRead, { ok: true }>;
type ReleasedRecipe = NonNullable<Ready['public']>;

function RecipeOccurrenceValue({
  source,
  related,
  release,
  locale,
}: {
  source: ReleasedRecipe['subject']['statements'][string][number];
  related: ReleasedRecipe['related'];
  release: Ready['release'];
  locale: string;
}) {
  const o = { locale: locales.find((value) => value === locale) ?? 'en' };
  return (
    <>
      {' '}
      <CandidateValue snak={source} related={related} locale={locale} />
      {source.qualifiers.length > 0 && (
        <dl className="mt-2 min-w-0 space-y-1 text-sm">
          {source.qualifiers.map((part, index) => {
            const label = pickText(release.properties[part.property.id]?.labels ?? {}, locale);
            return (
              <div key={index} className="flex min-w-0 flex-wrap gap-x-3">
                <dt lang={label.lang ?? undefined} className="text-muted-foreground">
                  {label.text || part.property.id}
                </dt>
                <dd className="min-w-0">
                  <CandidateValue snak={part} related={related} locale={locale} />
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {source.references.length > 0 && (
        <NativeDisclosure label={m.correction_references({}, o)}>
          <StatementReferenceGroups
            references={source.references}
            locale={locale}
            label={(property) => pickText(release.properties[property]?.labels ?? {}, locale)}
            value={(part) => <CandidateValue snak={part} related={related} locale={locale} />}
          />
        </NativeDisclosure>
      )}
    </>
  );
}

const recipeActionClassName =
  'ui-control relative z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const recipeInputClassName = 'relative z-10 min-w-0 max-w-full';
const recipePanelClassName = 'min-w-0 space-y-5 p-4 [overflow-wrap:anywhere] sm:p-6';
// Keep raised, wrapping controls local to the authoring or source-value surface.
const recipePanelControlsClassName =
  'min-w-0 [overflow-wrap:anywhere] ' +
  '[&_label]:relative [&_label]:z-10 [&_label]:min-w-0 [&_label]:max-w-full [&_label]:flex-wrap ' +
  '[&_input]:relative [&_input]:z-10 [&_input]:min-w-0 ' +
  '[&_textarea]:relative [&_textarea]:z-10 [&_textarea]:min-w-0 ' +
  '[&_a]:relative [&_a]:z-10 [&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center [&_a]:break-words ' +
  '[&_button]:relative [&_button]:z-10 [&_button]:break-words ' +
  '[&_:is(a,button,input,select,textarea):focus-visible]:outline-2 ' +
  '[&_:is(a,button,input,select,textarea):focus-visible]:outline-offset-2 ' +
  '[&_:is(a,button,input,select,textarea):focus-visible]:outline-ring';
type Row = {
  id: string;
  statement: StatementInput;
  definition: RecipeProperty;
  original?: boolean;
  authored?: AuthoredField;
  picked?: EntityPickerSubject[];
  command?: ProposalCommand | undefined;
  result?: ProposalResult | undefined;
  uncertain?: boolean;
  source?: NonNullable<Ready['public']>['subject']['statements'][string][number];
  sourceFocus?: RecipeReturnFocus;
  returnVisit?: string;
};
const newRow = (property: string, definition: RecipeProperty): Row => ({
  id: crypto.randomUUID(),
  definition: structuredClone(definition),
  statement: {
    property: { id: property },
    value: { type: 'value', content: '' },
    qualifiers: [],
    references: [],
    rank: 'normal',
  },
});

function rowMatchesCurrentDefinition(row: Row, read: Ready): boolean {
  const property = row.statement.property.id;
  return read.fields.includes(property) && recipePropertyCompatible(row.definition, read.release.properties[property]);
}

function availableAdditionalFields(read: Ready, rows: Row[]) {
  return read.fields.filter((field) => {
    const definition = read.release.properties[field];
    return !!definition && (definition.multivalued || !rows.some((row) => row.statement.property.id === field));
  });
}

export const RecipeEditor = catalogueEditor(RecipeEditorLive);

function RecipeEditorLive({
  id,
  locale,
  context = candidateContext,
  visit,
  sourceHref,
  session,
  transport,
  search,
  review,
}: {
  id?: string;
  locale: string;
  context?: string;
  visit?: RecipeVisit;
  sourceHref?: string | undefined;
  session: string;
  transport: RecipeTransport;
  search: EntityPickerSearch;
  review?: (property: string, slot: CandidateSlot | undefined, session?: string) => CandidateTransport;
}) {
  const lifetime = useEditorLifetime();
  const client = useQueryClient();
  const o = { locale: locale as never };
  const observesCreate = !id && !!transport.eligibility;
  const eligibilityKey = ['recipe-editor', 'eligibility', locale, String(lifetime.generation), session];
  const eligibilityQuery = useQuery({
    queryKey: eligibilityKey,
    queryFn: async () => {
      if (session === 'signed-out') return { state: 'guest' } satisfies CreateAuthority;
      if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' } satisfies CreateAuthority;
      return observedCreateAuthority(await transport.eligibility());
    },
    enabled: observesCreate && session !== 'unknown',
    retry: false,
    staleTime: 0,
  });
  const observedAuthority: CreateAuthority | null = !observesCreate
    ? null
    : session === 'signed-out'
      ? { state: 'guest' }
      : session === 'unknown'
        ? null
        : eligibilityQuery.data
          ? observedCreateAuthority(eligibilityQuery.data)
          : eligibilityQuery.isError
            ? { state: 'unknown', reason: 'unavailable' }
            : null;
  async function refreshCreateEligibility(): Promise<CreateAuthority> {
    if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' };
    if (session === 'signed-out') return { state: 'guest' };
    try {
      return observedCreateAuthority(
        await client.fetchQuery({
          queryKey: eligibilityKey,
          queryFn: () => transport.eligibility!(),
          staleTime: 0,
          retry: false,
        }),
      );
    } catch {
      const next: CreateAuthority = { state: 'unknown', reason: 'unavailable' };
      client.setQueryData(eligibilityKey, next);
      return next;
    }
  }
  const query = useQuery({
    queryKey: ['recipe-editor', id, context, locale, lifetime.generation],
    queryFn: transport.load,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const [readEpoch, setReadEpoch] = useState(0);
  const readEpochRef = useRef(0);
  const admittedReadEpoch = useRef(0);
  const retainedRead = useRef<{ id: string | undefined; locale: string; generation: number; value: Ready } | undefined>(
    undefined,
  );
  if (
    retainedRead.current &&
    (retainedRead.current.id !== id ||
      retainedRead.current.locale !== locale ||
      retainedRead.current.generation !== lifetime.generation)
  )
    retainedRead.current = undefined;
  const matchesIdentity = (candidate?: Ready) =>
    !!candidate && (!id || (candidate.public?.subject.id === id && candidate.public.subject.context === context));
  if (query.data?.ok && matchesIdentity(query.data))
    retainedRead.current = { id, locale, generation: lifetime.generation, value: query.data };
  const draftRead = retainedRead.current?.value;
  const [retired, setRetired] = useState<{ epoch: number; reason: RetiredRecipe }>();
  const retirement = retired?.epoch === readEpoch ? retired.reason : undefined;
  const initialReading =
    !retirement &&
    readEpoch === readEpochRef.current &&
    admittedReadEpoch.current === readEpoch &&
    !query.isFetching &&
    !query.isError &&
    query.data?.ok &&
    matchesIdentity(query.data)
      ? query.data
      : undefined;
  const [ingredients, setIngredients] = useState<{ source: Ready; epoch: number; applied: Ready; serial: number }>();
  const working =
    ingredients && ingredients.source === initialReading && ingredients.epoch === readEpoch ? ingredients : undefined;
  const read = working?.applied ?? initialReading;
  const isReadEpochCurrent = (epoch: number) => epoch === readEpochRef.current;
  const readUnavailable =
    !!retirement || query.isError || (!!query.data && (!query.data.ok || !matchesIdentity(query.data)));
  const termsId = useId();
  const nextTermId = useRef(1);
  const focusAddedLanguage = useSpecialistLanguageAddFocus();
  const [terms, setTerms] = useState([{ id: 0, language: locale, label: '', description: '', aliases: '' }]);
  const [rows, setRows] = useState<Row[]>([]);
  const [latestCorrectionRow, setLatestCorrectionRow] = useState<string>();
  const [property, setProperty] = useState('');
  const [failure, setFailure] = useState<CreateFailure>();
  const [corrections, setCorrections] = useState<RecipeCorrection[]>([]);
  const [createReview, setCreateReview] = useState<{
    fingerprint: string;
    terms: Pick<InitialSubject, 'labels' | 'descriptions' | 'aliases'>;
  }>();
  const validationFocus = useRef<string | undefined>(undefined);
  const workspace = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const target = validationFocus.current;
    validationFocus.current = undefined;
    if (target && workspace.current && lifetime.active())
      focusRecipeCorrection(workspace.current.ownerDocument, target);
  }, [corrections, lifetime]);
  const clearCorrections = (matches: (error: RecipeCorrection) => boolean) => {
    if (!pending.current && !running.current) setCorrections((previous) => previous.filter((error) => !matches(error)));
  };
  const reject = (next: CreateFailure, extra: RecipeCorrection[] = []) => {
    const errors =
      draftRead && next.reason === 'invalid'
        ? [...recipeCorrections(next.errors ?? [], terms, rows, draftRead.release, locale, termsId), ...extra]
        : [];
    if (next.reason === 'invalid' && !errors.length)
      errors.push({
        id: `${termsId}-unknown`,
        label: m.catalogue_create_invalid_field({}, o),
        instruction: m.correction_error_uneditable({}, o),
      });
    validationFocus.current = errors.find((error) => error.target)?.target;
    setCorrections(errors);
    setFailure(next);
  };
  const [created, setCreated] = useState<Extract<CreateResult, { ok: true }>>();
  const [createdLabel, setCreatedLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<RecipeCommand | null>(null);
  const pendingUncertain = useRef(false);
  const running = useRef(false);
  const readFocus = useRef<{ epoch: number; active: () => boolean } | undefined>(undefined);
  const readingHeader = useRef<HTMLDivElement>(null);
  const readingTarget = () => readingHeader.current?.querySelector<HTMLElement>('h1 a, h1[tabindex]');
  const emptyReading = useRef<HTMLParagraphElement>(null);
  const unavailableReading = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const origin = readFocus.current;
    if (!origin) return;
    if (!origin.active() || origin.epoch !== readEpochRef.current) {
      readFocus.current = undefined;
      return;
    }
    if (busy || query.isFetching) return;
    const target = readUnavailable
      ? unavailableReading.current
      : read
        ? read.fields.length === 0
          ? emptyReading.current
          : readingTarget()
        : null;
    if (!target?.isConnected) return;
    readFocus.current = undefined;
    target.focus();
  }, [busy, query.isFetching, read, readUnavailable, readEpoch, lifetime]);
  const occurrenceFocus = useRef({ pending: !!visit?.occurrence, cancelled: false });
  useLayoutEffect(() => {
    if (!occurrenceFocus.current.pending) return;
    const document = readingHeader.current?.ownerDocument;
    if (!document) return;
    const cancel = () => {
      occurrenceFocus.current.cancelled = true;
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.defaultView?.addEventListener('blur', cancel);
    return () => {
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.defaultView?.removeEventListener('blur', cancel);
    };
  }, []);
  const selectedOccurrence = visit?.occurrence;
  const occurrenceAvailable =
    !!read?.public &&
    !!selectedOccurrence &&
    selectedOccurrence.holder === read.public.subject.id &&
    (read.public.subject.statements[selectedOccurrence.property] ?? []).some(
      (source) => source.id === selectedOccurrence.statement && spoilerLevel(source) <= defaultReader.spoilerLevel,
    );
  useLayoutEffect(() => {
    if (!occurrenceFocus.current.pending || !read) return;
    occurrenceFocus.current.pending = false;
    if (occurrenceFocus.current.cancelled || !lifetime.active()) return;
    const target = occurrenceAvailable
      ? workspace.current?.querySelector<HTMLElement>(
          `[data-recipe-current-statement="${selectedOccurrence!.statement}"]`,
        )
      : readingTarget();
    target?.focus();
  }, [read, occurrenceAvailable, selectedOccurrence, lifetime]);
  const locked = busy || !!pending.current || failure?.refreshDefinitions === true;
  const eligibilityBlocksNewCreate = observesCreate && !pending.current && !isAllowedCreateAuthority(observedAuthority);
  const fieldAdmission = useRef({ read, locked, created, session, rows, property, terms });
  fieldAdmission.current = { read, locked, created, session, rows, property, terms };
  const termAdditionAllowed = () => {
    const current = fieldAdmission.current;
    return (
      lifetime.active() &&
      isReadEpochCurrent(readEpoch) &&
      !id &&
      !!current.read &&
      current.read === read &&
      !current.locked &&
      !current.created &&
      current.session === 'signed-in' &&
      !running.current &&
      !pending.current
    );
  };
  const fieldEditAllowed = (rowId: string) => {
    const current = fieldAdmission.current;
    const row = current.rows.find((entry) => entry.id === rowId);
    return (
      lifetime.active() &&
      isReadEpochCurrent(readEpoch) &&
      !!current.read &&
      !current.locked &&
      !current.created &&
      current.session === 'signed-in' &&
      !running.current &&
      !pending.current &&
      !!row &&
      !row.command &&
      !row.uncertain &&
      row.result?.ok !== true
    );
  };
  const draftDirty =
    !created &&
    ((!id &&
      (terms.length !== 1 ||
        terms.some(
          (term, index) =>
            (index === 0 && term.language !== locale) || !!term.label || !!term.description || !!term.aliases,
        ))) ||
      rows.some((row) =>
        row.result?.ok
          ? false
          : row.source
            ? statementDraftChanged(statementInput(row.source), row.statement) || row.original === true
            : true,
      ));
  const pendingWrite = (pending.current !== null && pendingUncertain.current) || rows.some((row) => row.uncertain);
  const name = (id: string) => pickText(draftRead?.release.properties[id]?.labels ?? {}, locale).text || id;
  const createReviewFingerprint = JSON.stringify({
    terms: terms.map((term) => [term.id, term.language, term.label, term.description, term.aliases]),
    rows: rows.map((row) => [row.id, row.statement, row.original === true]),
  });
  const createReviewCurrent = createReview?.fingerprint === createReviewFingerprint;
  const offeredAdditionalFields = read ? availableAdditionalFields(read, rows) : [];
  const selectedAdditionalField = offeredAdditionalFields.includes(property) ? property : '';
  const withdrawnChoice = !!property && !selectedAdditionalField;
  const additionFocus = useRef<
    | {
        row: string;
        keyboard: boolean;
        active: () => boolean;
        cancel: () => void;
      }
    | undefined
  >(undefined);
  const sourceCorrectionFocus = useRef<
    | {
        row: string;
        keyboard: boolean;
        source: string;
        epoch: number;
        active: () => boolean;
        cancel: () => void;
      }
    | undefined
  >(undefined);
  useLayoutEffect(() => () => additionFocus.current?.cancel(), []);
  useLayoutEffect(() => () => sourceCorrectionFocus.current?.cancel(), []);
  useLayoutEffect(() => {
    const intent = additionFocus.current;
    if (!intent) return;
    const current = fieldAdmission.current;
    const row = current.rows.find((entry) => entry.id === intent.row);
    const admitted =
      intent.active() &&
      fieldEditAllowed(intent.row) &&
      !!row &&
      !!current.read &&
      rowMatchesCurrentDefinition(row, current.read);
    intent.cancel();
    if (!admitted) return;
    const root = workspace.current?.ownerDocument.getElementById(recipeRowId(termsId, intent.row));
    if (!root?.isConnected || !workspace.current?.contains(root)) return;
    if (!intent.keyboard) {
      root.scrollIntoView?.({ block: 'start' });
      return;
    }
    const control = [
      ...root.querySelectorAll<HTMLElement>(
        'fieldset input, fieldset select, fieldset textarea, fieldset button, fieldset [contenteditable="true"]',
      ),
    ].find(
      (target) =>
        !target.matches(':disabled, [aria-disabled="true"], [type="hidden"]') && !target.closest('[hidden], [inert]'),
    );
    (control ?? root.querySelector<HTMLElement>('h3'))?.focus();
  });
  useLayoutEffect(() => {
    const intent = sourceCorrectionFocus.current;
    if (!intent) return;
    const current = fieldAdmission.current;
    const row = current.rows.find((entry) => entry.id === intent.row);
    const property = row?.statement.property.id;
    const admitted =
      intent.active() &&
      intent.epoch === readEpochRef.current &&
      !!current.read &&
      !!property &&
      !!row?.source &&
      row.source.id === intent.source &&
      current.read.fields.includes(property) &&
      (current.read.public?.subject.statements[property] ?? []).some((source) => source.id === intent.source) &&
      rowMatchesCurrentDefinition(row, current.read);
    intent.cancel();
    if (!admitted) return;
    const root = workspace.current?.ownerDocument.getElementById(recipeRowId(termsId, intent.row));
    if (!root?.isConnected || !workspace.current?.contains(root)) return;
    if (!intent.keyboard) {
      root.scrollIntoView?.({ block: 'start' });
      return;
    }
    const control = [
      ...root.querySelectorAll<HTMLElement>(
        'fieldset input, fieldset select, fieldset textarea, fieldset button, fieldset [contenteditable="true"]',
      ),
    ].find(
      (target) =>
        !target.matches(':disabled, [aria-disabled="true"], [type="hidden"]') && !target.closest('[hidden], [inert]'),
    );
    (control ?? root.querySelector<HTMLElement>('h3'))?.focus();
  }, [rows, read, readEpoch, lifetime]);
  function orientAddition(row: string, opener: HTMLButtonElement, keyboard: boolean) {
    additionFocus.current?.cancel();
    const document = opener.ownerDocument;
    if (!opener.isConnected || (keyboard && document.activeElement !== opener)) return;
    const cancel = () => {
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.defaultView?.removeEventListener('blur', cancel);
      additionFocus.current = undefined;
    };
    additionFocus.current = {
      row,
      keyboard,
      active: () =>
        lifetime.active() &&
        isReadEpochCurrent(readEpoch) &&
        opener.isConnected &&
        (!keyboard || document.activeElement === opener),
      cancel,
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.defaultView?.addEventListener('blur', cancel);
  }
  function orientSourceCorrection(
    row: string,
    source: string,
    epoch: number,
    opener: HTMLButtonElement,
    keyboard: boolean,
  ) {
    sourceCorrectionFocus.current?.cancel();
    const document = opener.ownerDocument;
    if (
      !lifetime.active() ||
      !isReadEpochCurrent(epoch) ||
      !opener.isConnected ||
      (keyboard && document.activeElement !== opener)
    )
      return;
    const cancel = () => {
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.defaultView?.removeEventListener('blur', cancel);
      if (sourceCorrectionFocus.current?.row === row) sourceCorrectionFocus.current = undefined;
    };
    sourceCorrectionFocus.current = {
      row,
      keyboard,
      source,
      epoch,
      active: () =>
        lifetime.active() &&
        isReadEpochCurrent(epoch) &&
        opener.isConnected &&
        (!keyboard || document.activeElement === opener),
      cancel,
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.defaultView?.addEventListener('blur', cancel);
  }
  const releasedRecipe = read?.public;
  const currentFields =
    releasedRecipe && read
      ? [
          ...new Set([
            ...read.fields,
            ...Object.entries(releasedRecipe.subject.statements)
              .filter(([, statements]) => statements.length > 0)
              .map(([field]) => field),
          ]),
        ]
      : (read?.fields ?? []);
  async function refreshCurrentDefinitions(expectedEpoch = readEpoch): Promise<boolean> {
    if (!lifetime.active() || expectedEpoch !== readEpochRef.current) return false;
    const nextEpoch = readEpochRef.current + 1;
    readEpochRef.current = nextEpoch;
    setReadEpoch(nextEpoch);
    try {
      const refreshed = await query.refetch();
      const admitted =
        !refreshed.isError &&
        refreshed.data?.ok === true &&
        matchesIdentity(refreshed.data) &&
        lifetime.active() &&
        readEpochRef.current === nextEpoch;
      if (admitted) admittedReadEpoch.current = nextEpoch;
      return admitted;
    } catch {
      return false;
    }
  }
  async function retryRead() {
    if (!lifetime.active() || !isReadEpochCurrent(readEpoch) || running.current) return;
    // Only this deliberate recovery owns focus; internal reviews and readbacks do not.
    readFocus.current = { epoch: readEpochRef.current + 1, active: lifetime.active };
    running.current = true;
    setBusy(true);
    try {
      const refreshed = await refreshCurrentDefinitions(readEpoch);
      if (!lifetime.active()) return;
      if (refreshed) {
        if (failure?.refreshDefinitions) setFailure(undefined);
        setRows((previous) =>
          previous.map((row) =>
            !row.uncertain &&
            row.result &&
            !row.result.ok &&
            (row.result.reason === 'stale' || row.result.refreshDefinitions)
              ? { ...row, command: undefined, result: undefined, uncertain: false }
              : row,
          ),
        );
      }
    } finally {
      if (!lifetime.active()) return;
      setBusy(false);
      running.current = false;
    }
  }
  async function reviewCurrentDefinitions() {
    if (!lifetime.active() || !isReadEpochCurrent(readEpoch) || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      if (await refreshCurrentDefinitions(readEpoch)) {
        if (!lifetime.active()) return;
        setFailure(undefined);
      }
    } finally {
      if (!lifetime.active()) return;
      setBusy(false);
      running.current = false;
    }
  }
  function preparedCreateDraft() {
    if (!read) return;
    const draft = recipeDraft(
      read.release,
      locale,
      terms,
      rows.map((row) => row.statement),
    );
    const originalErrors: RecipeCorrection[] = [];
    const positions = new Map<string, number>();
    for (const row of rows) {
      const property = row.statement.property.id;
      const index = positions.get(property) ?? 0;
      positions.set(property, index + 1);
      if (read.release.properties[property]?.datatype !== 'document') continue;
      const content = row.statement.value.type === 'value' ? (row.statement.value.content as AuthoredField) : undefined;
      const authored = !!content && typeof content === 'object';
      if (!authored || !hasDocumentContent(content.document)) {
        draft.errors.push({
          pointer: `/statements/${property}/` + index + '/value/content/document',
          code: 'required',
        });
      }
      if (authored && !row.original) {
        const owner = recipeRowId(termsId, row.id);
        originalErrors.push({
          id: `${owner}-original-error`,
          owner,
          target: `${owner}-original`,
          label: `${name(property)} · ${m.recipe_original({}, o)}`,
          instruction: m.correction_error_required({}, o),
        });
      }
    }
    for (const row of rows) {
      const pointer = `/statements/${row.statement.property.id}`;
      if (!rowMatchesCurrentDefinition(row, read) && !draft.errors.some((error) => error.pointer === pointer))
        draft.errors.push({ pointer, code: 'unsupported' });
    }
    return { draft, originalErrors };
  }
  function prepareCreateReview() {
    if (!lifetime.active() || !isReadEpochCurrent(readEpoch) || !read || created || session !== 'signed-in') return;
    if (running.current || pending.current || failure?.reason === 'conflict' || failure?.refreshDefinitions) return;
    if (eligibilityBlocksNewCreate) return;
    const prepared = preparedCreateDraft();
    if (!prepared) return;
    if (prepared.draft.errors.length || prepared.originalErrors.length) {
      setCreateReview(undefined);
      reject({ ok: false, reason: 'invalid', errors: prepared.draft.errors }, prepared.originalErrors);
      return;
    }
    setFailure(undefined);
    setCorrections([]);
    const { labels, descriptions, aliases } = prepared.draft.item;
    const terms = { labels, ...(descriptions ? { descriptions } : {}), ...(aliases ? { aliases } : {}) };
    setCreateReview({ fingerprint: createReviewFingerprint, terms });
  }
  async function create() {
    if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
    const exactReplay = pending.current !== null && pendingUncertain.current;
    if (
      running.current ||
      (!read && !exactReplay) ||
      created ||
      session !== 'signed-in' ||
      failure?.reason === 'conflict' ||
      (failure?.refreshDefinitions && !exactReplay) ||
      (eligibilityBlocksNewCreate && !exactReplay)
    )
      return;
    if (!pending.current) {
      if (!read || createReview?.fingerprint !== createReviewFingerprint) {
        prepareCreateReview();
        return;
      }
      const prepared = preparedCreateDraft();
      if (!prepared) return;
      if (prepared.draft.errors.length || prepared.originalErrors.length) {
        setCreateReview(undefined);
        reject({ ok: false, reason: 'invalid', errors: prepared.draft.errors }, prepared.originalErrors);
        return;
      }
    }
    const wasUncertain = exactReplay;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setCorrections([]);
    try {
      if (!pending.current) {
        if (observesCreate) {
          const current = await refreshCreateEligibility();
          if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
          if (!isAllowedCreateAuthority(current)) return;
        }
        if (!read || createReview?.fingerprint !== createReviewFingerprint) {
          prepareCreateReview();
          return;
        }
        const prepared = preparedCreateDraft();
        if (!prepared) return;
        if (prepared.draft.errors.length || prepared.originalErrors.length) {
          setCreateReview(undefined);
          reject({ ok: false, reason: 'invalid', errors: prepared.draft.errors }, prepared.originalErrors);
          return;
        }
        pending.current = { item: prepared.draft.item, key: crypto.randomUUID() };
        pendingUncertain.current = false;
      }
      pendingUncertain.current = true;
      const result = await transport.create(pending.current, wasUncertain);
      if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
      if (result.ok) {
        setCreatedLabel(
          pickText((pending.current?.item.labels ?? {}) as Record<string, string>, locale).text || createdLabel,
        );
        setCreated(result);
        pending.current = null;
        pendingUncertain.current = false;
        setCreateReview(undefined);
      } else {
        reject(result);
        const possiblyCommitted = wasUncertain || result.reason === 'unavailable';
        pendingUncertain.current = possiblyCommitted;
        if (result.reason !== 'conflict' && !possiblyCommitted) pending.current = null;
      }
    } catch {
      if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
      pendingUncertain.current = true;
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      setBusy(false);
      running.current = false;
    }
  }
  const currentHref = read?.public
    ? recipeSourceHref(
        { id: read.public.subject.id, label: pickText(read.public.subject.labels, locale).text },
        locale,
        visit ?? { context },
      )
    : sourceHref;
  const returnedRow = rows.find(
    (row) => row.id === latestCorrectionRow && row.source && row.result?.ok && row.returnVisit,
  );
  const returnOccurrence: RecipeOccurrence | undefined =
    returnedRow?.source && id
      ? {
          property: returnedRow.source.property.id,
          statement: returnedRow.source.id,
          holder: id,
        }
      : undefined;
  const acknowledgedReturnHref =
    returnedRow?.returnVisit && !visit?.returnUnsupported
      ? recipeCurrentReturnHref(
          visit?.returnHref ?? currentHref,
          {
            recipe: id ?? read?.public?.subject.id ?? '',
            context: visit?.context ?? context,
            ...(visit?.realm ? { realm: visit.realm } : {}),
            ...(returnOccurrence ? { occurrence: returnOccurrence } : {}),
            focus: returnedRow.sourceFocus ?? 'pointer',
            visit: returnedRow.returnVisit,
          },
          locale,
        )
      : undefined;
  const contextLabel =
    context === candidateContext ? m.recipe_visit_context_global({}, o) : m.recipe_visit_context_selected({}, o);
  const guest = !!id && session === 'signed-out';
  const guestRecipe =
    guest && read?.public
      ? { id: read.public.subject.id, label: pickText(read.public.subject.labels, locale).text }
      : undefined;
  const Workspace = id ? 'div' : 'form';
  const editor = (
    <article className="mx-auto min-w-0 w-full max-w-4xl space-y-6 px-4 py-8 [overflow-wrap:anywhere] sm:px-6">
      <div ref={readingHeader} className="min-w-0 space-y-2 border-b border-border pb-3">
        {id && read && releasedRecipe && currentHref ? (
          <WorkIdentity
            summary={releasedRecipe?.summary}
            heading="h1"
            subject={releasedRecipe.subject}
            release={read.release}
            locale={locale}
            href={currentHref}
            name={m.recipe_edit({}, o)}
            actions={<span>{contextLabel}</span>}
            help={<p>{m.recipe_review_intro({}, o)}</p>}
          >
            {currentFields.length > 0 && (
              <WorkSections
                compact
                title={m.recipe_edit({}, o)}
                locale={locale}
                sections={[
                  { id: termsId + '-current', label: m.recipe_review_current({}, o) },
                  {
                    id: termsId + '-proposed',
                    label: guest ? m.character_add_fact({}, o) : m.recipe_review_statement({}, o),
                  },
                ]}
              />
            )}
          </WorkIdentity>
        ) : (
          <>
            <PageHeading tabIndex={-1}>{id ? m.recipe_edit({}, o) : m.recipe_title({}, o)}</PageHeading>
            {id && <p>{contextLabel}</p>}
            {id && currentHref && (
              <a className={`${recipeActionClassName} inline-flex items-center underline`} href={currentHref}>
                {draftRead ? m.candidate_view_public({}, o) : m.recipe_visit_return({}, o)}
              </a>
            )}
          </>
        )}
        {returnedRow && (
          <div className="space-y-2" data-recipe-current-return="">
            {acknowledgedReturnHref ? (
              <a
                className={`${recipeActionClassName} inline-flex items-center underline`}
                href={acknowledgedReturnHref}
              >
                {m.recipe_visit_return({}, o)}
              </a>
            ) : (
              <p role="status">{m.recipe_return_unsupported({}, o)}</p>
            )}
          </div>
        )}
      </div>
      {!id && (
        <a
          className={buttonVariants({ variant: 'outline', className: recipeActionClassName })}
          href={`/${locale}/search${terms[0]?.label.trim() ? `?q=${encodeURIComponent(terms[0].label.trim())}` : ''}`}
        >
          {m.catalogue_create_search({}, o)}
        </a>
      )}
      {((observesCreate && !created) ||
        (session !== 'signed-in' && !guest) ||
        query.isPending ||
        query.isFetching ||
        readUnavailable ||
        (read && selectedOccurrence && !occurrenceAvailable) ||
        (read && read.fields.length === 0)) && (
        <section className="min-w-0 space-y-3 rounded-xl bg-muted/20 p-4 sm:p-5">
          {observesCreate && !created ? (
            <CreateAuthorityStatus
              locale={locale}
              authority={observedAuthority}
              href={`/${locale}/catalogue/recipe`}
              {...(eligibilityQuery.isPending || eligibilityQuery.isFetching ? { pending: true } : {})}
              onRetry={() => {
                void refreshCreateEligibility();
              }}
            />
          ) : session !== 'signed-in' && !guest ? (
            <p role="status">
              {session === 'signed-out' ? m.catalogue_create_signed_out({}, o) : m.candidate_loading({}, o)}
            </p>
          ) : null}
          {(query.isPending || query.isFetching) && <p role="status">{m.candidate_loading({}, o)}</p>}
          {readUnavailable && (
            <div ref={unavailableReading} tabIndex={-1} className="space-y-3">
              {retirement === 'changed' ? (
                <p role="alert">{m.recipe_materials_changed({}, o)}</p>
              ) : query.data && !query.data.ok && query.data.reason === 'unsupported-context' ? (
                <RecipeVisitNotice
                  locale={locale}
                  sourceHref={sourceHref}
                  globalHref={sourceHref ? `${sourceHref.split('?')[0]}/recipe?context=${candidateContext}` : undefined}
                />
              ) : retirement === 'concealed' || (query.data && !query.data.ok && query.data.reason === 'concealed') ? (
                <p role="alert">{m.catalogue_create_concealed({}, o)}</p>
              ) : (
                <EditorFailure locale={locale} reason="unavailable" />
              )}
              <Button className={recipeActionClassName} type="button" disabled={busy} onClick={() => void retryRead()}>
                {m.correction_reload({}, o)}
              </Button>
            </div>
          )}
          {read && selectedOccurrence && !occurrenceAvailable && (
            <p role="status">{m.recipe_visit_occurrence_missing({}, o)}</p>
          )}
          {read && read.fields.length === 0 && (
            <p ref={emptyReading} tabIndex={-1} role="status">
              {m.recipe_empty({}, o)}
            </p>
          )}
        </section>
      )}
      {created ? (
        <section className="min-w-0 space-y-4 rounded-xl bg-muted/20 p-4 sm:p-6">
          <p role="status">{m.recipe_created({}, o)}</p>
          {created.reader.state === 'ready' ? (
            <a className={buttonVariants({ className: recipeActionClassName })} href={created.reader.href}>
              {m.candidate_view_public({}, o)}
            </a>
          ) : (
            <>
              <p>
                {created.reader.state === 'concealed'
                  ? m.catalogue_create_concealed({}, o)
                  : m.catalogue_create_reader_unavailable({}, o)}
              </p>
              <Button
                className={recipeActionClassName}
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!lifetime.active()) return;
                  if (running.current) return;
                  running.current = true;
                  setBusy(true);
                  try {
                    const reader = await transport.read(created.id);
                    if (!lifetime.active()) return;
                    setCreated({ ...created, reader });
                  } catch {
                    if (!lifetime.active()) return;
                    setCreated({ ...created, reader: { state: 'unavailable' } });
                  } finally {
                    if (!lifetime.active()) return;
                    setBusy(false);
                    running.current = false;
                  }
                }}
              >
                {m.catalogue_retry_loading_result({}, o)}
              </Button>
            </>
          )}
          <a
            className={buttonVariants({ variant: 'outline', className: recipeActionClassName })}
            href={
              catalogueEntries.recipe({
                id: created.id,
                label:
                  created.reader.state === 'ready' ? (created.reader.identity?.label ?? createdLabel) : createdLabel,
                locale,
              }).href
            }
          >
            {m.recipe_continue({}, o)}
          </a>
        </section>
      ) : (
        draftRead &&
        (!id || draftRead.fields.length > 0 || rows.length > 0) && (
          <Workspace
            ref={(node: HTMLDivElement | HTMLFormElement | null) => {
              workspace.current = node;
            }}
            onChangeCapture={(event) => {
              const target = event.target as HTMLElement;
              const ids = new Set([
                target.id,
                ...Array.from(target.closest('section')?.querySelectorAll('[role="group"]') ?? [])
                  .filter((group) => group.contains(target))
                  .map((group) => group.id),
              ]);
              clearCorrections((error) => !!error.target && ids.has(error.target));
            }}
            className="flex min-w-0 flex-col gap-6"
            noValidate={!id}
            onSubmit={(event) => {
              if (id) return;
              event.preventDefault();
              if (!isReadEpochCurrent(readEpoch)) return;
              void create();
            }}
          >
            {!id && (
              <fieldset
                disabled={locked || session !== 'signed-in'}
                className={`${recipePanelControlsClassName} min-w-0 space-y-5`}
              >
                <legend className="mb-4 font-semibold">{m.catalogue_create_terms({}, o)}</legend>
                {terms.map((term, index) => (
                  <fieldset key={term.id} id={`${termsId}-${term.id}`} className="min-w-0 space-y-3">
                    <legend className="sr-only">{term.language || m.catalogue_create_language({}, o)}</legend>
                    <CatalogueNameFields
                      term={term}
                      locale={locale}
                      additional={index > 0}
                      control={(field) => `${termsId}-${field}-${term.id}`}
                      feedback={(target) => recipeInvalid(corrections, target)}
                      onChange={(field, value) =>
                        setTerms((previous) =>
                          previous.map((item) => (item.id === term.id ? { ...item, [field]: value } : item)),
                        )
                      }
                    />
                    {index > 0 && (
                      <CreateSubjectLanguageRemove
                        locale={locale}
                        populated={!!(term.language || term.label || term.description || term.aliases)}
                        rowId={`${termsId}-${term.id}`}
                        focusId={terms[index + 1] ? `${termsId}-language-${terms[index + 1]!.id}` : `${termsId}-add`}
                        disabled={locked || session !== 'signed-in'}
                        onRemove={() => {
                          if (locked || running.current || pending.current || session !== 'signed-in') return false;
                          setTerms((previous) => previous.filter((value) => value.id !== term.id));
                          clearCorrections((error) => error.owner === `term-${term.id}`);
                          return true;
                        }}
                      />
                    )}
                  </fieldset>
                ))}
                <Button
                  id={`${termsId}-add`}
                  className={recipeActionClassName}
                  type="button"
                  variant="outline"
                  disabled={locked || session !== 'signed-in'}
                  onClick={(event) => {
                    if (!termAdditionAllowed()) return;
                    const id = nextTermId.current++;
                    setTerms((previous) => [
                      ...previous,
                      { id, language: '', label: '', description: '', aliases: '' },
                    ]);
                    focusAddedLanguage(
                      event,
                      `${termsId}-language-${id}`,
                      () => termAdditionAllowed() && fieldAdmission.current.terms.some((term) => term.id === id),
                    );
                  }}
                >
                  {m.catalogue_create_add_language({}, o)}
                </Button>
              </fieldset>
            )}
            {id && read && releasedRecipe && currentFields.length > 0 && (
              <section className="min-w-0 space-y-3" aria-label={m.recipe_review_current({}, o)}>
                <ContentItemHeading
                  id={termsId + '-current'}
                  tabIndex={-1}
                  level={2}
                  className={`${workSectionTarget} text-xl font-semibold`}
                >
                  {m.recipe_review_current({}, o)}
                </ContentItemHeading>
                <RecipeCookingList
                  readMethod={transport.readMethod}
                  key={JSON.stringify([
                    id,
                    context,
                    locale,
                    lifetime.generation,
                    readEpoch,
                    query.dataUpdatedAt,
                    working?.serial,
                  ])}
                  materials={
                    initialReading?.public &&
                    transport.readMaterials &&
                    !materialPreviewComplete(initialReading, initialReading.public) &&
                    !read.materialSelection?.complete
                      ? {
                          recipe: initialReading.public,
                          locale,
                          read: transport.readMaterials,
                          render: (source, related) => (
                            <NativeDisclosure
                              label={
                                <span className="inline-flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 text-base">
                                  <CandidateValue
                                    snak={source}
                                    related={related}
                                    locale={locale}
                                    link={IngredientName}
                                  />
                                  {source.qualifiers
                                    .filter((part) => part.property.id === 'wdt:P1114')
                                    .map((part, i) => (
                                      <span key={i} className="font-normal tabular-nums">
                                        <CandidateValue
                                          snak={part}
                                          related={related}
                                          locale={locale}
                                          link={IngredientName}
                                        />
                                      </span>
                                    ))}
                                </span>
                              }
                            >
                              <RecipeOccurrenceValue
                                source={source}
                                related={related}
                                release={read.release}
                                locale={locale}
                              />
                            </NativeDisclosure>
                          ),
                          retire: (reason) => {
                            if (
                              !lifetime.active() ||
                              !isReadEpochCurrent(readEpoch) ||
                              fieldAdmission.current.read !== read
                            )
                              return;
                            readFocus.current = { epoch: readEpoch, active: lifetime.active };
                            setIngredients(undefined);
                            setRetired({ epoch: readEpoch, reason });
                          },
                          apply: (selection) => {
                            if (
                              !lifetime.active() ||
                              !isReadEpochCurrent(readEpoch) ||
                              fieldAdmission.current.read !== read
                            )
                              return;
                            setIngredients({
                              source: initialReading,
                              epoch: readEpoch,
                              applied: withRecipeMaterials(initialReading, selection),
                              serial: (working?.serial ?? 0) + 1,
                            });
                          },
                        }
                      : undefined
                  }
                  read={read}
                  locale={locale}
                  showOriginal={(statement) => {
                    const target = workspace.current?.querySelector<HTMLElement>(
                      `[data-recipe-current-statement="${statement}"]`,
                    );
                    target?.focus();
                    target?.scrollIntoView({ block: 'center' });
                  }}
                />
                <div className="min-w-0 divide-y divide-border">
                  {currentFields.map((field) => (
                    <section key={field} className="min-w-0">
                      <ContentItemFrame
                        as="div"
                        className="grid min-w-0 items-baseline gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] sm:gap-5"
                      >
                        <ContentItemHeading
                          id={`${termsId}-current-${field}`}
                          level={3}
                          lang={pickText(read.release.properties[field]?.labels ?? {}, locale).lang ?? undefined}
                          className="min-w-0 text-sm font-semibold text-muted-foreground wrap-anywhere"
                        >
                          {name(field)}
                        </ContentItemHeading>
                        <div className="min-w-0 space-y-4">
                          {!releasedRecipe.subject.statements[field]?.length && (
                            <p className="text-sm text-muted-foreground">
                              {field === materialProperty &&
                              !(read.materialSelection?.complete ?? materialPreviewComplete(read, releasedRecipe))
                                ? m.recipe_cook_partial({}, o)
                                : m.facts_no_value({}, o)}
                            </p>
                          )}
                          {(releasedRecipe.subject.statements[field] ?? []).map((source) => {
                            const gated = spoilerLevel(source) > defaultReader.spoilerLevel;
                            const content = (
                              <div
                                className={`${recipePanelControlsClassName} flex min-w-0 flex-col items-start gap-3 sm:flex-row`}
                              >
                                <div
                                  data-content-item-slot="preview"
                                  className="min-w-0 [overflow-wrap:anywhere] sm:flex-1"
                                >
                                  <RecipeOccurrenceValue
                                    source={source}
                                    related={releasedRecipe.related}
                                    release={read.release}
                                    locale={locale}
                                  />
                                </div>
                                {read.fields.includes(field) &&
                                  (guestRecipe ? (
                                    <CorrectionEntry
                                      label={m.recipe_correct({}, o)}
                                      className={recipeActionClassName}
                                      returnTo={recipeCorrectionHref(guestRecipe, locale, {
                                        ...(visit ?? { context }),
                                        occurrence: { holder: guestRecipe.id, property: field, statement: source.id },
                                      })}
                                    />
                                  ) : (
                                    <Button
                                      data-content-item-slot="actions"
                                      type="button"
                                      variant="outline"
                                      className={recipeActionClassName}
                                      disabled={
                                        session !== 'signed-in' || rows.some((row) => row.source?.id === source.id)
                                      }
                                      onClick={(event) => {
                                        const current = fieldAdmission.current;
                                        if (
                                          !lifetime.active() ||
                                          !isReadEpochCurrent(readEpoch) ||
                                          !current.read ||
                                          current.read !== read ||
                                          current.session !== 'signed-in' ||
                                          !current.read.fields.includes(field) ||
                                          current.rows.some((row) => row.source?.id === source.id)
                                        )
                                          return;
                                        const admittedSource = (
                                          current.read.public?.subject.statements[field] ?? []
                                        ).find((statement) => statement.id === source.id);
                                        const definition = current.read.release.properties[field];
                                        if (!admittedSource || !definition) return;
                                        const row = {
                                          id: crypto.randomUUID(),
                                          source: admittedSource,
                                          sourceFocus:
                                            event.detail === 0 ? ('keyboard' as const) : ('pointer' as const),
                                          definition: structuredClone(definition),
                                          statement: statementInput(admittedSource),
                                        };
                                        current.rows = [...current.rows, row];
                                        setLatestCorrectionRow(row.id);
                                        orientSourceCorrection(
                                          row.id,
                                          admittedSource.id,
                                          readEpoch,
                                          event.currentTarget,
                                          event.detail === 0,
                                        );
                                        setRows(current.rows);
                                      }}
                                    >
                                      {m.recipe_correct({}, o)}
                                    </Button>
                                  ))}
                              </div>
                            );
                            return (
                              <div
                                key={source.id}
                                className={workSectionTarget}
                                {...(!gated ? { tabIndex: -1, 'data-recipe-current-statement': source.id } : {})}
                              >
                                {gated ? (
                                  <SpoilerBlur
                                    defer
                                    label={m.subject_spoiler_show({}, o)}
                                    hideLabel={m.subject_spoiler_hide({}, o)}
                                  >
                                    {content}
                                  </SpoilerBlur>
                                ) : (
                                  content
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </ContentItemFrame>
                    </section>
                  ))}
                </div>
              </section>
            )}
            {guestRecipe ? (
              <div id={termsId + '-proposed'} tabIndex={-1} className={workSectionTarget}>
                <CorrectionEntry
                  label={m.character_add_fact({}, o)}
                  className={recipeActionClassName}
                  returnTo={recipeCorrectionHref(guestRecipe, locale, visit ?? { context })}
                />
              </div>
            ) : (
              <section className="min-w-0 space-y-4" aria-label={m.recipe_review_statement({}, o)}>
                <div className="min-w-0 space-y-2">
                  <ContentItemHeading
                    id={id ? termsId + '-proposed' : undefined}
                    tabIndex={id ? -1 : undefined}
                    level={2}
                    className={
                      id
                        ? `${workSectionTarget} border-t border-border pt-5 text-xl font-semibold`
                        : 'text-lg font-semibold'
                    }
                  >
                    {m.recipe_review_statement({}, o)}
                  </ContentItemHeading>
                  <p className="max-w-prose text-sm text-muted-foreground">{m.recipe_ingredients_help({}, o)}</p>
                </div>
                {rows.map((row) => (
                  <RecipeField
                    key={row.id}
                    row={row}
                    feedbackId={recipeRowId(termsId, row.id)}
                    corrections={corrections}
                    clearCorrection={(target) => clearCorrections((error) => error.target === target)}
                    read={draftRead}
                    currentRead={read}
                    readEpoch={readEpoch}
                    isReadEpochCurrent={isReadEpochCurrent}
                    locale={locale}
                    search={search}
                    disabled={locked || session !== 'signed-in'}
                    editAllowed={() => fieldEditAllowed(row.id)}
                    removalAllowed={() => !running.current && !pending.current && !locked && !created}
                    transport={transport}
                    refreshDefinitions={() => refreshCurrentDefinitions(readEpoch)}
                    onState={(patch) => {
                      const returnVisit = patch.result?.ok ? crypto.randomUUID() : undefined;
                      setRows((previous) =>
                        previous.map((entry) =>
                          entry.id === row.id
                            ? {
                                ...entry,
                                ...patch,
                                ...(returnVisit ? { returnVisit } : {}),
                              }
                            : entry,
                        ),
                      );
                    }}
                    {...(review ? { review } : {})}
                    onChange={(update) => {
                      if (!fieldEditAllowed(row.id)) return;
                      const current = fieldAdmission.current.rows.find((entry) => entry.id === row.id)!;
                      const next = update(current);
                      if (next === current) return;
                      if (next.statement.value.type !== current.statement.value.type) {
                        const prefix = `${recipeRowId(termsId, row.id)}-fact-`;
                        clearCorrections((error) => !!error.target?.startsWith(prefix));
                      }
                      fieldAdmission.current.rows = fieldAdmission.current.rows.map((entry) =>
                        entry.id === row.id ? next : entry,
                      );
                      setRows((previous) => previous.map((entry) => (entry.id === row.id ? update(entry) : entry)));
                    }}
                    onOriginal={(original) => {
                      if (!fieldEditAllowed(row.id)) return;
                      setRows((previous) =>
                        previous.map((entry) => (entry.id === row.id ? { ...entry, original } : entry)),
                      );
                    }}
                    onRemove={() => {
                      if (
                        !lifetime.active() ||
                        !isReadEpochCurrent(readEpoch) ||
                        running.current ||
                        pending.current ||
                        locked ||
                        created
                      )
                        return;
                      setRows((previous) => previous.filter((entry) => entry.id !== row.id));
                      clearCorrections((error) => error.owner === recipeRowId(termsId, row.id));
                    }}
                  />
                ))}
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
                  <Field className="w-full min-w-0 sm:flex-1">
                    <FieldLabel htmlFor={`${termsId}-recipe-field`}>{m.character_add_fact({}, o)}</FieldLabel>
                    <Select
                      disabled={locked}
                      value={selectedAdditionalField === '' ? null : selectedAdditionalField}
                      onValueChange={(nextSelectValue) => setProperty(nextSelectValue ?? '')}
                    >
                      <SelectTrigger
                        id={`${termsId}-recipe-field`}
                        className="w-full min-w-0 relative z-10 [&:focus-visible]:outline-2 [&:focus-visible]:outline-offset-2 [&:focus-visible]:outline-ring"
                        aria-describedby={withdrawnChoice ? `${termsId}-recipe-field-stale` : undefined}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                          {offeredAdditionalFields.map((field) => (
                            <SelectItem key={field} value={field}>
                              {name(field)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  {withdrawnChoice && (
                    <p id={`${termsId}-recipe-field-stale`} role="status">
                      {m.correction_stale({}, o)}
                    </p>
                  )}
                  <Button
                    type="button"
                    className={recipeActionClassName}
                    variant="outline"
                    disabled={locked || session !== 'signed-in' || !selectedAdditionalField}
                    onClick={(event) => {
                      const current = fieldAdmission.current;
                      if (
                        !lifetime.active() ||
                        !isReadEpochCurrent(readEpoch) ||
                        !current.read ||
                        current.locked ||
                        current.created ||
                        current.session !== 'signed-in' ||
                        running.current ||
                        pending.current ||
                        current.property !== property
                      )
                        return;
                      if (!availableAdditionalFields(current.read, current.rows).includes(property)) return;
                      const definition = current.read.release.properties[property];
                      if (!definition) return;
                      const row = newRow(property, definition);
                      orientAddition(row.id, event.currentTarget, event.detail === 0);
                      current.rows = [...current.rows, row];
                      current.property = '';
                      setRows((previous) => [...previous, row]);
                      setProperty('');
                    }}
                  >
                    {m.correction_add({}, o)}
                  </Button>
                </div>
              </section>
            )}
            {!id && (
              <section
                className="min-w-0 space-y-4 border-t border-border pt-5"
                aria-label={m.recipe_review_title({}, o)}
              >
                {failure && (failure.reason !== 'invalid' || corrections.length > 0) && (
                  <div role="alert" className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                    <p>
                      {failure.reason === 'conflict'
                        ? m.catalogue_create_conflict({}, o)
                        : failure.reason === 'invalid'
                          ? m.catalogue_create_invalid({}, o)
                          : failure.reason === 'denied'
                            ? m.catalogue_create_denied({}, o)
                            : failure.reason === 'signed-out'
                              ? m.catalogue_create_signed_out({}, o)
                              : m.catalogue_create_uncertain({}, o)}
                    </p>
                    {corrections.length > 0 && (
                      <ul aria-label={m.correction_errors({}, o)} className="list-disc space-y-2 ps-5">
                        {corrections.map((error) => (
                          <li id={error.id} key={error.id}>
                            {error.target ? (
                              <a
                                href={`#${error.target}`}
                                className="underline underline-offset-4"
                                onClick={(event) => {
                                  event.preventDefault();
                                  if (lifetime.active())
                                    focusRecipeCorrection(event.currentTarget.ownerDocument, error.target!);
                                }}
                              >
                                {error.label}
                              </a>
                            ) : (
                              <p>{error.label}</p>
                            )}
                            <p>{error.instruction}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                    {failure.reason === 'conflict' && (
                      <Button
                        className={recipeActionClassName}
                        type="button"
                        onClick={() => {
                          if (!pendingUncertain.current) pending.current = null;
                          setFailure(undefined);
                        }}
                      >
                        {m.catalogue_create_review_new({}, o)}
                      </Button>
                    )}
                    {failure.refreshDefinitions && (
                      <Button
                        className={recipeActionClassName}
                        type="button"
                        disabled={busy}
                        onClick={() => void reviewCurrentDefinitions()}
                      >
                        {m.catalogue_create_review_new({}, o)}
                      </Button>
                    )}
                  </div>
                )}
                {createReview && draftRead && (
                  <RecipeCreateReview
                    terms={createReview.terms}
                    rows={rows.map((row) => ({
                      id: row.id,
                      statement: recipeEvidence(row.statement),
                      definition: row.definition,
                      original: row.original,
                    }))}
                    read={{
                      release: draftRead.release,
                      source: null,
                      public: { related: draftRead.public?.related ?? {}, subject: { type: 'schema:Recipe' } },
                    }}
                    locale={locale}
                    stale={!createReviewCurrent}
                    editTerm={(language, field) => {
                      const matchingRows = terms.filter((row) => row.language.trim() === language);
                      const [term] = matchingRows;
                      if (!term || matchingRows.length !== 1 || locked) return undefined;
                      return () => {
                        if (!lifetime.active()) return;
                        setCreateReview(undefined);
                        focusRecipeCorrection(
                          workspace.current?.ownerDocument ?? document,
                          `${termsId}-${field}-${term.id}`,
                        );
                      };
                    }}
                    onJump={(target) => {
                      if (!lifetime.active()) return;
                      setCreateReview(undefined);
                      focusRecipeCorrection(workspace.current?.ownerDocument ?? document, recipeRowId(termsId, target));
                    }}
                  />
                )}
                <CreateSubjectActions name={createReviewCurrent ? undefined : terms[0]?.label}>
                  {!pending.current && (
                    <Button
                      type="button"
                      variant="outline"
                      className={recipeActionClassName}
                      disabled={
                        busy ||
                        session !== 'signed-in' ||
                        eligibilityBlocksNewCreate ||
                        failure?.reason === 'conflict' ||
                        failure?.refreshDefinitions === true
                      }
                      onClick={() => prepareCreateReview()}
                    >
                      {m.recipe_review({}, o)}
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="lg"
                    className="ui-control-lg self-start"
                    disabled={
                      busy ||
                      session !== 'signed-in' ||
                      (eligibilityBlocksNewCreate && !(pending.current && pendingUncertain.current)) ||
                      failure?.reason === 'conflict' ||
                      (failure?.refreshDefinitions === true && !(pending.current && pendingUncertain.current)) ||
                      (!(pending.current && pendingUncertain.current) && !createReviewCurrent)
                    }
                  >
                    {busy
                      ? m.catalogue_create_saving({}, o)
                      : pending.current
                        ? m.catalogue_create_retry({}, o)
                        : m.recipe_title({}, o)}
                  </Button>
                </CreateSubjectActions>
              </section>
            )}
          </Workspace>
        )
      )}
      <RecipeNavigationGuard active={lifetime.active()} dirty={draftDirty} pending={pendingWrite} />
    </article>
  );
  return id ? <ShoppingWorkspace locale={locale}>{editor}</ShoppingWorkspace> : editor;
}

function RecipeItemPart({
  part,
  release,
  related,
  locale,
  search,
  disabled,
  change,
}: {
  part: SnakInput;
  release: Ready['release'];
  related: NonNullable<Ready['public']>['related'] | undefined;
  locale: string;
  search: EntityPickerSearch;
  disabled: boolean;
  change: (value: SnakInput['value']) => void;
}) {
  const o = { locale: locale as never };
  const [picked, setPicked] = useState<EntityPickerSubject[]>([]);
  const property = part.property.id;
  const selected =
    picked.length > 0
      ? picked
      : part.value.type === 'value' && typeof part.value.content === 'string' && part.value.content
        ? [
            {
              id: part.value.content,
              title:
                pickText(related?.[part.value.content]?.labels ?? {}, locale).text || m.subject_value_unlabelled({}, o),
              types: [],
              typeLabel: '',
              cover: null,
            },
          ]
        : [];
  return (
    <EntityPicker
      disabled={disabled}
      label={pickText(release.properties[property]?.labels ?? {}, locale).text || property}
      value={selected}
      search={mapPicker(search, (items) =>
        items.filter((entry) => entry.types.some((type) => recipeTarget(release, property, type))),
      )}
      src={coverSrc}
      onValueChange={(items) => {
        setPicked(items);
        change({ type: 'value', content: items[0]?.id ?? '' });
      }}
    />
  );
}

const RecipeField = catalogueEditor(RecipeFieldLive);

function RecipeFieldLive({
  row,
  feedbackId,
  corrections,
  clearCorrection,
  read,
  currentRead,
  readEpoch,
  isReadEpochCurrent,
  locale,
  search,
  disabled,
  editAllowed,
  removalAllowed,
  transport,
  refreshDefinitions,
  review,
  onState,
  onChange,
  onOriginal,
  onRemove,
}: {
  row: Row;
  feedbackId: string;
  corrections: RecipeCorrection[];
  clearCorrection: (target: string) => void;
  read: Ready;
  currentRead: Ready | undefined;
  readEpoch: number;
  isReadEpochCurrent: (epoch: number) => boolean;
  locale: string;
  search: EntityPickerSearch;
  disabled: boolean;
  editAllowed: () => boolean;
  removalAllowed: () => boolean;
  transport: RecipeTransport;
  refreshDefinitions: () => Promise<boolean>;
  review?: (property: string, slot: CandidateSlot | undefined, session?: string) => CandidateTransport;
  onState: (patch: Pick<Row, 'command' | 'result' | 'uncertain'>) => void;
  onChange: (update: (current: Row) => Row) => void;
  onRemove: () => void;
  onOriginal: (original: boolean) => void;
}) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const fieldId = feedbackId;
  const property = row.statement.property.id;
  const currentDefinition = currentRead?.release.properties[property];
  const matchesCurrentDefinition = !!currentRead && rowMatchesCurrentDefinition(row, currentRead);
  const currentSource =
    !row.source ||
    (!!currentRead &&
      (currentRead.public?.subject.statements[property] ?? []).some(
        (statement) => statement.id === row.source!.id && JSON.stringify(statement) === JSON.stringify(row.source),
      ));
  const proposalAvailable = !currentRead?.actions || correctionProposalAvailability(currentRead.actions) === 'allowed';
  const reviewRequired = !matchesCurrentDefinition || !currentSource || !proposalAvailable;
  const definition = matchesCurrentDefinition ? currentDefinition! : row.definition;
  const label = pickText(currentDefinition?.labels ?? row.definition.labels, locale).text || property;
  const [authored, setAuthored] = useState<AuthoredField | undefined>(() => row.authored);
  const [picked, setPicked] = useState<EntityPickerSubject[]>(() => row.picked ?? []);
  const [busy, setBusy] = useState(false);
  const result = row.result;
  const [reviewing, setReviewing] = useState(false);
  const [focusReference, setFocusReference] = useState<{ index: number; nonce: number }>();
  const [statementReview, setStatementReview] = useState<string>();
  const statementReviewFingerprint = JSON.stringify([row.statement, row.original === true, readEpoch]);
  const statementReviewCurrent = statementReview === statementReviewFingerprint;
  const running = useRef(false);
  const command = row.command;
  const wasUncertain = !!command && row.uncertain === true;
  const frozen = disabled || busy || !!command || result?.ok === true || reviewRequired;
  const removalLocked = disabled || busy || !!command || result?.ok === true || row.uncertain === true;
  const section = useRef<HTMLElement>(null);
  const editing = useRef({ row, authored, frozen, editAllowed });
  editing.current = { row, authored, frozen, editAllowed };
  const canEdit = () =>
    lifetime.active() &&
    isReadEpochCurrent(readEpoch) &&
    !running.current &&
    !editing.current.frozen &&
    editing.current.row.id === row.id &&
    editing.current.editAllowed() &&
    !!section.current?.isConnected;
  const changeRow = (update: (current: Row) => Row) => {
    editing.current.row = update(editing.current.row);
    onChange(update);
  };
  const changePart = (part: 'value' | 'references', update: (current: Row) => Row) => {
    if (!canEdit() || editing.current.row.statement[part] !== row.statement[part]) return false;
    changeRow((current) => (current.statement[part] === row.statement[part] ? update(current) : current));
    return true;
  };
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreRemovalFocus = useRef(false);
  const [removingId, setRemovingId] = useState<string>();
  const confirmingRemoval = removingId === row.id;
  // A queued confirmation must use the current lock and stable row, even after a submit or retirement.
  const removal = useRef({ locked: removalLocked, id: row.id, onRemove, removalAllowed });
  removal.current = { locked: removalLocked, id: row.id, onRemove, removalAllowed };
  const canRemove = () =>
    lifetime.active() &&
    !running.current &&
    !removal.current.locked &&
    removal.current.id === row.id &&
    removal.current.removalAllowed();
  useLayoutEffect(() => {
    if (removalLocked || !lifetime.active()) return;
    if (confirmingRemoval) cancelButton.current?.focus();
    else if (restoreRemovalFocus.current) {
      removeTrigger.current?.focus();
      restoreRemovalFocus.current = false;
    }
  }, [confirmingRemoval, removalLocked, lifetime]);
  const cancelRemoval = () => {
    if (!canRemove()) return;
    restoreRemovalFocus.current = true;
    setRemovingId(undefined);
  };
  const remove = () => {
    const root = section.current;
    if (!canRemove() || !root?.isConnected) return;
    const controls = [
      ...(root.parentElement?.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [tabindex="0"], [contenteditable="true"]',
      ) ?? []),
    ];
    const first = controls.findIndex((control) => root.contains(control));
    const last = controls.findLastIndex((control) => root.contains(control));
    [...controls.slice(last + 1), ...controls.slice(0, first).reverse()]
      .find(
        (control) =>
          !control.matches(':disabled, [aria-disabled="true"], [type="hidden"]') &&
          !control.closest('[hidden], [inert]'),
      )
      ?.focus();
    removal.current.onRemove();
  };
  const hasValue = (value: unknown): boolean => {
    if (typeof value === 'string') return !!value.trim();
    if (value == null) return false;
    if (typeof value === 'object') return Object.values(value).some(hasValue);
    return true;
  };
  const populatedPart = (part: StatementInput | StatementInput['references'][number]['parts'][number]) =>
    part.value.type !== 'value' || hasValue(part.value.content);
  const populated =
    (authored
      ? hasDocumentContent(authored.document) || !!authored.language.trim() || !!authored.licence.trim()
      : populatedPart(row.statement)) ||
    !!row.original ||
    !!picked.length ||
    row.statement.qualifiers?.some(populatedPart) ||
    row.statement.references.some((reference) => reference.parts.some(populatedPart));
  const updateAuthored = (patch: Partial<AuthoredField>, expected?: AuthoredField) => {
    if (!canEdit()) return;
    const current = editing.current.authored;
    // A document callback can outlive a language/citation edit, but never its own replacement.
    if (
      expected
        ? !current || (Object.keys(patch) as (keyof AuthoredField)[]).some((key) => current[key] !== expected[key])
        : !!current
    )
      return;
    const next = { ...(current ?? newAuthoredField()), ...patch };
    clearCorrection(`${fieldId}-replace`);
    if (patch.document) clearCorrection(`${fieldId}-document`);
    editing.current.authored = next;
    setAuthored(next);
    changeRow((entry) => ({
      ...entry,
      authored: next,
      statement: { ...entry.statement, value: authoredFieldValue(next) },
    }));
  };
  const slot = candidateSlotForStatement(row.statement, read.release);
  function prepareStatementReview() {
    if (!lifetime.active() || running.current || reviewRequired || !!command || result?.ok === true) return;
    setStatementReview(statementReviewFingerprint);
  }
  async function submit() {
    if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
    const exactReplay = !!command && wasUncertain;
    if ((!currentRead?.public && !exactReplay) || running.current || (reviewRequired && !wasUncertain)) return;
    if (!exactReplay && !command && statementReview !== statementReviewFingerprint) {
      prepareStatementReview();
      return;
    }
    const pending = command ?? {
      id: currentRead!.public!.subject.id,
      statement: recipeEvidence(structuredClone(row.statement)),
      key: crypto.randomUUID(),
    };
    onState({ command: pending, result: undefined, uncertain: true });
    running.current = true;
    setBusy(true);
    try {
      const next = await transport.propose(pending, wasUncertain);
      if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
      onState({
        command: next.ok ? undefined : pending,
        result: next,
        uncertain: next.ok ? false : wasUncertain || next.reason === 'unavailable',
      });
      if (next.ok) await refreshDefinitions();
    } catch {
      if (!lifetime.active() || !isReadEpochCurrent(readEpoch)) return;
      onState({ command: pending, result: { ok: false, reason: 'unavailable' }, uncertain: true });
    } finally {
      if (!lifetime.active()) return;
      setBusy(false);
      running.current = false;
    }
  }
  async function reviewCurrentDefinitions() {
    if (!lifetime.active() || !isReadEpochCurrent(readEpoch) || running.current || !result || result.ok) return;
    if (row.uncertain && !result.refreshDefinitions) return;
    if (result.reason !== 'stale' && !result.refreshDefinitions) {
      onState({ command: undefined, result: undefined, uncertain: false });
      return;
    }
    running.current = true;
    setBusy(true);
    try {
      if (await refreshDefinitions()) {
        if (!lifetime.active()) return;
        onState(row.uncertain ? { result: undefined } : { command: undefined, result: undefined, uncertain: false });
      }
    } finally {
      if (!lifetime.active()) return;
      setBusy(false);
      running.current = false;
    }
  }
  return (
    <section ref={section} id={fieldId} className="min-w-0 scroll-mt-24">
      <ContentItemFrame as="div" className={recipePanelClassName}>
        <ContentItemHeading id={`${fieldId}-heading`} level={3} tabIndex={-1} className="max-w-prose font-semibold">
          {label}
        </ContentItemHeading>
        <fieldset
          data-content-item-slot="preview"
          disabled={frozen}
          className={`${recipePanelControlsClassName} min-w-0 space-y-4`}
        >
          <StatementFields
            creation={!row.source}
            localDraft
            focusReference={focusReference}
            stablePartAddresses
            heading="h4"
            draft={row.statement}
            current={
              {
                release: read.release,
                source: row.source ?? null,
                public: {
                  related: currentRead?.public?.related ?? {},
                  subject: { type: currentRead?.public?.subject.type ?? 'schema:Recipe' },
                },
              } satisfies StatementFieldsRead
            }
            locale={locale}
            feedback={
              {
                id: fieldId,
                errors: corrections
                  .filter((error) => error.owner === fieldId && !!error.target)
                  .map((error) => ({
                    id: error.id,
                    target: error.target!,
                    label: error.label,
                    instruction: error.instruction,
                  })),
              } satisfies StatementFeedback
            }
            guideReturn={
              currentRead?.public
                ? `${subjectHref({ id: currentRead.public.subject.id, label: pickText(currentRead.public.subject.labels, locale).text }, locale).href}/recipe`
                : `/${locale}/catalogue/recipe`
            }
            valueControl={
              definition.datatype === 'document' ? (
                !authored ? (
                  <Button
                    className={recipeActionClassName}
                    type="button"
                    variant="outline"
                    id={`${fieldId}-replace`}
                    {...recipeInvalid(corrections, `${fieldId}-replace`)}
                    onClick={() => updateAuthored({})}
                  >
                    {m.recipe_replace_method({}, o)}
                  </Button>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">{m.recipe_method_help({}, o)}</p>
                    <Field>
                      <FieldLabel htmlFor={`${fieldId}-language`}>{m.catalogue_create_language({}, o)}</FieldLabel>
                      <Input
                        className={recipeInputClassName}
                        id={`${fieldId}-language`}
                        {...recipeInvalid(corrections, `${fieldId}-language`)}
                        aria-label={m.catalogue_create_language({}, o)}
                        value={authored.language}
                        onChange={(event) => updateAuthored({ language: event.target.value }, authored)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${fieldId}-licence`}>{m.subject_source_licence({}, o)}</FieldLabel>
                      <Input
                        className={recipeInputClassName}
                        id={`${fieldId}-licence`}
                        {...recipeInvalid(corrections, `${fieldId}-licence`)}
                        aria-label={m.subject_source_licence({}, o)}
                        value={authored.licence}
                        onChange={(event) => updateAuthored({ licence: event.target.value }, authored)}
                      />
                    </Field>
                    <div
                      id={`${fieldId}-document`}
                      role="group"
                      tabIndex={-1}
                      aria-label={label}
                      {...recipeInvalid(corrections, `${fieldId}-document`)}
                    >
                      <RichTextEditor
                        label={label}
                        labels={editorLabels()}
                        value={authored.document}
                        lang={authored.language}
                        disabled={frozen}
                        onChange={(document) => {
                          updateAuthored({ document }, authored);
                        }}
                      />
                    </div>
                  </>
                )
              ) : definition.datatype === 'wikibase-item' ? (
                <div
                  id={`${fieldId}-entity`}
                  role="group"
                  tabIndex={-1}
                  aria-label={label}
                  {...recipeInvalid(corrections, `${fieldId}-entity`)}
                >
                  <EntityPicker
                    disabled={frozen}
                    label={label}
                    value={
                      picked.length
                        ? picked
                        : row.statement.value.type === 'value' &&
                            typeof row.statement.value.content === 'string' &&
                            row.statement.value.content
                          ? [
                              {
                                id: row.statement.value.content,
                                title:
                                  pickText(
                                    currentRead?.public?.related[row.statement.value.content]?.labels ?? {},
                                    locale,
                                  ).text || m.subject_value_unlabelled({}, o),
                                types: [],
                                typeLabel: '',
                                cover: null,
                              },
                            ]
                          : []
                    }
                    search={mapPicker(search, (items) =>
                      items.filter((entry) => entry.types.some((type) => recipeTarget(read.release, property, type))),
                    )}
                    src={coverSrc}
                    onValueChange={(items) => {
                      if (
                        !changePart('value', (entry) => ({
                          ...entry,
                          picked: items,
                          statement: {
                            ...entry.statement,
                            value: { type: 'value', content: items[0]?.id ?? '' },
                          },
                        }))
                      )
                        return;
                      clearCorrection(`${fieldId}-entity`);
                      setPicked(items);
                    }}
                  />
                </div>
              ) : undefined
            }
            partControl={(part, change) =>
              read.release.properties[part.property.id]?.datatype === 'wikibase-item' ? (
                <div
                  id={
                    statementHolderKey(part) !== undefined
                      ? controlId(fieldId, `part-${statementHolderKey(part)}`, 'value')
                      : undefined
                  }
                >
                  <RecipeItemPart
                    part={part}
                    release={read.release}
                    related={currentRead?.public?.related}
                    locale={locale}
                    search={search}
                    disabled={frozen}
                    change={(value) => {
                      if (!canEdit()) return;
                      change(value);
                    }}
                  />
                </div>
              ) : undefined
            }
            change={(statement) => {
              if (!canEdit()) return;
              const current = editing.current.row.statement;
              const valueChanged = statement.value !== current.value;
              const referencesChanged = statement.references !== current.references;
              if (valueChanged === referencesChanged) {
                if (valueChanged || (statement.qualifiers === current.qualifiers && statement.rank === current.rank))
                  return;
                if (editing.current.row.statement !== row.statement) return;
                changeRow((entry) => (entry.statement === row.statement ? { ...entry, statement } : entry));
                return;
              }
              changePart(valueChanged ? 'value' : 'references', (entry) => ({ ...entry, statement }));
            }}
          />
          {definition.datatype === 'document' && authored && (
            <Field orientation="horizontal">
              <Checkbox
                id={`${fieldId}-original`}
                {...recipeInvalid(corrections, `${fieldId}-original`)}

                checked={row.original ?? false}
                onCheckedChange={(checked) => {
                  if (!canEdit() || editing.current.row.original !== row.original) return;
                  clearCorrection(`${fieldId}-original`);
                  onOriginal(checked === true);
                }}
              />
              <FieldLabel className="items-center" htmlFor={`${fieldId}-original`}>
                {m.recipe_original({}, o)}
              </FieldLabel>
            </Field>
          )}
        </fieldset>
        {reviewRequired && !result?.ok && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
            {m.catalogue_create_invalid_field({}, o)}
          </p>
        )}
        <div data-content-item-slot="actions" className="flex min-w-0 flex-wrap gap-3 border-t border-border pt-4">
          {confirmingRemoval ? (
            <div
              role="group"
              aria-label={m.candidate_confirm_title({ action: m.recipe_remove_field({}, o) }, o)}
              className="space-y-2"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  cancelRemoval();
                }
              }}
            >
              <p>{m.candidate_confirm_title({ action: m.recipe_remove_field({}, o) }, o)}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  ref={cancelButton}
                  className={recipeActionClassName}
                  type="button"
                  variant="outline"
                  disabled={removalLocked}
                  onClick={cancelRemoval}
                >
                  {m.candidate_cancel({}, o)}
                </Button>
                <Button
                  className={recipeActionClassName}
                  type="button"
                  variant="destructive"
                  disabled={removalLocked}
                  onClick={remove}
                >
                  {m.recipe_remove_field({}, o)}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              ref={removeTrigger}
              className={recipeActionClassName}
              type="button"
              variant="ghost"
              disabled={removalLocked}
              onClick={() => {
                if (canRemove()) populated ? setRemovingId(row.id) : remove();
              }}
            >
              {m.recipe_remove_field({}, o)}
            </Button>
          )}
        </div>
        {row.uncertain && (!result || !result.ok) ? (
          <EditorFailure reason="unavailable" locale={locale} />
        ) : (
          result && !result.ok && <EditorFailure reason={result.reason} locale={locale} />
        )}
        {!result?.ok && statementReview && currentRead && (
          <RecipeCorrectionReview
            row={{
              id: row.id,
              statement: recipeEvidence(row.statement),
              definition,
              original: row.original,
              source: row.source ? { ...statementInput(row.source), rank: row.source.rank } : undefined,
            }}
            read={{
              release: read.release,
              source: row.source ?? null,
              public: {
                related: currentRead.public?.related ?? {},
                subject: { type: currentRead.public?.subject.type ?? 'schema:Recipe' },
              },
            }}
            locale={locale}
            stale={!statementReviewCurrent}
            onJump={(_, reference) => {
              if (!lifetime.active()) return;
              setStatementReview(undefined);
              if (reference !== undefined && editing.current.row === row && canEdit()) {
                // The review omits empty scaffolds. Resolve against this row's live groups.
                const groups = row.statement.references;
                const group = groups.filter(recipeEvidenceGroup)[reference];
                if (group) {
                  setFocusReference((previous) => ({
                    index: groups.indexOf(group),
                    nonce: (previous?.nonce ?? 0) + 1,
                  }));
                  return;
                }
              }
              focusRecipeCorrection(section.current?.ownerDocument ?? document, `${fieldId}-heading`);
            }}
          />
        )}
        {result?.ok ? (
          <div className="space-y-3">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <p data-content-item-slot="state" role="status">
                {m.correction_proposed({}, o)}
              </p>
              {review && (
                <Button
                  className={recipeActionClassName}
                  type="button"
                  onClick={() => {
                    if (isReadEpochCurrent(readEpoch)) setReviewing(true);
                  }}
                >
                  {m.correction_review({}, o)}
                </Button>
              )}
            </div>
            {reviewing && review && currentRead?.public && (
              <CandidateReview
                id={currentRead.public.subject.id}
                locale={locale}
                initialProperty={property}
                exactCandidate={result.candidate}
                slot={slot}
                transport={review(property, slot, result.session)}
              />
            )}
          </div>
        ) : (
          <div data-content-item-slot="actions" className="flex min-w-0 flex-wrap gap-3">
            {result &&
              !result.ok &&
              (!row.uncertain || result.refreshDefinitions === true) &&
              (result.refreshDefinitions === true ||
                result.reason === 'stale' ||
                result.reason === 'invalid' ||
                result.reason === 'denied') && (
                <Button
                  className={recipeActionClassName}
                  type="button"
                  variant="outline"
                  onClick={() => void reviewCurrentDefinitions()}
                >
                  {m.catalogue_create_review_new({}, o)}
                </Button>
              )}
            {(currentRead?.public || (command && wasUncertain)) && (
              <>
                {!command && (
                  <Button
                    className={recipeActionClassName}
                    type="button"
                    variant="outline"
                    disabled={
                      disabled ||
                      busy ||
                      reviewRequired ||
                      (definition.datatype === 'document' &&
                        (!authored || !row.original || !hasDocumentContent(authored.document)))
                    }
                    onClick={() => prepareStatementReview()}
                  >
                    {m.recipe_review({}, o)}
                  </Button>
                )}
                <Button
                  className={recipeActionClassName}
                  type="button"
                  disabled={
                    disabled ||
                    busy ||
                    (!currentRead?.public && !wasUncertain) ||
                    (reviewRequired && !wasUncertain) ||
                    (result && !result.ok && result.refreshDefinitions === true && !wasUncertain) ||
                    (definition.datatype === 'document' &&
                      (!authored || !row.original || !hasDocumentContent(authored.document))) ||
                    (result && !result.ok && result.reason === 'stale' && !wasUncertain) ||
                    (!wasUncertain && !command && !statementReviewCurrent)
                  }
                  onClick={() => void submit()}
                >
                  {command ? m.correction_retry({}, o) : m.correction_submit({}, o)}
                </Button>
              </>
            )}
          </div>
        )}
      </ContentItemFrame>
    </section>
  );
}

function RecipeNavigationGuard({ active, dirty, pending }: { active: boolean; dirty: boolean; pending: boolean }) {
  const protect = active && (dirty || pending);
  const router = useRouter({ warn: false });
  useEffect(() => {
    if (!protect) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [protect]);

  return router ? <RecipeRouterDepartureGuard protect={protect} pending={pending} /> : null;
}

function RecipeRouterDepartureGuard({ protect, pending }: { protect: boolean; pending: boolean }) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  const resolved = useRef(false);
  const leaving = useRef(false);
  const shouldBlockFn = useCallback(() => {
    if (!protect) return false;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    resolved.current = false;
    leaving.current = false;
    return true;
  }, [protect]);
  const blocker = useBlocker({
    shouldBlockFn,
    disabled: !protect,
    enableBeforeUnload: false,
    withResolver: true,
  });
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useLayoutEffect(
    () => () => {
      const current = blockerRef.current;
      if (current.status === 'blocked' && !resolved.current) {
        resolved.current = true;
        current.reset();
      }
    },
    [],
  );
  useEffect(() => {
    if (!protect && blocker.status === 'blocked' && !resolved.current) {
      resolved.current = true;
      blocker.reset();
    }
  }, [protect, blocker]);

  function resolve(leave: boolean) {
    if (blocker.status !== 'blocked' || resolved.current) return;
    resolved.current = true;
    leaving.current = leave;
    if (leave) blocker.proceed();
    else blocker.reset();
  }

  return (
    <AlertDialog open={blocker.status === 'blocked'} onOpenChange={(open) => !open && resolve(false)}>
      <AlertDialogContent
        initialFocus={stayButton}
        finalFocus={() => (leaving.current ? false : returnFocus.current?.isConnected ? returnFocus.current : false)}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{m.thread_authoring_discard_title()}</AlertDialogTitle>
          <AlertDialogDescription>
            {pending ? m.thread_authoring_discard_pending() : m.thread_authoring_discard_unsaved()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="ui-control" ref={stayButton}>
            {m.thread_authoring_stay()}
          </AlertDialogCancel>
          <AlertDialogAction className="ui-control" variant="destructive" onClick={() => resolve(true)}>
            {m.thread_authoring_discard()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
