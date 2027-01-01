/** A Library destination requires a matching Subject and a disclosed Creative Work. */
export function admittedCatalogueWorkId(input: {
  id: string;
  summary?: { creativeWork?: boolean; id?: string } | null;
}): string | undefined {
  return input.summary?.creativeWork === true && input.summary.id === input.id && validWorkId(input.id)
    ? input.id
    : undefined;
}

export function validWorkId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function isBookShelf(type: string | undefined): type is 'schema:Book' | 'bf:Instance' {
  return type === 'schema:Book' || type === 'bf:Instance';
}

export function isResultShelf(type: string | undefined) {
  return isBookShelf(type) || type === 'schema:VideoGame';
}
