// SPDX-License-Identifier: Apache-2.0
// `$` matches before a final newline, so a trailing control character would pass. `(?![\s\S])` is the end.
const END = '(?![\\s\\S])';
const CONTROL = '\\u0000-\\u001F\\u007F-\\u009F';
const HREF_FORBIDDEN = `${CONTROL}\\s\\\\<>"'`;
const HOST_LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
const HOST = `${HOST_LABEL}(?:\\.${HOST_LABEL})*`;
const PORT = '(?:[0-5]?[0-9]{1,4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5])';

/** Tab and newline stay; every other C0/C1 control, and an HTML-like `<`, do not. */
export const PLAIN_TEXT_PATTERN = `^(?:(?!<[A-Za-z/!?])[^\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F])*${END}`;

/** A site path, or `https:` with a host, optional in-range port and no user info. */
export const HREF_PATTERN = `^(?:/(?:[^${HREF_FORBIDDEN}/][^${HREF_FORBIDDEN}]*)?|https://${HOST}(?::${PORT})?(?:[/?#][^${HREF_FORBIDDEN}]*)?)${END}`;

/** The search filter's CURIE rule. */
export const CURIE_PATTERN = `^[a-z][a-z0-9]*:[A-Za-z][A-Za-z0-9_]*${END}`;

export const NODE_ID_PATTERN = `^[A-Za-z0-9_-]{1,64}${END}`;

/** Primary subtag, then optional subtags. The shared end anchor rejects a trailing newline. */
export const LOCALE_KEY_PATTERN = `^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*${END}`;

export const PLAIN_TEXT = new RegExp(PLAIN_TEXT_PATTERN, 'u');
export const HREF = new RegExp(HREF_PATTERN, 'u');
export const CURIE = new RegExp(CURIE_PATTERN, 'u');
export const NODE_ID = new RegExp(NODE_ID_PATTERN, 'u');
export const LOCALE_KEY = new RegExp(LOCALE_KEY_PATTERN, 'u');

/** A localized value holds at most this many locale entries. */
export const MAX_LOCALIZED_ENTRIES = 16;
