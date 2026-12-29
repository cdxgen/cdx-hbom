import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const POSIX_ONLY = {
  skip: process.platform === "win32" ? "POSIX command shims" : false,
};
const FIXTURE = fileURLToPath(
  new URL("./fixtures/linux/amd64/efibootmgr-pxe.txt", import.meta.url),
);

// The collector reads CDX_HBOM_EFI_ROOT when it is imported, and node --test
// runs each file in its own process.
const sandbox = mkdtempSync(join(tmpdir(), "cdx-hbom-efi-"));
const efiRoot = join(sandbox, "efi");
const bin = join(sandbox, "bin");
const marker = join(sandbox, "efibootmgr.ran");
mkdirSync(join(efiRoot, "efivars"), { recursive: true });
mkdirSync(bin);
process.env.CDX_HBOM_EFI_ROOT = efiRoot;
process.on("exit", () => rmSync(sandbox, { force: true, recursive: true }));

const { collectLinuxHardware } = await import("../src/linux/common/index.js");

function shim(name, body) {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

/** Collect on a fake Linux host whose only commands are the shims. */
async function collect(options = {}) {
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  const path = process.env.PATH;
  Object.defineProperty(process, "platform", { ...platform, value: "linux" });
  process.env.PATH = bin;
  try {
    const bom = await collectLinuxHardware({
      architecture: "amd64",
      ...options,
    });
    const properties = bom.components.find(
      (component) => component.type === "firmware",
    ).properties;
    return {
      bom,
      value: (name) =>
        properties.find((entry) => entry.name === `cdx:hbom:${name}`)?.value,
    };
  } finally {
    process.env.PATH = path;
    Object.defineProperty(process, "platform", platform);
  }
}

test("efibootmgr is used when efivarfs is empty, and fwupd can be missing", POSIX_ONLY, async () => {
  shim("efibootmgr", `: > '${marker}'\n/bin/cat '${FIXTURE}'`);
  const { bom, value } = await collect();
  assert.equal(value("uefiBootSource"), "efibootmgr");
  assert.equal(value("uefiBootStatus"), "available");
  assert.equal(value("networkBootBeforeCurrent"), "true");
  assert.equal(value("hsiStatus"), "unavailable");
  assert.equal(value("hsiStatusReason"), "fwupd-missing");
  assert.ok(
    bom.properties.some(
      (entry) => entry.value === "efibootmgr-verbose|platform|efibootmgr -v",
    ),
  );
});

test("the allowlist and disabled commands also apply to efibootmgr", POSIX_ONLY, async () => {
  for (const options of [
    { allowedCommands: ["lscpu"] },
    { dryRun: true },
    { includeCommandEnrichment: false },
  ]) {
    rmSync(marker, { force: true });
    const { value } = await collect(options);
    assert.equal(existsSync(marker), false);
    assert.equal(value("uefiBootStatus"), "unavailable");
    assert.equal(value("uefiBootStatusReason"), "efivars-unavailable");
  }
});

test("efibootmgr is not run on a host without UEFI", POSIX_ONLY, async () => {
  rmSync(marker, { force: true });
  rmSync(efiRoot, { recursive: true });
  const { value } = await collect();
  assert.equal(existsSync(marker), false);
  assert.equal(value("uefiBootStatusReason"), "no-uefi");
});
