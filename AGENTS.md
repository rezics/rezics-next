# AI agent instructions

Precedence: the maintainer's current instruction, this file, repository owner documents, then accepted
[rezics-next-discussion](https://github.com/rezics/rezics-next-discussion) decisions for topics still owned there.
Keep one authority per topic. When moving a topic here, replace its discussion page with a pointer in the same change.

Use English for code, comments, documents and commits. Rewrite adopted topics in English without machine translation,
decision attribution or superseded material. Keep task and ticket IDs in commit messages. Put temporary files in
`.temp/` and durable decisions in their repository owner documents.

The `legacy` branch and tags `legacy-final` and `legacy-main-final` are read-only behaviour references.
Keep them out of merges. Port only code required by the new contract, add tests, and cite `legacy-final:<path>`
in the commit message.

REZICS is pre-production. Update contracts, fixtures, and local data directly. Superseded pre-release contracts
and data require no compatibility shims or migration paths.

Start from the assignment and the relevant owner sections. Infer the underlying requirement and fix its owning
module and affected uses within the assigned scope. Raise cross-owner findings with the responsible owner.
Follow [direct ownership](docs/development/ownership.md) for one responsible owner and direct peer feedback.
Use the [owner communication rules](docs/development/ownership.md#owner-communication) for direct collaboration and status on request.
Follow [CONTRIBUTING](CONTRIBUTING.md#worktree-lifecycle) from task checkout through automatic closeout.
Use the [development workflow](docs/development/README.md) when the task calls for a repository procedure.
For ongoing work, use [visible dispatch and continuity](docs/development/delivery.md#visible-dispatch-and-continuity).
