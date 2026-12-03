// Create a new community API key.
//   npm run keygen -- gdg-galle
// Prints the key once (give it to the community privately) and the hashed
// entry to append to SHOWUP_API_KEYS. The server only ever needs the hash.

import { createHash, randomBytes } from "node:crypto";
import { COMMUNITY_RE } from "../lib/store/types";

const community = process.argv[2];
if (!community || !COMMUNITY_RE.test(community)) {
  console.error("usage: npm run keygen -- <community-id>   (lowercase letters, digits, '-')");
  process.exit(1);
}

const prefix = community.replace(/[^a-z0-9]/g, "").slice(0, 12);
const key = `k_${prefix}_${randomBytes(24).toString("hex")}`;
const digest = createHash("sha256").update(key).digest("hex");

console.log(`API key for ${community} (shown once, share privately):\n  ${key}\n`);
console.log(`Add to SHOWUP_API_KEYS (comma-separated):\n  sha256:${digest}:${community}`);
