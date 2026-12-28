function calendarText(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|[\n\u0085\u2028\u2029]/gu, '\\n')
    .replace(/\p{Cc}/gu, '')
    .replace(/[,;]/g, '\\$&');
}

export function summaryLine(title: string) {
  return foldContentLine(`SUMMARY:${calendarText(title)}`);
}

/** A calendar app may display the alarm while the device is locked. Pass only a generic label. */
export function dayBeforeAlarm(description: string): string[] {
  return [
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    foldContentLine(`DESCRIPTION:${calendarText(description)}`),
    'END:VALARM',
  ];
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
