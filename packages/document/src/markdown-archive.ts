// SPDX-License-Identifier: Apache-2.0
import { strToU8, zipSync } from 'fflate';

/** Store bounded UTF-8 Markdown entries without local file dates or platform attributes. */
export function markdownArchive(pages: readonly { path: string; markdown: string }[]) {
  if (!pages.length || pages.length > 128) throw new RangeError();
  const files: Record<string, Uint8Array> = Object.create(null);
  let bytes = 0;
  for (const { path, markdown } of pages) {
    if (
      !path.endsWith('.md') ||
      path.length > 512 ||
      path.split('/').some((part) => !/^[0-9][\p{L}\p{M}\p{N} _.-]*$/u.test(part)) ||
      files[path]
    )
      throw new RangeError();
    const data = strToU8(markdown);
    bytes += data.length;
    if (data.length > 1024 * 1024 || bytes > 4 * 1024 * 1024) throw new RangeError();
    files[path] = data;
  }
  return zipSync(files, { level: 0, mtime: new Date(2000, 0, 1) });
}
