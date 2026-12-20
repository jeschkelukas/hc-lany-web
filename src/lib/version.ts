// Short content versions for URLs that keep their name: link-preview images (/og/…) are cached by
// WhatsApp, Messenger and Facebook per URL, so the page links them with ?v=<hash of what they show>.
// A new photo, logo or score gives a new URL and so a fresh preview; unchanged cards keep theirs.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const fileHashes = new Map<string, string>();
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** Hash of a file's content (memoized for the build). */
export const fileHash = (path: string): string => {
  let hash = fileHashes.get(path);
  if (!hash) fileHashes.set(path, (hash = sha(readFileSync(path))));
  return hash;
};

/** A 10-character version of the given parts (strings, or file paths given as { file }). */
export const versionOf = (...parts: (string | { file: string } | null | undefined)[]): string =>
  sha(JSON.stringify(parts.map((p) => (p && typeof p === "object" ? fileHash(p.file) : p ?? null)))).slice(0, 10);
