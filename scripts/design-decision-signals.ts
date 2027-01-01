type Signal = { line: number; kind: string; key?: string };

// Look on either side of an action: "after uploading, refresh" and
// "refresh after uploading" need not be near the control that does it.
function suggestsRecovery(text: string, displayed: boolean): boolean {
  if (/\b(?:try (?:it |this |that )?again|start (?:over|again|from scratch))\b/.test(text)) return true;
  if (/\b(?:run|scan|compare|search) (?:it |the scan )?again\b/.test(text)) return true;
  if (/\bretry (?:the )?same (?:operation|action|request|upload|scan)\b/.test(text)) return true;
  if (
    /\bre-?open (?:[\w-]{1,24} ){0,3}list (?:to|and) (?:see|check|view|find) [^.!?]{0,64}\b(?:pending|results?|status|progress|updates?|ready|finished)\b/.test(
      text,
    )
  )
    return true;

  for (const verb of text.matchAll(/\b(?:refresh|reload|retry|restart|re-?run|re-?scan)\b/g)) {
    const start = verb.index!;
    const end = start + verb[0].length;
    const after = text.slice(end, end + 40);
    if (/^[.-]\w|^ (?:tokens?|cache|policy|succeeded|successful(?:ly)?|success|in progress)\b/.test(after)) continue;
    if (displayed && start === 0 && /^[.!…]?$/.test(after)) return true;
    if (/^ (?:again|now|later|after|once|when|in|to|failed (?:uploads|items|jobs|requests))\b/.test(after)) return true;
    if (
      /^ (?:the |this |your )?(?:page|view|browser|list|screen|results|data|status|upload|scan|search|comparison|request|resources?|files?|button)\b/.test(
        after,
      )
    )
      return true;
    const before = text.slice(Math.max(0, start - 24), start);
    if (/(?:\b(?:please|manually|click|tap|press|select|hit|then|and|must|should|can|to)|[,;:.!—–]) $/.test(before))
      return true;
  }
  return false;
}

// Continuing an existing read is like resuming a scan, not starting over.
// Only match the specific label, not a generic navigation action.
const readContinuation = /^continue (?:checking|comparing)[.!…]*$/i;

