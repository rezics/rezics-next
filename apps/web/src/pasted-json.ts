export function parsePastedJson(input: string): unknown {
  // Accept a single fenced JSON response, never extra prose or executable expressions.
  if (input.length > 1024 * 1024) return null;
  const json = input.trim();
  const match = /^```(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i.exec(json);
  if (!json) return null;
  try {
    return JSON.parse(match?.[1] ?? json);
  } catch {
    return null;
  }
}
