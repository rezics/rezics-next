import type { ChapterSeek } from './catalogue-chapters';

export function parseChapterPoint(value?: string): ChapterSeek | undefined {
  const [statement, subject, position, holder, token, ...rest] = value?.split(':') ?? [];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if (
    !statement ||
    !uuid.test(statement) ||
    !subject ||
    !uuid.test(subject) ||
    !position ||
    !/^(?:-?[0-9]+(?:[.][0-9]+)?|~)$/.test(position) ||
    ((holder !== undefined || token !== undefined) &&
      (!holder || !uuid.test(holder) || !token || !/^[0-9a-f-]{36}$/.test(token))) ||
    rest.length
  )
    return;
  return { statement, subject, position };
}
