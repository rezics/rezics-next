import type { TSchema } from 'typebox';
import { type Validator } from 'typebox/compile';
/** Only the standalone process root selects this closed producer set, before the first command.
 * A late request cannot change the catalogue or acquire additional product validators. */
export declare function initializeAccountEventTypes(): void;
/** Collect the declared producer contracts before process resources start. */
export declare function initializeEventTypes(): void;
/** Schema view retained for consumers that inspect event contracts. */
export declare function EVENT_TYPES(): Readonly<{
    readonly 'com.rezics.atlas.changed.v1': import("typebox").TObject<{
        atlasId: import("typebox").TString;
    }>;
    readonly 'com.rezics.template.changed.v1': import("typebox").TObject<{
        templateId: import("typebox").TString;
    }>;
    readonly 'com.rezics.template.participated.v1': import("typebox").TObject<{
        templateId: import("typebox").TString;
    }>;
    readonly "com.rezics.geo.place.import-proposed.v1": import("typebox").TObject<{
        subjectId: import("typebox").TString;
        candidateId: import("typebox").TString;
    }>;
    readonly "com.rezics.geo.place.boundary-proposed.v1": import("typebox").TObject<{
        subjectId: import("typebox").TString;
        boundaryCandidateId: import("typebox").TString;
    }>;
    readonly 'com.rezics.search.recent-changed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.search.trending.changed.v1': import("typebox").TObject<{}>;
    readonly "com.rezics.search.erasure.progress.v1": import("typebox").TObject<{}>;
    readonly 'com.rezics.zone.created.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.configured.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.published.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.deleted.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.restored.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.taken_down.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.takedown_released.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.held.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.hold_released.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.purge_pending.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.zone.purged.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.context-role-delivery-advanced.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.access.organization-close.page.v1': import("typebox").TObject<{
        count: import("typebox").TInteger;
        members: import("typebox").TArray<import("typebox").TString>;
        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.organization-close.release.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.organization-close.completed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.rating-counter.changed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        at: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.realm.claim.approve.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        requestId: import("typebox").TString;
        claimantAccountId: import("typebox").TString;
        state: import("typebox").TLiteral<"owned">;
        orphanedAt: import("typebox").TString;
        approvedAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.exposure.opened.v1': import("typebox").TObject<{
        group: import("typebox").TString;
        open: import("typebox").TLiteral<boolean>;
        changed: import("typebox").TBoolean;
    }>;
    readonly 'com.rezics.access.exposure.closed.v1': import("typebox").TObject<{
        group: import("typebox").TString;
        open: import("typebox").TLiteral<boolean>;
        changed: import("typebox").TBoolean;
    }>;
    readonly 'com.rezics.access.operator.fence-page.v1': import("typebox").TObject<{
        pageKey: import("typebox").TString;
        count: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.access.operator.unfence-page.v1': import("typebox").TObject<{
        pageKey: import("typebox").TString;
        count: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.access.operator.subject-unfenced.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        lifted: import("typebox").TBoolean;
    }>;
    readonly 'com.rezics.access.operator.subject-fenced.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        fenced: import("typebox").TBoolean;
        receiptId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.account.suspended.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        state: import("typebox").TLiteral<"suspended">;
        continuationOperationKey: import("typebox").TOptional<import("typebox").TString>;
        minimumAuthnEpoch: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.account.reinstated.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        state: import("typebox").TLiteral<"active">;
        continuationOperationKey: import("typebox").TOptional<import("typebox").TString>;
        minimumAuthnEpoch: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.account.rate-tier-set.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        tier: import("typebox").TUnion<[import("typebox").TLiteral<"ordinary">, import("typebox").TLiteral<"trusted">, import("typebox").TLiteral<"service">]>;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.grant.create.v1': import("typebox").TUnion<[import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
        valid: import("typebox").TString;
        subject: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"active_accounts">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"organization">;
            id: import("typebox").TString;
            role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
        }>]>;
    }>, import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
        valid: import("typebox").TString;
        subjectId: import("typebox").TString;
        subjectRole: import("typebox").TUnion<[import("typebox").TLiteral<"">, import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
    }>]>;
    readonly 'com.rezics.access.grant.change.v1': import("typebox").TUnion<[import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
        valid: import("typebox").TString;
        subject: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"active_accounts">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"organization">;
            id: import("typebox").TString;
            role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
        }>]>;
    }>, import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
        valid: import("typebox").TString;
        subjectId: import("typebox").TString;
        subjectRole: import("typebox").TUnion<[import("typebox").TLiteral<"">, import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
    }>]>;
    readonly 'com.rezics.access.grant.revoke.v1': import("typebox").TUnion<[import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
        valid: import("typebox").TString;
        subject: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"active_accounts">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"organization">;
            id: import("typebox").TString;
            role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
        }>]>;
    }>, import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
        valid: import("typebox").TString;
        subjectId: import("typebox").TString;
        subjectRole: import("typebox").TUnion<[import("typebox").TLiteral<"">, import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
    }>]>;
    readonly 'com.rezics.access.role-grant.create.v1': import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        subject: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"active_accounts">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"organization">;
            id: import("typebox").TString;
            role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
        }>]>;
        role: import("typebox").TString;
        valid: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.role-grant.change.v1': import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        subject: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"active_accounts">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"organization">;
            id: import("typebox").TString;
            role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
        }>]>;
        role: import("typebox").TString;
        valid: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.role-grant.revoke.v1': import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        subject: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"active_accounts">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"organization">;
            id: import("typebox").TString;
            role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
        }>]>;
        role: import("typebox").TString;
        valid: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.assignment.create.v1': import("typebox").TObject<{
        requestedBy: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.assignment.revoke.v1': import("typebox").TObject<{
        requestedBy: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.governance.bootstrapped.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        resource: import("typebox").TObject<{
            route: import("typebox").TLiteral<0>;
            id: import("typebox").TLiteral<"00000000-0000-8000-8000-000000000000">;
        }>;
        role: import("typebox").TLiteral<string>;
    }>;
    readonly 'com.rezics.access.handle-held.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
        reservationId: import("typebox").TString;
        operationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.organization-handle-published.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
        operationId: import("typebox").TString;
        reservedHandleException: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.account-handle-published.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
        operationId: import("typebox").TString;
        reservedHandleException: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.transition-handle-claimed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.transition-handle-redirected.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
        reservedUntil: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.handle-transition-completed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.handle-transition-cancelled.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        operationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.handle-transition-released.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.registration-expired.v1': import("typebox").TObject<{
        receiptId: import("typebox").TString;
        accountId: import("typebox").TString;
        minimumAuthnEpoch: import("typebox").TString;
        kind: import("typebox").TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: import("typebox").TNull | import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.registration-handle-released.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        handle: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.handle-reserved.v1': import("typebox").TObject<{
        handle: import("typebox").TString;
        accountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        expiresAt: import("typebox").TString;
        reservedHandleException: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.actor-pending.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        registrationId: import("typebox").TString;
        expiresAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.actor-activated.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.self-read-installed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        installed: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.access.handle-claimed.v1': import("typebox").TObject<{
        handle: import("typebox").TString;
        accountId: import("typebox").TString;
        reservedHandleException: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.handle-redirected.v1': import("typebox").TObject<{
        handle: import("typebox").TString;
        accountId: import("typebox").TString;
        reservedUntil: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.handle-expired.v1': import("typebox").TObject<{
        handle: import("typebox").TString;
        released: import("typebox").TLiteral<true>;
    }>;
    readonly 'com.rezics.access.coordination-reserved.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        relatedAccountId: import("typebox").TString;
        purpose: import("typebox").TLiteral<"operator">;
        reservationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.membership-terminalized.v1': import("typebox").TObject<{
        organizationId: import("typebox").TString;
        memberAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        key: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.organization-created.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        ownerAccountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.authentication-floor-advanced.v1': import("typebox").TObject<{
        receiptId: import("typebox").TString;
        accountId: import("typebox").TString;
        minimumAuthnEpoch: import("typebox").TString;
        kind: import("typebox").TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: import("typebox").TNull | import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.website-session-floor-advanced.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.authenticator-floor-advanced.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.authentication-fenced.v1': import("typebox").TObject<{
        receiptId: import("typebox").TString;
        accountId: import("typebox").TString;
        minimumAuthnEpoch: import("typebox").TString;
        kind: import("typebox").TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: import("typebox").TNull | import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.authentication-established.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        receiptId: import("typebox").TString;
        minimumAuthnEpoch: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.account-updated.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.account-display-name-changed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.agent-verification.reversing.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
        verificationReceiptId: import("typebox").TString;
        receiptId: import("typebox").TString;
        requestedBy: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"revoked">]>;
        reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.agent-verification.reversed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
        verificationReceiptId: import("typebox").TString;
        receiptId: import("typebox").TString;
        requestedBy: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"revoked">]>;
        reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.agent-verification.requested.v1': import("typebox").TObject<{
        requestId: import("typebox").TString;
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.agent-verification.withdrawn.v1': import("typebox").TObject<{
        requestId: import("typebox").TString;
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.agent-verification.approved.v1': import("typebox").TObject<{
        requestId: import("typebox").TString;
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.agent-verification.rejected.v1': import("typebox").TObject<{
        requestId: import("typebox").TString;
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.agent-verification.failed.v1': import("typebox").TObject<{
        requestId: import("typebox").TString;
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
        receiptId: import("typebox").TString;
        problemType: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.agent-verification.verified.v1': import("typebox").TObject<{
        requestId: import("typebox").TString;
        accountId: import("typebox").TString;
        catalogueSubjectId: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.membership-changed.v1': import("typebox").TObject<{
        organizationId: import("typebox").TString;
        memberAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.account-tombstoned.v1': import("typebox").TObject<{
        receiptId: import("typebox").TString;
        accountId: import("typebox").TString;
        minimumAuthnEpoch: import("typebox").TString;
        kind: import("typebox").TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: import("typebox").TNull | import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.access.membership-inverse-reserved.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        principal: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"organization">, import("typebox").TLiteral<"realm">]>;
            id: import("typebox").TString;
        }>;
        reservationId: import("typebox").TString;
        transition: import("typebox").TOptional<import("typebox").TObject<{
            generationId: import("typebox").TString;
            operationId: import("typebox").TString;
        }>>;
    }>;
    readonly 'com.rezics.access.realm-membership-transition-consumed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        principal: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"organization">, import("typebox").TLiteral<"realm">]>;
            id: import("typebox").TString;
        }>;
        reservationId: import("typebox").TString;
        transition: import("typebox").TObject<{
            generationId: import("typebox").TString;
            operationId: import("typebox").TString;
        }>;
        proofTransactionId: import("typebox").TString;
        outcome: import("typebox").TUnion<[import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cancelled">]>;
    }>;
    readonly 'com.rezics.access.realm-membership-legacy-adopted.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        principal: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"organization">, import("typebox").TLiteral<"realm">]>;
            id: import("typebox").TString;
        }>;
        reservationId: import("typebox").TString;
        transition: import("typebox").TObject<{
            generationId: import("typebox").TString;
            operationId: import("typebox").TString;
        }>;
    }>;
    readonly 'com.rezics.access.realm-membership-legacy-recorded.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        realmId: import("typebox").TString;
        holdTransactionId: import("typebox").TString;
        state: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cancelled">]>, import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"uncertain">]>;
    }>;
    readonly 'com.rezics.access.realm-membership-legacy-page.v1': import("typebox").TObject<{
        afterId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        completed: import("typebox").TBoolean;
    }>;
    readonly 'com.rezics.access.membership-inverse-bootstrapped.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        principal: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"organization">, import("typebox").TLiteral<"realm">]>;
            id: import("typebox").TString;
        }>;
        reservationId: import("typebox").TString;
        sourceTransactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.membership-inverse-released.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        principal: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"organization">, import("typebox").TLiteral<"realm">]>;
            id: import("typebox").TString;
        }>;
        reservationId: import("typebox").TString;
        proofTransactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.membership-coordination-released.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        principal: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"organization">, import("typebox").TLiteral<"realm">]>;
            id: import("typebox").TString;
        }>;
        reservationId: import("typebox").TString;
        proofTransactionId: import("typebox").TString;
        organizationId: import("typebox").TString;
        memberAccountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.management-provisioned.v1': import("typebox").TObject<{
        operatorAccountId: import("typebox").TString;
        action: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.responsibility-reserved.v1': import("typebox").TObject<{
        operatorAccountId: import("typebox").TString;
        subjectAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.relation-recorded.v1': import("typebox").TObject<{
        subjectAccountId: import("typebox").TString;
        operatorAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        version: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.responsibility-retired.v1': import("typebox").TObject<{
        operatorAccountId: import("typebox").TString;
        subjectAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.responsibility-released.v1': import("typebox").TObject<{
        operatorAccountId: import("typebox").TString;
        subjectAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.opening-authorized.v1': import("typebox").TObject<{
        operatorAccountId: import("typebox").TString;
        subjectAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        version: import("typebox").TString;
        receiptId: import("typebox").TString;
        actingHumanId: import("typebox").TString;
        purpose: import("typebox").TUnion<[import("typebox").TLiteral<"session">, import("typebox").TLiteral<"credential-management">]>;
        clientId: import("typebox").TString;
        scopes: import("typebox").TArray<import("typebox").TString>;
        requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        expiresAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.operator.opening-consumed.v1': import("typebox").TObject<{
        operatorAccountId: import("typebox").TString;
        subjectAccountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        version: import("typebox").TString;
        receiptId: import("typebox").TString;
        actingHumanId: import("typebox").TString;
        purpose: import("typebox").TUnion<[import("typebox").TLiteral<"session">, import("typebox").TLiteral<"credential-management">]>;
        clientId: import("typebox").TString;
        scopes: import("typebox").TArray<import("typebox").TString>;
        requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        expiresAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.workflow-bound.v1': import("typebox").TObject<{
        digest: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.workflow-approved.v1': import("typebox").TObject<{
        approvalId: import("typebox").TString;
        digest: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.credential-approved-consumed.v1': import("typebox").TObject<{
        approvalId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.workflow-approvals-swept.v1': import("typebox").TObject<{
        route: import("typebox").TInteger;
        count: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.access.credential-floor-advanced.v1': import("typebox").TObject<{
        openingReceiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.standing-parent.installed.v1': import("typebox").TObject<{
        resource: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        actions: import("typebox").TArray<import("typebox").TString>;
    }>;
    readonly 'com.rezics.access.cleanup-continuation.recorded.v1': import("typebox").TObject<{
        continuationId: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.cleanup-continuation.renewed.v1': import("typebox").TObject<{
        continuationId: import("typebox").TString;
        expiresAt: import("typebox").TString;
        receiptId: import("typebox").TString;
    }>;
    readonly 'com.rezics.access.account-discovery-changed.v1': import("typebox").TObject<{
        route: import("typebox").TInteger;
        accountId: import("typebox").TString;
        revision: import("typebox").TString;
        source: import("typebox").TUnion<[import("typebox").TLiteral<"account">, import("typebox").TLiteral<"claim">]>;
    }>;
    readonly 'com.rezics.history.erasure-acknowledged.v1': import("typebox").TObject<{
        version: import("typebox").TInteger;
        outcome: import("typebox").TUnion<[import("typebox").TLiteral<"erased">, import("typebox").TLiteral<"none">]>;
    }>;
    readonly 'com.rezics.commerce.payment_profile.updated.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.commerce.payout_statement.updated.v1': import("typebox").TObject<{
        statementId: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.payout_statement.paid.v1': import("typebox").TObject<{
        statementId: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.offer.created.v1': import("typebox").TObject<{
        offerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.offer.revised.v1': import("typebox").TObject<{
        offerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.offer.delisted.v1': import("typebox").TObject<{
        offerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.order.created.v1': import("typebox").TObject<{
        orderId: import("typebox").TString;
        testOnly: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.order.repair_requested.v1': import("typebox").TObject<{
        orderId: import("typebox").TString;
        name: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.order.updated.v1': import("typebox").TObject<{
        orderId: import("typebox").TString;
        revision: import("typebox").TInteger;
        testOnly: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.money.observed.v1': import("typebox").TObject<{
        orderId: import("typebox").TString;
        transactionIds: import("typebox").TArray<import("typebox").TString>;
        testOnly: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.transactions.recorded.v1': import("typebox").TObject<{
        orderId: import("typebox").TString;
        creatorAccountId: import("typebox").TString;
        transactionIds: import("typebox").TArray<import("typebox").TString>;
        testOnly: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.entitlement.granted.v1': import("typebox").TObject<{
        entitlementId: import("typebox").TString;
        orderId: import("typebox").TString;
    }>;
    readonly 'com.rezics.commerce.entitlement.revoked.v1': import("typebox").TObject<{
        entitlementId: import("typebox").TString;
        orderId: import("typebox").TString;
        reason: import("typebox").TUnion<[import("typebox").TLiteral<"refund">, import("typebox").TLiteral<"dispute">]>;
    }>;
    readonly 'com.rezics.commerce.entitlement.restored.v1': import("typebox").TObject<{
        entitlementId: import("typebox").TString;
        orderId: import("typebox").TString;
    }>;
    readonly "com.rezics.community.realm-discovery.invalidated.v1": import("typebox").TObject<{
        target: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"context" | "media" | "realm">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"context" | "media" | "realm">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"context" | "media" | "realm">;
            id: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"source-fence">;
            route: import("typebox").TInteger;
            source: import("typebox").TString;
            externalId: import("typebox").TString;
            fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"exposure">;
            group: import("typebox").TString;
        }>]>;
        origin: import("typebox").TObject<{
            partition: import("typebox").TInteger;
            epoch: import("typebox").TInteger;
            position: import("typebox").TString;
            eventId: import("typebox").TString;
            resourceId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            type: import("typebox").TString;
        }>;
        revisionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        nativeVersion: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.community.realm-discovery.changed.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        realmEpoch: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.removed.v1': import("typebox").TObject<{
        kind: import("typebox").TLiteral<"realm">;
        id: import("typebox").TString;
        state: import("typebox").TLiteral<"active" | "removed">;
        headRevisionId: import("typebox").TString;
        version: import("typebox").TString;
        at: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.restored.v1': import("typebox").TObject<{
        kind: import("typebox").TLiteral<"realm">;
        id: import("typebox").TString;
        state: import("typebox").TLiteral<"active" | "removed">;
        headRevisionId: import("typebox").TString;
        version: import("typebox").TString;
        at: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.membership.cancelled.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        transactionId: import("typebox").TString;
        publicationTransactionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        transition: import("typebox").TObject<{
            generationId: import("typebox").TString;
            operationId: import("typebox").TString;
            outcome: import("typebox").TUnion<[import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cancelled">]>;
        }>;
        at: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.membership.certified.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        transactionId: import("typebox").TString;
        publicationTransactionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        transition: import("typebox").TObject<{
            generationId: import("typebox").TString;
            operationId: import("typebox").TString;
            outcome: import("typebox").TUnion<[import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cancelled">]>;
        }>;
        state: import("typebox").TUnion<[import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cancelled">]>;
    }>;
    readonly 'com.rezics.community.party-locator.projected.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.account-records.erased.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.revision-locator.indexed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        found: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.community.revision-locators.removed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        found: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.community.revisions.erased.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        found: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.community.realm.address-claim-pending.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        address: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.address-claim-accepted.v1': import("typebox").TUnion<[import("typebox").TObject<{
        realmId: import("typebox").TString;
        address: import("typebox").TString;
    }>, import("typebox").TObject<{
        realmId: import("typebox").TString;
        revisionId: import("typebox").TString;
        address: import("typebox").TString;
    }>]>;
    readonly 'com.rezics.community.realm.address-changed.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        revisionId: import("typebox").TString;
        address: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.address-activated.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        address: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.address-reservation-skipped.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        address: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.address-reserved.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        address: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.claim-requested.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        requestId: import("typebox").TString;
        state: import("typebox").TLiteral<"pending">;
        orphanedAt: import("typebox").TString;
        claimEligibleAt: import("typebox").TString;
        requestedAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.claim-withdrawn.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        requestId: import("typebox").TString;
        state: import("typebox").TLiteral<"withdrawn">;
        orphanedAt: import("typebox").TString;
        requestedAt: import("typebox").TString;
        withdrawnAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.created.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.updated.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.ban.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        reason: import("typebox").TString;
        actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        at: import("typebox").TString;
        expiresAt: import("typebox").TOptional<import("typebox").TString>;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.unban.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        at: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.membership.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        role: import("typebox").TUnion<[import("typebox").TLiteral<"member">, import("typebox").TNull]>;
        at: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.membership.requested.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        operationId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"join">, import("typebox").TLiteral<"leave">, import("typebox").TLiteral<"removal">, import("typebox").TLiteral<"manager_removal">]>;
        at: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.membership.terminalized.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        accountId: import("typebox").TString;
        reservationId: import("typebox").TString;
        transactionId: import("typebox").TString;
        at: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.member-locator.projected.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        realmId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.member-locator.settled.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        realmId: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm.memberships-erased.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        realmId: import("typebox").TString;
        at: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.member-locators.erased.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        realmIds: import("typebox").TArray<import("typebox").TString>;
    }>;
    readonly 'com.rezics.community.publication.adopted.v1': import("typebox").TObject<{
        publicationId: import("typebox").TString;
        realmId: import("typebox").TString;
        subjectId: import("typebox").TString;
        verdict: import("typebox").TLiteral<"adopt" | "reject" | "withdraw">;
        predecessor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        subjectRevisionId: import("typebox").TNull;
        publishedAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication.withdrawn.v1': import("typebox").TObject<{
        publicationId: import("typebox").TString;
        realmId: import("typebox").TString;
        subjectId: import("typebox").TString;
        verdict: import("typebox").TLiteral<"adopt" | "reject" | "withdraw">;
        predecessor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        subjectRevisionId: import("typebox").TNull;
        publishedAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication.rejected.v1': import("typebox").TObject<{
        publicationId: import("typebox").TString;
        realmId: import("typebox").TString;
        subjectId: import("typebox").TString;
        verdict: import("typebox").TLiteral<"adopt" | "reject" | "withdraw">;
        predecessor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        subjectRevisionId: import("typebox").TNull;
        publishedAt: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication-subject-candidate.projected.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.subject-realms.configured.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication-intent.opened.v1': import("typebox").TObject<{
        intentId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication-intent.aborted.v1': import("typebox").TObject<{
        intentId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication-subject-reservation.recorded.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.publication-subject-reservation.dispatched.v1': import("typebox").TObject<{
        intentId: import("typebox").TString;
        subjectId: import("typebox").TString;
        realmId: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm-discovery.applied.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        generation: import("typebox").TString;
    }>;
    readonly 'com.rezics.community.realm-discovery.expired.v1': import("typebox").TObject<{
        realmId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"bucket">, import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"board">]>;
    }>;
    readonly "com.rezics.content.review-discovery.opened.v1": import("typebox").TObject<{
        route: import("typebox").TInteger;
        id: import("typebox").TString;
    }>;
    readonly "com.rezics.content.review-discovery.progress.v1": import("typebox").TObject<{
        route: import("typebox").TInteger;
        id: import("typebox").TString;
        version: import("typebox").TString;
        complete: import("typebox").TBoolean;
    }>;
    readonly "com.rezics.content.review-discovery.changed.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        through: import("typebox").TString;
        ids: import("typebox").TArray<import("typebox").TString>;
        origin: import("typebox").TObject<{
            partition: import("typebox").TInteger;
            epoch: import("typebox").TInteger;
            position: import("typebox").TString;
            eventIndex: import("typebox").TInteger;
            id: import("typebox").TString;
            type: import("typebox").TString;
        }>;
    }>;
    readonly "com.rezics.content.realm-discovery.changed.v1": import("typebox").TObject<{
        realmId: import("typebox").TString;
        realmEpoch: import("typebox").TString;
        boardId: import("typebox").TString;
        threadId: import("typebox").TString;
        sourceRoute: import("typebox").TInteger;
        creationDay: import("typebox").TString;
        sourceVersion: import("typebox").TString;
        contributing: import("typebox").TBoolean;
        change: import("typebox").TUnion<[import("typebox").TLiteral<1>, import("typebox").TLiteral<-1>]>;
    }>;
    readonly "com.rezics.content.realm-discovery.prepared.v1": import("typebox").TObject<{
        route: import("typebox").TInteger;
        intent: import("typebox").TString;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.content.realm-discovery.outcome.v1": import("typebox").TObject<{
        route: import("typebox").TInteger;
        intent: import("typebox").TString;
        generation: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.board-thread.projected.v1': import("typebox").TObject<{
        boardId: import("typebox").TString;
        threadId: import("typebox").TString;
        sourceEpoch: import("typebox").TInteger;
        sourcePosition: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.board-thread.pin.changed.v1': import("typebox").TObject<{
        boardId: import("typebox").TString;
        threadId: import("typebox").TString;
        actorId: import("typebox").TString;
        pinned: import("typebox").TBoolean;
        pinPosition: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.content.media.reserved.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
        actorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.uploaded.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
        actorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.available.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.rejected.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
        decisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.erased.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.collection-pending.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.collected.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        containerId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.import-requested.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.media.taken-down.v1': import("typebox").TObject<{
        mediaId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.manuscript.restricted.v1': import("typebox").TObject<{
        targetKind: import("typebox").TLiteral<"manuscript">;
        targetId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.manuscript.restored.v1': import("typebox").TObject<{
        targetKind: import("typebox").TLiteral<"manuscript">;
        targetId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.manuscript.erasure-requested.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        documentId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.manuscript.erased.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        documentId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.moderation.appeal-created.v1': import("typebox").TObject<{
        appealId: import("typebox").TString;
        partyRoute: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.content.moderation.appeal-resolved.v1': import("typebox").TObject<{
        appealId: import("typebox").TString;
        partyRoute: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.content.moderation.publication-signal-reviewed.v1': import("typebox").TObject<{
        boardId: import("typebox").TString;
        signalId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.moderation.takedown.v1': import("typebox").TObject<{
        targetKind: import("typebox").TUnion<[import("typebox").TLiteral<"board">, import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"post">]>;
        targetId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.moderation.restored.v1': import("typebox").TObject<{
        targetKind: import("typebox").TUnion<[import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"post">]>;
        targetId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.moderation.revision-restricted.v1': import("typebox").TObject<{
        targetKind: import("typebox").TLiteral<"post">;
        targetId: import("typebox").TString;
        revisionId: import("typebox").TString;
        mode: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"hard">]>;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.moderation.revision-restored.v1': import("typebox").TObject<{
        targetKind: import("typebox").TLiteral<"post">;
        targetId: import("typebox").TString;
        revisionId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.post.erased.v1': import("typebox").TObject<{
        postId: import("typebox").TString;
        securityRevision: import("typebox").TString;
        accountErasure: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly 'com.rezics.content.moderation.erasure.v1': import("typebox").TObject<{
        threadId: import("typebox").TString;
        postIds: import("typebox").TArray<import("typebox").TString>;
        mediaIds: import("typebox").TArray<import("typebox").TString>;
    }>;
    readonly 'com.rezics.content.author-erasure.requested.v1': import("typebox").TObject<{
        operationId: import("typebox").TString;
        threadId: import("typebox").TString;
        authorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report-locator.installed.v1': import("typebox").TObject<{
        partition: import("typebox").TInteger;
        epoch: import("typebox").TInteger;
        position: import("typebox").TString;
        expected: import("typebox").TString;
        applied: import("typebox").TString;
        complete: import("typebox").TBoolean;
    }>;
    readonly 'com.rezics.content.report-locator.coverage.v1': import("typebox").TObject<{
        partition: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.content.catalogue-report.projected.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report.triaged.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
        revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.content.report-assignment.projected.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report.resolved.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report.withdrawn.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report.created.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
        targetKind: import("typebox").TUnion<[import("typebox").TLiteral<"board">, import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"post">, import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"account">, import("typebox").TLiteral<"manuscript">]>;
        targetId: import("typebox").TString;
        revisionId: import("typebox").TOptional<import("typebox").TString>;
    }>;
    readonly 'com.rezics.content.report-target.projected.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
        targetKind: import("typebox").TUnion<[import("typebox").TLiteral<"board">, import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"post">, import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"account">, import("typebox").TLiteral<"manuscript">]>;
        targetId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.source_fence.taken_down.v1': import("typebox").TObject<{
        route: import("typebox").TInteger;
        source: import("typebox").TString;
        external_id: import("typebox").TString;
        field_group: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
        securityRevision: import("typebox").TString;
        takenDownAt: import("typebox").TOptional<import("typebox").TString>;
        takedownId: import("typebox").TOptional<import("typebox").TString>;
    }>;
    readonly 'com.rezics.content.conversation-activity.projected.v1': import("typebox").TObject<{
        postIds: import("typebox").TArray<import("typebox").TString>;
        sourceEpoch: import("typebox").TInteger;
        sourcePosition: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.board.watch.changed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        boardId: import("typebox").TString;
        watching: import("typebox").TBoolean;
        revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.content.watch.removed.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"publication">]>;
        watchId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.thread.reading-position.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.thread.read-frontier.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.discussion-list.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.favorite.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.own-drafts.repaired.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.hosted-catalogue.locator-repaired.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.board.slow-mode.changed.v1': import("typebox").TObject<{
        boardId: import("typebox").TString;
        intervalSeconds: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.content.feed.indexed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.feed.delivered.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.feed.erased.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.feed.expired.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.edition.creator-indexed.v1': import("typebox").TObject<{
        editionId: import("typebox").TString;
        creatorAccountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.edition.created.v1': import("typebox").TObject<{
        editionId: import("typebox").TString;
        editionRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.edition.published.v1': import("typebox").TObject<{
        editionId: import("typebox").TString;
        editionRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.edition.unpublished.v1': import("typebox").TObject<{
        editionId: import("typebox").TString;
        editionRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.knowledge.lifecycle.changed.v1': import("typebox").TObject<{
        documentId: import("typebox").TString;
        notebookId: import("typebox").TString;
        generation: import("typebox").TString;
        action: import("typebox").TUnion<[import("typebox").TLiteral<"trash">, import("typebox").TLiteral<"restore">]>;
    }>;
    readonly 'com.rezics.content.knowledge.publication.changed.v1': import("typebox").TObject<{
        action: import("typebox").TUnion<[import("typebox").TLiteral<"selected">, import("typebox").TLiteral<"withdrawn">]>;
        documentId: import("typebox").TString;
        publicationId: import("typebox").TString;
        revisionId: import("typebox").TString;
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.conversation.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.benchmark.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.knowledge.notebook.created.v1': import("typebox").TObject<{
        notebookId: import("typebox").TString;
        subjectId: import("typebox").TString;
        structureRevisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.knowledge.notebook.renamed.v1': import("typebox").TObject<{
        notebookId: import("typebox").TString;
        metadataRevisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.knowledge.collaborator.changed.v1': import("typebox").TObject<{
        notebookId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.knowledge.document.created.v1': import("typebox").TObject<{
        notebookId: import("typebox").TString;
        documentId: import("typebox").TString;
        placementId: import("typebox").TString;
        revisionId: import("typebox").TString;
        structureRevisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.knowledge.document.revised.v1': import("typebox").TObject<{
        documentId: import("typebox").TString;
        previousRevisionId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.knowledge.structure.changed.v1': import("typebox").TObject<{
        notebookId: import("typebox").TString;
        structureRevisionId: import("typebox").TString;
        revisionNumber: import("typebox").TString;
        action: import("typebox").TUnion<[import("typebox").TLiteral<"notebook_created">, import("typebox").TLiteral<"placement_added">, import("typebox").TLiteral<"placement_moved">, import("typebox").TLiteral<"placement_reordered">]>;
        placementId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    readonly 'com.rezics.content.thread.created.v1': import("typebox").TObject<{
        placeId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"discussion">, import("typebox").TLiteral<"review">]>;
        subjectIds: import("typebox").TArray<import("typebox").TString>;
        activityAt: import("typebox").TString;
        threadPublishedAt: import("typebox").TOptional<import("typebox").TString>;
        question: import("typebox").TOptional<import("typebox").TLiteral<true>>;
        threadId: import("typebox").TString;
        itemId: import("typebox").TString;
        revisionId: import("typebox").TString;
        actorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.post.created.v1': import("typebox").TObject<{
        placeId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"discussion">, import("typebox").TLiteral<"review">]>;
        subjectIds: import("typebox").TArray<import("typebox").TString>;
        activityAt: import("typebox").TString;
        threadPublishedAt: import("typebox").TOptional<import("typebox").TString>;
        question: import("typebox").TOptional<import("typebox").TLiteral<true>>;
        threadId: import("typebox").TString;
        itemId: import("typebox").TString;
        revisionId: import("typebox").TString;
        actorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.post.published.v1': import("typebox").TObject<{
        placeId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"discussion">, import("typebox").TLiteral<"review">]>;
        subjectIds: import("typebox").TArray<import("typebox").TString>;
        activityAt: import("typebox").TString;
        threadPublishedAt: import("typebox").TOptional<import("typebox").TString>;
        question: import("typebox").TOptional<import("typebox").TLiteral<true>>;
        threadId: import("typebox").TString;
        itemId: import("typebox").TString;
        revisionId: import("typebox").TString;
        actorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.revision.created.v1': import("typebox").TObject<{
        placeId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"discussion">, import("typebox").TLiteral<"review">]>;
        subjectIds: import("typebox").TArray<import("typebox").TString>;
        activityAt: import("typebox").TString;
        threadPublishedAt: import("typebox").TOptional<import("typebox").TString>;
        question: import("typebox").TOptional<import("typebox").TLiteral<true>>;
        threadId: import("typebox").TString;
        itemId: import("typebox").TString;
        revisionId: import("typebox").TString;
        actorId: import("typebox").TString;
        previousSubjectIds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
    }>;
    readonly 'com.rezics.content.authored-field.created.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        subject: import("typebox").TString;
        candidate: import("typebox").TString;
        authorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.authored-field.erased.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        subject: import("typebox").TString;
        authorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.post.restored.v1': import("typebox").TObject<{
        postId: import("typebox").TString;
        securityRevision: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.reaction.changed.v1': import("typebox").TObject<{
        actorId: import("typebox").TString;
        targetKind: import("typebox").TEnum<["thread", "post", "subject"]>;
        targetId: import("typebox").TString;
        previousKind: import("typebox").TUnion<[import("typebox").TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, import("typebox").TNull]>;
        kind: import("typebox").TUnion<[import("typebox").TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, import("typebox").TNull]>;
    }>;
    readonly "com.rezics.content.community-poll.ballot-changed.v1": import("typebox").TObject<{
        accountId: import("typebox").TString;
        threadId: import("typebox").TString;
    }>;
    readonly "com.rezics.content.community-poll.closed.v1": import("typebox").TObject<{}>;
    readonly 'com.rezics.content.author-item.projected.v1': import("typebox").TObject<{
        authorAccountId: import("typebox").TString;
        itemKind: import("typebox").TUnion<[import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"post">]>;
        itemId: import("typebox").TString;
        sourceEpoch: import("typebox").TInteger;
        sourcePosition: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.subject.review-summary.changed.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
        actorId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.subject-thread.projected.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
        threadId: import("typebox").TString;
        sourceEpoch: import("typebox").TInteger;
        sourcePosition: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.manuscript.changed.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        documentId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.manuscript.visibility.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        revisionId: import("typebox").TString;
        visibility: import("typebox").TUnion<[import("typebox").TLiteral<"draft">, import("typebox").TLiteral<"published">]>;
    }>;
    readonly 'com.rezics.content.hosted-catalogue-subject.projected.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
        catalogueId: import("typebox").TString;
        sourceEpoch: import("typebox").TInteger;
        sourcePosition: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.create.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.revise.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.publish.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        revisionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.preparation.changed.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        stageId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.activation.changed.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        stageId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.publication.activated.v1': import("typebox").TObject<{
        catalogueId: import("typebox").TString;
        stageId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report-reporter.projected.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report-reporter.erased.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.report.evidence-erased.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.revision-disclosure.issued.v1': import("typebox").TObject<{
        disclosureId: import("typebox").TString;
        catalogueId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.revision-disclosure.revoked.v1': import("typebox").TObject<{
        disclosureId: import("typebox").TString;
        catalogueId: import("typebox").TString;
    }>;
    readonly 'com.rezics.content.thread.reply-lock.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.content.thread.accepted-answer.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.footprint.changed.v1': import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.bangumi.changed.v1': import("typebox").TObject<{
        operation: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.export.requested.v1': import("typebox").TObject<{
        exportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.anilist.changed.v1': import("typebox").TObject<{
        importId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.personal-import.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.library.bulk.confirmed.v1': import("typebox").TObject<{
        operationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.bulk.changed.v1': import("typebox").TObject<{
        operationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.collection.order-repair.advanced.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
        repairId: import("typebox").TString;
        step: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.library.follow-count.applied.v1': import("typebox").TObject<{
        targetId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.follow-count.withdrawn.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.library.shelf-maintenance.advanced.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.collection.retention-purged.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
        deletionId: import("typebox").TString;
        removed: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.library.type-preparation.changed.v1': import("typebox").TObject<{
        preparationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.yearly-goal.changed.v1': import("typebox").TObject<{
        year: import("typebox").TInteger;
        revision: import("typebox").TString;
    }>;
    readonly "com.rezics.library.passage-bookmarks.changed.v1": import("typebox").TObject<{}>;
    readonly 'com.rezics.library.hosted-reading.changed.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
        revision: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.account-graph.purged.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        kind: import("typebox").TString;
        removed: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.library.pin.updated.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.account-facts.purged.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"entry">, import("typebox").TLiteral<"copy">, import("typebox").TLiteral<"follow">, import("typebox").TLiteral<"geo_subscription">, import("typebox").TLiteral<"published_log">]>;
        examined: import("typebox").TInteger;
        removed: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.library.subject.listed.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.follow.audience.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.library.follow.updated.v1': import("typebox").TObject<{
        targetId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.entry.updated.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.entry.annotations.updated.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.entry.source-observation.admitted.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.entry.source-observation.corrected.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.entry.purged.v1': import("typebox").TObject<{
        deletionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.entry.deleted.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.label.retention-purged.v1': import("typebox").TObject<{
        labelId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.label.changed.v1': import("typebox").TObject<{
        labelId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.label.consolidation.changed.v1': import("typebox").TObject<{
        confirmationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.progress_session.updated.v1': import("typebox").TObject<{
        sessionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.copy.updated.v1': import("typebox").TObject<{
        copyId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.copy.deleted.v1': import("typebox").TObject<{
        copyId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.copy-loan.changed.v1': import("typebox").TObject<{
        loanId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.published_log.updated.v1': import("typebox").TObject<{
        logId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.published_log.purged.v1': import("typebox").TObject<{
        logId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.published_log.deleted.v1': import("typebox").TObject<{
        logId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.collection.updated.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
    }>;
    readonly "com.rezics.library.collection.publication-requested.v1": import("typebox").TObject<{
        collectionId: import("typebox").TString;
        publicationId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.collection.source-capture-completed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.library.collection.publication-staging-sealed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.library.collection.deleted.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.collection.output.reclaimed.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
        generation: import("typebox").TString;
        removed: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.library.collection.member.changed.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
        memberId: import("typebox").TString;
        target: import("typebox").TObject<{
            family: import("typebox").TUnion<import("typebox").TLiteral<"collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone">[]>;
            id: import("typebox").TString;
        }>;
    }>;
    readonly 'com.rezics.library.collection.member.purged.v1': import("typebox").TObject<{
        memberId: import("typebox").TString;
        deletionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.library.collection.listing.changed.v1': import("typebox").TObject<{
        collectionId: import("typebox").TString;
    }>;
    readonly "com.rezics.library.geo-subscription.changed.v1": import("typebox").TObject<{
        subscriptionId: import("typebox").TString;
        revision: import("typebox").TInteger;
        state: import("typebox").TUnion<[import("typebox").TLiteral<"active">, import("typebox").TLiteral<"paused">, import("typebox").TLiteral<"deleted">]>;
    }>;
    readonly "com.rezics.geo.subscription.source.changed.v1": import("typebox").TUnion<[import("typebox").TObject<{
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"place">, import("typebox").TLiteral<"activity">]>;
        targetId: import("typebox").TString;
    }>, import("typebox").TObject<{
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"place">, import("typebox").TLiteral<"activity">]>;
        targetId: import("typebox").TString;
        beforeVersionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        afterVersionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>]>;
    readonly 'com.rezics.launcher.release.submitted.v1': import("typebox").TObject<{
        packageId: import("typebox").TString;
        releaseId: import("typebox").TString;
    }>;
    readonly 'com.rezics.launcher.release.revoked.v1': import("typebox").TObject<{
        packageId: import("typebox").TString;
        releaseId: import("typebox").TString;
    }>;
    readonly 'com.rezics.launcher.report.created.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.launcher.report.resolved.v1': import("typebox").TObject<{
        reportId: import("typebox").TString;
    }>;
    readonly 'com.rezics.launcher.release.published.v1': import("typebox").TObject<{
        packageId: import("typebox").TString;
        releaseId: import("typebox").TString;
    }>;
    readonly 'com.rezics.launcher.release.withdrawn.v1': import("typebox").TObject<{
        packageId: import("typebox").TString;
        releaseId: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.source_classification.changed.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
        associationKey: import("typebox").TString;
        observationDigest: import("typebox").TString;
        state: import("typebox").TUnion<[import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cleared">]>;
    }>;
    readonly 'com.rezics.rating.question.label-changed.v1': import("typebox").TObject<{
        questionId: import("typebox").TString;
        realmId: import("typebox").TString;
        labelRevision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.rating.question.created.v1': import("typebox").TObject<{
        questionId: import("typebox").TString;
        realmId: import("typebox").TString;
        ownerId: import("typebox").TString;
        revision: import("typebox").TLiteral<1>;
    }>;
    readonly 'com.rezics.rating.question.lifecycle-changed.v1': import("typebox").TObject<{
        questionId: import("typebox").TString;
        realmId: import("typebox").TString;
        state: import("typebox").TUnion<[import("typebox").TLiteral<"active">, import("typebox").TLiteral<"retired">]>;
        revision: import("typebox").TInteger;
        generation: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.realm_rank.changed.v1': import("typebox").TObject<{
        questionId: import("typebox").TString;
        populationId: import("typebox").TString;
        subjectId: import("typebox").TString;
        revision: import("typebox").TString;
        lifecycleState: import("typebox").TUnion<[import("typebox").TLiteral<"active">, import("typebox").TLiteral<"retired">]>;
        lifecycleRevision: import("typebox").TInteger;
    }>;
    readonly "com.rezics.rating.identity-repair.page.v1": import("typebox").TObject<{
        voterId: import("typebox").TString;
        workId: import("typebox").TString;
        generation: import("typebox").TString;
        pageId: import("typebox").TString;
        digest: import("typebox").TString;
        terminal: import("typebox").TBoolean;
        mode: import("typebox").TUnion<[import("typebox").TLiteral<"repair">, import("typebox").TLiteral<"withdrawal">]>;
    }>;
    readonly "com.rezics.rating.identity-work.changed.v1": import("typebox").TObject<{
        voterId: import("typebox").TString;
        workId: import("typebox").TString;
        generation: import("typebox").TString;
        action: import("typebox").TUnion<[import("typebox").TLiteral<"admit">, import("typebox").TLiteral<"select">, import("typebox").TLiteral<"cancel">, import("typebox").TLiteral<"invalidate">]>;
    }>;
    readonly "com.rezics.rating.population-total.delivery.v1": import("typebox").TUnion<[import("typebox").TObject<{
        sourcePartition: import("typebox").TInteger;
        populationId: import("typebox").TString;
        serial: import("typebox").TString;
        action: import("typebox").TLiteral<"deliver">;
        deltas: import("typebox").TArray<import("typebox").TObject<{
            questionId: import("typebox").TString;
            shard: import("typebox").TInteger;
            count: import("typebox").TString;
            sum: import("typebox").TString;
        }>>;
    }>, import("typebox").TObject<{
        sourcePartition: import("typebox").TInteger;
        populationId: import("typebox").TString;
        serial: import("typebox").TString;
        action: import("typebox").TLiteral<"received">;
    }>]>;
    readonly "com.rezics.rating.classification-ballot.changed.v1": import("typebox").TObject<{
        actorId: import("typebox").TString;
        subjectId: import("typebox").TString;
        associationId: import("typebox").TString;
        bindingHash: import("typebox").TString;
        assessment: import("typebox").TUnion<[import("typebox").TLiteral<"support">, import("typebox").TLiteral<"oppose">, import("typebox").TNull]>;
        falsePositive: import("typebox").TBoolean;
        revision: import("typebox").TString;
        eligibilityGeneration: import("typebox").TString;
        eligible: import("typebox").TBoolean;
    }>;
    readonly "com.rezics.rating.classification-ballot.cleanup.v1": import("typebox").TObject<{
        actorId: import("typebox").TString;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.rating.classification-aggregate.changed.v1": import("typebox").TObject<{
        subjectId: import("typebox").TString;
        associationId: import("typebox").TString;
        generation: import("typebox").TString;
        asOf: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.erasure-page.applied.v1': import("typebox").TObject<{
        voterId: import("typebox").TString;
        pageId: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.voter-realm.changed.v1': import("typebox").TObject<{
        voterId: import("typebox").TString;
        realmId: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.vote.audience-changed.v1': import("typebox").TObject<{
        voterId: import("typebox").TString;
        questionId: import("typebox").TString;
        targetId: import("typebox").TString;
        revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.rating.vote.changed.v1': import("typebox").TObject<{
        voterId: import("typebox").TString;
        questionId: import("typebox").TString;
        targetId: import("typebox").TString;
        aggregateTargetId: import("typebox").TOptional<import("typebox").TString>;
        previous: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
        units: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
        revision: import("typebox").TInteger;
        populations: import("typebox").TArray<import("typebox").TString>;
    }>;
    readonly 'com.rezics.rating.aggregate.applied.v1': import("typebox").TObject<{
        applied: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.rating.prior_epoch.work.v1': import("typebox").TObject<{
        action: import("typebox").TUnion<[import("typebox").TLiteral<"check">, import("typebox").TLiteral<"mark">, import("typebox").TLiteral<"advance">]>;
        questionId: import("typebox").TString;
        populationId: import("typebox").TString;
        generation: import("typebox").TString;
        subjects: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.rating.public_figure.changed.v1': import("typebox").TObject<{
        questionId: import("typebox").TString;
        populationId: import("typebox").TString;
        subjectId: import("typebox").TString;
        count: import("typebox").TInteger;
        mean: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
        score: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
        m: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
        C: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
        priorEpoch: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
        revision: import("typebox").TString;
        asOf: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        position: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.segment.page.v1': import("typebox").TUnion<[import("typebox").TObject<{
        voterId: import("typebox").TString;
        direction: import("typebox").TLiteral<"rekey">;
        at: import("typebox").TString;
        allowMissing: import("typebox").TBoolean;
        votes: import("typebox").TArray<import("typebox").TObject<{
            questionId: import("typebox").TString;
            targetId: import("typebox").TString;
            countedTargetId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
            units: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
            revision: import("typebox").TInteger;
            populations: import("typebox").TArray<import("typebox").TString>;
            changedAt: import("typebox").TString;
        }>>;
    }>, import("typebox").TObject<{
        voterId: import("typebox").TString;
        direction: import("typebox").TUnion<[import("typebox").TLiteral<"adding">, import("typebox").TLiteral<"removing">]>;
        erasurePageId: import("typebox").TOptional<import("typebox").TString>;
        votes: import("typebox").TArray<import("typebox").TObject<{
            questionId: import("typebox").TString;
            targetId: import("typebox").TString;
            countedTargetId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
            changedAt: import("typebox").TOptional<import("typebox").TString>;
            units: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
            revision: import("typebox").TInteger;
            populations: import("typebox").TArray<import("typebox").TString>;
        }>>;
    }>, import("typebox").TObject<{
        voterId: import("typebox").TString;
        realmId: import("typebox").TString;
        direction: import("typebox").TUnion<[import("typebox").TLiteral<"adding">, import("typebox").TLiteral<"removing">]>;
        votes: import("typebox").TArray<import("typebox").TObject<{
            questionId: import("typebox").TString;
            targetId: import("typebox").TString;
            countedTargetId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
            changedAt: import("typebox").TOptional<import("typebox").TString>;
            units: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
            revision: import("typebox").TInteger;
        }>>;
    }>]>;
    readonly 'com.rezics.rating.eligibility.changed.v1': import("typebox").TObject<{
        voterId: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.population.pending.v1': import("typebox").TObject<{
        populationId: import("typebox").TString;
        pendingJobs: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.rating.source_statistic.changed.v1': import("typebox").TObject<{
        subjectId: import("typebox").TString;
        source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
        observationDigest: import("typebox").TOptional<import("typebox").TString>;
        sourceRecordId: import("typebox").TString;
    }>;
    readonly 'com.rezics.rating.subject-merge.page.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        survivor: import("typebox").TString;
        voters: import("typebox").TInteger;
    }>;
    readonly "com.rezics.semantic.identity-scope.prearm-received.v1": import("typebox").TObject<{
        captureId: import("typebox").TString;
        disposition: import("typebox").TUnion<[import("typebox").TLiteral<"unsafe">, import("typebox").TLiteral<"cancelled">]>;
    }>;
    readonly "com.rezics.semantic.canonical-generation.committed.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.canonical-generation.delivered.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.canonical-generation.rebuild-continued.v1": import("typebox").TObject<{
        specversion: import("typebox").TLiteral<"1.0">;
        id: import("typebox").TString;
        source: import("typebox").TString;
        type: import("typebox").TLiteral<"com.rezics.semantic.canonical-generation.committed.v1">;
        subject: import("typebox").TOptional<import("typebox").TString>;
        time: import("typebox").TString;
        datacontenttype: import("typebox").TLiteral<"application/json">;
        sequence: import("typebox").TString;
        data: import("typebox").TObject<{
            partition: import("typebox").TInteger;
            generation: import("typebox").TString;
        }>;
    }>;
    readonly "com.rezics.semantic.canonical-generation.continuation.v1": import("typebox").TObject<{
        after: import("typebox").TInteger;
        limit: import("typebox").TInteger;
        unannouncedOnly: import("typebox").TOptional<import("typebox").TLiteral<true>>;
    }>;
    readonly "com.rezics.semantic.identity-public-capture.progress.v1": import("typebox").TObject<{
        captureId: import("typebox").TString;
        version: import("typebox").TString;
        phase: import("typebox").TUnion<[import("typebox").TLiteral<"opened">, import("typebox").TLiteral<"exported">, import("typebox").TLiteral<"advanced">, import("typebox").TLiteral<"completed">]>;
    }>;
    readonly "com.rezics.semantic.identity-scope.retirement.v1": import("typebox").TObject<{
        sourceKey: import("typebox").TString;
        scope: import("typebox").TString;
        registration: import("typebox").TString;
        captureId: import("typebox").TString;
        phase: import("typebox").TUnion<import("typebox").TLiteral<string>[]>;
    }>;
    readonly "com.rezics.semantic.identity-scope.native-associated.v1": import("typebox").TObject<{
        sourceKey: import("typebox").TString;
        scope: import("typebox").TString;
        phase: import("typebox").TUnion<import("typebox").TLiteral<string>[]>;
        transactionId: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.identity-scope.directory-enrolled.v1": import("typebox").TObject<{
        sourceKey: import("typebox").TString;
        scope: import("typebox").TString;
        transactionId: import("typebox").TString;
    }>;
    readonly 'com.rezics.semantic.public-output.capture.v1': import("typebox").TObject<{
        captureId: import("typebox").TString;
    }>;
    readonly "com.rezics.definitions.catalogue.artifact.v1": import("typebox").TObject<{
        digest: import("typebox").TString;
        kind: import("typebox").TUnion<import("typebox").TLiteral<string>[]>;
    }>;
    readonly "com.rezics.definitions.catalogue.build-requested.v1": import("typebox").TObject<{
        rootDigest: import("typebox").TString;
    }>;
    readonly "com.rezics.definitions.catalogue.activation-requested.v1": import("typebox").TObject<{
        rootDigest: import("typebox").TString;
        activationId: import("typebox").TString;
    }>;
    readonly "com.rezics.definitions.catalogue.progress.v1": import("typebox").TObject<{
        rootDigest: import("typebox").TString;
        state: import("typebox").TUnion<import("typebox").TLiteral<string>[]>;
        steps: import("typebox").TString;
    }>;
    readonly "com.rezics.definitions.catalogue.activated.v1": import("typebox").TObject<{
        rootDigest: import("typebox").TString;
        head: import("typebox").TInteger;
        kindSpec: import("typebox").TLiteral<"https://rezics.com/definitions/kind/1">;
        reduction: import("typebox").TLiteral<"https://rezics.com/definitions/kind-reduction/1">;
    }>;
    readonly 'com.rezics.semantic.public-source.advanced.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        bootstrap: import("typebox").TString;
        execution: import("typebox").TString;
    }>;
    readonly 'com.rezics.semantic.context-directory.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.semantic.provider-review.projected.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.semantic.composite.registered.v1': import("typebox").TObject<{
        context: import("typebox").TString;
        digest: import("typebox").TString;
    }>;
    readonly 'com.rezics.semantic.erasure.scheduled.v1': import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.erasure.locator-scheduled.v1": import("typebox").TObject<{
        position: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.erasure.locator-admitted.v1": import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.erasure.locator-advanced.v1": import("typebox").TObject<{
        position: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.erasure.progress.v1": import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.identity-epoch.home-available.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        after: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.identity-epoch.bootstrap-scheduled.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
    }>;
    readonly "com.rezics.semantic.identity-epoch.admitted.v1": import("typebox").TObject<{
        jobId: import("typebox").TString;
        epoch: import("typebox").TString;
        partition: import("typebox").TInteger;
    }>;
    readonly "com.rezics.semantic.identity-epoch.progress.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.identity-rating-repair.continuation.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        voterPartition: import("typebox").TInteger;
        obligationId: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"prepare">, import("typebox").TLiteral<"drain">]>;
        originals: import("typebox").TArray<import("typebox").TString>;
    }>;
    readonly "com.rezics.semantic.identity-epoch.bootstrap.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.semantic.record.deleted.v1": import("typebox").TUnion<[import("typebox").TObject<{
        kind: import("typebox").TLiteral<"context">;
        id: import("typebox").TString;
        version: import("typebox").TString;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"candidate">;
        id: import("typebox").TString;
        subject: import("typebox").TString;
        version: import("typebox").TString;
        deletedAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        purgeAfter: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>]>;
    readonly "com.rezics.semantic.record.restored.v1": import("typebox").TUnion<[import("typebox").TObject<{
        kind: import("typebox").TLiteral<"context">;
        id: import("typebox").TString;
        version: import("typebox").TString;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"candidate">;
        id: import("typebox").TString;
        subject: import("typebox").TString;
        version: import("typebox").TString;
        deletedAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        purgeAfter: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>]>;
    readonly 'com.rezics.source-update.reported.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.source-record.metadata-changed.v1': import("typebox").TObject<{
        source: import("typebox").TString;
        external_id: import("typebox").TString;
        metadata_revision: import("typebox").TInteger;
    }>;
    readonly "com.rezics.semantic.subject_page.work_committed.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        kind: import("typebox").TUnion<import("typebox").TLiteral<string>[]>;
    }>;
    readonly "com.rezics.semantic.subject_page.repair_queued.v1": import("typebox").TObject<{
        subject: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        cause: import("typebox").TUnion<[import("typebox").TLiteral<"missing-proof">, import("typebox").TLiteral<"explicit">]>;
    }>;
    readonly "com.rezics.semantic.subject_page.dependencies_changed.v1": import("typebox").TObject<{
        deltas: import("typebox").TArray<import("typebox").TObject<{
            subject: import("typebox").TObject<{
                route: import("typebox").TInteger;
                id: import("typebox").TString;
            }>;
            component: import("typebox").TObject<{
                kind: import("typebox").TUnion<import("typebox").TLiteral<string>[]>;
                key: import("typebox").TString;
            }>;
            owner: import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"source-fence">]>;
                route: import("typebox").TInteger;
                key: import("typebox").TString;
            }>;
            sourceVersion: import("typebox").TString;
            eventId: import("typebox").TString;
            changeId: import("typebox").TString;
            present: import("typebox").TBoolean;
            time: import("typebox").TObject<{
                effectiveAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                evidence: import("typebox").TUnion<[import("typebox").TLiteral<"known">, import("typebox").TLiteral<"missing">]>;
            }>;
        }>>;
    }>;
    readonly "com.rezics.semantic.subject_page.repair_requested.v1": import("typebox").TObject<{
        subject: import("typebox").TObject<{
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        owner: import("typebox").TObject<{
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"source-fence">]>;
            route: import("typebox").TInteger;
            key: import("typebox").TString;
        }>;
        changeId: import("typebox").TString;
        eventId: import("typebox").TString;
        time: import("typebox").TObject<{
            effectiveAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            evidence: import("typebox").TUnion<[import("typebox").TLiteral<"known">, import("typebox").TLiteral<"missing">]>;
        }>;
    }>;
    readonly "com.rezics.subject.merged.v1": import("typebox").TObject<{
        id: import("typebox").TString;
        survivor: import("typebox").TString;
    }>;
    readonly "com.rezics.subject.relation_facet_changed.v1": import("typebox").TObject<{
        phase: import("typebox").TUnion<[import("typebox").TLiteral<"requested">, import("typebox").TLiteral<"published">]>;
        generation: import("typebox").TString;
    }>;
    readonly "com.rezics.subject.revised.v1": import("typebox").TObject<{
        id: import("typebox").TString;
        revision: import("typebox").TInteger;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"create">, import("typebox").TLiteral<"terms">, import("typebox").TLiteral<"propose">, import("typebox").TLiteral<"accept">, import("typebox").TLiteral<"reject">, import("typebox").TLiteral<"adopt">, import("typebox").TLiteral<"merge">, import("typebox").TLiteral<"retract">, import("typebox").TLiteral<"identity">]>;
    }>;
    readonly "com.rezics.semantic.links.moving.v1": import("typebox").TObject<{
        id: import("typebox").TString;
        survivor: import("typebox").TString;
        cursor: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TString, import("typebox").TInteger]>>;
        verification: import("typebox").TOptional<import("typebox").TObject<{
            account: import("typebox").TString;
            receipt: import("typebox").TString;
        }>>;
    }>;
    readonly "com.rezics.semantic.links.keys-changed.v1": import("typebox").TObject<{
        subject: import("typebox").TString;
        direction: import("typebox").TUnion<[import("typebox").TLiteral<"holder">, import("typebox").TLiteral<"target">]>;
        revision: import("typebox").TInteger;
        security_revision: import("typebox").TInteger;
        cursor: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TString, import("typebox").TInteger]>>;
    }>;
    readonly "com.rezics.semantic.links.visibility-changed.v1": import("typebox").TObject<{
        subject: import("typebox").TString;
        revision: import("typebox").TInteger;
        security_revision: import("typebox").TInteger;
        release: import("typebox").TString;
        visible: import("typebox").TBoolean;
        cursor: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TString, import("typebox").TInteger]>>;
    }>;
    readonly 'com.rezics.subject.statement_disclosed.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        candidate: import("typebox").TString;
    }>;
    readonly 'com.rezics.statement.retracted.v1': import("typebox").TObject<{
        candidate: import("typebox").TString;
        revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.statement.proposed.v1': import("typebox").TObject<{
        candidate: import("typebox").TString;
        revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.statement.accepted.v1': import("typebox").TObject<{
        candidate: import("typebox").TString;
        context: import("typebox").TString;
        revision: import("typebox").TInteger;
        head: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.statement.rejected.v1': import("typebox").TObject<{
        candidate: import("typebox").TString;
        context: import("typebox").TString;
        revision: import("typebox").TInteger;
        head: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.subject.adopted.v1': import("typebox").TObject<{
        context: import("typebox").TString;
        property: import("typebox").TString;
        mode: import("typebox").TUnion<[import("typebox").TLiteral<"inherit">, import("typebox").TLiteral<"replace">, import("typebox").TLiteral<"suppress">]>;
        revision: import("typebox").TInteger;
        head: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.semantic.links.changed.v1': import("typebox").TObject<{
        subject: import("typebox").TString;
        revision: import("typebox").TInteger;
        security_revision: import("typebox").TInteger;
        changes: import("typebox").TArray<import("typebox").TObject<{
            context_id: import("typebox").TOptional<import("typebox").TString>;
            suppressed: import("typebox").TOptional<import("typebox").TBoolean>;
            property: import("typebox").TString;
            statement: import("typebox").TString;
            target: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            present: import("typebox").TBoolean;
            project_outbound: import("typebox").TOptional<import("typebox").TBoolean>;
            relation: import("typebox").TOptional<import("typebox").TBoolean>;
            slot_id: import("typebox").TOptional<import("typebox").TString>;
            external: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
            value: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"value">, import("typebox").TLiteral<"somevalue">, import("typebox").TLiteral<"novalue">]>>;
            outbound_order: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"position">, import("typebox").TLiteral<"date">, import("typebox").TLiteral<"name">, import("typebox").TNull]>>;
            outbound_order_key: import("typebox").TOptional<import("typebox").TString>;
            source_type: import("typebox").TOptional<import("typebox").TString>;
            order_key: import("typebox").TOptional<import("typebox").TString>;
            filter_value: import("typebox").TOptional<import("typebox").TString>;
        }>>;
        context_repair: import("typebox").TOptional<import("typebox").TObject<{
            publication_id: import("typebox").TString;
            slot_id: import("typebox").TString;
        }>>;
    }>;
    readonly 'com.rezics.semantic.links.projected.v1': import("typebox").TObject<{
        subjects: import("typebox").TArray<import("typebox").TString>;
    }>;
    readonly "com.rezics.semantic.relation-publication.progress.v1": import("typebox").TObject<{
        partition: import("typebox").TInteger;
        publication_id: import("typebox").TString;
    }>;
    readonly "com.rezics.search.identity_writer.changed.v1": import("typebox").TObject<{}>;
    readonly 'com.rezics.history.minimized.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.history.family-coverage-advanced.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.economy.market.repair_accepted.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.path.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.application-data.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.access.private-file.changed.v1': import("typebox").TObject<{}>;
    readonly 'com.rezics.definitions.published.v1': import("typebox").TObject<{
        digest: import("typebox").TString;
    }>;
    readonly 'com.rezics.definitions.activated.v1': import("typebox").TObject<{
        digest: import("typebox").TString;
        head: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.presentation.profile.published.v1': import("typebox").TObject<{
        digest: import("typebox").TString;
    }>;
    readonly 'com.rezics.presentation.profile.activated.v1': import("typebox").TObject<{
        digest: import("typebox").TString;
        head: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.subject.created.v1': import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    readonly 'com.rezics.subject.visibility_changed.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        visibility: import("typebox").TUnion<[import("typebox").TLiteral<"visible">, import("typebox").TLiteral<"hidden">, import("typebox").TLiteral<"taken_down">]>;
        security_revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.subject.statement_visibility_changed.v1': import("typebox").TObject<{
        id: import("typebox").TString;
        candidate: import("typebox").TString;
        visibility: import("typebox").TUnion<[import("typebox").TLiteral<"visible">, import("typebox").TLiteral<"hidden">, import("typebox").TLiteral<"taken_down">]>;
        security_revision: import("typebox").TInteger;
    }>;
    readonly 'com.rezics.semantic.context.created.v1': import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
}> & Readonly<Record<string, TSchema>>;
/** Register startup-only event contracts, compiling each schema exactly once. */
export declare function registerEventTypes(entries: Readonly<Record<string, TSchema>>): void;
export declare function lookupEventType(type: string): Validator | undefined;
/** Called only after a command transaction has committed successfully. */
export declare function sealEventTypes(): void;
