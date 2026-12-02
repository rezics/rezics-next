export declare const PUBLICATION_ASSESSMENT_POLICY = "public-post-v1";
export declare const MAX_ASSESSMENT_TEXT_CHARS = 4000;
export declare const PUBLICATION_ASSESSMENT_CATEGORIES: readonly ['none', 'spam', 'harassment', 'threat', 'other'];
export declare const PUBLICATION_ASSESSMENT_DISPOSITIONS: readonly ['no_change', 'review', 'prioritize'];
type Category = (typeof PUBLICATION_ASSESSMENT_CATEGORIES)[number];
type Disposition = (typeof PUBLICATION_ASSESSMENT_DISPOSITIONS)[number];
export type PublicationAssessment = Readonly<{
    category: Category;
    confidence: number;
    disposition: Disposition;
    model: string;
    policy: typeof PUBLICATION_ASSESSMENT_POLICY;
    assessedAt: string;
}>;
export type PublicationAssessmentSignal = Readonly<{
    id: string;
    boardId: string;
    postId: string;
    threadId: string;
    revisionId: string;
}>;
type ClassifierInput = Readonly<{
    text: string;
    requestKey: string;
}>;
type ClassifierOutput = Readonly<{
    category: Category;
    confidence: number;
}>;
type ClassifierFetch = (request: Request) => Promise<Response>;
type ClassifierConfig = Readonly<{
    endpoint: string;
    token: string;
    model: string;
}>;
export declare function readPublicationClassifierConfig(env: Readonly<Record<string, string | undefined>>): ClassifierConfig | null;
export declare function createPublicationClassifier(config: ClassifierConfig, fetch: ClassifierFetch): ({ text, requestKey }: ClassifierInput) => Promise<ClassifierOutput | null>;
type AssessmentPorts = Readonly<{
    readText: (signal: PublicationAssessmentSignal) => Promise<string | null>;
    stillCurrent: (signal: PublicationAssessmentSignal) => Promise<boolean>;
    save: (signal: PublicationAssessmentSignal, assessment: PublicationAssessment) => Promise<void>;
    classify: (input: ClassifierInput) => Promise<ClassifierOutput | null>;
    model: string;
    clock: () => Date;
}>;
export declare function assessPublicationSignal(ports: AssessmentPorts, signal: PublicationAssessmentSignal): Promise<void>;
export {};
