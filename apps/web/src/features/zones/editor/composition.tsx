import { Puck } from '@puckeditor/core';
import { platformRegistry, type CompositionDocument } from '@rezics/composition';
import { useMemo, useRef, useState } from 'react';
import { editorConfiguration } from '../../pages/editor';
import { fromComposition, toComposition, type PageEditorData } from '../../pages/editor-config';

/** The COMMON editor configuration, with Zone Save/visibility controls supplied by the resource form. */
export default function CompositionEditor({
  document,
  locale,
  onChange,
}: {
  document: CompositionDocument;
  locale: string;
  onChange(document: CompositionDocument): void;
}) {
  const [data] = useState(() => fromComposition(document));
  const current = useRef(document);
  const config = useMemo(() => editorConfiguration(platformRegistry, locale, () => current.current), [locale]);
  return (
    <Puck
      config={config}
      data={data}
      onChange={(edited) => {
        current.current = toComposition(edited as PageEditorData);
        onChange(current.current);
      }}
      overrides={{ headerActions: () => <></> }}
    />
  );
}
