export function summaryLine(title: string) {
  const escaped = title
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/\p{Cc}/gu, '')
    .replace(/[,;]/g, '\\$&');
  return foldContentLine(`SUMMARY:${escaped}`);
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
