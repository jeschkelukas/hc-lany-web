export interface Appearance { name: string; seasonId: string; competitionId: string; source: string }
export interface Identity { slug: string; name: string; aliases: string[]; appearances: Appearance[] }
export interface ReviewItem { names: string[]; seasons: string[][]; reason: string; decision: null }
export declare const fold: (s: string) => string;
export declare const slugify: (s: string) => string;
export declare const cleanName: (s: string) => string;
export declare const levenshtein: (a: string, b: string) => number;
export declare const buildIdentities: (appearances: Appearance[], decisions?: { merge?: string[][]; separate?: string[][] }) => {
  people: Identity[]; review: ReviewItem[]; autoMerged: { name: string; variants: string[]; seasons: string[] }[];
};
