import * as v from 'valibot';

export const exportCategories = ['profile', 'preferences', 'watches'] as const;
export type ExportCategory = (typeof exportCategories)[number];
export const watchPageLimit = 5;

const request = v.strictObject({
  accountId: v.pipe(v.string(), v.nonEmpty(), v.maxLength(128)),
  categories: v.pipe(
    v.array(v.picklist(exportCategories)),
    v.nonEmpty(),
    v.maxLength(exportCategories.length),
    v.check((values) => new Set(values).size === values.length),
  ),
});

export function parseAccountExport(input: unknown) {
  return v.parse(request, input);
}

export type AccountExportRequest = v.InferOutput<typeof request>;
export type AccountExportResult =
  | { state: 'ready'; accountId: string; json: string; limited: boolean }
  | { state: 'unavailable'; categories: ExportCategory[] }
  | { state: 'denied' };
