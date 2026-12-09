export type MappingDeviation = 'none' | 'fixed' | 'deliberate';
export interface MappingCodeRef {
    file: string;
    symbol: string;
}
export interface MappingTestRef {
    file: string;
    name: string;
}
export interface Cat21MappingRow {
    id: string;
    network: string;
    deviation: MappingDeviation;
    code: MappingCodeRef[];
    tests: MappingTestRef[];
}
export declare const CAT21_MAPPING: readonly Cat21MappingRow[];
