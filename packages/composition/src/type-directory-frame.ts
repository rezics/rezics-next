export type TypeDirectoryFrame = {
  typeId: string;
  label: string;
  language: string | null;
  coverRatio?: string;
  schemaOrgType?: string;
};

/** A display frame belongs to the exact Type named by the admitted caller. */
export function parseTypeDirectoryFrame(value: unknown, typeId: string): TypeDirectoryFrame | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
  const { typeId: id, label, language, coverRatio, schemaOrgType } = value as Record<string, unknown>;
  if (id !== typeId || typeof label !== 'string' || (language !== null && typeof language !== 'string')) return;
  return {
    typeId,
    label,
    language,
    ...(typeof coverRatio === 'string' ? { coverRatio } : {}),
    ...(typeof schemaOrgType === 'string' ? { schemaOrgType } : {}),
  };
}
