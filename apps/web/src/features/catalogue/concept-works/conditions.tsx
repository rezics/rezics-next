import { parseFilter, type FilterDocument } from '@rezics/filter';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { locales } from '../../../paraglide/runtime.js';
import { PendingBookTag, useBookTagDraft } from '../../../search/book-tag-draft';
import { BookTagCriteria, useBookTagLabels } from '../../../search/book-criteria';
import { bookConditions, bookFields } from '../../../search/book-criteria-model';
import { useConditionComposition } from '../../../search/condition-composition';
import type { ConditionConceptLookup } from '../../../search/condition-concept-model';
import {
  ConditionEditor,
  conditionEditorHasRawEdits,
  type ConditionEditorDraftState,
} from '../../../search/condition-editor';
import { searchRequiresCurrentReader } from '../../../search/scoped-search-lifetime';
import type { Labels } from '../../../subject/public-labels';
import type { ConceptSchemeRef, ConceptWorksAdmission } from '../source-concept-explorer';
import { conceptWorksRequest, type ConceptWorksSelection } from './index';

type Props = {
  admission: Extract<ConceptWorksAdmission, { state: 'available' }>;
  schemes: ConceptSchemeRef[];
  selection: ConceptWorksSelection;
  locale: (typeof locales)[number];
  title: string;
  scheme: string;
  onEditing(value: boolean): void;
  onApply(value: FilterDocument | undefined): void;
};

// Check both the route round trip and the entire request, including the fixed tag and Book kind.
function validDraft(draft: FilterDocument | undefined, { selection, admission, schemes, locale }: Props) {
  try {
    if (draft && JSON.stringify(draft).length > 16_384) return false;
    const condition = draft && parseFilter(draft);
    return !!conceptWorksRequest({ ...selection, condition, cursor: undefined }, admission, schemes, locale);
  } catch {
    return false;
  }
}

/** The visit owns the submitted selection. No placeholder, typed value or candidate changes that visit. */
export function ConceptWorksConditions(props: Props) {
  const { admission, selection, locale, title, scheme, onEditing, onApply } = props;
  const options = { locale };
  const [draft, setDraft] = useState(selection.condition);
  const [names, setNames] = useState<Labels>(new Map());
  const [version, reset] = useState(0);
  const editor = useRef<ConditionEditorDraftState | undefined>(undefined);
  const [, refresh] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const book = bookFields(selection.type, admission.metadata)?.tags;
  const applied = bookConditions(selection.condition);
  const [advanced, setAdvanced] = useState(!!(book ? applied.other : selection.condition));
  const raw = conditionEditorHasRawEdits(editor.current);
  const {
    conceptFilter: filter,
    metadata: { digest },
  } = admission;
  const lifetimeKey = JSON.stringify([locale, digest, selection.conceptId, selection.scheme, version]);
  const tagDraft = useBookTagDraft(lifetimeKey);
  const dirty = !!tagDraft.pending || raw || JSON.stringify(draft) !== JSON.stringify(selection.condition);
  const valid = !raw && (!dirty || validDraft(draft, props));
  useEffect(() => onEditing(dirty), [dirty, onEditing]);

  const privateFilter = searchRequiresCurrentReader({ condition: selection.condition });
  const lookup: ConditionConceptLookup = {
    enabled: !!filter && !!digest && !privateFilter,
    filter,
    releaseDigest: digest,
    lifetimeKey,
    key: JSON.stringify([lifetimeKey, draft]),
    blocked: !filter || !digest ? 'metadata' : privateFilter ? 'private' : undefined,
  };
  const labels = useBookTagLabels(applied.tags, !!book && lookup.enabled);
  const composition = useConditionComposition(lifetimeKey);

  return (
    <div className="min-w-0 space-y-3 border-t border-border/60 pt-3" {...composition.handlers}>
      <h3
        ref={heading}
        tabIndex={-1}
        id="concept-works-conditions"
        className="scroll-mt-24 text-sm font-medium wrap-anywhere"
      >
        {m.condition_concept_current(
          {
            concept: title,
            scheme,
            match: selection.includeChildren
              ? m.condition_concept_descendants({}, options)
              : m.condition_concept_exact({}, options),
          },
          options,
        )}
      </h3>
      {book && valid && (
        <BookTagCriteria
          key={version}
          tagDraft={tagDraft}
          options={options}
          condition={draft}
          lookup={lookup}
          labels={new Map([...labels, ...names])}
          preventImplicitSubmit={composition.preventImplicitSubmit}
          onCondition={(condition, nextNames) => {
            setDraft(condition);
            if (nextNames) setNames(nextNames);
            else heading.current?.focus();
          }}
        />
      )}
      {tagDraft.pending && !(book && valid) && <PendingBookTag draft={tagDraft} locale={locale} />}
      <details key={'advanced-' + version} open={advanced} onToggle={(event) => setAdvanced(event.currentTarget.open)}>
        <NativeDisclosureSummary className="ui-touch-target cursor-pointer content-center text-sm font-medium wrap-anywhere">
          {book ? m.condition_heading({}, options) : m.concept_tagged_works_additional({}, options)}
        </NativeDisclosureSummary>
        {advanced && (
          <ConditionEditor
            value={draft}
            onChange={setDraft}
            draftState={editor}
            onDraftInput={() => refresh((count) => count + 1)}
            metadata={admission.metadata}
            conceptLookup={lookup}
            preventImplicitSubmit={composition.preventImplicitSubmit}
            locale={locale}
            requestResources={false}
            embedded
            framed={false}
            showHeading={false}
          />
        )}
      </details>
      {dirty && (
        <div className="flex flex-wrap items-center gap-2">
          <p
            role="status"
            className={valid ? 'basis-full text-sm text-muted-foreground' : 'basis-full text-sm text-destructive'}
          >
            {valid ? m.release_search_draft_notice({}, options) : m.condition_invalid({}, options)}
          </p>
          <Button
            type="button"
            variant={tagDraft.pending ? 'link' : 'default'}
            className={
              tagDraft.pending
                ? 'ui-touch-target h-auto max-w-full px-1 whitespace-normal wrap-anywhere text-destination underline underline-offset-4'
                : 'ui-touch-target'
            }
            disabled={!valid && !tagDraft.pending}
            onClick={() => {
              if (composition.isComposing()) return;
              if (tagDraft.pending) tagDraft.review();
              else onApply(draft);
            }}
          >
            {tagDraft.pending
              ? m.search_book_finish_tag({ tag: tagDraft.pending.name }, options)
              : m.search_apply({}, options)}
          </Button>
          <Button
            type="button"
            className="ui-touch-target"
            variant="outline"
            onClick={() => {
              editor.current = undefined;
              reset((value) => value + 1);
              setDraft(selection.condition);
              setAdvanced(!!(book ? applied.other : selection.condition));
              setNames(new Map());
              heading.current?.focus();
            }}
          >
            {m.action_cancel({}, options)}
          </Button>
        </div>
      )}
    </div>
  );
}
