// Boost X Daily entrypoint (program/v1, Node 22, stdlib only).
//
// Reads POSTS.json from the bot directory, validates that it names 1-4
// public X post URLs from a single account, and -- only when valid --
// copies the file byte-identically into the output directory.
// Any invalid input exits 1 and writes nothing.
//
// The posts themselves must be real posts by the entrant's own X account
// (quote/reply to distinct @makefunai pool posts, carrying make.fun or
// @makefunai plus a play code, with a like on each answered post). This
// program only checks the shape of the list; make.fun verifies the posts
// server-side. A placeholder list is rejected here on purpose so an
// unfinished entry can never run green by accident.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const botDir = process.env.MAKEFUN_BOT_DIR || "/bot";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

function fail(reason: string): never {
  console.error(`POSTS.json invalid: ${reason}`);
  process.exit(1);
}

// X route names that are never a real account handle in a status URL.
const RESERVED_HANDLES = new Set([
  "home", "explore", "notifications", "messages", "search", "settings",
  "compose", "login", "signup", "intent", "share", "hashtag", "i",
  "account", "about", "tos", "privacy", "download", "jobs", "help",
  "fleets", "topics", "lists", "bookmarks", "communities", "following",
  "followers", "verified", "premium", "business", "creators", "spaces",
]);

const PLACEHOLDER_WORDS = ["placeholder", "example", "yourhandle", "username", "handle", "xxx", "todo", "replace"];

function parsePostUrl(raw: unknown): { handle: string; id: string } {
  if (typeof raw !== "string" || raw.length === 0) fail("each post must be a non-empty string");
  if (/\s/.test(raw)) fail(`whitespace is not allowed: ${JSON.stringify(raw)}`);
  if (raw.includes("?")) fail(`query string is not allowed: ${raw}`);
  if (raw.includes("#")) fail(`fragment is not allowed: ${raw}`);
  if (raw.includes("@")) fail(`credentials / mention form is not allowed: ${raw}`);
  const lower = raw.toLowerCase();
  for (const word of PLACEHOLDER_WORDS) {
    if (lower.includes(word)) fail(`placeholder value is not a real post: ${raw}`);
  }
  // Strict shape: https://x.com/<handle>/status/<numeric id>
  // (twitter.com accepted as the same site's legacy host). No port, no
  // credentials, no trailing path -- the regex leaves no room for them.
  const m = /^https:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/([0-9]+)$/.exec(raw);
  if (!m) fail(`not an x.com/twitter.com status URL: ${raw}`);
  const handle = m[1];
  const id = m[2];
  const handleLower = handle.toLowerCase();
  if (handleLower === "makefunai") fail("posts must be the entrant's own, not @makefunai's");
  if (RESERVED_HANDLES.has(handleLower)) fail(`reserved route is not an account: ${handle}`);
  if (!/[A-Za-z]/.test(handle)) fail(`handle must contain a letter: ${handle}`);
  if (/^0+$/.test(id)) fail(`placeholder post id: ${raw}`);
  // Real X status ids are long snowflakes with no leading zero; a short or
  // zero-padded id is a hand-typed placeholder, not a copied post link.
  if (id.length < 10 || id.length > 25) fail(`post id has an implausible length: ${raw}`);
  if (id.startsWith("0")) fail(`post id must not have a leading zero: ${raw}`);
  return { handle: handleLower, id };
}

function main(): void {
  const sourcePath = join(botDir, "POSTS.json");
  let rawBytes: Buffer;
  try {
    rawBytes = readFileSync(sourcePath);
  } catch {
    fail(`cannot read ${sourcePath}`);
  }
  let data: unknown;
  try {
    data = JSON.parse(rawBytes.toString("utf8"));
  } catch {
    fail("POSTS.json is not valid JSON");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    fail('POSTS.json must be an object like {"posts": [...]}');
  }
  const keys = Object.keys(data as Record<string, unknown>);
  if (keys.length !== 1 || keys[0] !== "posts") {
    fail(`POSTS.json must have exactly one key, "posts" (got: ${keys.join(", ") || "none"})`);
  }
  const posts = (data as Record<string, unknown>).posts;
  if (!Array.isArray(posts)) fail('"posts" must be an array');
  if (posts.length < 1 || posts.length > 4) fail(`"posts" must hold 1-4 URLs (got ${posts.length})`);

  const parsed = posts.map(parsePostUrl);
  const accounts = new Set(parsed.map((p) => p.handle));
  if (accounts.size !== 1) fail(`all posts must be from one X account (got: ${[...accounts].join(", ")})`);
  const seen = new Set<string>();
  for (const p of parsed) {
    const key = `${p.handle}/status/${p.id}`;
    if (seen.has(key)) fail(`duplicate post: ${key}`);
    seen.add(key);
  }

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, "POSTS.json"), rawBytes);
  console.log(`ok: ${parsed.length} post(s) from @${parsed[0].handle} copied to output`);
}

main();
