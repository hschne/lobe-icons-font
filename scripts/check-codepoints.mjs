import { readFileSync } from "node:fs";

const baseline = JSON.parse(readFileSync(0, "utf8"));
const current = JSON.parse(readFileSync(new URL("../codepoints.json", import.meta.url), "utf8"));
for (const [slug, codepoint] of Object.entries(baseline)) {
  if (current[slug] !== codepoint) throw new Error(`Changed codepoint for ${slug}`);
}
