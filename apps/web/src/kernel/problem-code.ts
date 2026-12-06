function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function problemCode(body: unknown): string | undefined {
  if (!record(body)) return undefined;
  if (typeof body.code === 'string') return body.code;
  if (record(body.value) && typeof body.value.code === 'string') return body.value.code;
  return problemCode(body.error);
}
