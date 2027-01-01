# Set discussion fields

Open **Manage Realm → Discussion classification** in a public or protected Realm. The editor requires
Realm management, a writable Realm and both the `realm.discussion_classifications` and
`realm.discussion_fields_set` [operation markers](../../../../../../services/kernel/src/access/gates/README.md#admission).
A session with only the read marker can browse the fields without opening the editor.
Being a discussion author, a moderator or a manager of another Realm is insufficient.
The server checks management of this Realm again on every retry. A catalogue is optional.
Making the Realm protected preserves its fields, decisions and publication requirements.
A choice can help readers find a discussion only when they already have access to it.

1. Choose **Add field**. Give the field a unique name, choose its source and set the maximum
   number of choices from one to eight. Lowering the maximum preserves existing choices.
   Authors can still edit the opening text. The next classification change must meet the new
   limit. If three protected choices remain and the maximum drops to one, a manager must
   remove at least two in the same update.
2. For **Direct selection**, add local labels such as “Reading notes” or look up exact public Subjects.
   Search by name or paste a Subject link or ID. A required field needs at least one option
   without direct or inherited restrictions. A required field may consist entirely of exact Subjects.
   If every unrestricted choice depends on a Subject, the editor warns that losing access could prevent
   writers from publishing. A local label with no parent or restrictions keeps a choice available.
3. For **Manager approval**, add only exact Subjects. A manager can approve a reference on a
   published discussion whose opening post links that Subject. Editing the opening ends approval.
   Setting up the field leaves existing discussions unchanged.
4. Add a **Description for readers** when writers need help choosing. For example, “Book club” can say
   “Plan the next meeting” while “Comparing editions” says “Discuss differences between translations.”
   The description belongs to this Realm’s option. You can edit or clear it on a local label or
   exact Subject without replacing the option or losing its assignments and approvals.
5. Choose **Done** after each option and field. Check **Review changes**, then **Confirm and save**.
   Review shows the new text and marks descriptions that will be removed.
   Removing a saved field or option retires its existing decisions. Adding it again starts fresh.
   To replace a saved Subject or change a saved field’s source, remove the old entry and add a new one.

A Realm can have up to eight fields and 64 options in total. Each field needs at least one option.
One discussion can use up to 32 choices.

Use one line of plain text for each name, local label or description. Names and labels can have
up to 80 characters. Descriptions can have up to 64. The editor trims surrounding whitespace and
counts Unicode code points after NFC normalization. Leaving the description blank removes it.

## Control who can change a choice

Choose a **Parent option** in the same field to group related options. **Managers only** applies
to that option and its descendants. A parent match does not assign an extra choice.

Use **Manager-only combination** to add one to four conditions from other fields.
For example, restrict “Bilingual workshop” together with “Translation notes”. A reader can choose
either by itself. Only a manager can enter or leave the combination by changing either field.
All listed conditions must apply together. A child counts toward its parent. Two branches
in the same field need two choices. If lowering a maximum makes a combination impossible,
edit the named option to remove a condition or raise the limit before reviewing the change.

A writer can switch from “Bugs › Title layout” to “Bugs › Line wrapping” while keeping
“Bugs + Confirmed” intact. In a single-choice field, select the new child. In a full
multi-choice field, removing the original first could break the pairing. Choose **Replace**
beside the original and select the new child in one step. Review the other choices, then
**Save classification**. Manager-only choices and approvals still require a manager.

If removing an option leaves a broken parent or condition, edit each affected choice before saving.
An unavailable Subject keeps a removable slot. Reload to check access or explicitly remove it.
Descriptions stay hidden along an unavailable path. If a child still has its own valid label or
Subject, remove or change its parent to review its description again.
Review distinguishes editions with the same name and shows the choices being removed.

If a save fails and the editor rechecks your access, **Try again** repeats only the read.
When you still manage the same policy, the editor keeps local edits and removals. For each
**Unconfirmed Subject**, choose **Edit** to select the Subject and reenter its description,
or remove that new option. An **Unavailable Subject** already belongs to the saved policy.
Review the affected rules and choices before saving again.

If a writer has no available choice in a required field, restore access to the Subject, provide
an unrestricted option or make the field optional. A child of an unavailable Subject also disappears.
A manager can still use a visible manager-only option. After the repair, writers can refresh the
choices in the composer without retyping their discussion.

## Request ownership

The management visit mounts the [editor](editor.tsx) on first entry. The account, Realm visit and
operation admission own the draft. Changing sections keeps it and cancels unfinished reads.
In a protected Realm, hide a returning draft until a fresh read confirms the same fields
and visible Subjects. Check again on focus and reconnect. A temporary read failure keeps
the draft hidden while you retry. A replacement account or lost
admission retires the draft. Both [server functions](actions.ts) check
the supplied account against the prepared session. The write also uses the session CSRF header.

One private `discussionClassifications?fieldsOnly=yes` read supplies the policy and visible Subject
names. Opening the editor reads no discussions, catalogue or per-option records. Searching uses the
shared bounded Subject picker. The [transport](transport.ts) sends the complete field selection and
policy revision in one `discussionFields` PUT. A confirmed save reads the policy again for assigned IDs.
If the response is lost or another manager changed the fields, the editor checks the current policy
automatically. A failed check retries only the read. A complete match includes all existing IDs and
checks server-assigned IDs for new fields, options and rules. It shows the current settings without
claiming a receipt. Otherwise compare the current fields with **Your draft** before choosing whether
to discard your edits. An uncertain write can be retried with the original body and key only when the
policy revision and visible options still permit it.

A 404 on the first save conceals its cause. Hide the draft until a current fields-only read confirms the
same account, management and policy revision. Use that read for both discard and removal review.
Clear names, IDs and descriptions of unconfirmed Subjects, retaining the option IDs used by parents
and rules. If a retry after an uncertain save returns 404, the first write may have succeeded.
The editor checks the fields again and keeps the comparison read-only. It never starts a replacement write from that draft.

[Classification contract](../../../../../../docs/capabilities/community/realm-classification.md) ·
[Protected book club](../../../stories/realms/readers-across-languages/protected-classification.stories.tsx) ·
[Management examples](../../../stories/realms/readers-across-languages/discussion-field-settings.stories.tsx) ·
[Replacing one choice](../../../stories/realms/readers-across-languages/discussion-choice-picker.stories.tsx) ·
[Repair and transport cases](../../../../tests/realm-discussion-fields.test.ts)
