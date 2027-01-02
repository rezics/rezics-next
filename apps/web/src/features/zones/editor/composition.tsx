import { Puck, createUsePuck, useGetPuck, type CustomField } from '@puckeditor/core';
import { platformRegistry, type CompositionDocument } from '@rezics/composition';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../../paraglide/messages.js';
import { writingLanguages } from './simple-page-fields';
import { ListMetadata, listFilterField } from './list-filter-field';
import type { ConditionMetadata } from '../../../search/contracts/condition-metadata';
import { BookReleases } from './book-releases';
import { configureTimeline } from './event-fields';
import { editorConfiguration, PresentationSelect } from '../../pages/editor';
import { fromComposition, toComposition, type PageEditorData } from '../../pages/editor-config';

const OriginalLanguage = createContext<((language: string) => void) | null>(null);
const originalText: CustomField<string | Record<string, string>> = {
  type: 'custom',
  render: function OriginalText({ value, onChange, readOnly }) {
    const locale = useContext(EditorLocale);
    const requestField = useContext(OriginalLanguage);
    if (typeof value !== 'string') return <></>;
    return (
      <div className="space-y-2">
        <Textarea
          className="min-h-10"
          aria-label={m.zones_guide_original()}
          dir="auto"
          value={value}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value)}
        />
        <ChoiceField
          label={m.zones_guide_assign()}
          value=""
          items={[{ value: '', label: m.zones_guide_unassigned() }, ...writingLanguages(locale)]}
          disabled={readOnly}
          onValueChange={(language) => {
            if (!language) return;
            requestField?.(language);
            onChange({ [language]: value });
          }}
        />
      </div>
    );
  },
};

const BlockRequest = createContext<{ id: string } | null>(null);
const EditorLocale = createContext('en');
const useEditorPuck = createUsePuck();

/** Resolve the stable block ID inside this mounted page, including nested slots. */
function SelectPreviewBlock({ children }: { children: ReactNode }) {
  const request = useContext(BlockRequest);
  const language = useContext(EditorLocale);
  const getPuck = useGetPuck();
  const frame = useRef<number | null>(null);
  const select = useCallback(
    (id: string) => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        const { dispatch, getSelectorForId } = getPuck();
        const itemSelector = getSelectorForId(id);
        if (!itemSelector) return;
        dispatch({
          type: 'setUi',
          ui: {
            itemSelector,
            leftSideBarVisible: true,
            rightSideBarVisible: true,
            mobilePanelExpanded: true,
            plugin: { current: 'fields' },
          },
        });
      });
    },
    [getPuck],
  );
  useEffect(() => {
    if (!request) return;
    select(request.id);
    const requested = frame.current;
    return () => {
      if (requested !== null && requested === frame.current) cancelAnimationFrame(requested);
    };
  }, [request, select]);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  return (
    <>
      <BookReleases language={language} select={select} />
      {children}
    </>
  );
}

function PreviewFields({ children, isLoading }: { children: ReactNode; isLoading: boolean }) {
  const request = useContext(BlockRequest);
  const selected = useEditorPuck((state) => state.selectedItem?.props.id);
  const panel = useRef<HTMLDivElement>(null);
  const [original, setOriginal] = useState<{ block: string; language: string }>();
  useEffect(() => {
    const assigned = original?.block === selected ? original?.language : undefined;
    if (isLoading || (!assigned && (!request || selected !== request.id))) return;
    const root = panel.current;
    if (!root) return;
    // Puck mounts separate phone and desktop panels, sometimes after the selection changes.
    function focusField() {
      if (!root) return true;
      if (assigned) {
        const field = root.querySelector<HTMLTextAreaElement>(`textarea[name="text.${assigned}"]`);
        if (!field?.getClientRects().length) return false;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: 'center' });
        setOriginal(undefined);
        return true;
      }
      if (root.ownerDocument.activeElement?.id !== 'zone-composition') return true;
      const filter = root.querySelector<HTMLElement>('[data-list-filter] summary, textarea[name="filter"]:enabled');
      if (!filter?.getClientRects().length) return false;
      filter.focus();
      return true;
    }
    const observer = new MutationObserver(() => {
      if (focusField()) observer.disconnect();
    });
    const frame = requestAnimationFrame(() => {
      if (!focusField()) observer.observe(root, { childList: true, subtree: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [request, selected, isLoading, original]);
  return (
    <OriginalLanguage.Provider value={(language) => selected && setOriginal({ block: selected, language })}>
      <div ref={panel}>{children}</div>
    </OriginalLanguage.Provider>
  );
}

/** The COMMON editor configuration, with Zone Save/visibility controls supplied by the resource form. */
export default function CompositionEditor({
  document,
  title,
  metadata,
  locale,
  onChange,
  block,
}: {
  document: CompositionDocument;
  title: string;
  metadata: ConditionMetadata | undefined;
  locale: string;
  onChange(document: CompositionDocument): void;
  block: { id: string } | null;
}) {
  const [data] = useState(() => fromComposition(document, platformRegistry, 'zone'));
  const current = useRef(document);
  const config = useMemo(() => {
    const editor = editorConfiguration(platformRegistry, locale, () => current.current, 'zone');
    for (const type of ['Heading', 'Text']) {
      const component = editor.components[type]!;
      const translated = component.fields!.text!;
      component.resolveFields = ({ props }, { fields }) => ({
        ...fields,
        text: typeof props.text === 'string' ? originalText : translated,
      });
    }
    editor.components.TypeList!.resolveFields = ({ props }, { fields }) => ({
      ...fields,
      filter: listFilterField(props.id, props.types, locale),
    });
    configureTimeline(editor, locale, metadata);
    return editor;
  }, [locale, metadata]);
  return (
    <ListMetadata.Provider value={metadata}>
      <EditorLocale.Provider value={locale}>
        <BlockRequest.Provider value={block}>
          <Puck
            headerTitle={title}
            config={config}
            data={data}
            onChange={(edited) => {
              current.current = toComposition(edited as PageEditorData);
              onChange(current.current);
            }}
            overrides={{
              headerActions: () => <></>,
              puck: SelectPreviewBlock,
              fields: PreviewFields,
              fieldTypes: { select: PresentationSelect },
            }}
          />
        </BlockRequest.Provider>
      </EditorLocale.Provider>
    </ListMetadata.Provider>
  );
}
