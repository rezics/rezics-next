# Keep a project’s asset selection and review updates

For one Catalogue package, [save and compare snapshots in Web](../../docs/products/creation/distribution.md#keep-a-project-record).
For other selections, use [the local project command](../../examples/assets/project.ts) or import `@rezics/distribution/project`.
A project records a Catalogue selection, selected test shop orders and optional local files. Keep it under the
same access controls as the buyer’s history. No command signs in, downloads or installs anything.

## Capture a selection

From the workspace root, prepare a new path per revision. Keep input and output private. The first
command uses the [offline example](../../examples/assets/README.md#choose-releases-and-inspect-files).
For a live review, use the same Catalogue context and account throughout.

```sh
mkdir -p .temp
bun --no-env-file examples/assets/distribution.ts --demo --optional recommended \
  --present 0193d000-0000-7000-8000-000000000001 --manifest > .temp/lighting-plan.json
bun --no-env-file examples/assets/project.ts capture --catalogue .temp/lighting-plan.json \
  --output .temp/lighting-v1.json
```

Use `--shop` instead of or alongside `--catalogue` to select purchases. It accepts a buyer page from
[orders](../../examples/assets/SHOP.md) or a [native demonstration](../../docs/capabilities/economy/asset-shop.md) report.
For the report, the command uses the final `receipt` only. After the campaign demonstration,
the following captures the held, settled or refunded states actually present in the final page.

```sh
bun --no-env-file examples/assets/project.ts capture --shop .temp/asset-native-demo/receipts.json \
  --output .temp/orders-v1.json
bun --no-env-file examples/assets/project.ts audit --project .temp/orders-v1.json --commercial --seats 3
```

Repeat `--shop` for additional pages from **one buyer in one book**. The caller must verify the
origin and account. The pages cannot prove that association offline. Use `--order "$ORDER_ID"` to
select a purchase, repeating the flag for more. Each selection expands exact required offer IDs
through current orders in the supplied pages. Missing pages can leave missing prerequisites. With
no order filter the project includes all supplied orders, including refunded history. Duplicate
orders and multiple current purchases for the same offer are rejected.

Use `--local FILE` alone or alongside the other sources for materials without a published identity.
Choose an [intake report](INTAKE.md) or a [verified pin list](LOCAL.md#track-project-usage). The project
keeps up to 2,048 distinct relative paths and their lengths and digests. A path identifies a local slot
for updates. A rename changes the slot. Replacing bytes at the same path changes its file evidence.
The paths stay out of generated credit lines. The audit flags each `local:<path>` for a rights review.
Attaching identical bytes to a purchase cannot extend its terms to a local slot.

A snapshot holds the exact package lock, contents, per-Subject revision, disclosed license names and
plain HTTPS license links, SHA-256 and size pins, buyer terms and delivery observations. The full
resolved report adds solver edges. A bare distribution manifest leaves prerequisite evidence unknown.
When resolution is blocked, review its issues and resolve required dependencies before capture.
Download locations, shop payouts and journal transactions stay out of the project. The SHA-256
fingerprint binds reviews to those facts. It detects accidental edits. It does not authenticate
the supplied files, replace a current grant or prove that an asset is installed.

## Review usage and draft credits

Audit exits with code 2 and a JSON report when any item needs attention. Invalid inputs fail separately.
The default use is one seat. Add `--commercial`, `--modify`, `--redistribute`, `--training` and
`--seats N` for the intended work. A returned order, a missing or unavailable prerequisite and a
seat or usage restriction are distinct findings. Review held orders before relying on them. Verify
current authorization at delivery. Independently check external prerequisites again in the actual
environment. Catalogue license claims always need review. A purchase cannot confer rights on a
different Subject by matching its title, product or digest.

Use `--intake "$REPORT"` on audit to compare an [intake report](INTAKE.md) against file pins.
The grouped file list retains each source reference, even when several licenses describe the
same bytes. Alternatively, pass `--library "$INDEX"` to audit against the latest saved
[local library](LOCAL.md) inventory. Its report identifies the index revision and omitted mirrors.
Refresh sources first. Paths come only from the supplied evidence. A missing encoding may be an unused alternative.
The project tool never opens a path mentioned in a document.

For one Catalogue package, [review credits in Web](../../docs/products/creation/distribution.md#review-credits-for-one-snapshot)
and keep the downloaded JSON sheet with its exact snapshot. Web and the command use the same format.
For a credit draft, review each title and license first. Enter the exact required credit in a
separate JSON file. Use the audit’s `project` digest and `ref` values such as `order:<order-id>` or
`subject:<subject-id>`. This example shows placeholders.

```json
{
  "project": "<reviewed project SHA-256>",
  "credits": [{ "ref": "order:<order-id>", "line": "Harbour studio collection by North Quay" }]
}
```

```sh
bun --no-env-file examples/assets/project.ts credits --project .temp/orders-v1.json \
  --notices .temp/credits.json --output .temp/CREDITS.txt
```

Hosts can use `readProjectCreditSheet(project, input)` to read a subset of unique, known
references and their exact lines. A line must be nonblank, single-line text of at most 2,048
UTF-16 units. The project fingerprint binds the selection. Anyone with the sheet can edit its
wording, so review each line again before including it. Catalogue drafts list all recorded
Subjects, including those without a line. Review external requirements separately.

Web supplies `projectCredits` with a title, warning and reminders for missing terms or
credit lines in the interface language. Source labels, license names, links and reviewed
lines retain their exact text. The command uses the default English prompts. The separate
JSON sheet has the same format in every language.

The draft omits refunded purchases and flags missing attribution or uncertain delivery. A supplied
line satisfies only the missing-line check. Verify the wording before publishing. The same `--notices` file can
accompany `audit`. Refresh the review when the project changes. For a supported local purchase,
follow the [Godot](../../examples/assets/godot/README.md),
[Unity](../../examples/assets/unity/README.md) or [Unreal](../../examples/assets/unreal/README.md)
media import guide.

## Compare an update or revisit an older selection

Capture the new review on a separate path, then inspect changed releases, contents, requirements,
omissions, rights, files and order availability. Even an unchanged package lock can have changed file
evidence. A different Catalogue context requires a separate comparison.

```sh
bun --no-env-file examples/assets/project.ts diff --project .temp/lighting-v1.json --next .temp/lighting-v2.json
bun --no-env-file examples/assets/project.ts lock --project .temp/lighting-v1.json --output .temp/previous-lock.json
bun --no-env-file examples/assets/distribution.ts --demo --optional recommended \
  --present 0193d000-0000-7000-8000-000000000001 --locked .temp/previous-lock.json --manifest
```

To return to a prior selection, resolve again with that lock, the original roots and options and
current environment evidence. Capture the resulting plan and fresh buyer pages. Diff and audit before
changing any installation. An unavailable release or changed grant can prevent restoration. The lock
only pins package choices. Use the appropriate client to manage installed files and backups.

## Host integration and limits

```ts
import {
  captureProject,
  readProject,
  compareProjects,
  auditProject,
  projectCredits,
} from '@rezics/distribution/project';

const next = await captureProject({ catalogue: planWithManifest, buyerPages: [orders], orderIds: [orderId] });
const previous = await readProject(storedJson);
const changes = compareProjects(previous, next);
const findings = auditProject(next, { use: { commercial: true, seats: 3 }, intake });
const draft = projectCredits(next);
```

The CLI accepts regular UTF-8 JSON files up to 8 MiB each and 32 MiB combined. A normalized snapshot
can contain up to 64 Catalogue Subjects, 16 buyer pages of twelve orders each and 4 MiB of selected
facts. An output path must be new. Omitting it prints the result to standard output. Handle text and
paths from these documents as private, untrusted data.
