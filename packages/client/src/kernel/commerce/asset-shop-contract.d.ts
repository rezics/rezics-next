import { Type as t, type Static } from 'typebox';
export declare const shopFileBytes: number;
export declare const shopChunkBytes: number;
declare const plan: t.TObject<{
    id: t.TString;
    title: t.TString;
    terms: t.TString;
    cadence: t.TUnion<[t.TLiteral<"month">, t.TLiteral<"year">]>;
    price: t.TString;
    access: t.TArray<t.TString>;
    keep: t.TInteger;
    discountTargets: t.TArray<t.TString>;
    discountBps: t.TInteger;
    credits: t.TString;
}>;
export type ShopPlan = Static<typeof plan>;
export declare const approved: t.TObject<{
    id: t.TString;
    title: t.TString;
    kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
    productId: t.TString;
    targetId: t.TString;
    version: t.TString;
    license: t.TObject<{
        name: t.TString;
        terms: t.TString;
        commercial: t.TBoolean;
        modify: t.TBoolean;
        redistribute: t.TBoolean;
        attribution: t.TBoolean;
        training: t.TBoolean;
        seats: t.TInteger;
    }>;
    files: t.TArray<t.TObject<{
        name: t.TString;
        sha256: t.TString;
        size: t.TInteger;
    }>>;
    requires: t.TArray<t.TString>;
    price: t.TString;
    creators: t.TArray<t.TObject<{
        accountId: t.TString;
        shareBps: t.TInteger;
    }>>;
    active: t.TBoolean;
}>;
export declare const inventorySchema: t.TObject<{
    version: t.TLiteral<1>;
    assetId: t.TString;
    feeBps: t.TInteger;
    escrowAccountId: t.TString;
    feeAccountId: t.TString;
    offers: t.TArray<t.TObject<{
        id: t.TString;
        title: t.TString;
        kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
        productId: t.TString;
        targetId: t.TString;
        version: t.TString;
        license: t.TObject<{
            name: t.TString;
            terms: t.TString;
            commercial: t.TBoolean;
            modify: t.TBoolean;
            redistribute: t.TBoolean;
            attribution: t.TBoolean;
            training: t.TBoolean;
            seats: t.TInteger;
        }>;
        files: t.TArray<t.TObject<{
            name: t.TString;
            sha256: t.TString;
            size: t.TInteger;
        }>>;
        requires: t.TArray<t.TString>;
        price: t.TString;
        creators: t.TArray<t.TObject<{
            accountId: t.TString;
            shareBps: t.TInteger;
        }>>;
        active: t.TBoolean;
    }>>;
    promotions: t.TOptional<t.TArray<t.TObject<{
        id: t.TString;
        label: t.TString;
        assetId: t.TString;
        targets: t.TArray<t.TString>;
        requireAll: t.TBoolean;
        startsAt: t.TOptional<t.TString>;
        endsAt: t.TOptional<t.TString>;
        code: t.TOptional<t.TString>;
        minSpend: t.TOptional<t.TString>;
        maxUses: t.TOptional<t.TInteger>;
        perBuyer: t.TOptional<t.TInteger>;
        benefit: t.TUnion<[t.TObject<{
            kind: t.TLiteral<"percent">;
            bps: t.TInteger;
        }>, t.TObject<{
            kind: t.TLiteral<"amount">;
            units: t.TString;
        }>, t.TObject<{
            kind: t.TLiteral<"set-price">;
            units: t.TString;
        }>]>;
    }>>>;
    plans: t.TOptional<t.TArray<t.TObject<{
        id: t.TString;
        title: t.TString;
        terms: t.TString;
        cadence: t.TUnion<[t.TLiteral<"month">, t.TLiteral<"year">]>;
        price: t.TString;
        access: t.TArray<t.TString>;
        keep: t.TInteger;
        discountTargets: t.TArray<t.TString>;
        discountBps: t.TInteger;
        credits: t.TString;
    }>>>;
}>;
export type Inventory = Static<typeof inventorySchema>;
export type Approval = Inventory['offers'][number];
declare const offer: t.TObject<{
    id: t.TString;
    title: t.TString;
    kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
    productId: t.TString;
    targetId: t.TString;
    version: t.TString;
    license: t.TObject<{
        name: t.TString;
        terms: t.TString;
        commercial: t.TBoolean;
        modify: t.TBoolean;
        redistribute: t.TBoolean;
        attribution: t.TBoolean;
        training: t.TBoolean;
        seats: t.TInteger;
    }>;
    files: t.TArray<t.TObject<{
        name: t.TString;
        sha256: t.TString;
        size: t.TInteger;
    }>>;
    requires: t.TArray<t.TString>;
    price: t.TString;
    stamp: t.TString;
    active: t.TBoolean;
    owned: t.TBoolean;
    sale: t.TUnion<[t.TObject<{
        bps: t.TInteger;
        startsAt: t.TString;
        endsAt: t.TString;
    }>, t.TNull]>;
}>;
export type ShopOffer = Static<typeof offer>;
export declare const cart: t.TObject<{
    ids: t.TArray<t.TString>;
    code: t.TOptional<t.TString>;
}>;
export declare const checkout: t.TObject<{
    ids: t.TArray<t.TString>;
    code: t.TOptional<t.TString>;
    quote: t.TString;
    acceptTerms: t.TLiteral<true>;
}>;
export declare const quoteSchema: t.TObject<{
    quote: t.TString;
    assetId: t.TString;
    total: t.TString;
    subtotal: t.TString;
    discount: t.TString;
    promotion: t.TUnion<[t.TObject<{
        id: t.TString;
        label: t.TString;
        endsAt: t.TOptional<t.TString>;
    }>, t.TNull]>;
    lines: t.TArray<t.TObject<{
        id: t.TString;
        owned: t.TBoolean;
        units: t.TString;
        discount: t.TString;
        stamp: t.TString;
    }>>;
    cycles: t.TArray<t.TArray<t.TString>>;
}>;
export declare const listing: t.TObject<{
    id: t.TString;
    stamp: t.TString;
    active: t.TBoolean;
    price: t.TString;
    sale: t.TOptional<t.TUnion<[t.TObject<{
        bps: t.TInteger;
        startsAt: t.TString;
        endsAt: t.TString;
    }>, t.TNull]>>;
}>;
export declare const adjustment: t.TObject<{
    kind: t.TLiteral<"credit">;
    orderId: t.TString;
    revision: t.TInteger;
    units: t.TString;
}>;
export declare const orderAction: t.TUnion<[t.TObject<{
    kind: t.TLiteral<"refund">;
    orderId: t.TString;
    revision: t.TInteger;
}>, t.TObject<{
    kind: t.TLiteral<"settle">;
    orderId: t.TString;
    revision: t.TInteger;
}>]>;
export declare const receiptSchema: t.TObject<{
    orders: t.TArray<t.TString>;
    subscriptionId: t.TOptional<t.TString>;
    operation: t.TUnion<[t.TLiteral<"checkout">, t.TLiteral<"settle">, t.TLiteral<"refund">, t.TLiteral<"listing">, t.TLiteral<"subscribe">, t.TLiteral<"renew">, t.TLiteral<"cancel">, t.TLiteral<"claim">]>;
}>;
export type ShopReceipt = Static<typeof receiptSchema>;
export declare const subscriptionAction: t.TUnion<[t.TObject<{
    kind: t.TLiteral<"subscribe">;
    planId: t.TString;
    review: t.TString;
    allowRenewal: t.TBoolean;
    acceptTerms: t.TLiteral<true>;
}>, t.TObject<{
    subscriptionId: t.TString;
    revision: t.TInteger;
    kind: t.TLiteral<"renew">;
}>, t.TObject<{
    subscriptionId: t.TString;
    revision: t.TInteger;
    kind: t.TLiteral<"cancel">;
}>, t.TObject<{
    subscriptionId: t.TString;
    revision: t.TInteger;
    kind: t.TLiteral<"claim">;
    offerId: t.TString;
    acceptTerms: t.TLiteral<true>;
}>]>;
export type SubscriptionAction = Static<typeof subscriptionAction>;
export type ShopCommand = SubscriptionAction | Static<typeof checkout> | Static<typeof orderAction> | Static<typeof listing> | Static<typeof adjustment>;
export declare const historyQuery: t.TObject<{
    before: t.TOptional<t.TString>;
}>;
export declare const fileRequest: t.TObject<{
    orderId: t.TString;
    sha256: t.TString;
    offset: t.TInteger;
}>;
export declare const benefitRequest: t.TObject<{
    subscriptionId: t.TString;
    offerId: t.TString;
    sha256: t.TString;
    offset: t.TInteger;
}>;
export type BenefitRequest = Static<typeof benefitRequest>;
export declare const chunkSchema: t.TObject<{
    sha256: t.TString;
    offset: t.TInteger;
    size: t.TInteger;
    data: t.TString;
}>;
export declare const shopPage: t.TObject<{
    assetId: t.TString;
    feeBps: t.TInteger;
    offers: t.TArray<t.TObject<{
        id: t.TString;
        title: t.TString;
        kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
        productId: t.TString;
        targetId: t.TString;
        version: t.TString;
        license: t.TObject<{
            name: t.TString;
            terms: t.TString;
            commercial: t.TBoolean;
            modify: t.TBoolean;
            redistribute: t.TBoolean;
            attribution: t.TBoolean;
            training: t.TBoolean;
            seats: t.TInteger;
        }>;
        files: t.TArray<t.TObject<{
            name: t.TString;
            sha256: t.TString;
            size: t.TInteger;
        }>>;
        requires: t.TArray<t.TString>;
        price: t.TString;
        stamp: t.TString;
        active: t.TBoolean;
        owned: t.TBoolean;
        sale: t.TUnion<[t.TObject<{
            bps: t.TInteger;
            startsAt: t.TString;
            endsAt: t.TString;
        }>, t.TNull]>;
    }>>;
    orders: t.TArray<t.TObject<{
        orderId: t.TString;
        revision: t.TInteger;
        createdAt: t.TString;
        offer: t.TObject<{
            id: t.TString;
            title: t.TString;
            kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
            productId: t.TString;
            targetId: t.TString;
            version: t.TString;
            license: t.TObject<{
                name: t.TString;
                terms: t.TString;
                commercial: t.TBoolean;
                modify: t.TBoolean;
                redistribute: t.TBoolean;
                attribution: t.TBoolean;
                training: t.TBoolean;
                seats: t.TInteger;
            }>;
            files: t.TArray<t.TObject<{
                name: t.TString;
                sha256: t.TString;
                size: t.TInteger;
            }>>;
            requires: t.TArray<t.TString>;
            price: t.TString;
        }>;
        paid: t.TString;
        discount: t.TString;
        promotion: t.TUnion<[t.TString, t.TNull]>;
        refunded: t.TString;
        fee: t.TString;
        proceeds: t.TString;
        ownShare: t.TUnion<[t.TString, t.TNull]>;
        status: t.TUnion<[t.TLiteral<"held">, t.TLiteral<"settled">, t.TLiteral<"refunded">]>;
        downloadable: t.TBoolean;
        transactions: t.TArray<t.TString>;
    }>>;
    next: t.TUnion<[t.TString, t.TNull]>;
}>;
export type ShopPage = Static<typeof shopPage>;
export declare const subscriptionPage: t.TObject<{
    assetId: t.TString;
    feeBps: t.TInteger;
    plans: t.TArray<t.TObject<{
        plan: t.TObject<{
            id: t.TString;
            title: t.TString;
            terms: t.TString;
            cadence: t.TUnion<[t.TLiteral<"month">, t.TLiteral<"year">]>;
            price: t.TString;
            access: t.TArray<t.TString>;
            keep: t.TInteger;
            discountTargets: t.TArray<t.TString>;
            discountBps: t.TInteger;
            credits: t.TString;
        }>;
        contents: t.TArray<t.TObject<{
            id: t.TString;
            title: t.TString;
            kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
            productId: t.TString;
            targetId: t.TString;
            version: t.TString;
            license: t.TObject<{
                name: t.TString;
                terms: t.TString;
                commercial: t.TBoolean;
                modify: t.TBoolean;
                redistribute: t.TBoolean;
                attribution: t.TBoolean;
                training: t.TBoolean;
                seats: t.TInteger;
            }>;
            files: t.TArray<t.TObject<{
                name: t.TString;
                sha256: t.TString;
                size: t.TInteger;
            }>>;
            requires: t.TArray<t.TString>;
            price: t.TString;
        }>>;
        review: t.TString;
    }>>;
    subscriptions: t.TArray<t.TObject<{
        subscriptionId: t.TString;
        revision: t.TInteger;
        plan: t.TObject<{
            id: t.TString;
            title: t.TString;
            terms: t.TString;
            cadence: t.TUnion<[t.TLiteral<"month">, t.TLiteral<"year">]>;
            price: t.TString;
            access: t.TArray<t.TString>;
            keep: t.TInteger;
            discountTargets: t.TArray<t.TString>;
            discountBps: t.TInteger;
            credits: t.TString;
        }>;
        contents: t.TArray<t.TObject<{
            id: t.TString;
            title: t.TString;
            kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
            productId: t.TString;
            targetId: t.TString;
            version: t.TString;
            license: t.TObject<{
                name: t.TString;
                terms: t.TString;
                commercial: t.TBoolean;
                modify: t.TBoolean;
                redistribute: t.TBoolean;
                attribution: t.TBoolean;
                training: t.TBoolean;
                seats: t.TInteger;
            }>;
            files: t.TArray<t.TObject<{
                name: t.TString;
                sha256: t.TString;
                size: t.TInteger;
            }>>;
            requires: t.TArray<t.TString>;
            price: t.TString;
        }>>;
        review: t.TString;
        periodId: t.TString;
        transactionId: t.TString;
        startsAt: t.TString;
        endsAt: t.TString;
        renewing: t.TBoolean;
        active: t.TBoolean;
        due: t.TBoolean;
        remainingClaims: t.TInteger;
        remainingCredits: t.TString;
        claimed: t.TArray<t.TString>;
        downloadable: t.TArray<t.TString>;
        claimable: t.TArray<t.TString>;
    }>>;
    next: t.TUnion<[t.TString, t.TNull]>;
}>;
export type SubscriptionPage = Static<typeof subscriptionPage>;
export declare const submissionCommand: t.TUnion<[t.TObject<{
    kind: t.TLiteral<"submit">;
    submissionId: t.TString;
    proposal: t.TObject<{
        id: t.TString;
        title: t.TString;
        kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
        productId: t.TString;
        targetId: t.TString;
        version: t.TString;
        license: t.TObject<{
            name: t.TString;
            terms: t.TString;
            commercial: t.TBoolean;
            modify: t.TBoolean;
            redistribute: t.TBoolean;
            attribution: t.TBoolean;
            training: t.TBoolean;
            seats: t.TInteger;
        }>;
        files: t.TArray<t.TObject<{
            name: t.TString;
            sha256: t.TString;
            size: t.TInteger;
        }>>;
        requires: t.TArray<t.TString>;
        price: t.TString;
        creators: t.TArray<t.TObject<{
            accountId: t.TString;
            shareBps: t.TInteger;
        }>>;
        active: t.TBoolean;
    }>;
    expectedAssetId: t.TString;
    expectedFeeBps: t.TInteger;
}>, t.TObject<{
    kind: t.TLiteral<"upload">;
    submissionId: t.TString;
    stamp: t.TString;
    sha256: t.TString;
    offset: t.TInteger;
    data: t.TString;
}>, t.TObject<{
    kind: t.TLiteral<"consent">;
    submissionId: t.TString;
    stamp: t.TString;
}>, t.TObject<{
    kind: t.TLiteral<"withdraw">;
    submissionId: t.TString;
    stamp: t.TString;
}>]>;
export declare const submissionQuery: t.TObject<{
    before: t.TOptional<t.TString>;
}>;
export declare const submissionView: t.TObject<{
    submissionId: t.TString;
    assetId: t.TString;
    feeBps: t.TInteger;
    stamp: t.TString;
    proposal: t.TObject<{
        id: t.TString;
        title: t.TString;
        kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
        productId: t.TString;
        targetId: t.TString;
        version: t.TString;
        license: t.TObject<{
            name: t.TString;
            terms: t.TString;
            commercial: t.TBoolean;
            modify: t.TBoolean;
            redistribute: t.TBoolean;
            attribution: t.TBoolean;
            training: t.TBoolean;
            seats: t.TInteger;
        }>;
        files: t.TArray<t.TObject<{
            name: t.TString;
            sha256: t.TString;
            size: t.TInteger;
        }>>;
        requires: t.TArray<t.TString>;
        price: t.TString;
        creators: t.TArray<t.TObject<{
            accountId: t.TString;
            shareBps: t.TInteger;
        }>>;
        active: t.TBoolean;
    }>;
    accepted: t.TArray<t.TString>;
    files: t.TArray<t.TObject<{
        sha256: t.TString;
        received: t.TString;
    }>>;
    ready: t.TBoolean;
    withdrawn: t.TBoolean;
}>;
export declare const submissionPage: t.TObject<{
    submissions: t.TArray<t.TObject<{
        submissionId: t.TString;
        assetId: t.TString;
        feeBps: t.TInteger;
        stamp: t.TString;
        proposal: t.TObject<{
            id: t.TString;
            title: t.TString;
            kind: t.TUnion<[t.TLiteral<"asset">, t.TLiteral<"package">, t.TLiteral<"file">, t.TLiteral<"bundle">]>;
            productId: t.TString;
            targetId: t.TString;
            version: t.TString;
            license: t.TObject<{
                name: t.TString;
                terms: t.TString;
                commercial: t.TBoolean;
                modify: t.TBoolean;
                redistribute: t.TBoolean;
                attribution: t.TBoolean;
                training: t.TBoolean;
                seats: t.TInteger;
            }>;
            files: t.TArray<t.TObject<{
                name: t.TString;
                sha256: t.TString;
                size: t.TInteger;
            }>>;
            requires: t.TArray<t.TString>;
            price: t.TString;
            creators: t.TArray<t.TObject<{
                accountId: t.TString;
                shareBps: t.TInteger;
            }>>;
            active: t.TBoolean;
        }>;
        accepted: t.TArray<t.TString>;
        files: t.TArray<t.TObject<{
            sha256: t.TString;
            received: t.TString;
        }>>;
        ready: t.TBoolean;
        withdrawn: t.TBoolean;
    }>>;
    next: t.TUnion<[t.TString, t.TNull]>;
}>;
export type SubmissionCommand = Static<typeof submissionCommand>;
export type SubmissionView = Static<typeof submissionView>;
export type SubmissionPage = Static<typeof submissionPage>;
export type ShopInput = Static<typeof fileRequest>;
export type ShopQuote = Static<typeof quoteSchema>;
export type ShopRequest = {
    accountId: string;
    deadline: number;
};
export interface AssetShopPort {
    licenseChoices?(tx: import('pg').PoolClient, buyerId: string, selection: {
        before?: string;
        orderId?: string;
    }): Promise<{
        orders: {
            orderId: string;
            title: string;
            kind: string;
            version: string;
            seats: number;
            createdAt: string;
        }[];
        next: string | null;
    }>;
    settledLicense?(tx: import('pg').PoolClient, buyerId: string, orderId: string): Promise<ShopPage['orders'][number]['offer'] | null>;
    page(request: ShopRequest, seller: boolean, before?: string): Promise<ShopPage>;
    subscriptions(request: ShopRequest, before?: string): Promise<SubscriptionPage>;
    benefit(request: ShopRequest, input: BenefitRequest): Promise<Static<typeof chunkSchema>>;
    quote(request: ShopRequest, ids: string[], code?: string): Promise<ShopQuote>;
    submissions(request: ShopRequest, before?: string): Promise<SubmissionPage>;
    publish(request: ShopRequest, input: SubmissionCommand): Promise<SubmissionView>;
    commit(request: ShopRequest, key: string, input: ShopCommand): Promise<ShopReceipt>;
    file(request: ShopRequest, input: ShopInput): Promise<Static<typeof chunkSchema>>;
}
export {};
