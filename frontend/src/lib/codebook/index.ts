// The frozen codebooks the slot form and the save routes read.
//
// The JSON files here are byte-identical copies of codebook/<group>.v<n>.json at
// the repository root (tests/test_codebook_copies.py): Vercel uploads only
// frontend/, so the app cannot read the originals. The database seeds the same
// files into codebook_versions (shrunk to sequential per-round versions in
// 20261215100000_shrink_codebook_versions.sql).
//
// A group is answered with cells exactly when it has a codebook here; there is
// no second list of slot groups. Imports stay relative (no "@/") so that
// `node --test` can load this module and compose.ts without the Next.js resolver.

import Attr1 from "./Attr.v1.json" with { type: "json" };
import C1 from "./C.v1.json" with { type: "json" };
import C2 from "./C.v2.json" with { type: "json" };
import E1 from "./E.v1.json" with { type: "json" };
import E2 from "./E.v2.json" with { type: "json" };
import E3 from "./E.v3.json" with { type: "json" };
import O1 from "./O.v1.json" with { type: "json" };
import O2 from "./O.v2.json" with { type: "json" };
import O3 from "./O.v3.json" with { type: "json" };
import Prev1 from "./Prev.v1.json" with { type: "json" };
import Prev2 from "./Prev.v2.json" with { type: "json" };
import Prev3 from "./Prev.v3.json" with { type: "json" };
import R1 from "./R.v1.json" with { type: "json" };
import R2 from "./R.v2.json" with { type: "json" };
import S1 from "./S.v1.json" with { type: "json" };
import S2 from "./S.v2.json" with { type: "json" };
import S3 from "./S.v3.json" with { type: "json" };

export type CodebookOption = {
  id: string;
  label: string;
  parent?: string;
  free_text?: boolean;
  from_entities?: boolean;
  [key: string]: unknown;
};

export type CodebookCell = {
  id: string;
  label: string;
  required: boolean;
  options?: CodebookOption[];
  from_entities?: boolean;
  parent_cell?: string;
  per_party?: boolean;
  per_party_when?: string;
  multiple?: boolean;
  must_differ_from?: string;
  note?: string;
  per_party_options?: string[];
  [key: string]: unknown;
};

export type Codebook = {
  group: string;
  version: number;
  frozen_on: string;
  template?: string;
  templates?: { case: string; text: string; [key: string]: unknown }[];
  cells: CodebookCell[];
  [key: string]: unknown;
};

const CODEBOOKS: Readonly<Record<string, Codebook>> = Object.fromEntries(
  ([Attr1, C1, C2, E1, E2, E3, O1, O2, O3, Prev1, Prev2, Prev3, R1, R2, S1, S2, S3] as Codebook[]).map(
    (book) => [`${book.group}.v${book.version}`, book],
  ),
);

/** The codebook with this id ("C.v1"), or undefined when there is none. */
export function getCodebook(version: string): Codebook | undefined {
  return Object.hasOwn(CODEBOOKS, version) ? CODEBOOKS[version] : undefined;
}

/** The newest codebook id of a group ("S" gives "S.v3"), or undefined for a text group. */
export function currentVersion(qgroup: string): string | undefined {
  const versions = Object.values(CODEBOOKS).filter((book) => book.group === qgroup);
  if (!versions.length) return undefined;
  const newest = versions.reduce((best, book) => (book.version > best.version ? book : best));
  return `${newest.group}.v${newest.version}`;
}

/** Whether the group is answered with cells (it has a codebook). N is not; Attr is since codebook v2. */
export function isSlotGroup(qgroup: string): boolean {
  return currentVersion(qgroup) !== undefined;
}