// A one-word action needs display evidence: an ordinary string may be an enum.
function textKinds(value: string, displayed: boolean): string[] {
  const text = value
    .toLowerCase()
    .replace(/["'`*“”‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const kinds: string[] = [];
  if (!text || (!displayed && !text.includes(' '))) return kinds;

  if (suggestsRecovery(text, displayed)) kinds.push('recovery');

  if (
    /\b(?:check (?:back|later|soon|now)|(?:check|poll)(?: it| here)? again|keep (?:checking|refreshing|clicking))\b/.test(
      text,
    ) ||
    /\b(?:come back|return)(?: here)? (?:later|soon|in|after)\b/.test(text) ||
    /\b(?:check|re-?check|poll|view) (?:for )?(?:the |your |this |new )?(?:job |scan |upload |processing )?(?:status|progress|updates|changes|results|completion)\b/.test(
      text,
    ) ||
    /\b(?:check|click|poll|refresh|reload|repeat)(?: [\w-]{1,24}){0,4} (?:every|until)\b/.test(text) ||
    /\bcheck in (?:a |an |a few |one |\d+ ?)(?:moment|second|minute|hour|while|sec|min|s)s?\b/.test(text)
  )
    kinds.push('poll');

  if (
    /\b(?:next|another) (?:batch|scan|pass)\b/.test(text) ||
    /\bscan (?:the )?(?:next|another)\b/.test(text) ||
    /\b(?:scan|load|fetch|show|process|run) (?:(?:the next|next|another) \d+|(?:\d+ )?more)\b/.test(text)
  )
    kinds.push('batch');

  if (/\b(?:auto[ -]?)?save (?:as )?(?:a |my |your |this )?(?:draft|progress|for later)\b/.test(text)) {
    kinds.push('draft');
  }
  if (
    (displayed && (text === 'resume' || readContinuation.test(text))) ||
    /\b(?:resume|continue|pick up) (?:from|where|(?:at )?(?:the |your |last )?(?:cursor|scan|draft|session|checkpoint))\b/.test(
      text,
    )
  )
    kinds.push('resume');

  return kinds;
}

// At end of line the opening parenthesis must still be verified on the next nonblank row.
const messageRef = /(?<![\w$.])m\s*(?:\.\s*([\w$]+)|\[\s*(["'])([\w$.-]+)\2\s*\])\s*(?:\(|$)/g;
const displayField =
  /\b(?:title|label|accessibilityLabel|ariaLabel|text|textContent|message|description|hint|placeholder|tooltip|caption|contentDescription)\s*[:=]\s*(?:\{\s*)?$/i;
const displayCall =
  /\b(?:button|text|label|setTitle|setText|setLabel|setTitleText|alert|toast|NSLocalizedString|getByText|getByLabel|getByTitle|contains|t|tr|translated?|locali[sz]ed?|gettext|i18n)\s*\(\s*$/i;
const nonDisplaySlot =
  /(?:\b(?:id|identifier|class|className|testid|href|src|key|value|type)["']?\s*[:=]|\b(?:log|debug|info|warn|error|trace|getByTestId)\s*\()\s*$/i;

// An unknown dictionary field is weaker evidence than a UI label. Require
// sentence case for a single word, and never infer display from an assignment.
function copyField(before: string, value: string): boolean {
  const field = /(?:^|[{,])\s*["']?([a-z][\w.-]*)["']?\s*:\s*$/.exec(before)?.[1];
  return (
    !!field &&
    !/^(?:kind|mode|state|name|code|role|variant)$/.test(field) &&
    (/^\s*[A-Z][a-z]/.test(value) || /\S\s+\S/.test(value))
  );
}

// Read delimiters once, including escapes as a unit. Never search for a closing
// quote from each possible opener on a malformed or very long line.
const parts = /\\.|["'`]|\.click\s*\(|;|$/g;
const clickBoundary =
  /^\s*(?:\}|(?:test|it|describe|function)\b|(?:await\s+)?page\.(?:goto|goBack|goForward|reload)\b)/;

// Compare complete, short click statements, including locator and selector arguments.
// Ignore formatting outside of literals but keep meaningful spaces and case inside.
function clickId(statement: string, prior?: string, earlier?: string): string | undefined {
  const limit = 512;
  if (statement.length > limit) return;
  let action = statement.trim();

  // A wrapped .click() is not an identity by itself. Require the adjacent
  // role locator, including its receiver even if that is on a third line.
  let receiver = prior;
  if (/^\.click\s*\(/.test(action)) {
    if (!prior || prior.length + action.length > limit) return;
    if (!/\bgetByRole\s*\(/.test(prior) || !prior.trimEnd().endsWith(')')) return;
    action = prior.trim() + action;
    receiver = earlier;
  }
  if (/^\.getByRole\s*\(/.test(action)) {
    if (!receiver || receiver.length + action.length > limit) return;
    if (!/^(?:await\s+)?[\w$.]+$/.test(receiver.trim())) return;
    action = receiver.trim() + action;
  }
  action = action.replace(/^await\s+/, '');
  if (!/^[\w$]/.test(action) || !action.endsWith(')') || action.includes('=>')) return;
  return action.replace(/"[^"]*"|'[^']*'|`[^`]*`|\/[^/]+\/|\s+/g, (part) => {
    if (part.startsWith('/')) return part;
    return part.trim() ? `"${part.slice(1, -1)}"` : '';
  });
}

/** Inventory review leads, not diagnoses. Only a resolved catalog reference gets a key. */
export function decisionSignals(source: string, labels: ReadonlyMap<string, string>): Signal[] {
  const hits: Signal[] = [];
  const catalog = new Map<string, string[]>();
  let previous: { id: string; line: number } | undefined;

  const rows = source.split(/\r\n?|\n/);
  let priorTail = '';
  for (const [index, row] of rows.entries()) {
    // Look ahead only from nonempty rows, so each blank run is crossed once.
    const indent = row.length - row.trimStart().length;
    if (indent === row.length) continue;
    let next = index + 1;
    while (next < rows.length && !rows[next]!.trim()) next++;
    const following = rows[next]?.trimStart() ?? '';
    const line = index + 1;
    const seen = new Set<string>();
    function add(kind: string, key?: string) {
      const id = key === undefined ? kind : `${kind}:${key}`;
      if (seen.has(id)) return;
      seen.add(id);
      hits.push(key === undefined ? { line, kind } : { line, kind, key });
    }
    function inspect(text: string, displayed: boolean) {
      for (const kind of textKinds(text, displayed)) add(kind);
    }

    for (const ref of row.matchAll(messageRef)) {
      if (!ref[0].endsWith('(') && !following.startsWith('(')) continue;
      const key = ref[1] ?? ref[3]!;
      let kinds = catalog.get(key);
      if (!kinds) {
        const value = labels.get(key);
        if (value === undefined) continue;
        kinds = textKinds(value, true);
        catalog.set(key, kinds);
      }
      for (const kind of kinds) add(kind, key);
    }

    // Plain guide lines and text between tags. Leave expressions and attributes to
    // the literal pass, rather than treating all code as English.
    for (const span of row.matchAll(/(?:^|(?<!=)>|\})([^<>{}]+)/g)) {
      const text = span[1]!;
      if (/[=|()]|^\s*(?:["'`]|\/\/|[\w$]+\s*:\s*["'`])/.test(text)) continue;
      // Join only an unfinished text node, never two controls or a callback.
      if (span.index! + span[0].length === row.length && /^\s*continue\s*$/i.test(text)) {
        const rest = following.split('<', 1)[0]!.trimEnd();
        if (readContinuation.test(`continue ${rest}`)) add('resume');
      } else {
        inspect(text, true);
      }
    }
    // Accessible names in browser tests are often simple regex literals.
    for (const name of row.matchAll(/\b(?:name\s*:|getByText\s*\()\s*\/\^?([^/]{1,128})\//g)) {
      inspect(name[1]!.replace(/\$$/, ''), true);
    }

    // Compare consecutive clicks within six lines. A wait is fine, but a new
    // test or navigation can make the very same locator refer to another UI.
    let start = 0;
    let clicked = false;
    let quote = -1;
    for (const part of row.matchAll(parts)) {
      const piece = part[0];
      const pos = part.index!;
      if (quote >= 0) {
        if (piece !== row[quote]) continue;
        // Only a leading literal can be the first argument of a wrapped call.
        const before = quote === indent ? priorTail : row.slice(Math.max(0, quote - 96), quote);
        if (!nonDisplaySlot.test(before)) {
          const value = row.slice(quote + 1, pos);
          const visible =
            displayField.test(before) ||
            displayCall.test(before) ||
            copyField(before, value) ||
            />\s*\{\s*$/.test(before) ||
            (/\bgetByRole\b/.test(before) && /\bname\s*:\s*$/.test(before));
          inspect(value, visible);
        }
        quote = -1;
      } else if (piece === ';' || piece === '') {
        const statement = row.slice(start, pos);
        if (clickBoundary.test(statement)) previous = undefined;
        if (clicked) {
          const id = start === 0 ? clickId(statement, rows[index - 1], rows[index - 2]) : clickId(statement);
          if (id && previous?.id === id && line - previous.line <= 6) add('repeat-click');
          previous = id ? { id, line } : undefined;
        }
        start = pos + 1;
        clicked = false;
      } else if (piece.startsWith('.')) {
        clicked = true;
      } else if (piece === '"' || piece === '`' || (piece === "'" && !/\w/.test(row[pos - 1] ?? ''))) {
        quote = pos;
      }
    }
    priorTail = row.trimEnd().slice(-96);
  }
  return hits;
}
