import type { Static } from 'typebox';
import type { DiscoveryPage, DiscoveryUnionHit } from '../../discovery.ts';
/** The owner-tagged key and non-null native summary close together; no Account Subject shell. */
export declare function DiscoveryPageSchema(): import("typebox").TObject<{
    realmEntries: import("typebox").TOptional<import("typebox").TObject<{
        reader: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        rows: import("typebox").TArray<import("typebox").TObject<{
            id: import("typebox").TString;
            destination: import("typebox").TUnion<[import("typebox").TObject<{
                kind: import("typebox").TLiteral<"realm">;
                realmId: import("typebox").TString;
                address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TLiteral<"unavailable">;
            }>]>;
            entry: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
            admission: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
            follow: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"current">;
                following: import("typebox").TBoolean;
                action: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
            }>, import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"sign-in">, import("typebox").TLiteral<"unavailable">]>;
            }>]>;
        }>>;
    }>>;
    hits: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
        key: import("typebox").TObject<{
            owner: import("typebox").TLiteral<"semantic">;
            kind: import("typebox").TLiteral<"account"> | import("typebox").TString;
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        summary: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"subject">;
            value: import("typebox").TObject<{
                id: import("typebox").TString;
                type: import("typebox").TString;
                types: import("typebox").TArray<import("typebox").TString>;
                label: import("typebox").TUnion<[import("typebox").TObject<{
                    value: import("typebox").TString;
                    language: import("typebox").TString;
                }>, import("typebox").TNull]>;
                creativeWork: import("typebox").TBoolean;
                cover: import("typebox").TUnion<[import("typebox").TObject<{
                    media: import("typebox").TString;
                    width: import("typebox").TInteger;
                    height: import("typebox").TInteger;
                    placeholder: import("typebox").TObject<{
                        thumbhash: import("typebox").TString;
                        color: import("typebox").TString;
                    }>;
                    variants: import("typebox").TArray<import("typebox").TObject<{
                        format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
                        width: import("typebox").TInteger;
                    }>>;
                    focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
                        x: import("typebox").TNumber;
                        y: import("typebox").TNumber;
                    }>, import("typebox").TNull]>;
                    credit: import("typebox").TObject<{
                        rightsHolder: import("typebox").TString;
                        via: import("typebox").TObject<{
                            name: import("typebox").TString;
                            url: import("typebox").TString;
                        }>;
                        license: import("typebox").TString;
                        obligations: import("typebox").TArray<import("typebox").TString>;
                    }>;
                }>, import("typebox").TNull]>;
            }>;
        }>;
        matchEvidence: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"absent">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unsupported">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            source: import("typebox").TObject<{
                id: import("typebox").TString;
                revision: import("typebox").TInteger;
            }>;
            query: import("typebox").TString;
            reasons: import("typebox").TArray<import("typebox").TObject<{
                field: import("typebox").TUnion<[import("typebox").TLiteral<"title">, import("typebox").TLiteral<"alias">, import("typebox").TLiteral<"description">]>;
                language: import("typebox").TString;
                text: import("typebox").TString;
                spans: import("typebox").TArray<import("typebox").TObject<{
                    start: import("typebox").TInteger;
                    end: import("typebox").TInteger;
                }>>;
            }>>;
        }>]>;
        labels: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
        aliases: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TArray<import("typebox").TString>>>;
        descriptions: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
        facts: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"item">;
            id: import("typebox").TString;
            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"time">;
            year: import("typebox").TInteger;
            month: import("typebox").TOptional<import("typebox").TInteger>;
            day: import("typebox").TOptional<import("typebox").TInteger>;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"quantity">;
            amount: import("typebox").TString;
            unit: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"code">;
            value: import("typebox").TString;
        }>]>>>>;
        figure: import("typebox").TOptional<import("typebox").TObject<{
            questionId: import("typebox").TString;
            populationId: import("typebox").TString;
            scale: import("typebox").TObject<{
                min: import("typebox").TInteger;
                max: import("typebox").TInteger;
                displayStep: import("typebox").TInteger;
            }>;
            count: import("typebox").TInteger;
            state: import("typebox").TUnion<[import("typebox").TLiteral<"ready">, import("typebox").TLiteral<"insufficient_data">, import("typebox").TLiteral<"updating">]>;
            mean: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
            score: import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TNull]>;
        }>>;
        listPresentation: import("typebox").TOptional<import("typebox").TObject<{
            imageAspect: import("typebox").TUnion<[import("typebox").TLiteral<"portrait">, import("typebox").TLiteral<"landscape">, import("typebox").TLiteral<"square">]>;
            keyFacts: import("typebox").TArray<import("typebox").TString>;
        }>>;
        contexts: import("typebox").TOptional<import("typebox").TObject<{
            credits: import("typebox").TObject<{
                items: import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    aliases: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TArray<import("typebox").TString>>>;
                }>>;
                next: import("typebox").TBoolean;
            }>;
            appearances: import("typebox").TObject<{
                items: import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    aliases: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TArray<import("typebox").TString>>>;
                }>>;
                next: import("typebox").TBoolean;
            }>;
        }>>;
        workContext: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
            reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            subjectId: import("typebox").TString;
            type: import("typebox").TObject<{
                id: import("typebox").TString;
                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
            }>;
            kind: import("typebox").TUnion<[import("typebox").TLiteral<"work">, import("typebox").TLiteral<"release">, import("typebox").TLiteral<"recording">]>;
            creators: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"empty">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unsupported">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unavailable">;
                reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"current">;
                items: import("typebox").TArray<import("typebox").TObject<{
                    statementId: import("typebox").TString;
                    sourceId: import("typebox").TString;
                    direction: import("typebox").TLiteral<"outgoing">;
                    property: import("typebox").TObject<{
                        id: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>;
                    revision: import("typebox").TInteger;
                    release: import("typebox").TString;
                    rank: import("typebox").TUnion<[import("typebox").TLiteral<"normal">, import("typebox").TLiteral<"preferred">]>;
                    value: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"somevalue">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"novalue">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unsupported">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"item">;
                        id: import("typebox").TString;
                        originalId: import("typebox").TString;
                        type: import("typebox").TObject<{
                            id: import("typebox").TString;
                            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                        }>;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"text">;
                        text: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"quantity">;
                        amount: import("typebox").TString;
                        unit: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"time">;
                        calendar: import("typebox").TLiteral<"gregorian">;
                        year: import("typebox").TInteger;
                        month: import("typebox").TOptional<import("typebox").TInteger>;
                        day: import("typebox").TOptional<import("typebox").TInteger>;
                    }>]>;
                    qualifiers: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"empty">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"withheld">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unsupported">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"current">;
                        items: import("typebox").TArray<import("typebox").TObject<{
                            property: import("typebox").TObject<{
                                id: import("typebox").TString;
                                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                            }>;
                            value: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"somevalue">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"novalue">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"unsupported">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"item">;
                                id: import("typebox").TString;
                                originalId: import("typebox").TString;
                                type: import("typebox").TObject<{
                                    id: import("typebox").TString;
                                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                                }>;
                                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"text">;
                                text: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"quantity">;
                                amount: import("typebox").TString;
                                unit: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"time">;
                                calendar: import("typebox").TLiteral<"gregorian">;
                                year: import("typebox").TInteger;
                                month: import("typebox").TOptional<import("typebox").TInteger>;
                                day: import("typebox").TOptional<import("typebox").TInteger>;
                            }>]>;
                        }>>;
                    }>]>;
                }>>;
                overflow: import("typebox").TBoolean;
            }>]>;
            relations: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"empty">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unsupported">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unavailable">;
                reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"current">;
                items: import("typebox").TArray<import("typebox").TObject<{
                    statementId: import("typebox").TString;
                    sourceId: import("typebox").TString;
                    direction: import("typebox").TLiteral<"outgoing">;
                    property: import("typebox").TObject<{
                        id: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>;
                    revision: import("typebox").TInteger;
                    release: import("typebox").TString;
                    rank: import("typebox").TUnion<[import("typebox").TLiteral<"normal">, import("typebox").TLiteral<"preferred">]>;
                    value: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"somevalue">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"novalue">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unsupported">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"item">;
                        id: import("typebox").TString;
                        originalId: import("typebox").TString;
                        type: import("typebox").TObject<{
                            id: import("typebox").TString;
                            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                        }>;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"text">;
                        text: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"quantity">;
                        amount: import("typebox").TString;
                        unit: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"time">;
                        calendar: import("typebox").TLiteral<"gregorian">;
                        year: import("typebox").TInteger;
                        month: import("typebox").TOptional<import("typebox").TInteger>;
                        day: import("typebox").TOptional<import("typebox").TInteger>;
                    }>]>;
                    qualifiers: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"empty">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"withheld">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unsupported">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"current">;
                        items: import("typebox").TArray<import("typebox").TObject<{
                            property: import("typebox").TObject<{
                                id: import("typebox").TString;
                                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                            }>;
                            value: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"somevalue">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"novalue">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"unsupported">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"item">;
                                id: import("typebox").TString;
                                originalId: import("typebox").TString;
                                type: import("typebox").TObject<{
                                    id: import("typebox").TString;
                                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                                }>;
                                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"text">;
                                text: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"quantity">;
                                amount: import("typebox").TString;
                                unit: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"time">;
                                calendar: import("typebox").TLiteral<"gregorian">;
                                year: import("typebox").TInteger;
                                month: import("typebox").TOptional<import("typebox").TInteger>;
                                day: import("typebox").TOptional<import("typebox").TInteger>;
                            }>]>;
                        }>>;
                    }>]>;
                }>>;
                overflow: import("typebox").TBoolean;
            }>]>;
            dates: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"empty">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unsupported">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unavailable">;
                reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"current">;
                items: import("typebox").TArray<import("typebox").TObject<{
                    statementId: import("typebox").TString;
                    sourceId: import("typebox").TString;
                    direction: import("typebox").TLiteral<"outgoing">;
                    property: import("typebox").TObject<{
                        id: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>;
                    revision: import("typebox").TInteger;
                    release: import("typebox").TString;
                    rank: import("typebox").TUnion<[import("typebox").TLiteral<"normal">, import("typebox").TLiteral<"preferred">]>;
                    value: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"somevalue">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"novalue">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unsupported">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"item">;
                        id: import("typebox").TString;
                        originalId: import("typebox").TString;
                        type: import("typebox").TObject<{
                            id: import("typebox").TString;
                            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                        }>;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"text">;
                        text: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"quantity">;
                        amount: import("typebox").TString;
                        unit: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"value">;
                        kind: import("typebox").TLiteral<"time">;
                        calendar: import("typebox").TLiteral<"gregorian">;
                        year: import("typebox").TInteger;
                        month: import("typebox").TOptional<import("typebox").TInteger>;
                        day: import("typebox").TOptional<import("typebox").TInteger>;
                    }>]>;
                    qualifiers: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"empty">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"withheld">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unsupported">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"native">, import("typebox").TLiteral<"limit">, import("typebox").TLiteral<"response_limit">]>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"current">;
                        items: import("typebox").TArray<import("typebox").TObject<{
                            property: import("typebox").TObject<{
                                id: import("typebox").TString;
                                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                            }>;
                            value: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"somevalue">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"novalue">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"unsupported">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"item">;
                                id: import("typebox").TString;
                                originalId: import("typebox").TString;
                                type: import("typebox").TObject<{
                                    id: import("typebox").TString;
                                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                                }>;
                                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"text">;
                                text: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"quantity">;
                                amount: import("typebox").TString;
                                unit: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"value">;
                                kind: import("typebox").TLiteral<"time">;
                                calendar: import("typebox").TLiteral<"gregorian">;
                                year: import("typebox").TInteger;
                                month: import("typebox").TOptional<import("typebox").TInteger>;
                                day: import("typebox").TOptional<import("typebox").TInteger>;
                            }>]>;
                        }>>;
                    }>]>;
                }>>;
                overflow: import("typebox").TBoolean;
            }>]>;
        }>]>>;
        creditMatch: import("typebox").TOptional<import("typebox").TObject<{
            statementId: import("typebox").TString;
            property: import("typebox").TString;
            targetId: import("typebox").TString;
            name: import("typebox").TObject<{
                language: import("typebox").TString;
                value: import("typebox").TString;
            }>;
            qualifiers: import("typebox").TArray<import("typebox").TObject<{
                property: import("typebox").TString;
                value: import("typebox").TString;
            }>>;
        }>>;
    }>, import("typebox").TObject<{
        key: import("typebox").TObject<{
            owner: import("typebox").TLiteral<"accounts">;
            kind: import("typebox").TLiteral<"account"> | import("typebox").TString;
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        summary: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"account">;
            value: import("typebox").TObject<{
                context: import("typebox").TOptional<import("typebox").TObject<{
                    biography: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        text: import("typebox").TString;
                        truncated: import("typebox").TBoolean;
                    }>, ...import("typebox").TObject<{
                        state: import("typebox").TLiteral<"absent" | "unavailable" | "withheld">;
                    }>[]]>;
                    followTarget: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        id: import("typebox").TString;
                        label: import("typebox").TString;
                        type: import("typebox").TString;
                        source: import("typebox").TString;
                    }>]>;
                }>>;
                id: import("typebox").TString;
                accountKind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
                handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                automated: import("typebox").TBoolean;
                operatorId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                avatar: import("typebox").TUnion<[import("typebox").TObject<{
                    media: import("typebox").TString;
                    width: import("typebox").TInteger;
                    height: import("typebox").TInteger;
                    placeholder: import("typebox").TObject<{
                        thumbhash: import("typebox").TString;
                        color: import("typebox").TString;
                    }>;
                    variants: import("typebox").TArray<import("typebox").TObject<{
                        format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
                        width: import("typebox").TInteger;
                    }>>;
                    focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
                        x: import("typebox").TNumber;
                        y: import("typebox").TNumber;
                    }>, import("typebox").TNull]>;
                    credit: import("typebox").TNull;
                }>, import("typebox").TNull]>;
                verifiedAgent: import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    label: import("typebox").TString;
                    type: import("typebox").TString;
                }>, import("typebox").TNull]>;
            }>;
        }>;
        matchEvidence: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"absent">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unsupported">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            source: import("typebox").TObject<{
                id: import("typebox").TString;
                revision: import("typebox").TInteger;
            }>;
            query: import("typebox").TString;
            reasons: import("typebox").TArray<import("typebox").TObject<{
                field: import("typebox").TUnion<[import("typebox").TLiteral<"title">, import("typebox").TLiteral<"alias">, import("typebox").TLiteral<"description">]>;
                language: import("typebox").TString;
                text: import("typebox").TString;
                spans: import("typebox").TArray<import("typebox").TObject<{
                    start: import("typebox").TInteger;
                    end: import("typebox").TInteger;
                }>>;
            }>>;
        }>]>;
    }>, import("typebox").TObject<{
        key: import("typebox").TObject<{
            owner: import("typebox").TLiteral<"library">;
            kind: import("typebox").TLiteral<"collection">;
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        summary: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"collection">;
            value: import("typebox").TObject<{
                id: import("typebox").TString;
                title: import("typebox").TString;
                description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                card: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"collection">;
                    id: import("typebox").TString;
                    destination: import("typebox").TString;
                    title: import("typebox").TString;
                    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    visibility: import("typebox").TLiteral<"public">;
                    revision: import("typebox").TInteger;
                    sourceGeneration: import("typebox").TString;
                    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"owner">]>;
                    cover: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                        media: import("typebox").TString;
                        width: import("typebox").TInteger;
                        height: import("typebox").TInteger;
                        placeholder: import("typebox").TObject<{
                            thumbhash: import("typebox").TString;
                            color: import("typebox").TString;
                        }>;
                        variants: import("typebox").TArray<import("typebox").TObject<{
                            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
                            width: import("typebox").TInteger;
                        }>>;
                        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
                            x: import("typebox").TNumber;
                            y: import("typebox").TNumber;
                        }>, import("typebox").TNull]>;
                        credit: import("typebox").TObject<{
                            rightsHolder: import("typebox").TString;
                            via: import("typebox").TObject<{
                                name: import("typebox").TString;
                                url: import("typebox").TString;
                            }>;
                            license: import("typebox").TString;
                            obligations: import("typebox").TArray<import("typebox").TString>;
                        }>;
                    }>, import("typebox").TNull]>, import("typebox").TNull]>;
                    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
                    curator: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        id: import("typebox").TString;
                        label: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"deidentified">, import("typebox").TLiteral<"withheld">, import("typebox").TLiteral<"native_projection">]>;
                    }>]>;
                    preview: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        members: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                            id: import("typebox").TString;
                            resource: import("typebox").TObject<{
                                family: import("typebox").TEnum<["subject", "post", "thread", "realm", "zone", "collection", "conversation"]>;
                                id: import("typebox").TString;
                                threadId: import("typebox").TOptional<import("typebox").TString>;
                                title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            }>;
                        }>, import("typebox").TObject<{
                            id: import("typebox").TString;
                            subject: import("typebox").TObject<{
                                id: import("typebox").TString;
                                type: import("typebox").TString;
                                types: import("typebox").TArray<import("typebox").TString>;
                                label: import("typebox").TUnion<[import("typebox").TObject<{
                                    value: import("typebox").TString;
                                    language: import("typebox").TString;
                                }>, import("typebox").TNull]>;
                            }>;
                        }>]>>;
                        partial: import("typebox").TBoolean;
                        truncated: import("typebox").TBoolean;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"empty">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"withheld">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                    }>]>;
                    membershipKind: import("typebox").TLiteral<"curated">;
                    memberCount: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
                    orderEpoch: import("typebox").TInteger;
                    createdAt: import("typebox").TString;
                    updatedAt: import("typebox").TString;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"collection">;
                    id: import("typebox").TString;
                    destination: import("typebox").TString;
                    title: import("typebox").TString;
                    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    visibility: import("typebox").TLiteral<"public">;
                    revision: import("typebox").TInteger;
                    sourceGeneration: import("typebox").TString;
                    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"owner">]>;
                    cover: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                        media: import("typebox").TString;
                        width: import("typebox").TInteger;
                        height: import("typebox").TInteger;
                        placeholder: import("typebox").TObject<{
                            thumbhash: import("typebox").TString;
                            color: import("typebox").TString;
                        }>;
                        variants: import("typebox").TArray<import("typebox").TObject<{
                            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
                            width: import("typebox").TInteger;
                        }>>;
                        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
                            x: import("typebox").TNumber;
                            y: import("typebox").TNumber;
                        }>, import("typebox").TNull]>;
                        credit: import("typebox").TObject<{
                            rightsHolder: import("typebox").TString;
                            via: import("typebox").TObject<{
                                name: import("typebox").TString;
                                url: import("typebox").TString;
                            }>;
                            license: import("typebox").TString;
                            obligations: import("typebox").TArray<import("typebox").TString>;
                        }>;
                    }>, import("typebox").TNull]>, import("typebox").TNull]>;
                    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
                    curator: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        id: import("typebox").TString;
                        label: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"deidentified">, import("typebox").TLiteral<"withheld">, import("typebox").TLiteral<"native_projection">]>;
                    }>]>;
                    preview: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        members: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                            id: import("typebox").TString;
                            resource: import("typebox").TObject<{
                                family: import("typebox").TEnum<["subject", "post", "thread", "realm", "zone", "collection", "conversation"]>;
                                id: import("typebox").TString;
                                threadId: import("typebox").TOptional<import("typebox").TString>;
                                title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            }>;
                        }>, import("typebox").TObject<{
                            id: import("typebox").TString;
                            subject: import("typebox").TObject<{
                                id: import("typebox").TString;
                                type: import("typebox").TString;
                                types: import("typebox").TArray<import("typebox").TString>;
                                label: import("typebox").TUnion<[import("typebox").TObject<{
                                    value: import("typebox").TString;
                                    language: import("typebox").TString;
                                }>, import("typebox").TNull]>;
                            }>;
                        }>]>>;
                        partial: import("typebox").TBoolean;
                        truncated: import("typebox").TBoolean;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"empty">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"withheld">;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TLiteral<"unavailable">;
                    }>]>;
                    membershipKind: import("typebox").TLiteral<"dynamic">;
                    outputGeneration: import("typebox").TString;
                }>]>;
            }>;
        }>;
        matchEvidence: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"absent">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unsupported">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            source: import("typebox").TObject<{
                id: import("typebox").TString;
                revision: import("typebox").TInteger;
            }>;
            query: import("typebox").TString;
            reasons: import("typebox").TArray<import("typebox").TObject<{
                field: import("typebox").TUnion<[import("typebox").TLiteral<"title">, import("typebox").TLiteral<"alias">, import("typebox").TLiteral<"description">]>;
                language: import("typebox").TString;
                text: import("typebox").TString;
                spans: import("typebox").TArray<import("typebox").TObject<{
                    start: import("typebox").TInteger;
                    end: import("typebox").TInteger;
                }>>;
            }>>;
        }>]>;
    }>, import("typebox").TObject<{
        key: import("typebox").TObject<{
            owner: import("typebox").TLiteral<"content">;
            kind: import("typebox").TLiteral<"review">;
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        summary: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"review">;
            value: import("typebox").TObject<{
                id: import("typebox").TString;
                kind: import("typebox").TLiteral<"review">;
                title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                author: import("typebox").TOptional<import("typebox").TObject<{
                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>>;
                excerpt: import("typebox").TOptional<import("typebox").TString>;
                subject: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TNull]>>;
                source: import("typebox").TOptional<import("typebox").TObject<{
                    openingRevisionId: import("typebox").TString;
                    sourceVersion: import("typebox").TString;
                }>>;
                searchContext: import("typebox").TOptional<import("typebox").TUnsafe<import("../../review-context.ts").SearchReviewContext>>;
            }>;
        }>;
        matchEvidence: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"absent">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unsupported">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            source: import("typebox").TObject<{
                id: import("typebox").TString;
                revision: import("typebox").TInteger;
            }>;
            query: import("typebox").TString;
            reasons: import("typebox").TArray<import("typebox").TObject<{
                field: import("typebox").TUnion<[import("typebox").TLiteral<"title">, import("typebox").TLiteral<"alias">, import("typebox").TLiteral<"description">]>;
                language: import("typebox").TString;
                text: import("typebox").TString;
                spans: import("typebox").TArray<import("typebox").TObject<{
                    start: import("typebox").TInteger;
                    end: import("typebox").TInteger;
                }>>;
            }>>;
        }>]>;
    }>, import("typebox").TObject<{
        key: import("typebox").TObject<{
            owner: import("typebox").TLiteral<"community">;
            kind: import("typebox").TLiteral<"realm">;
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        summary: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"realm">;
            value: import("typebox").TObject<{
                presentation: import("typebox").TOptional<import("typebox").TObject<{
                    identity: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"realm">;
                        id: import("typebox").TString;
                        name: import("typebox").TString;
                    }>;
                    avatar: import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"available">;
                        mediaId: import("typebox").TString;
                        realmId: import("typebox").TString;
                        format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
                        width: import("typebox").TInteger;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"withheld">, import("typebox").TLiteral<"unavailable">]>;
                    }>]>;
                }>>;
                id: import("typebox").TString;
                title: import("typebox").TString;
                address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                summary: import("typebox").TOptional<import("typebox").TString>;
            }>;
        }>;
        matchEvidence: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"absent">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unsupported">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            source: import("typebox").TObject<{
                id: import("typebox").TString;
                revision: import("typebox").TInteger;
            }>;
            query: import("typebox").TString;
            reasons: import("typebox").TArray<import("typebox").TObject<{
                field: import("typebox").TUnion<[import("typebox").TLiteral<"title">, import("typebox").TLiteral<"alias">, import("typebox").TLiteral<"description">]>;
                language: import("typebox").TString;
                text: import("typebox").TString;
                spans: import("typebox").TArray<import("typebox").TObject<{
                    start: import("typebox").TInteger;
                    end: import("typebox").TInteger;
                }>>;
            }>>;
        }>]>;
    }>, import("typebox").TObject<{
        key: import("typebox").TObject<{
            owner: import("typebox").TLiteral<"templates">;
            kind: import("typebox").TLiteral<"template">;
            route: import("typebox").TInteger;
            id: import("typebox").TString;
        }>;
        summary: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"template">;
            value: import("typebox").TObject<{
                id: import("typebox").TString;
                title: import("typebox").TString;
                description: import("typebox").TString;
                language: import("typebox").TString;
                tags: import("typebox").TArray<import("typebox").TString>;
                templateKind: import("typebox").TUnion<[import("typebox").TLiteral<"board">, import("typebox").TLiteral<"document">]>;
            }>;
        }>;
        matchEvidence: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"absent">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unsupported">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"unavailable">;
        }>, import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            source: import("typebox").TObject<{
                id: import("typebox").TString;
                revision: import("typebox").TInteger;
            }>;
            query: import("typebox").TString;
            reasons: import("typebox").TArray<import("typebox").TObject<{
                field: import("typebox").TUnion<[import("typebox").TLiteral<"title">, import("typebox").TLiteral<"alias">, import("typebox").TLiteral<"description">]>;
                language: import("typebox").TString;
                text: import("typebox").TString;
                spans: import("typebox").TArray<import("typebox").TObject<{
                    start: import("typebox").TInteger;
                    end: import("typebox").TInteger;
                }>>;
            }>>;
        }>]>;
    }>]>>;
    kinds: import("typebox").TObject<{
        values: import("typebox").TArray<import("typebox").TObject<{
            id: import("typebox").TString;
            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
            icon: import("typebox").TString;
            count: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                kind: import("typebox").TString;
                value: import("typebox").TInteger;
                exact: import("typebox").TLiteral<true>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TString;
                value: import("typebox").TInteger;
                exact: import("typebox").TLiteral<false>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TString;
                unavailable: import("typebox").TLiteral<true>;
            }>]>>;
        }>>;
        omitted: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
            id: import("typebox").TString;
            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
            state: import("typebox").TUnion<[import("typebox").TLiteral<"preparing">, import("typebox").TLiteral<"unavailable">]>;
        }>>>;
        next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>;
    applicability: import("typebox").TOptional<import("typebox").TObject<{
        type: import("typebox").TUnion<[import("typebox").TLiteral<"all">, import("typebox").TLiteral<"partial">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"unknown">]>;
        statement: import("typebox").TUnion<[import("typebox").TLiteral<"all">, import("typebox").TLiteral<"partial">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"unknown">]>;
    }>>;
    next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    as_of: import("typebox").TString;
    freshness: import("typebox").TOptional<import("typebox").TObject<{
        state: import("typebox").TUnion<[import("typebox").TLiteral<"current">, import("typebox").TLiteral<"catching-up">, import("typebox").TLiteral<"unavailable">]>;
    }>>;
    viewerFacts: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
        state: import("typebox").TLiteral<"current">;
        question: import("typebox").TUnion<[import("typebox").TObject<{
            id: import("typebox").TString;
            revision: import("typebox").TInteger;
            grain: import("typebox").TString;
            scale: import("typebox").TObject<{
                min: import("typebox").TInteger;
                max: import("typebox").TInteger;
                displayStep: import("typebox").TInteger;
            }>;
            meaning: import("typebox").TString;
        }>, import("typebox").TNull]>;
        rows: import("typebox").TArray<import("typebox").TObject<{
            rowKey: import("typebox").TString;
            subjectId: import("typebox").TString;
            entry: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"present">;
                incarnationId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                entryState: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                audience: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                revision: import("typebox").TInteger;
                bookCompleted: import("typebox").TOptional<import("typebox").TLiteral<true>>;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"absent">;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unavailable">;
                reason: import("typebox").TLiteral<"scope">;
            }>]>;
            vote: import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TLiteral<"present">;
                questionId: import("typebox").TString;
                questionRevision: import("typebox").TInteger;
                units: import("typebox").TInteger;
                audience: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                revision: import("typebox").TInteger;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"absent">;
                questionId: import("typebox").TString;
                questionRevision: import("typebox").TInteger;
            }>, import("typebox").TObject<{
                state: import("typebox").TLiteral<"unavailable">;
                reason: import("typebox").TUnion<[import("typebox").TLiteral<"scope">, import("typebox").TLiteral<"question">]>;
            }>]>;
            resolvedSubjectId: import("typebox").TOptional<import("typebox").TString>;
        }>>;
    }>, import("typebox").TObject<{
        state: import("typebox").TLiteral<"unavailable">;
        reason: import("typebox").TUnion<[import("typebox").TLiteral<"identity">, import("typebox").TLiteral<"currentness">, import("typebox").TLiteral<"response_limit">]>;
        retryable: import("typebox").TBoolean;
    }>]>>;
    collectionFollows: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        state: import("typebox").TLiteral<"signed-out">;
    }>, import("typebox").TObject<{
        state: import("typebox").TLiteral<"unavailable">;
        reason: import("typebox").TUnion<[import("typebox").TLiteral<"identity">, import("typebox").TLiteral<"changed">, import("typebox").TLiteral<"native">]>;
    }>, import("typebox").TObject<{
        state: import("typebox").TLiteral<"current">;
        accountId: import("typebox").TString;
        partition: import("typebox").TInteger;
        rows: import("typebox").TArray<import("typebox").TObject<{
            targetId: import("typebox").TString;
            targetType: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"collection">, import("typebox").TLiteral<"realm">]>;
            source: import("typebox").TString;
            following: import("typebox").TBoolean;
            actions: import("typebox").TObject<{
                follow: import("typebox").TBoolean;
                unfollow: import("typebox").TBoolean;
            }>;
        }>>;
    }>]>>;
    accountFollows: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        state: import("typebox").TLiteral<"signed-out">;
    }>, import("typebox").TObject<{
        state: import("typebox").TLiteral<"unavailable">;
        reason: import("typebox").TUnion<[import("typebox").TLiteral<"identity">, import("typebox").TLiteral<"changed">, import("typebox").TLiteral<"native">]>;
    }>, import("typebox").TObject<{
        state: import("typebox").TLiteral<"current">;
        accountId: import("typebox").TString;
        partition: import("typebox").TInteger;
        rows: import("typebox").TArray<import("typebox").TObject<{
            targetId: import("typebox").TString;
            targetType: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"collection">, import("typebox").TLiteral<"realm">]>;
            source: import("typebox").TString;
            following: import("typebox").TBoolean;
            actions: import("typebox").TObject<{
                follow: import("typebox").TBoolean;
                unfollow: import("typebox").TBoolean;
            }>;
        }>>;
    }>]>>;
    emptyRecovery: import("typebox").TOptional<import("typebox").TObject<{
        status: import("typebox").TUnion<[import("typebox").TLiteral<"ready">, import("typebox").TLiteral<"preparing">, import("typebox").TLiteral<"unavailable">]>;
        alternatives: import("typebox").TArray<import("typebox").TObject<{
            query: import("typebox").TString;
            label: import("typebox").TString;
        }>>;
        actions: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"edit-query">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"remove-type">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"remove-kind">;
            value: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"remove-facet">;
            property: import("typebox").TString;
            value: import("typebox").TString;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"remove-range">;
            property: import("typebox").TString;
        }>]>>;
    }>>;
    bookDisclosureChecked: import("typebox").TOptional<import("typebox").TLiteral<true>>;
}>;
/** A standalone filter directory exposes configured labels independently of population reads. */
export declare function DiscoveryKindDirectorySchema(): import("typebox").TObject<{
    kinds: import("typebox").TObject<{
        omitted: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
            id: import("typebox").TString;
            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
            state: import("typebox").TUnion<[import("typebox").TLiteral<"preparing">, import("typebox").TLiteral<"unavailable">]>;
        }>>>;
        next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        values: import("typebox").TArray<import("typebox").TObject<{
            id: import("typebox").TString;
            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
            icon: import("typebox").TString;
        }>>;
    }>;
    as_of: import("typebox").TString;
}>;
export type DiscoveryKindDirectoryHttpPage = Static<ReturnType<typeof DiscoveryKindDirectorySchema>>;
export type DiscoveryHttpPage = Static<ReturnType<typeof DiscoveryPageSchema>>;
/** Each family closes its schema and native identity before page/cursor admission. */
export declare function admitDiscoveryHit(value: unknown): asserts value is DiscoveryUnionHit;
/** Run before cursor signing as well as at the wire boundary. Empty pages still carry metadata. */
export declare function admitDiscoveryPage(value: unknown): asserts value is DiscoveryPage;
/** Admit and detach the exact data that can cross the Discovery wire. */
export declare function discoveryHttpPage(page: DiscoveryPage): DiscoveryHttpPage;
