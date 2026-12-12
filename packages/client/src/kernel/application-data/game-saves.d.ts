import { Type, type Static } from 'typebox';
export declare const gameSaveLimits: Readonly<{
    slots: 16;
    name: 48;
    bytes: number;
}>;
export declare const gameSaveKeySchema: Type.TString;
export declare const gameSaveValueSchema: Type.TObject<{
    slots: Type.TArray<Type.TObject<{
        name: Type.TString;
        data: Type.TString;
    }>>;
}>;
export type GameSaveValue = Static<typeof gameSaveValueSchema>;
export type GameSaveReceipt = {
    generation: number;
    revision: number;
};
export type GameSaveRecord = GameSaveReceipt & {
    value: GameSaveValue | null;
    writable: boolean;
};
export declare function isGameSaveKey(input: unknown): input is string;
export declare function isGameSaveValue(input: unknown): input is GameSaveValue;
