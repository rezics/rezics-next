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

Classification uses a partial index on due [Board signals](publication-frequency.md). Each configured worker
claims one signal at a time. A pass fixes its upper time bound and steps past unavailable homes. A 45-second
lease lets another worker recover an interrupted attempt. The worker releases its database connection before
contacting the provider. It verifies the exact signal, revision and live lease before sending text and again
when storing a result. Both operations require a publication less than 24 hours old.

A temporary failure schedules another attempt after five seconds, then ten seconds. Each signal allows at most
three attempts, including interrupted ones. Retries use a stable request key for the same policy, model, signal and
revision. Concealed content and permanent refusals finish without an assessment. Missing or invalid configuration
disables both admission and processing. Frequency monitoring and manual review continue independently. Assessment
storage follows the native signal's visibility and retention.

## Public Account profile reports

A signed-in reporter can file a case against the Account ID and profile version from the ordinary canonical handle
read. Access checks the same current active handle claim and the public Account fields again at submission. An edit or
handle move makes an older version unavailable. The version covers the Account-owned name, biography, links and public
view settings. Media and Catalogue evidence retain their own authorities.

Content retains only that version, the immutable Account ID, the submitted reason and the reporter's statement. The
private receipt and withdrawal remain bound to the reporter and exact case. Case history links only to the currently
readable canonical handle. When it is unavailable, the receipt remains and the target has no public link.

Human reviewers need current Global report read authority. Dismissal requires separate Global moderation write
authority and settles the case without any Account action. Account suspension and its audit remain with Access.

## Remaining moderation coverage

Platform-wide burst detection needs an independently authorized moderation surface. The Board detector cannot see
other Boards or join adjacent minute buckets. Design a bounded rolling observation with deduplication across source
routes and delayed delivery, then qualify ordinary bursts, bursts straddling a minute, multi-Board bursts and a queued
old delivery. Platform evidence must obey exact source disclosure, account erasure and current reviewer authority.

Direct reports against individual media need an owning scope and an exact retained evidence contract. Media attached
to a Post can currently be raised through a Post report.

Any rule that automatically changes content visibility or account capability needs a versioned allowlist of actions,
native command authority, an exact current revision fence, an attributable audit event, reversal and appeal. Pilot
classification with rule-specific precision, false-positive and reviewer disagreement measurements first. The model
protocol provides classification and no action authority.
