import type { TemplateCapabilities, TemplateKind } from '@rezics/document/template-library';

/** Retain an export window during an engine replacement. Unknown modes fail closed. */
export function templateMode(): TemplateCapabilities['mode'] {
  const configured = process.env.REZICS_TEMPLATES ?? 'active';
  return configured === 'active' || configured === 'read-only' ? configured : 'off';
}

export function activeTemplateKinds(): TemplateKind[] {
  if (templateMode() === 'off') return [];
  const enabled = (process.env.REZICS_TEMPLATE_KINDS ?? 'board,document').split(',').map((v) => v.trim());
  return (['board', 'document'] as const).filter((kind) => enabled.includes(kind));
}

export function templatesEnabled(kind?: string): boolean {
  const kinds = activeTemplateKinds();
  return kind === undefined ? kinds.length > 0 : kinds.some((available) => available === kind);
}
