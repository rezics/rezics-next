import { documentTextOutsideSpoilers, type DocumentSnapshot } from '@rezics/document';

export function preview(text: string, limit: number) {
  return text.length <= limit ? text : text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
}

// Intake and comparison must use exactly the same visible projection.
export function openingExcerpt(body: DocumentSnapshot) {
  const first =
    documentTextOutsideSpoilers(body)
      .find((text) => text.trim())
      ?.trim() ?? '';
  return preview(first.replace(/\r\n?/g, '\n'), 280);
}
