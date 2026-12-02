# Moderation automation

Content keeps user reports, automated review signals and moderator decisions distinct. User reports retain their
own submitter, evidence, status and withdrawal. A frequency signal is review evidence for the existing Board
moderator, with the native event, Post and exact revision as its references. A moderator chooses any enforcement
under the current scope authority, through the existing command, audit and appeal paths.

## Classification and routing

The optional classifier receives current anonymously readable text from a signalled Post. The worker reads the
exact selected current revision using ordinary Content disclosure, excludes spoiler text, and sends at most 4,000
UTF-16 units on a code-point boundary. The request body carries only text, model and the `public-post-v1` policy.
There are no reporter details, account or content identifiers, media URLs from document metadata, draft or protected
bodies, or past report history. The worker retains native disclosure and rechecks it after classification. The
result is attached to that signal and revision, without storing or returning provider prose. A result cannot close
a human report or change any content or account state.

Set `CONTENT_MODERATION_CLASSIFIER_URL`, `CONTENT_MODERATION_CLASSIFIER_TOKEN`, and
`CONTENT_MODERATION_CLASSIFIER_MODEL` in the Kernel worker to opt in. The URL is an operator-configured HTTPS
classifier endpoint. The provider protocol accepts a JSON `POST` with `{policy, model, text}`, bearer authentication,
and a stable opaque `Idempotency-Key`. It returns `application/json` with exactly `{category, confidence}`.
Allowed categories are `none`, `spam`, `harassment`, `threat`, and `other`. Confidence is a finite number in [0, 1].
The provider should give the model no tools, treat the text as data, and use the chosen model and policy version.
The worker refuses redirects and caps response bodies at 1 KiB with a five-second HTTP timeout.

Deterministic routing keeps the original frequency signal in review. `none` or confidence below 0.60 adds no routing
advice. A confidence of at least 0.90 in spam, harassment or threats marks the signal for priority review. Other
accepted positive classifications add ordinary review advice. These starting values are rules for triage, not claims
of statistical calibration. Compare accepted categories with moderator outcomes across language and content groups
before adopting a provider or approving any automated enforcement policy. The provider requires a separate operator
decision on processing and retention of public text. See [NIST AI 600-1](https://doi.org/10.6028/NIST.AI.600-1) and
[OWASP prompt injection guidance](https://genai.owasp.org/llm2026/llm012026-prompt-injection/).

Classification owns a separate durable queue with one concurrent job per worker. Only a committed positive signal
enqueues a locator. The worker skips an expired, already assessed or undisclosed signal. A failed provider request
has at most three attempts within the durable job, with a stable request key across retries; a valid result writes
once. Unconfigured and invalid configurations leave the classifier unbound. Frequency monitoring and manual review
continue independently of the provider. Assessment storage follows the native signal's visibility and retention.
