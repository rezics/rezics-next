import type { CompositionDocument } from '@rezics/composition';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../../../paraglide/messages.js';
import { pagePanels, type ZonePanels } from '../../../zones/panels';

export function PagePanels({
  document,
  disabled,
  onChange,
}: {
  document: CompositionDocument;
  disabled: boolean;
  onChange: (document: CompositionDocument) => void;
}) {
  const panels = pagePanels(document);
  function change(next: ZonePanels) {
    const props = { ...document.root.props };
    if (Object.keys(next).length) props.panels = next;
    else delete props.panels;
    onChange({ ...document, root: { ...document.root, props } });
  }
  return (
    <NativeDisclosure label={m.zone_panels()}>
      <div className="grid min-w-0 gap-4 py-3 @xl:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="zone-panel-left">{m.zone_panel_left()}</FieldLabel>
          <ChoiceField<NonNullable<ZonePanels['left']> | 'inherit'>
            id="zone-panel-left"
            disabled={disabled}
            value={panels.left ?? 'inherit'}
            onValueChange={(left) => {
              const next = { ...panels };
              if (left === 'inherit') delete next.left;
              else next.left = left;
              change(next);
            }}
            items={[
              { value: 'inherit', label: m.zone_panel_default() },
              { value: 'header', label: m.zone_panel_header() },
              { value: 'pages', label: m.zone_panel_pages() },
              { value: 'browse', label: m.zone_panel_browse() },
            ]}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="zone-panel-right">{m.zone_panel_right()}</FieldLabel>
          <ChoiceField<NonNullable<ZonePanels['right']>>
            id="zone-panel-right"
            disabled={disabled}
            value={panels.right ?? 'compact'}
            onValueChange={(right) => {
              const next = { ...panels };
              if (right === 'compact') delete next.right;
              else next.right = right;
              change(next);
            }}
            items={[
              { value: 'compact', label: m.zone_panel_compact() },
              { value: 'pinned', label: m.zone_panel_pinned() },
            ]}
          />
        </Field>
      </div>
      <FieldDescription>{m.zone_panel_hint()}</FieldDescription>
    </NativeDisclosure>
  );
}
