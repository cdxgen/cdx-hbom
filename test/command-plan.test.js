import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { getCommandPlan } from "../index.js";

// The forms in which a collector names a command id: a registry lookup, a
// Windows collection step, or a spec written out in place.
const COMMAND_ID_PATTERNS = [
  /getRequired\w*Command\(\s*"([^"]+)"/gu,
  /\{\s*id: "([^"]+)",\s*sourceKey:/gu,
  /\bid: "([^"]+)",\s*category: "[^"]+",\s*command:/gu,
];

function collectorCommandIds(directory) {
  const root = fileURLToPath(new URL(`../src/${directory}/`, import.meta.url));
  const ids = new Set();
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith(".js") || file.endsWith("commands.js")) {
      continue;
    }
    const source = readFileSync(`${root}${file}`, "utf8");
    for (const pattern of COMMAND_ID_PATTERNS) {
      for (const match of source.matchAll(pattern)) {
        ids.add(match[1]);
      }
    }
  }
  return [...ids].sort();
}

for (const [directory, platform, architecture] of [
  ["darwin", "darwin", "arm64"],
  ["linux", "linux", "amd64"],
  ["linux", "linux", "arm64"],
  ["windows", "win32", "amd64"],
  ["windows", "win32", "arm64"],
]) {
  test(`${platform}/${architecture} collectors use exactly the planned commands`, () => {
    const planned = getCommandPlan({ platform, architecture })
      .map((entry) => entry.id)
      .sort();

    assert.deepEqual(collectorCommandIds(directory), planned);
  });
}
