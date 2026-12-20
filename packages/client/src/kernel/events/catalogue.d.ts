import { Type, type TSchema } from 'typebox';
import { type Validator } from 'typebox/compile';
/** Collect the declared producer contracts before process resources start. */
export declare function initializeEventTypes(): void;
/** Schema view retained for consumers that inspect event contracts. */
export declare function EVENT_TYPES(): Readonly<{
    readonly 'com.rezics.atlas.changed.v1': Type.TObject<{
        atlasId: Type.TString;
    }>;
    readonly 'com.rezics.template.changed.v1': Type.TObject<{
        templateId: Type.TString;
    }>;
    readonly 'com.rezics.template.participated.v1': Type.TObject<{
        templateId: Type.TString;
    }>;
    readonly "com.rezics.geo.place.import-proposed.v1": Type.TObject<{
        subjectId: Type.TString;
        candidateId: Type.TString;
    }>;
    readonly "com.rezics.geo.place.boundary-proposed.v1": Type.TObject<{
        subjectId: Type.TString;
        boundaryCandidateId: Type.TString;
    }>;
    readonly 'com.rezics.search.recent-changed.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.search.trending.changed.v1': Type.TObject<{}>;
    readonly "com.rezics.search.erasure.progress.v1": Type.TObject<{}>;
    readonly 'com.rezics.zone.created.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.configured.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.published.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.deleted.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.restored.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.taken_down.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.takedown_released.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.held.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.hold_released.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.purge_pending.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.zone.purged.v1': Type.TObject<{
        id: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.access.context-role-delivery-advanced.v1': Type.TObject<{}>;
    readonly 'com.rezics.access.organization-close.page.v1': Type.TObject<{
        count: Type.TInteger;
        members: Type.TArray<Type.TString>;
        handle: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.organization-close.release.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.organization-close.completed.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.rating-counter.changed.v1': Type.TObject<{
        accountId: Type.TString;
        at: Type.TString;
    }>;
    readonly 'com.rezics.access.realm.claim.approve.v1': Type.TObject<{
        realmId: Type.TString;
        requestId: Type.TString;
        claimantAccountId: Type.TString;
        state: Type.TLiteral<"owned">;
        orphanedAt: Type.TString;
        approvedAt: Type.TString;
    }>;
    readonly 'com.rezics.access.exposure.opened.v1': Type.TObject<{
        group: Type.TString;
        open: Type.TLiteral<boolean>;
        changed: Type.TBoolean;
    }>;
    readonly 'com.rezics.access.exposure.closed.v1': Type.TObject<{
        group: Type.TString;
        open: Type.TLiteral<boolean>;
        changed: Type.TBoolean;
    }>;
    readonly 'com.rezics.access.operator.fence-page.v1': Type.TObject<{
        pageKey: Type.TString;
        count: Type.TInteger;
    }>;
    readonly 'com.rezics.access.operator.unfence-page.v1': Type.TObject<{
        pageKey: Type.TString;
        count: Type.TInteger;
    }>;
    readonly 'com.rezics.access.operator.subject-unfenced.v1': Type.TObject<{
        accountId: Type.TString;
        lifted: Type.TBoolean;
    }>;
    readonly 'com.rezics.access.operator.subject-fenced.v1': Type.TObject<{
        accountId: Type.TString;
        fenced: Type.TBoolean;
        receiptId: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.account.suspended.v1': Type.TObject<{
        accountId: Type.TString;
        state: Type.TLiteral<"suspended">;
        continuationOperationKey: Type.TOptional<Type.TString>;
        minimumAuthnEpoch: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.account.reinstated.v1': Type.TObject<{
        accountId: Type.TString;
        state: Type.TLiteral<"active">;
        continuationOperationKey: Type.TOptional<Type.TString>;
        minimumAuthnEpoch: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.account.rate-tier-set.v1': Type.TObject<{
        accountId: Type.TString;
        tier: Type.TUnion<[Type.TLiteral<"ordinary">, Type.TLiteral<"trusted">, Type.TLiteral<"service">]>;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.grant.create.v1': Type.TUnion<[Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
        valid: Type.TString;
        subject: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"active_accounts">;
        }>, Type.TObject<{
            kind: Type.TLiteral<"account">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"organization">;
            id: Type.TString;
            role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
        }>]>;
    }>, Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
        valid: Type.TString;
        subjectId: Type.TString;
        subjectRole: Type.TUnion<[Type.TLiteral<"">, Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
    }>]>;
    readonly 'com.rezics.access.grant.change.v1': Type.TUnion<[Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
        valid: Type.TString;
        subject: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"active_accounts">;
        }>, Type.TObject<{
            kind: Type.TLiteral<"account">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"organization">;
            id: Type.TString;
            role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
        }>]>;
    }>, Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
        valid: Type.TString;
        subjectId: Type.TString;
        subjectRole: Type.TUnion<[Type.TLiteral<"">, Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
    }>]>;
    readonly 'com.rezics.access.grant.revoke.v1': Type.TUnion<[Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
        valid: Type.TString;
        subject: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"active_accounts">;
        }>, Type.TObject<{
            kind: Type.TLiteral<"account">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"organization">;
            id: Type.TString;
            role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
        }>]>;
    }>, Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
        valid: Type.TString;
        subjectId: Type.TString;
        subjectRole: Type.TUnion<[Type.TLiteral<"">, Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
    }>]>;
    readonly 'com.rezics.access.role-grant.create.v1': Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        subject: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"active_accounts">;
        }>, Type.TObject<{
            kind: Type.TLiteral<"account">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"organization">;
            id: Type.TString;
            role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
        }>]>;
        role: Type.TString;
        valid: Type.TString;
    }>;
    readonly 'com.rezics.access.role-grant.change.v1': Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        subject: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"active_accounts">;
        }>, Type.TObject<{
            kind: Type.TLiteral<"account">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"organization">;
            id: Type.TString;
            role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
        }>]>;
        role: Type.TString;
        valid: Type.TString;
    }>;
    readonly 'com.rezics.access.role-grant.revoke.v1': Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        subject: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"active_accounts">;
        }>, Type.TObject<{
            kind: Type.TLiteral<"account">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"organization">;
            id: Type.TString;
            role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">]>;
        }>]>;
        role: Type.TString;
        valid: Type.TString;
    }>;
    readonly 'com.rezics.access.assignment.create.v1': Type.TObject<{
        requestedBy: Type.TString;
    }>;
    readonly 'com.rezics.access.assignment.revoke.v1': Type.TObject<{
        requestedBy: Type.TString;
    }>;
    readonly 'com.rezics.access.governance.bootstrapped.v1': Type.TObject<{
        accountId: Type.TString;
        resource: Type.TObject<{
            route: Type.TLiteral<0>;
            id: Type.TLiteral<"00000000-0000-8000-8000-000000000000">;
        }>;
        role: Type.TLiteral<string>;
    }>;
    readonly 'com.rezics.access.handle-held.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
        reservationId: Type.TString;
        operationId: Type.TString;
    }>;
    readonly 'com.rezics.access.organization-handle-published.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
        operationId: Type.TString;
        reservedHandleException: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.account-handle-published.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
        operationId: Type.TString;
        reservedHandleException: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.transition-handle-claimed.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
    }>;
    readonly 'com.rezics.access.transition-handle-redirected.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
        reservedUntil: Type.TString;
    }>;
    readonly 'com.rezics.access.handle-transition-completed.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
    }>;
    readonly 'com.rezics.access.handle-transition-cancelled.v1': Type.TObject<{
        accountId: Type.TString;
        operationId: Type.TString;
    }>;
    readonly 'com.rezics.access.handle-transition-released.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
    }>;
    readonly 'com.rezics.access.registration-expired.v1': Type.TObject<{
        receiptId: Type.TString;
        accountId: Type.TString;
        minimumAuthnEpoch: Type.TString;
        kind: Type.TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: Type.TNull | Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.registration-handle-released.v1': Type.TObject<{
        accountId: Type.TString;
        handle: Type.TString;
    }>;
    readonly 'com.rezics.access.handle-reserved.v1': Type.TObject<{
        handle: Type.TString;
        accountId: Type.TString;
        reservationId: Type.TString;
        expiresAt: Type.TString;
        reservedHandleException: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.actor-pending.v1': Type.TObject<{
        accountId: Type.TString;
        registrationId: Type.TString;
        expiresAt: Type.TString;
    }>;
    readonly 'com.rezics.access.actor-activated.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.self-read-installed.v1': Type.TObject<{
        accountId: Type.TString;
        installed: Type.TInteger;
    }>;
    readonly 'com.rezics.access.handle-claimed.v1': Type.TObject<{
        handle: Type.TString;
        accountId: Type.TString;
        reservedHandleException: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.access.handle-redirected.v1': Type.TObject<{
        handle: Type.TString;
        accountId: Type.TString;
        reservedUntil: Type.TString;
    }>;
    readonly 'com.rezics.access.handle-expired.v1': Type.TObject<{
        handle: Type.TString;
        released: Type.TLiteral<true>;
    }>;
    readonly 'com.rezics.access.coordination-reserved.v1': Type.TObject<{
        accountId: Type.TString;
        relatedAccountId: Type.TString;
        purpose: Type.TLiteral<"operator">;
        reservationId: Type.TString;
    }>;
    readonly 'com.rezics.access.membership-terminalized.v1': Type.TObject<{
        organizationId: Type.TString;
        memberAccountId: Type.TString;
        reservationId: Type.TString;
        key: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.access.organization-created.v1': Type.TObject<{
        accountId: Type.TString;
        ownerAccountId: Type.TString;
    }>;
    readonly 'com.rezics.access.authentication-floor-advanced.v1': Type.TObject<{
        receiptId: Type.TString;
        accountId: Type.TString;
        minimumAuthnEpoch: Type.TString;
        kind: Type.TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: Type.TNull | Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.website-session-floor-advanced.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.authenticator-floor-advanced.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.authentication-fenced.v1': Type.TObject<{
        receiptId: Type.TString;
        accountId: Type.TString;
        minimumAuthnEpoch: Type.TString;
        kind: Type.TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: Type.TNull | Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.authentication-established.v1': Type.TObject<{
        accountId: Type.TString;
        receiptId: Type.TString;
        minimumAuthnEpoch: Type.TString;
    }>;
    readonly 'com.rezics.access.account-updated.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.account-display-name-changed.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.agent-verification.reversing.v1': Type.TObject<{
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
        verificationReceiptId: Type.TString;
        receiptId: Type.TString;
        requestedBy: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"released">, Type.TLiteral<"revoked">]>;
        reason: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.agent-verification.reversed.v1': Type.TObject<{
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
        verificationReceiptId: Type.TString;
        receiptId: Type.TString;
        requestedBy: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"released">, Type.TLiteral<"revoked">]>;
        reason: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.agent-verification.requested.v1': Type.TObject<{
        requestId: Type.TString;
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
    }>;
    readonly 'com.rezics.access.agent-verification.withdrawn.v1': Type.TObject<{
        requestId: Type.TString;
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.access.agent-verification.approved.v1': Type.TObject<{
        requestId: Type.TString;
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.agent-verification.rejected.v1': Type.TObject<{
        requestId: Type.TString;
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.agent-verification.failed.v1': Type.TObject<{
        requestId: Type.TString;
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
        receiptId: Type.TString;
        problemType: Type.TString;
    }>;
    readonly 'com.rezics.access.agent-verification.verified.v1': Type.TObject<{
        requestId: Type.TString;
        accountId: Type.TString;
        catalogueSubjectId: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.membership-changed.v1': Type.TObject<{
        organizationId: Type.TString;
        memberAccountId: Type.TString;
        reservationId: Type.TString;
        role: Type.TUnion<[Type.TLiteral<"owner">, Type.TLiteral<"member">, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.account-tombstoned.v1': Type.TObject<{
        receiptId: Type.TString;
        accountId: Type.TString;
        minimumAuthnEpoch: Type.TString;
        kind: Type.TLiteral<"fence" | "tombstone">;
        priorOperatorAccountId: Type.TNull | Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.access.membership-inverse-reserved.v1': Type.TObject<{
        accountId: Type.TString;
        principal: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"organization">, Type.TLiteral<"realm">]>;
            id: Type.TString;
        }>;
        reservationId: Type.TString;
        transition: Type.TOptional<Type.TObject<{
            generationId: Type.TString;
            operationId: Type.TString;
        }>>;
    }>;
    readonly 'com.rezics.access.realm-membership-transition-consumed.v1': Type.TObject<{
        accountId: Type.TString;
        principal: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"organization">, Type.TLiteral<"realm">]>;
            id: Type.TString;
        }>;
        reservationId: Type.TString;
        transition: Type.TObject<{
            generationId: Type.TString;
            operationId: Type.TString;
        }>;
        proofTransactionId: Type.TString;
        outcome: Type.TUnion<[Type.TLiteral<"published">, Type.TLiteral<"cancelled">]>;
    }>;
    readonly 'com.rezics.access.realm-membership-legacy-adopted.v1': Type.TObject<{
        accountId: Type.TString;
        principal: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"organization">, Type.TLiteral<"realm">]>;
            id: Type.TString;
        }>;
        reservationId: Type.TString;
        transition: Type.TObject<{
            generationId: Type.TString;
            operationId: Type.TString;
        }>;
    }>;
    readonly 'com.rezics.access.realm-membership-legacy-recorded.v1': Type.TObject<{
        accountId: Type.TString;
        reservationId: Type.TString;
        realmId: Type.TString;
        holdTransactionId: Type.TString;
        state: Type.TUnion<[Type.TUnion<[Type.TLiteral<"published">, Type.TLiteral<"cancelled">]>, Type.TLiteral<"pending">, Type.TLiteral<"uncertain">]>;
    }>;
    readonly 'com.rezics.access.realm-membership-legacy-page.v1': Type.TObject<{
        afterId: Type.TUnion<[Type.TString, Type.TNull]>;
        completed: Type.TBoolean;
    }>;
    readonly 'com.rezics.access.membership-inverse-bootstrapped.v1': Type.TObject<{
        accountId: Type.TString;
        principal: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"organization">, Type.TLiteral<"realm">]>;
            id: Type.TString;
        }>;
        reservationId: Type.TString;
        sourceTransactionId: Type.TString;
    }>;
    readonly 'com.rezics.access.membership-inverse-released.v1': Type.TObject<{
        accountId: Type.TString;
        principal: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"organization">, Type.TLiteral<"realm">]>;
            id: Type.TString;
        }>;
        reservationId: Type.TString;
        proofTransactionId: Type.TString;
    }>;
    readonly 'com.rezics.access.membership-coordination-released.v1': Type.TObject<{
        accountId: Type.TString;
        principal: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"organization">, Type.TLiteral<"realm">]>;
            id: Type.TString;
        }>;
        reservationId: Type.TString;
        proofTransactionId: Type.TString;
        organizationId: Type.TString;
        memberAccountId: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.management-provisioned.v1': Type.TObject<{
        operatorAccountId: Type.TString;
        action: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.responsibility-reserved.v1': Type.TObject<{
        operatorAccountId: Type.TString;
        subjectAccountId: Type.TString;
        reservationId: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.relation-recorded.v1': Type.TObject<{
        subjectAccountId: Type.TString;
        operatorAccountId: Type.TString;
        reservationId: Type.TString;
        version: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.responsibility-retired.v1': Type.TObject<{
        operatorAccountId: Type.TString;
        subjectAccountId: Type.TString;
        reservationId: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.responsibility-released.v1': Type.TObject<{
        operatorAccountId: Type.TString;
        subjectAccountId: Type.TString;
        reservationId: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.opening-authorized.v1': Type.TObject<{
        operatorAccountId: Type.TString;
        subjectAccountId: Type.TString;
        reservationId: Type.TString;
        version: Type.TString;
        receiptId: Type.TString;
        actingHumanId: Type.TString;
        purpose: Type.TUnion<[Type.TLiteral<"session">, Type.TLiteral<"credential-management">]>;
        clientId: Type.TString;
        scopes: Type.TArray<Type.TString>;
        requestedBy: Type.TUnion<[Type.TString, Type.TNull]>;
        expiresAt: Type.TString;
    }>;
    readonly 'com.rezics.access.operator.opening-consumed.v1': Type.TObject<{
        operatorAccountId: Type.TString;
        subjectAccountId: Type.TString;
        reservationId: Type.TString;
        version: Type.TString;
        receiptId: Type.TString;
        actingHumanId: Type.TString;
        purpose: Type.TUnion<[Type.TLiteral<"session">, Type.TLiteral<"credential-management">]>;
        clientId: Type.TString;
        scopes: Type.TArray<Type.TString>;
        requestedBy: Type.TUnion<[Type.TString, Type.TNull]>;
        expiresAt: Type.TString;
    }>;
    readonly 'com.rezics.access.workflow-bound.v1': Type.TObject<{
        digest: Type.TString;
    }>;
    readonly 'com.rezics.access.workflow-approved.v1': Type.TObject<{
        approvalId: Type.TString;
        digest: Type.TString;
    }>;
    readonly 'com.rezics.access.credential-approved-consumed.v1': Type.TObject<{
        approvalId: Type.TString;
    }>;
    readonly 'com.rezics.access.workflow-approvals-swept.v1': Type.TObject<{
        route: Type.TInteger;
        count: Type.TInteger;
    }>;
    readonly 'com.rezics.access.credential-floor-advanced.v1': Type.TObject<{
        openingReceiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.standing-parent.installed.v1': Type.TObject<{
        resource: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        actions: Type.TArray<Type.TString>;
    }>;
    readonly 'com.rezics.access.cleanup-continuation.recorded.v1': Type.TObject<{
        continuationId: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.cleanup-continuation.renewed.v1': Type.TObject<{
        continuationId: Type.TString;
        expiresAt: Type.TString;
        receiptId: Type.TString;
    }>;
    readonly 'com.rezics.access.account-discovery-changed.v1': Type.TObject<{
        route: Type.TInteger;
        accountId: Type.TString;
        revision: Type.TString;
        source: Type.TUnion<[Type.TLiteral<"account">, Type.TLiteral<"claim">]>;
    }>;
    readonly 'com.rezics.commerce.payment_profile.updated.v1': Type.TObject<{}>;
    readonly 'com.rezics.commerce.payout_statement.updated.v1': Type.TObject<{
        statementId: Type.TString;
    }>;
    readonly 'com.rezics.commerce.payout_statement.paid.v1': Type.TObject<{
        statementId: Type.TString;
    }>;
    readonly 'com.rezics.commerce.offer.created.v1': Type.TObject<{
        offerId: Type.TString;
    }>;
    readonly 'com.rezics.commerce.offer.revised.v1': Type.TObject<{
        offerId: Type.TString;
    }>;
    readonly 'com.rezics.commerce.offer.delisted.v1': Type.TObject<{
        offerId: Type.TString;
    }>;
    readonly 'com.rezics.commerce.order.created.v1': Type.TObject<{
        orderId: Type.TString;
        testOnly: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.order.repair_requested.v1': Type.TObject<{
        orderId: Type.TString;
        name: Type.TString;
    }>;
    readonly 'com.rezics.commerce.order.updated.v1': Type.TObject<{
        orderId: Type.TString;
        revision: Type.TInteger;
        testOnly: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.money.observed.v1': Type.TObject<{
        orderId: Type.TString;
        transactionIds: Type.TArray<Type.TString>;
        testOnly: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.transactions.recorded.v1': Type.TObject<{
        orderId: Type.TString;
        creatorAccountId: Type.TString;
        transactionIds: Type.TArray<Type.TString>;
        testOnly: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.commerce.entitlement.granted.v1': Type.TObject<{
        entitlementId: Type.TString;
        orderId: Type.TString;
    }>;
    readonly 'com.rezics.commerce.entitlement.revoked.v1': Type.TObject<{
        entitlementId: Type.TString;
        orderId: Type.TString;
        reason: Type.TUnion<[Type.TLiteral<"refund">, Type.TLiteral<"dispute">]>;
    }>;
    readonly 'com.rezics.commerce.entitlement.restored.v1': Type.TObject<{
        entitlementId: Type.TString;
        orderId: Type.TString;
    }>;
    readonly "com.rezics.community.realm-discovery.invalidated.v1": Type.TObject<{
        target: Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"context" | "media" | "realm">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"context" | "media" | "realm">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"context" | "media" | "realm">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"source-fence">;
            route: Type.TInteger;
            source: Type.TString;
            externalId: Type.TString;
            fieldGroup: Type.TUnion<[Type.TLiteral<"facts">, Type.TLiteral<"summary">, Type.TLiteral<"cover">]>;
        }>, Type.TObject<{
            kind: Type.TLiteral<"exposure">;
            group: Type.TString;
        }>]>;
        origin: Type.TObject<{
            partition: Type.TInteger;
            epoch: Type.TInteger;
            position: Type.TString;
            eventId: Type.TString;
            resourceId: Type.TUnion<[Type.TString, Type.TNull]>;
            type: Type.TString;
        }>;
        revisionId: Type.TUnion<[Type.TString, Type.TNull]>;
        nativeVersion: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.community.realm-discovery.changed.v1': Type.TObject<{
        realmId: Type.TString;
        realmEpoch: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.removed.v1': Type.TObject<{
        kind: Type.TLiteral<"realm">;
        id: Type.TString;
        state: Type.TLiteral<"active" | "removed">;
        headRevisionId: Type.TString;
        version: Type.TString;
        at: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.restored.v1': Type.TObject<{
        kind: Type.TLiteral<"realm">;
        id: Type.TString;
        state: Type.TLiteral<"active" | "removed">;
        headRevisionId: Type.TString;
        version: Type.TString;
        at: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.membership.cancelled.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        reservationId: Type.TString;
        transactionId: Type.TString;
        publicationTransactionId: Type.TUnion<[Type.TString, Type.TNull]>;
        transition: Type.TObject<{
            generationId: Type.TString;
            operationId: Type.TString;
            outcome: Type.TUnion<[Type.TLiteral<"published">, Type.TLiteral<"cancelled">]>;
        }>;
        at: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.membership.certified.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        reservationId: Type.TString;
        transactionId: Type.TString;
        publicationTransactionId: Type.TUnion<[Type.TString, Type.TNull]>;
        transition: Type.TObject<{
            generationId: Type.TString;
            operationId: Type.TString;
            outcome: Type.TUnion<[Type.TLiteral<"published">, Type.TLiteral<"cancelled">]>;
        }>;
        state: Type.TUnion<[Type.TLiteral<"published">, Type.TLiteral<"cancelled">]>;
    }>;
    readonly 'com.rezics.community.party-locator.projected.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.community.account-records.erased.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.community.revision-locator.indexed.v1': Type.TObject<{
        accountId: Type.TString;
        found: Type.TInteger;
    }>;
    readonly 'com.rezics.community.revision-locators.removed.v1': Type.TObject<{
        accountId: Type.TString;
        found: Type.TInteger;
    }>;
    readonly 'com.rezics.community.revisions.erased.v1': Type.TObject<{
        accountId: Type.TString;
        found: Type.TInteger;
    }>;
    readonly 'com.rezics.community.realm.address-claim-pending.v1': Type.TObject<{
        realmId: Type.TString;
        address: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.address-claim-accepted.v1': Type.TUnion<[Type.TObject<{
        realmId: Type.TString;
        address: Type.TString;
    }>, Type.TObject<{
        realmId: Type.TString;
        revisionId: Type.TString;
        address: Type.TString;
    }>]>;
    readonly 'com.rezics.community.realm.address-changed.v1': Type.TObject<{
        realmId: Type.TString;
        revisionId: Type.TString;
        address: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.address-activated.v1': Type.TObject<{
        realmId: Type.TString;
        address: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.address-reservation-skipped.v1': Type.TObject<{
        realmId: Type.TString;
        address: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.address-reserved.v1': Type.TObject<{
        realmId: Type.TString;
        address: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.claim-requested.v1': Type.TObject<{
        realmId: Type.TString;
        requestId: Type.TString;
        state: Type.TLiteral<"pending">;
        orphanedAt: Type.TString;
        claimEligibleAt: Type.TString;
        requestedAt: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.claim-withdrawn.v1': Type.TObject<{
        realmId: Type.TString;
        requestId: Type.TString;
        state: Type.TLiteral<"withdrawn">;
        orphanedAt: Type.TString;
        requestedAt: Type.TString;
        withdrawnAt: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.created.v1': Type.TObject<{
        realmId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.updated.v1': Type.TObject<{
        realmId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.ban.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        reason: Type.TString;
        actor: Type.TUnion<[Type.TString, Type.TNull]>;
        at: Type.TString;
        expiresAt: Type.TOptional<Type.TString>;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.unban.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        at: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.membership.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        reservationId: Type.TString;
        role: Type.TUnion<[Type.TLiteral<"member">, Type.TNull]>;
        at: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.membership.requested.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        operationId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"join">, Type.TLiteral<"leave">, Type.TLiteral<"removal">, Type.TLiteral<"manager_removal">]>;
        at: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.membership.terminalized.v1': Type.TObject<{
        realmId: Type.TString;
        accountId: Type.TString;
        reservationId: Type.TString;
        transactionId: Type.TString;
        at: Type.TString;
    }>;
    readonly 'com.rezics.community.member-locator.projected.v1': Type.TObject<{
        accountId: Type.TString;
        realmId: Type.TString;
    }>;
    readonly 'com.rezics.community.member-locator.settled.v1': Type.TObject<{
        accountId: Type.TString;
        realmId: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm.memberships-erased.v1': Type.TObject<{
        accountId: Type.TString;
        realmId: Type.TString;
        at: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.community.member-locators.erased.v1': Type.TObject<{
        accountId: Type.TString;
        realmIds: Type.TArray<Type.TString>;
    }>;
    readonly 'com.rezics.community.publication.adopted.v1': Type.TObject<{
        publicationId: Type.TString;
        realmId: Type.TString;
        subjectId: Type.TString;
        verdict: Type.TLiteral<"adopt" | "reject" | "withdraw">;
        predecessor: Type.TUnion<[Type.TString, Type.TNull]>;
        subjectRevisionId: Type.TNull;
        publishedAt: Type.TString;
    }>;
    readonly 'com.rezics.community.publication.withdrawn.v1': Type.TObject<{
        publicationId: Type.TString;
        realmId: Type.TString;
        subjectId: Type.TString;
        verdict: Type.TLiteral<"adopt" | "reject" | "withdraw">;
        predecessor: Type.TUnion<[Type.TString, Type.TNull]>;
        subjectRevisionId: Type.TNull;
        publishedAt: Type.TString;
    }>;
    readonly 'com.rezics.community.publication.rejected.v1': Type.TObject<{
        publicationId: Type.TString;
        realmId: Type.TString;
        subjectId: Type.TString;
        verdict: Type.TLiteral<"adopt" | "reject" | "withdraw">;
        predecessor: Type.TUnion<[Type.TString, Type.TNull]>;
        subjectRevisionId: Type.TNull;
        publishedAt: Type.TString;
    }>;
    readonly 'com.rezics.community.publication-subject-candidate.projected.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.community.subject-realms.configured.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.community.publication-intent.opened.v1': Type.TObject<{
        intentId: Type.TString;
    }>;
    readonly 'com.rezics.community.publication-intent.aborted.v1': Type.TObject<{
        intentId: Type.TString;
    }>;
    readonly 'com.rezics.community.publication-subject-reservation.recorded.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.community.publication-subject-reservation.dispatched.v1': Type.TObject<{
        intentId: Type.TString;
        subjectId: Type.TString;
        realmId: Type.TString;
    }>;
    readonly 'com.rezics.community.realm-discovery.applied.v1': Type.TObject<{
        realmId: Type.TString;
        generation: Type.TString;
    }>;
    readonly 'com.rezics.community.realm-discovery.expired.v1': Type.TObject<{
        realmId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"realm">, Type.TLiteral<"bucket">, Type.TLiteral<"thread">, Type.TLiteral<"board">]>;
    }>;
    readonly "com.rezics.content.review-discovery.opened.v1": Type.TObject<{
        route: Type.TInteger;
        id: Type.TString;
    }>;
    readonly "com.rezics.content.review-discovery.progress.v1": Type.TObject<{
        route: Type.TInteger;
        id: Type.TString;
        version: Type.TString;
        complete: Type.TBoolean;
    }>;
    readonly "com.rezics.content.review-discovery.changed.v1": Type.TObject<{
        partition: Type.TInteger;
        through: Type.TString;
        ids: Type.TArray<Type.TString>;
        origin: Type.TObject<{
            partition: Type.TInteger;
            epoch: Type.TInteger;
            position: Type.TString;
            eventIndex: Type.TInteger;
            id: Type.TString;
            type: Type.TString;
        }>;
    }>;
    readonly "com.rezics.content.realm-discovery.changed.v1": Type.TObject<{
        realmId: Type.TString;
        realmEpoch: Type.TString;
        boardId: Type.TString;
        threadId: Type.TString;
        sourceRoute: Type.TInteger;
        creationDay: Type.TString;
        sourceVersion: Type.TString;
        contributing: Type.TBoolean;
        change: Type.TUnion<[Type.TLiteral<1>, Type.TLiteral<-1>]>;
    }>;
    readonly "com.rezics.content.realm-discovery.prepared.v1": Type.TObject<{
        route: Type.TInteger;
        intent: Type.TString;
        generation: Type.TString;
    }>;
    readonly "com.rezics.content.realm-discovery.outcome.v1": Type.TObject<{
        route: Type.TInteger;
        intent: Type.TString;
        generation: Type.TString;
    }>;
    readonly 'com.rezics.content.board-thread.projected.v1': Type.TObject<{
        boardId: Type.TString;
        threadId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.board-thread.pin.changed.v1': Type.TObject<{
        boardId: Type.TString;
        threadId: Type.TString;
        actorId: Type.TString;
        pinned: Type.TBoolean;
        pinPosition: Type.TUnion<[Type.TInteger, Type.TNull]>;
    }>;
    readonly 'com.rezics.content.media.reserved.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.uploaded.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.available.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.rejected.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        decisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.erased.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.collection-pending.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.collected.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.import-requested.v1': Type.TObject<{
        mediaId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.taken-down.v1': Type.TObject<{
        mediaId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.restricted.v1': Type.TObject<{
        targetKind: Type.TLiteral<"manuscript">;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.restored.v1': Type.TObject<{
        targetKind: Type.TLiteral<"manuscript">;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.erasure-requested.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.erased.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.appeal-created.v1': Type.TObject<{
        appealId: Type.TString;
        partyRoute: Type.TInteger;
    }>;
    readonly 'com.rezics.content.moderation.appeal-resolved.v1': Type.TObject<{
        appealId: Type.TString;
        partyRoute: Type.TInteger;
    }>;
    readonly 'com.rezics.content.moderation.publication-signal-reviewed.v1': Type.TObject<{
        boardId: Type.TString;
        signalId: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.takedown.v1': Type.TObject<{
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.restored.v1': Type.TObject<{
        targetKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.revision-restricted.v1': Type.TObject<{
        targetKind: Type.TLiteral<"post">;
        targetId: Type.TString;
        revisionId: Type.TString;
        mode: Type.TUnion<[Type.TLiteral<"public">, Type.TLiteral<"hard">]>;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.revision-restored.v1': Type.TObject<{
        targetKind: Type.TLiteral<"post">;
        targetId: Type.TString;
        revisionId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.post.erased.v1': Type.TObject<{
        postId: Type.TString;
        securityRevision: Type.TString;
        accountErasure: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.content.moderation.erasure.v1': Type.TObject<{
        threadId: Type.TString;
        postIds: Type.TArray<Type.TString>;
        mediaIds: Type.TArray<Type.TString>;
    }>;
    readonly 'com.rezics.content.author-erasure.requested.v1': Type.TObject<{
        operationId: Type.TString;
        threadId: Type.TString;
        authorId: Type.TString;
    }>;
    readonly 'com.rezics.content.report-locator.installed.v1': Type.TObject<{
        partition: Type.TInteger;
        epoch: Type.TInteger;
        position: Type.TString;
        expected: Type.TString;
        applied: Type.TString;
        complete: Type.TBoolean;
    }>;
    readonly 'com.rezics.content.report-locator.coverage.v1': Type.TObject<{
        partition: Type.TInteger;
    }>;
    readonly 'com.rezics.content.catalogue-report.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.triaged.v1': Type.TObject<{
        reportId: Type.TString;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.content.report-assignment.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.resolved.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.withdrawn.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.created.v1': Type.TObject<{
        reportId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">, Type.TLiteral<"realm">, Type.TLiteral<"account">, Type.TLiteral<"manuscript">]>;
        targetId: Type.TString;
        revisionId: Type.TOptional<Type.TString>;
    }>;
    readonly 'com.rezics.content.report-target.projected.v1': Type.TObject<{
        reportId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">, Type.TLiteral<"realm">, Type.TLiteral<"account">, Type.TLiteral<"manuscript">]>;
        targetId: Type.TString;
    }>;
    readonly 'com.rezics.content.source_fence.taken_down.v1': Type.TObject<{
        route: Type.TInteger;
        source: Type.TString;
        external_id: Type.TString;
        field_group: Type.TUnion<[Type.TLiteral<"facts">, Type.TLiteral<"summary">, Type.TLiteral<"cover">]>;
        securityRevision: Type.TString;
        takenDownAt: Type.TOptional<Type.TString>;
        takedownId: Type.TOptional<Type.TString>;
    }>;
    readonly 'com.rezics.content.conversation-activity.projected.v1': Type.TObject<{
        postIds: Type.TArray<Type.TString>;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.board.watch.changed.v1': Type.TObject<{
        accountId: Type.TString;
        boardId: Type.TString;
        watching: Type.TBoolean;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.content.watch.removed.v1': Type.TObject<{
        accountId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"publication">]>;
        watchId: Type.TString;
    }>;
    readonly 'com.rezics.content.thread.reading-position.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.thread.read-frontier.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.discussion-list.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.favorite.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.own-drafts.repaired.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.hosted-catalogue.locator-repaired.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.board.slow-mode.changed.v1': Type.TObject<{
        boardId: Type.TString;
        intervalSeconds: Type.TInteger;
    }>;
    readonly 'com.rezics.content.feed.indexed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.feed.delivered.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.feed.erased.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.feed.expired.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.edition.creator-indexed.v1': Type.TObject<{
        editionId: Type.TString;
        creatorAccountId: Type.TString;
    }>;
    readonly 'com.rezics.content.edition.created.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.edition.published.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.edition.unpublished.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.lifecycle.changed.v1': Type.TObject<{
        documentId: Type.TString;
        notebookId: Type.TString;
        generation: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"trash">, Type.TLiteral<"restore">]>;
    }>;
    readonly 'com.rezics.content.knowledge.publication.changed.v1': Type.TObject<{
        action: Type.TUnion<[Type.TLiteral<"selected">, Type.TLiteral<"withdrawn">]>;
        documentId: Type.TString;
        publicationId: Type.TString;
        revisionId: Type.TString;
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.content.conversation.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.benchmark.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.knowledge.notebook.created.v1': Type.TObject<{
        notebookId: Type.TString;
        subjectId: Type.TString;
        structureRevisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.notebook.renamed.v1': Type.TObject<{
        notebookId: Type.TString;
        metadataRevisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.collaborator.changed.v1': Type.TObject<{
        notebookId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.document.created.v1': Type.TObject<{
        notebookId: Type.TString;
        documentId: Type.TString;
        placementId: Type.TString;
        revisionId: Type.TString;
        structureRevisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.document.revised.v1': Type.TObject<{
        documentId: Type.TString;
        previousRevisionId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.structure.changed.v1': Type.TObject<{
        notebookId: Type.TString;
        structureRevisionId: Type.TString;
        revisionNumber: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"notebook_created">, Type.TLiteral<"placement_added">, Type.TLiteral<"placement_moved">, Type.TLiteral<"placement_reordered">]>;
        placementId: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.content.thread.created.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.post.created.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.post.published.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.revision.created.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
        previousSubjectIds: Type.TOptional<Type.TArray<Type.TString>>;
    }>;
    readonly 'com.rezics.content.authored-field.created.v1': Type.TObject<{
        id: Type.TString;
        subject: Type.TString;
        candidate: Type.TString;
        authorId: Type.TString;
    }>;
    readonly 'com.rezics.content.authored-field.erased.v1': Type.TObject<{
        id: Type.TString;
        subject: Type.TString;
        authorId: Type.TString;
    }>;
    readonly 'com.rezics.content.post.restored.v1': Type.TObject<{
        postId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.reaction.changed.v1': Type.TObject<{
        actorId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">]>;
        targetId: Type.TString;
        previousKind: Type.TUnion<[Type.TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, Type.TNull]>;
        kind: Type.TUnion<[Type.TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, Type.TNull]>;
    }>;
    readonly "com.rezics.content.community-poll.ballot-changed.v1": Type.TObject<{
        accountId: Type.TString;
        threadId: Type.TString;
    }>;
    readonly "com.rezics.content.community-poll.closed.v1": Type.TObject<{}>;
    readonly 'com.rezics.content.author-item.projected.v1': Type.TObject<{
        authorAccountId: Type.TString;
        itemKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        itemId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.subject-thread.projected.v1': Type.TObject<{
        subjectId: Type.TString;
        threadId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.changed.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.visibility.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
        visibility: Type.TUnion<[Type.TLiteral<"draft">, Type.TLiteral<"published">]>;
    }>;
    readonly 'com.rezics.content.hosted-catalogue-subject.projected.v1': Type.TObject<{
        subjectId: Type.TString;
        catalogueId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.create.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.revise.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.publish.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.preparation.changed.v1': Type.TObject<{
        catalogueId: Type.TString;
        stageId: Type.TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.activation.changed.v1': Type.TObject<{
        catalogueId: Type.TString;
        stageId: Type.TString;
    }>;
    readonly 'com.rezics.content.hosted-catalogue.publication.activated.v1': Type.TObject<{
        catalogueId: Type.TString;
        stageId: Type.TString;
    }>;
    readonly 'com.rezics.content.report-reporter.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report-reporter.erased.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.evidence-erased.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.revision-disclosure.issued.v1': Type.TObject<{
        disclosureId: Type.TString;
        catalogueId: Type.TString;
    }>;
    readonly 'com.rezics.content.revision-disclosure.revoked.v1': Type.TObject<{
        disclosureId: Type.TString;
        catalogueId: Type.TString;
    }>;
    readonly 'com.rezics.content.thread.reply-lock.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.thread.accepted-answer.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.footprint.changed.v1': Type.TObject<{
        id: Type.TString;
    }>;
    readonly 'com.rezics.library.bangumi.changed.v1': Type.TObject<{
        operation: Type.TString;
    }>;
    readonly 'com.rezics.library.export.requested.v1': Type.TObject<{
        exportId: Type.TString;
    }>;
    readonly 'com.rezics.library.anilist.changed.v1': Type.TObject<{
        importId: Type.TString;
    }>;
    readonly 'com.rezics.library.personal-import.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.library.bulk.confirmed.v1': Type.TObject<{
        operationId: Type.TString;
    }>;
    readonly 'com.rezics.library.bulk.changed.v1': Type.TObject<{
        operationId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.order-repair.advanced.v1': Type.TObject<{
        collectionId: Type.TString;
        repairId: Type.TString;
        step: Type.TInteger;
    }>;
    readonly 'com.rezics.library.follow-count.applied.v1': Type.TObject<{
        targetId: Type.TString;
    }>;
    readonly 'com.rezics.library.follow-count.withdrawn.v1': Type.TObject<{}>;
    readonly 'com.rezics.library.shelf-maintenance.advanced.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.retention-purged.v1': Type.TObject<{
        collectionId: Type.TString;
        deletionId: Type.TString;
        removed: Type.TInteger;
    }>;
    readonly 'com.rezics.library.type-preparation.changed.v1': Type.TObject<{
        preparationId: Type.TString;
    }>;
    readonly 'com.rezics.library.yearly-goal.changed.v1': Type.TObject<{
        year: Type.TInteger;
        revision: Type.TString;
    }>;
    readonly "com.rezics.library.passage-bookmarks.changed.v1": Type.TObject<{}>;
    readonly 'com.rezics.library.hosted-reading.changed.v1': Type.TObject<{
        subjectId: Type.TString;
        revision: Type.TString;
    }>;
    readonly 'com.rezics.library.account-graph.purged.v1': Type.TObject<{
        accountId: Type.TString;
        kind: Type.TString;
        removed: Type.TInteger;
    }>;
    readonly 'com.rezics.library.pin.updated.v1': Type.TObject<{
        collectionId: Type.TString;
    }>;
    readonly 'com.rezics.library.account-facts.purged.v1': Type.TObject<{
        accountId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"entry">, Type.TLiteral<"copy">, Type.TLiteral<"follow">, Type.TLiteral<"geo_subscription">, Type.TLiteral<"published_log">]>;
        examined: Type.TInteger;
        removed: Type.TInteger;
    }>;
    readonly 'com.rezics.library.subject.listed.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.follow.audience.v1': Type.TObject<{}>;
    readonly 'com.rezics.library.follow.updated.v1': Type.TObject<{
        targetId: Type.TString;
    }>;
    readonly 'com.rezics.library.entry.updated.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.entry.annotations.updated.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.entry.source-observation.admitted.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.entry.source-observation.corrected.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.entry.purged.v1': Type.TObject<{
        deletionId: Type.TString;
    }>;
    readonly 'com.rezics.library.entry.deleted.v1': Type.TObject<{
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.label.retention-purged.v1': Type.TObject<{
        labelId: Type.TString;
    }>;
    readonly 'com.rezics.library.label.changed.v1': Type.TObject<{
        labelId: Type.TString;
    }>;
    readonly 'com.rezics.library.label.consolidation.changed.v1': Type.TObject<{
        confirmationId: Type.TString;
    }>;
    readonly 'com.rezics.library.progress_session.updated.v1': Type.TObject<{
        sessionId: Type.TString;
    }>;
    readonly 'com.rezics.library.copy.updated.v1': Type.TObject<{
        copyId: Type.TString;
    }>;
    readonly 'com.rezics.library.copy.deleted.v1': Type.TObject<{
        copyId: Type.TString;
    }>;
    readonly 'com.rezics.library.copy-loan.changed.v1': Type.TObject<{
        loanId: Type.TString;
    }>;
    readonly 'com.rezics.library.published_log.updated.v1': Type.TObject<{
        logId: Type.TString;
    }>;
    readonly 'com.rezics.library.published_log.purged.v1': Type.TObject<{
        logId: Type.TString;
    }>;
    readonly 'com.rezics.library.published_log.deleted.v1': Type.TObject<{
        logId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.updated.v1': Type.TObject<{
        collectionId: Type.TString;
    }>;
    readonly "com.rezics.library.collection.publication-requested.v1": Type.TObject<{
        collectionId: Type.TString;
        publicationId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.source-capture-completed.v1': Type.TObject<{}>;
    readonly 'com.rezics.library.collection.publication-staging-sealed.v1': Type.TObject<{}>;
    readonly 'com.rezics.library.collection.deleted.v1': Type.TObject<{
        collectionId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.output.reclaimed.v1': Type.TObject<{
        collectionId: Type.TString;
        generation: Type.TString;
        removed: Type.TInteger;
    }>;
    readonly 'com.rezics.library.collection.member.changed.v1': Type.TObject<{
        collectionId: Type.TString;
        memberId: Type.TString;
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.member.purged.v1': Type.TObject<{
        memberId: Type.TString;
        deletionId: Type.TString;
    }>;
    readonly 'com.rezics.library.collection.listing.changed.v1': Type.TObject<{
        collectionId: Type.TString;
    }>;
    readonly "com.rezics.library.geo-subscription.changed.v1": Type.TObject<{
        subscriptionId: Type.TString;
        revision: Type.TInteger;
        state: Type.TUnion<[Type.TLiteral<"active">, Type.TLiteral<"paused">, Type.TLiteral<"deleted">]>;
    }>;
    readonly "com.rezics.geo.subscription.source.changed.v1": Type.TUnion<[Type.TObject<{
        kind: Type.TUnion<[Type.TLiteral<"place">, Type.TLiteral<"activity">]>;
        targetId: Type.TString;
    }>, Type.TObject<{
        kind: Type.TUnion<[Type.TLiteral<"place">, Type.TLiteral<"activity">]>;
        targetId: Type.TString;
        beforeVersionId: Type.TUnion<[Type.TString, Type.TNull]>;
        afterVersionId: Type.TUnion<[Type.TString, Type.TNull]>;
    }>]>;
    readonly 'com.rezics.launcher.release.submitted.v1': Type.TObject<{
        packageId: Type.TString;
        releaseId: Type.TString;
    }>;
    readonly 'com.rezics.launcher.release.revoked.v1': Type.TObject<{
        packageId: Type.TString;
        releaseId: Type.TString;
    }>;
    readonly 'com.rezics.launcher.report.created.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.launcher.report.resolved.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.launcher.release.published.v1': Type.TObject<{
        packageId: Type.TString;
        releaseId: Type.TString;
    }>;
    readonly 'com.rezics.launcher.release.withdrawn.v1': Type.TObject<{
        packageId: Type.TString;
        releaseId: Type.TString;
    }>;
    readonly 'com.rezics.rating.source_classification.changed.v1': Type.TObject<{
        subjectId: Type.TString;
        associationKey: Type.TString;
        observationDigest: Type.TString;
        state: Type.TUnion<[Type.TLiteral<"published">, Type.TLiteral<"cleared">]>;
    }>;
    readonly 'com.rezics.rating.question.label-changed.v1': Type.TObject<{
        questionId: Type.TString;
        realmId: Type.TString;
        labelRevision: Type.TInteger;
    }>;
    readonly 'com.rezics.rating.question.created.v1': Type.TObject<{
        questionId: Type.TString;
        realmId: Type.TString;
        ownerId: Type.TString;
        revision: Type.TLiteral<1>;
    }>;
    readonly 'com.rezics.rating.question.lifecycle-changed.v1': Type.TObject<{
        questionId: Type.TString;
        realmId: Type.TString;
        state: Type.TUnion<[Type.TLiteral<"active">, Type.TLiteral<"retired">]>;
        revision: Type.TInteger;
        generation: Type.TString;
    }>;
    readonly 'com.rezics.rating.realm_rank.changed.v1': Type.TObject<{
        questionId: Type.TString;
        populationId: Type.TString;
        subjectId: Type.TString;
        revision: Type.TString;
        lifecycleState: Type.TUnion<[Type.TLiteral<"active">, Type.TLiteral<"retired">]>;
        lifecycleRevision: Type.TInteger;
    }>;
    readonly "com.rezics.rating.identity-repair.page.v1": Type.TObject<{
        voterId: Type.TString;
        workId: Type.TString;
        generation: Type.TString;
        pageId: Type.TString;
        digest: Type.TString;
        terminal: Type.TBoolean;
        mode: Type.TUnion<[Type.TLiteral<"repair">, Type.TLiteral<"withdrawal">]>;
    }>;
    readonly "com.rezics.rating.identity-work.changed.v1": Type.TObject<{
        voterId: Type.TString;
        workId: Type.TString;
        generation: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"admit">, Type.TLiteral<"select">, Type.TLiteral<"cancel">, Type.TLiteral<"invalidate">]>;
    }>;
    readonly "com.rezics.rating.population-total.delivery.v1": Type.TUnion<[Type.TObject<{
        sourcePartition: Type.TInteger;
        populationId: Type.TString;
        serial: Type.TString;
        action: Type.TLiteral<"deliver">;
        deltas: Type.TArray<Type.TObject<{
            questionId: Type.TString;
            shard: Type.TInteger;
            count: Type.TString;
            sum: Type.TString;
        }>>;
    }>, Type.TObject<{
        sourcePartition: Type.TInteger;
        populationId: Type.TString;
        serial: Type.TString;
        action: Type.TLiteral<"received">;
    }>]>;
    readonly "com.rezics.rating.classification-ballot.changed.v1": Type.TObject<{
        actorId: Type.TString;
        subjectId: Type.TString;
        associationId: Type.TString;
        bindingHash: Type.TString;
        assessment: Type.TUnion<[Type.TLiteral<"support">, Type.TLiteral<"oppose">, Type.TNull]>;
        falsePositive: Type.TBoolean;
        revision: Type.TString;
        eligibilityGeneration: Type.TString;
        eligible: Type.TBoolean;
    }>;
    readonly "com.rezics.rating.classification-ballot.cleanup.v1": Type.TObject<{
        actorId: Type.TString;
        generation: Type.TString;
    }>;
    readonly "com.rezics.rating.classification-aggregate.changed.v1": Type.TObject<{
        subjectId: Type.TString;
        associationId: Type.TString;
        generation: Type.TString;
        asOf: Type.TString;
    }>;
    readonly 'com.rezics.rating.erasure-page.applied.v1': Type.TObject<{
        voterId: Type.TString;
        pageId: Type.TString;
    }>;
    readonly 'com.rezics.rating.voter-realm.changed.v1': Type.TObject<{
        voterId: Type.TString;
        realmId: Type.TString;
    }>;
    readonly 'com.rezics.rating.vote.audience-changed.v1': Type.TObject<{
        voterId: Type.TString;
        questionId: Type.TString;
        targetId: Type.TString;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.rating.vote.changed.v1': Type.TObject<{
        voterId: Type.TString;
        questionId: Type.TString;
        targetId: Type.TString;
        aggregateTargetId: Type.TOptional<Type.TString>;
        previous: Type.TUnion<[Type.TInteger, Type.TNull]>;
        units: Type.TUnion<[Type.TInteger, Type.TNull]>;
        revision: Type.TInteger;
        populations: Type.TArray<Type.TString>;
    }>;
    readonly 'com.rezics.rating.aggregate.applied.v1': Type.TObject<{
        applied: Type.TInteger;
    }>;
    readonly 'com.rezics.rating.prior_epoch.work.v1': Type.TObject<{
        action: Type.TUnion<[Type.TLiteral<"check">, Type.TLiteral<"mark">, Type.TLiteral<"advance">]>;
        questionId: Type.TString;
        populationId: Type.TString;
        generation: Type.TString;
        subjects: Type.TInteger;
    }>;
    readonly 'com.rezics.rating.public_figure.changed.v1': Type.TObject<{
        questionId: Type.TString;
        populationId: Type.TString;
        subjectId: Type.TString;
        count: Type.TInteger;
        mean: Type.TUnion<[Type.TNumber, Type.TNull]>;
        score: Type.TUnion<[Type.TNumber, Type.TNull]>;
        m: Type.TUnion<[Type.TNumber, Type.TNull]>;
        C: Type.TUnion<[Type.TInteger, Type.TNull]>;
        priorEpoch: Type.TUnion<[Type.TInteger, Type.TNull]>;
        revision: Type.TString;
        asOf: Type.TUnion<[Type.TString, Type.TNull]>;
        position: Type.TString;
    }>;
    readonly 'com.rezics.rating.segment.page.v1': Type.TUnion<[Type.TObject<{
        voterId: Type.TString;
        direction: Type.TLiteral<"rekey">;
        at: Type.TString;
        allowMissing: Type.TBoolean;
        votes: Type.TArray<Type.TObject<{
            questionId: Type.TString;
            targetId: Type.TString;
            countedTargetId: Type.TOptional<Type.TUnion<[Type.TString, Type.TNull]>>;
            units: Type.TUnion<[Type.TInteger, Type.TNull]>;
            revision: Type.TInteger;
            populations: Type.TArray<Type.TString>;
            changedAt: Type.TString;
        }>>;
    }>, Type.TObject<{
        voterId: Type.TString;
        direction: Type.TUnion<[Type.TLiteral<"adding">, Type.TLiteral<"removing">]>;
        erasurePageId: Type.TOptional<Type.TString>;
        votes: Type.TArray<Type.TObject<{
            questionId: Type.TString;
            targetId: Type.TString;
            countedTargetId: Type.TOptional<Type.TUnion<[Type.TString, Type.TNull]>>;
            changedAt: Type.TOptional<Type.TString>;
            units: Type.TUnion<[Type.TInteger, Type.TNull]>;
            revision: Type.TInteger;
            populations: Type.TArray<Type.TString>;
        }>>;
    }>, Type.TObject<{
        voterId: Type.TString;
        realmId: Type.TString;
        direction: Type.TUnion<[Type.TLiteral<"adding">, Type.TLiteral<"removing">]>;
        votes: Type.TArray<Type.TObject<{
            questionId: Type.TString;
            targetId: Type.TString;
            countedTargetId: Type.TOptional<Type.TUnion<[Type.TString, Type.TNull]>>;
            changedAt: Type.TOptional<Type.TString>;
            units: Type.TUnion<[Type.TInteger, Type.TNull]>;
            revision: Type.TInteger;
        }>>;
    }>]>;
    readonly 'com.rezics.rating.eligibility.changed.v1': Type.TObject<{
        voterId: Type.TString;
    }>;
    readonly 'com.rezics.rating.population.pending.v1': Type.TObject<{
        populationId: Type.TString;
        pendingJobs: Type.TInteger;
    }>;
    readonly 'com.rezics.rating.source_statistic.changed.v1': Type.TObject<{
        subjectId: Type.TString;
        source: Type.TUnion<[Type.TLiteral<"vndb">, Type.TLiteral<"bangumi">]>;
        observationDigest: Type.TOptional<Type.TString>;
        sourceRecordId: Type.TString;
    }>;
    readonly 'com.rezics.rating.subject-merge.page.v1': Type.TObject<{
        id: Type.TString;
        survivor: Type.TString;
        voters: Type.TInteger;
    }>;
    readonly "com.rezics.semantic.identity-scope.prearm-received.v1": Type.TObject<{
        captureId: Type.TString;
        disposition: Type.TUnion<[Type.TLiteral<"unsafe">, Type.TLiteral<"cancelled">]>;
    }>;
    readonly "com.rezics.semantic.canonical-generation.committed.v1": Type.TObject<{
        partition: Type.TInteger;
        generation: Type.TString;
    }>;
    readonly "com.rezics.semantic.canonical-generation.delivered.v1": Type.TObject<{
        partition: Type.TInteger;
        generation: Type.TString;
    }>;
    readonly "com.rezics.semantic.canonical-generation.rebuild-continued.v1": Type.TObject<{
        specversion: Type.TLiteral<"1.0">;
        id: Type.TString;
        source: Type.TString;
        type: Type.TLiteral<"com.rezics.semantic.canonical-generation.committed.v1">;
        subject: Type.TOptional<Type.TString>;
        time: Type.TString;
        datacontenttype: Type.TLiteral<"application/json">;
        sequence: Type.TString;
        data: Type.TObject<{
            partition: Type.TInteger;
            generation: Type.TString;
        }>;
    }>;
    readonly "com.rezics.semantic.canonical-generation.continuation.v1": Type.TObject<{
        after: Type.TInteger;
        limit: Type.TInteger;
        unannouncedOnly: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly "com.rezics.semantic.identity-public-capture.progress.v1": Type.TObject<{
        captureId: Type.TString;
        version: Type.TString;
        phase: Type.TUnion<[Type.TLiteral<"opened">, Type.TLiteral<"exported">, Type.TLiteral<"advanced">, Type.TLiteral<"completed">]>;
    }>;
    readonly "com.rezics.semantic.identity-scope.retirement.v1": Type.TObject<{
        sourceKey: Type.TString;
        scope: Type.TString;
        registration: Type.TString;
        captureId: Type.TString;
        phase: Type.TUnion<Type.TLiteral<string>[]>;
    }>;
    readonly "com.rezics.semantic.identity-scope.native-associated.v1": Type.TObject<{
        sourceKey: Type.TString;
        scope: Type.TString;
        phase: Type.TUnion<Type.TLiteral<string>[]>;
        transactionId: Type.TString;
    }>;
    readonly "com.rezics.semantic.identity-scope.directory-enrolled.v1": Type.TObject<{
        sourceKey: Type.TString;
        scope: Type.TString;
        transactionId: Type.TString;
    }>;
    readonly 'com.rezics.semantic.public-output.capture.v1': Type.TObject<{
        captureId: Type.TString;
    }>;
    readonly "com.rezics.definitions.catalogue.artifact.v1": Type.TObject<{
        digest: Type.TString;
        kind: Type.TUnion<Type.TLiteral<string>[]>;
    }>;
    readonly "com.rezics.definitions.catalogue.build-requested.v1": Type.TObject<{
        rootDigest: Type.TString;
    }>;
    readonly "com.rezics.definitions.catalogue.activation-requested.v1": Type.TObject<{
        rootDigest: Type.TString;
        activationId: Type.TString;
    }>;
    readonly "com.rezics.definitions.catalogue.progress.v1": Type.TObject<{
        rootDigest: Type.TString;
        state: Type.TUnion<Type.TLiteral<string>[]>;
        steps: Type.TString;
    }>;
    readonly "com.rezics.definitions.catalogue.activated.v1": Type.TObject<{
        rootDigest: Type.TString;
        head: Type.TInteger;
        kindSpec: Type.TLiteral<"https://rezics.com/definitions/kind/1">;
        reduction: Type.TLiteral<"https://rezics.com/definitions/kind-reduction/1">;
    }>;
    readonly 'com.rezics.semantic.public-source.advanced.v1': Type.TObject<{
        id: Type.TString;
        bootstrap: Type.TString;
        execution: Type.TString;
    }>;
    readonly 'com.rezics.semantic.context-directory.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.semantic.provider-review.projected.v1': Type.TObject<{}>;
    readonly 'com.rezics.semantic.composite.registered.v1': Type.TObject<{
        context: Type.TString;
        digest: Type.TString;
    }>;
    readonly 'com.rezics.semantic.erasure.scheduled.v1': Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly "com.rezics.semantic.erasure.locator-scheduled.v1": Type.TObject<{
        position: Type.TString;
    }>;
    readonly "com.rezics.semantic.erasure.locator-admitted.v1": Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly "com.rezics.semantic.erasure.locator-advanced.v1": Type.TObject<{
        position: Type.TString;
    }>;
    readonly "com.rezics.semantic.erasure.progress.v1": Type.TObject<{
        accountId: Type.TString;
    }>;
    readonly "com.rezics.semantic.identity-epoch.home-available.v1": Type.TObject<{
        partition: Type.TInteger;
        after: Type.TString;
    }>;
    readonly "com.rezics.semantic.identity-epoch.bootstrap-scheduled.v1": Type.TObject<{
        partition: Type.TInteger;
    }>;
    readonly "com.rezics.semantic.identity-epoch.admitted.v1": Type.TObject<{
        jobId: Type.TString;
        epoch: Type.TString;
        partition: Type.TInteger;
    }>;
    readonly "com.rezics.semantic.identity-epoch.progress.v1": Type.TObject<{
        partition: Type.TInteger;
        generation: Type.TString;
    }>;
    readonly "com.rezics.semantic.identity-rating-repair.continuation.v1": Type.TObject<{
        partition: Type.TInteger;
        voterPartition: Type.TInteger;
        obligationId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"prepare">, Type.TLiteral<"drain">]>;
        originals: Type.TArray<Type.TString>;
    }>;
    readonly "com.rezics.semantic.identity-epoch.bootstrap.v1": Type.TObject<{
        partition: Type.TInteger;
        generation: Type.TString;
    }>;
    readonly "com.rezics.semantic.record.deleted.v1": Type.TUnion<[Type.TObject<{
        kind: Type.TLiteral<"context">;
        id: Type.TString;
        version: Type.TString;
    }>, Type.TObject<{
        kind: Type.TLiteral<"candidate">;
        id: Type.TString;
        subject: Type.TString;
        version: Type.TString;
        deletedAt: Type.TUnion<[Type.TString, Type.TNull]>;
        purgeAfter: Type.TUnion<[Type.TString, Type.TNull]>;
    }>]>;
    readonly "com.rezics.semantic.record.restored.v1": Type.TUnion<[Type.TObject<{
        kind: Type.TLiteral<"context">;
        id: Type.TString;
        version: Type.TString;
    }>, Type.TObject<{
        kind: Type.TLiteral<"candidate">;
        id: Type.TString;
        subject: Type.TString;
        version: Type.TString;
        deletedAt: Type.TUnion<[Type.TString, Type.TNull]>;
        purgeAfter: Type.TUnion<[Type.TString, Type.TNull]>;
    }>]>;
    readonly 'com.rezics.source-update.reported.v1': Type.TObject<{}>;
    readonly 'com.rezics.source-record.metadata-changed.v1': Type.TObject<{
        source: Type.TString;
        external_id: Type.TString;
        metadata_revision: Type.TInteger;
    }>;
    readonly "com.rezics.semantic.subject_page.work_committed.v1": Type.TObject<{
        partition: Type.TInteger;
        kind: Type.TUnion<Type.TLiteral<string>[]>;
    }>;
    readonly "com.rezics.semantic.subject_page.repair_queued.v1": Type.TObject<{
        subject: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        cause: Type.TUnion<[Type.TLiteral<"missing-proof">, Type.TLiteral<"explicit">]>;
    }>;
    readonly "com.rezics.semantic.subject_page.dependencies_changed.v1": Type.TObject<{
        deltas: Type.TArray<Type.TObject<{
            subject: Type.TObject<{
                route: Type.TInteger;
                id: Type.TString;
            }>;
            component: Type.TObject<{
                kind: Type.TUnion<Type.TLiteral<string>[]>;
                key: Type.TString;
            }>;
            owner: Type.TObject<{
                kind: Type.TUnion<[Type.TLiteral<"subject">, Type.TLiteral<"source-fence">]>;
                route: Type.TInteger;
                key: Type.TString;
            }>;
            sourceVersion: Type.TString;
            eventId: Type.TString;
            changeId: Type.TString;
            present: Type.TBoolean;
            time: Type.TObject<{
                effectiveAt: Type.TUnion<[Type.TString, Type.TNull]>;
                evidence: Type.TUnion<[Type.TLiteral<"known">, Type.TLiteral<"missing">]>;
            }>;
        }>>;
    }>;
    readonly "com.rezics.semantic.subject_page.repair_requested.v1": Type.TObject<{
        subject: Type.TObject<{
            route: Type.TInteger;
            id: Type.TString;
        }>;
        owner: Type.TObject<{
            kind: Type.TUnion<[Type.TLiteral<"subject">, Type.TLiteral<"source-fence">]>;
            route: Type.TInteger;
            key: Type.TString;
        }>;
        changeId: Type.TString;
        eventId: Type.TString;
        time: Type.TObject<{
            effectiveAt: Type.TUnion<[Type.TString, Type.TNull]>;
            evidence: Type.TUnion<[Type.TLiteral<"known">, Type.TLiteral<"missing">]>;
        }>;
    }>;
    readonly "com.rezics.subject.merged.v1": Type.TObject<{
        id: Type.TString;
        survivor: Type.TString;
    }>;
    readonly "com.rezics.subject.relation_facet_changed.v1": Type.TObject<{
        phase: Type.TUnion<[Type.TLiteral<"requested">, Type.TLiteral<"published">]>;
        generation: Type.TString;
    }>;
    readonly "com.rezics.subject.revised.v1": Type.TObject<{
        id: Type.TString;
        revision: Type.TInteger;
        kind: Type.TUnion<[Type.TLiteral<"create">, Type.TLiteral<"terms">, Type.TLiteral<"propose">, Type.TLiteral<"accept">, Type.TLiteral<"reject">, Type.TLiteral<"adopt">, Type.TLiteral<"merge">, Type.TLiteral<"retract">, Type.TLiteral<"identity">]>;
    }>;
    readonly "com.rezics.semantic.links.moving.v1": Type.TObject<{
        id: Type.TString;
        survivor: Type.TString;
        cursor: Type.TArray<Type.TUnion<[Type.TString, Type.TInteger]>>;
        verification: Type.TOptional<Type.TObject<{
            account: Type.TString;
            receipt: Type.TString;
        }>>;
    }>;
    readonly "com.rezics.semantic.links.keys-changed.v1": Type.TObject<{
        subject: Type.TString;
        direction: Type.TUnion<[Type.TLiteral<"holder">, Type.TLiteral<"target">]>;
        revision: Type.TInteger;
        security_revision: Type.TInteger;
        cursor: Type.TArray<Type.TUnion<[Type.TString, Type.TInteger]>>;
    }>;
    readonly "com.rezics.semantic.links.visibility-changed.v1": Type.TObject<{
        subject: Type.TString;
        revision: Type.TInteger;
        security_revision: Type.TInteger;
        release: Type.TString;
        visible: Type.TBoolean;
        cursor: Type.TArray<Type.TUnion<[Type.TString, Type.TInteger]>>;
    }>;
    readonly 'com.rezics.subject.statement_disclosed.v1': Type.TObject<{
        id: Type.TString;
        candidate: Type.TString;
    }>;
    readonly 'com.rezics.statement.retracted.v1': Type.TObject<{
        candidate: Type.TString;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.statement.proposed.v1': Type.TObject<{
        candidate: Type.TString;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.statement.accepted.v1': Type.TObject<{
        candidate: Type.TString;
        context: Type.TString;
        revision: Type.TInteger;
        head: Type.TInteger;
    }>;
    readonly 'com.rezics.statement.rejected.v1': Type.TObject<{
        candidate: Type.TString;
        context: Type.TString;
        revision: Type.TInteger;
        head: Type.TInteger;
    }>;
    readonly 'com.rezics.subject.adopted.v1': Type.TObject<{
        context: Type.TString;
        property: Type.TString;
        mode: Type.TUnion<[Type.TLiteral<"inherit">, Type.TLiteral<"replace">, Type.TLiteral<"suppress">]>;
        revision: Type.TInteger;
        head: Type.TInteger;
    }>;
    readonly 'com.rezics.semantic.links.changed.v1': Type.TObject<{
        subject: Type.TString;
        revision: Type.TInteger;
        security_revision: Type.TInteger;
        changes: Type.TArray<Type.TObject<{
            context_id: Type.TOptional<Type.TString>;
            suppressed: Type.TOptional<Type.TBoolean>;
            property: Type.TString;
            statement: Type.TString;
            target: Type.TUnion<[Type.TString, Type.TNull]>;
            present: Type.TBoolean;
            project_outbound: Type.TOptional<Type.TBoolean>;
            relation: Type.TOptional<Type.TBoolean>;
            slot_id: Type.TOptional<Type.TString>;
            external: Type.TOptional<Type.TUnion<[Type.TString, Type.TNull]>>;
            value: Type.TOptional<Type.TUnion<[Type.TLiteral<"value">, Type.TLiteral<"somevalue">, Type.TLiteral<"novalue">]>>;
            outbound_order: Type.TOptional<Type.TUnion<[Type.TLiteral<"position">, Type.TLiteral<"date">, Type.TLiteral<"name">, Type.TNull]>>;
            outbound_order_key: Type.TOptional<Type.TString>;
            source_type: Type.TOptional<Type.TString>;
            order_key: Type.TOptional<Type.TString>;
            filter_value: Type.TOptional<Type.TString>;
        }>>;
        context_repair: Type.TOptional<Type.TObject<{
            publication_id: Type.TString;
            slot_id: Type.TString;
        }>>;
    }>;
    readonly 'com.rezics.semantic.links.projected.v1': Type.TObject<{
        subjects: Type.TArray<Type.TString>;
    }>;
    readonly "com.rezics.semantic.relation-publication.progress.v1": Type.TObject<{
        partition: Type.TInteger;
        publication_id: Type.TString;
    }>;
    readonly "com.rezics.search.identity_writer.changed.v1": Type.TObject<{}>;
    readonly 'com.rezics.history.erasure-acknowledged.v1': Type.TObject<{
        version: Type.TInteger;
        outcome: Type.TUnion<[Type.TLiteral<"erased">, Type.TLiteral<"none">]>;
    }>;
    readonly 'com.rezics.history.minimized.v1': Type.TObject<{}>;
    readonly 'com.rezics.history.family-coverage-advanced.v1': Type.TObject<{}>;
    readonly 'com.rezics.economy.market.repair_accepted.v1': Type.TObject<{}>;
    readonly 'com.rezics.application-data.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.access.private-file.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.definitions.published.v1': Type.TObject<{
        digest: Type.TString;
    }>;
    readonly 'com.rezics.definitions.activated.v1': Type.TObject<{
        digest: Type.TString;
        head: Type.TInteger;
    }>;
    readonly 'com.rezics.presentation.profile.published.v1': Type.TObject<{
        digest: Type.TString;
    }>;
    readonly 'com.rezics.presentation.profile.activated.v1': Type.TObject<{
        digest: Type.TString;
        head: Type.TInteger;
    }>;
    readonly 'com.rezics.subject.created.v1': Type.TObject<{
        id: Type.TString;
    }>;
    readonly 'com.rezics.subject.visibility_changed.v1': Type.TObject<{
        id: Type.TString;
        visibility: Type.TUnion<[Type.TLiteral<"visible">, Type.TLiteral<"hidden">, Type.TLiteral<"taken_down">]>;
        security_revision: Type.TInteger;
    }>;
    readonly 'com.rezics.subject.statement_visibility_changed.v1': Type.TObject<{
        id: Type.TString;
        candidate: Type.TString;
        visibility: Type.TUnion<[Type.TLiteral<"visible">, Type.TLiteral<"hidden">, Type.TLiteral<"taken_down">]>;
        security_revision: Type.TInteger;
    }>;
    readonly 'com.rezics.semantic.context.created.v1': Type.TObject<{
        id: Type.TString;
    }>;
}> & Readonly<Record<string, TSchema>>;
/** Register startup-only event contracts, compiling each schema exactly once. */
export declare function registerEventTypes(entries: Readonly<Record<string, TSchema>>): void;
export declare function lookupEventType(type: string): Validator | undefined;
/** Called only after a command transaction has committed successfully. */
export declare function sealEventTypes(): void;
