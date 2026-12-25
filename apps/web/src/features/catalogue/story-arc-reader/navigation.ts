/** Only the native page and assertion identities travel with a link. Disclosure remains local. */
export type ArcReturn = {
  stream: string;
  statement: string;
  cursor?: string;
  appearance?: string;
  appearanceCursor?: string;
};

const identifier = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const prefix = '#story-arc?';

export function arcReturnFragment(address: ArcReturn) {
  return prefix + new URLSearchParams(address).toString();
}

export function arcReturn(fragment: string): ArcReturn | undefined {
  if (!fragment.startsWith(prefix)) return;
  const params = new URLSearchParams(fragment.slice(prefix.length));
  const names = ['stream', 'statement', 'cursor', 'appearance', 'appearanceCursor'];
  if ([...params.keys()].some((name) => !names.includes(name) || params.getAll(name).length !== 1)) return;
  const stream = params.get('stream');
  const statement = params.get('statement');
  const cursor = params.get('cursor');
  const appearance = params.get('appearance');
  const appearanceCursor = params.get('appearanceCursor');
  if (
    !stream ||
    stream.length > 256 ||
    !/^(forward|inverse):[a-zA-Z0-9_:.-]+$/.test(stream) ||
    !statement ||
    !identifier.test(statement) ||
    (appearance !== null && (!identifier.test(appearance) || stream !== 'inverse:rezics:storyArc')) ||
    (appearanceCursor !== null && !appearance) ||
    [cursor, appearanceCursor].some(
      (value) => value !== null && (!value || value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)),
    )
  )
    return;
  return {
    stream,
    statement,
    ...(cursor ? { cursor } : {}),
    ...(appearance ? { appearance } : {}),
    ...(appearanceCursor ? { appearanceCursor } : {}),
  };
}
