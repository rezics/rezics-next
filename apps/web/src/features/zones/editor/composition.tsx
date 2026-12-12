import { Puck, createUsePuck, useGetPuck } from '@puckeditor/core';
import { platformRegistry, type CompositionDocument } from '@rezics/composition';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { editorConfiguration } from '../../pages/editor';
import { fromComposition, toComposition, type PageEditorData } from '../../pages/editor-config';

const BlockRequest = createContext<{ id: string } | null>(null);
const useEditorPuck = createUsePuck();

/** Resolve the stable block ID inside this mounted page, including nested slots. */
function SelectPreviewBlock({ children }: { children: ReactNode }) {
  const request = useContext(BlockRequest);
  const getPuck = useGetPuck();
  useEffect(() => {
    if (!request) return;
    const frame = requestAnimationFrame(() => {
      const { dispatch, getSelectorForId } = getPuck();
      const itemSelector = getSelectorForId(request.id);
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
    return () => cancelAnimationFrame(frame);
  }, [request, getPuck]);
  return <>{children}</>;
}

function PreviewFields({ children, isLoading }: { children: ReactNode; isLoading: boolean }) {
  const request = useContext(BlockRequest);
  const selected = useEditorPuck((state) => state.selectedItem?.props.id);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!request || selected !== request.id || isLoading) return;
    const root = panel.current;
    if (!root) return;
    // Puck mounts separate phone and desktop panels, sometimes after the selection changes.
    function focusFilter() {
      if (!root || root.ownerDocument.activeElement?.id !== 'zone-composition') return true;
      const filter = root.querySelector<HTMLTextAreaElement>('textarea[name="filter"]:enabled');
      if (!filter?.getClientRects().length) return false;
      filter.focus();
      return true;
    }
    const observer = new MutationObserver(() => {
      if (focusFilter()) observer.disconnect();
    });
    const frame = requestAnimationFrame(() => {
      if (!focusFilter()) observer.observe(root, { childList: true, subtree: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [request, selected, isLoading]);
  return <div ref={panel}>{children}</div>;
}

/** The COMMON editor configuration, with Zone Save/visibility controls supplied by the resource form. */
export default function CompositionEditor({
  document,
  locale,
  onChange,
  block,
}: {
  document: CompositionDocument;
  locale: string;
  onChange(document: CompositionDocument): void;
  block: { id: string } | null;
}) {
  const [data] = useState(() => fromComposition(document));
  const current = useRef(document);
  const config = useMemo(() => editorConfiguration(platformRegistry, locale, () => current.current), [locale]);
  return (
    <BlockRequest.Provider value={block}>
      <Puck
        config={config}
        data={data}
        onChange={(edited) => {
          current.current = toComposition(edited as PageEditorData);
          onChange(current.current);
        }}
        overrides={{ headerActions: () => <></>, puck: SelectPreviewBlock, fields: PreviewFields }}
      />
    </BlockRequest.Provider>
  );
}
