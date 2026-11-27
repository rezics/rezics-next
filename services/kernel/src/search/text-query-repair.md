# Rejected text query repair

The Search API accepts a string of literal words or a structured expression in `text`. The same shape applies to ordinary Search, Discovery and facet requests. Shorthand belongs to the Web editor. Its explicit operator mode translates phrases, exclusions, conjunctions, alternatives and groups into the structured operand. Results and facets use the same expression. A plain string retains all punctuation, including leading minus signs. Suggest continues to take literal prefix text.

The shared operand model and bounds are defined in [search-text](../../../../packages/search-text/README.md). Native admission validates even directly submitted trees, then applies the existing positive-query, scope and advanced-search gates. A shared advanced query carries the mode and a reversible spelling of its tree. Cursors with ambiguous strings from the previous syntax have a distinct binding. A link containing only `q` opens as plain text. Add `syntax=advanced` to an old Web link that was intended to use operators.

`POST /v1/subjects:search` declares optional `textDiagnostic` on `422 unsupported_query` using
`http/text-diagnostic.ts`. The additive producer input is that mounted response schema, including its closed reason
enum, ranges and bounds. Content's sole complete-input publisher owns regenerating the mounted OpenAPI/client
artifacts; Search does not edit those generated files. Existing consumers may ignore the optional extension.

A diagnostic carries no query, filter, labels, exception message or stack. `start` and `end` are zero-based,
end-exclusive UTF-16 offsets; `unit` is always `utf16`. `codePointStart` and `codePointEnd` are separate zero-based
Unicode code-point offsets. `byteOffset` is the UTF-8 byte count before `start`. Offsets stop at the existing
512-byte parser budget, with at most one offending code point or a two-code-point unsupported escape in the range.
An end-of-input operand error has an empty range. In advanced mode an unclosed phrase or group selects its opening delimiter in the Web editor. The
byte/depth/leaf/phrase-token reasons preserve the existing limits: 512 UTF-8 bytes, four group levels, 64 leaves,
and 32 phrase tokens. Phrase tokens count each CJK code point and each other letter/number run.

Web binds the diagnostic to the exact text captured before the request's first await and admits it only on the
matching unsupported `/text` response. It verifies the closed diagnostic with the same pure parser. Credentials,
readiness and scope refusals retain their own outcomes. The existing retiring reader owns pending reads; no new
session registry or fallback request is introduced. Current query, locale and reader identity key the editor and
retire drafts and pending focus on replacement. No initial response takes focus.

The editor retains the whole original text, shows localized grammar advice and character position, and hides old
advice as soon as the draft differs. Only deliberate Apply validates the draft. A failing Apply may select the
range while its initiating control still holds focus; a focus move, draft edit, replacement or unmount cancels it.
A successful Apply changes only query text and drops the old hit cursor, preserving kind, filter tree, ordered
languages, rating population and resource scope. A future Retry-After disables Apply until its deadline; expiry
never submits. Over-budget URL text uses this same editor through SearchInputRecovery. No text is rewritten,
removed, truncated or retried automatically.
