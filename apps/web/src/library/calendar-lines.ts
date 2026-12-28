export function calendarTextLine(name: 'SUMMARY' | 'DESCRIPTION', value: string, control: '' | ' ' = '') {
  const text = value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|[\n\u0085\u2028\u2029]/gu, '\\n')
    .replace(/\p{Cc}/gu, control)
    .replace(/[,;]/g, '\\$&');
  return foldContentLine(name + ':' + text);
}

export function summaryLine(title: string) {
  return calendarTextLine('SUMMARY', title);
}

/** A calendar app may display the alarm while the device is locked. Pass only a generic label. */
export function dayBeforeAlarm(description: string): string[] {
  return ['BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', calendarTextLine('DESCRIPTION', description), 'END:VALARM'];
}

export function foldContentLine(content: string) {
  const encoder = new TextEncoder();
  let line = '';
  let bytesOnLine = 0;
  // Fold at UTF-8 character boundaries, counting the continuation space.
  for (const character of content) {
    const bytes = encoder.encode(character).length;
    if (bytesOnLine + bytes > 75) {
      line += '\r\n ';
      bytesOnLine = 1;
    }
    line += character;
    bytesOnLine += bytes;
  }
  return line;
}
