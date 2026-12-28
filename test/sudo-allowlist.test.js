import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import process from "node:process";
import test from "node:test";

import { collectHardware } from "../index.js";
import { runCommand } from "../src/common/command.js";
import { safeSpawnSync } from "../src/common/safe.js";
import { createCollectorTrace } from "../src/common/trace.js";

const ENV_NAMES = ["CDX_HBOM_ALLOWED_COMMANDS", "CDXGEN_ALLOWED_COMMANDS"];
const POSIX_ONLY = {
  skip: process.platform === "win32" ? "POSIX sudo shim" : false,
};
const PERMISSION_FAILURE = [
  "-e",
  'process.stderr.write("Permission denied\\n"); process.exit(1);',
];

/**
 * Run a callback as a given user on a given platform, with only the given
 * allowlist variables set. No test depends on who runs the suite.
 */
async function withHost(
  { platform = "linux", uid = 1000, env = {} },
  callback,
) {
  const platformDescriptor = Object.getOwnPropertyDescriptor(
    process,
    "platform",
  );
  const getuidDescriptor = Object.getOwnPropertyDescriptor(process, "getuid");
  const savedEnv = ENV_NAMES.map((name) => [name, process.env[name]]);
  for (const name of ENV_NAMES) {
    delete process.env[name];
  }
  Object.assign(process.env, env);
  Object.defineProperty(process, "platform", {
    ...platformDescriptor,
    value: platform,
  });
  Object.defineProperty(process, "getuid", {
    configurable: true,
    value: () => uid,
  });

  try {
    return await callback();
  } finally {
    Object.defineProperty(process, "platform", platformDescriptor);
    if (getuidDescriptor) {
      Object.defineProperty(process, "getuid", getuidDescriptor);
    } else {
      delete process.getuid;
    }
    for (const [name, value] of savedEnv) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
}

/**
 * Put a fake `sudo` first on PATH. It records that it ran and prints `elevated`.
 */
async function withFakeSudo(callback) {
  const sandbox = mkdtempSync(join(tmpdir(), "cdx-hbom-sudo-"));
  const marker = join(sandbox, "sudo.ran");
  const sudoPath = join(sandbox, "sudo");
  const originalPath = process.env.PATH;
  writeFileSync(
    sudoPath,
    `#!/bin/sh\n: > ${JSON.stringify(marker)}\nprintf 'elevated\\n'\n`,
  );
  chmodSync(sudoPath, 0o755);
  process.env.PATH = `${sandbox}${delimiter}${originalPath ?? ""}`;

  try {
    return await callback(() => existsSync(marker));
  } finally {
    process.env.PATH = originalPath;
    rmSync(sandbox, { force: true, recursive: true });
  }
}

const dmidecode = (command = "dmidecode") => ({
  id: "dmidecode-firmware-board",
  category: "platform",
  command,
  args: ["-t", "bios"],
  parser: "dmidecode-text",
  purpose: "Test a command that requires privilege.",
  phase: "planned-enrichment",
  privilege: "required",
});

const retryable = () => ({
  id: "drm-info-json",
  category: "graphics",
  command: process.execPath,
  args: PERMISSION_FAILURE,
  parser: "json",
  purpose: "Test the sudo retry.",
  phase: "collector-v1",
  privilege: "optional",
  sudoRetryOnPermissionDenied: true,
});

/** The allowlist decision a dry run reports for a `required` command. */
async function decide({ command, host, allowedCommands }) {
  const trace = createCollectorTrace();
  const error = await withHost(host ?? {}, () =>
    runCommand(dmidecode(command), {
      allowedCommands,
      dryRun: true,
      includePrivilegedEnrichment: true,
      trace,
    }).catch((failure) => failure),
  );
  const [activity] = trace.activities;
  return { activity, error };
}

function assertAllowed({ error }, spawned) {
  assert.equal(error.code, "CDX_HBOM_DRY_RUN", error.message);
  assert.ok(spawned);
}

function assertBlocked({ activity, error }, blocked) {
  assert.equal(error.code, "CDX_HBOM_COMMAND_FAILED");
  assert.equal(error.issue, "command-error");
  assert.equal(error.stderr, `Command blocked by allowlist: ${blocked}`);
  assert.ok(error.message.endsWith(`Command blocked by allowlist: ${blocked}`));
  assert.equal(error.privilegeHint, undefined);
  assert.equal(activity.status, "blocked");
  assert.equal(activity.reason, `Command blocked by allowlist: ${blocked}`);
}

const SOURCES = [
  ...ENV_NAMES.map((name) => ({
    label: name,
    options: (list) => ({ host: { env: { [name]: list } } }),
  })),
  {
    label: "allowedCommands",
    options: (list) => ({ allowedCommands: list.split(",") }),
  },
];

for (const { label, options } of SOURCES) {
  test(`${label}: sudo and the command it runs must both be allowed`, async () => {
    assertBlocked(await decide(options("dmidecode")), "sudo");
    assertBlocked(await decide(options("lscpu")), "sudo");
    assertBlocked(await decide(options("sudo")), "dmidecode");
    assertBlocked(await decide(options("sudo,lscpu")), "dmidecode");

    const both = await decide(options(" sudo , dmidecode "));
    assertAllowed(both, both.activity.command === "sudo");
    assert.equal(both.activity.requestedCommand, "dmidecode");
  });

  test(`${label}: a command given by path matches by path or name`, async () => {
    const command = "/usr/sbin/dmidecode";
    for (const list of ["sudo,/usr/sbin/dmidecode", "sudo,dmidecode"]) {
      assertAllowed(await decide({ command, ...options(list) }), true);
    }
    assertBlocked(
      await decide({ command, ...options("sudo,/sbin/dmidecode") }),
      command,
    );
    // `sudo` is started by name, so a path does not allow it.
    assertBlocked(
      await decide({ command, ...options("/usr/bin/sudo,dmidecode") }),
      "sudo",
    );
  });
}

test("CDX_HBOM_ALLOWED_COMMANDS takes precedence for sudo", async () => {
  assertBlocked(
    await decide({
      host: {
        env: {
          CDX_HBOM_ALLOWED_COMMANDS: "dmidecode",
          CDXGEN_ALLOWED_COMMANDS: "sudo,dmidecode",
        },
      },
    }),
    "sudo",
  );
});

test("an explicit list replaces the environment for sudo", async () => {
  assertAllowed(
    await decide({
      host: { env: { CDX_HBOM_ALLOWED_COMMANDS: "lscpu" } },
      allowedCommands: ["sudo", "dmidecode"],
    }),
    true,
  );
});

test("without an allowlist, or with an empty one, sudo is unrestricted", async () => {
  for (const host of [{}, { env: { CDX_HBOM_ALLOWED_COMMANDS: "" } }]) {
    for (const allowedCommands of [undefined, []]) {
      const decision = await decide({ host, allowedCommands });
      assertAllowed(decision, decision.activity.command === "sudo");
    }
  }
});

test("root needs only the command in the allowlist", async () => {
  const decision = await decide({
    host: { uid: 0 },
    allowedCommands: ["dmidecode"],
  });
  assertAllowed(decision, decision.activity.command === "dmidecode");
});

test("Windows never uses sudo, so only the command is checked", async () => {
  const command = "C:\\Windows\\System32\\dmidecode.exe";
  const decision = await decide({
    command,
    host: { platform: "win32" },
    allowedCommands: ["DMIDECODE.EXE"],
  });
  assertAllowed(decision, decision.activity.command === command);
});

test("an allowlist refuses sudo command lines it cannot check", async () => {
  await withHost({}, () => {
    for (const args of [["-u", "root", "dmidecode"], ["-n", "-E", "ls"], []]) {
      const result = safeSpawnSync("sudo", args, {
        allowedCommands: ["sudo", "dmidecode", "-E", "root", "-u"],
        dryRun: true,
      });
      assert.equal(result.error.message, "Command blocked by allowlist: sudo");
    }
  });
});

test("the Linux BOM and --strict name the refused sudo", async () => {
  const collect = (allowPartial) =>
    withHost({ env: { CDXGEN_ALLOWED_COMMANDS: "dmidecode" } }, () =>
      collectHardware({
        platform: "linux",
        architecture: "amd64",
        allowPartial,
        dryRun: true,
        includeCommandEnrichment: false,
        includePrivilegedEnrichment: true,
      }),
    );

  const bom = await collect(true);
  const diagnostics = bom.properties
    .filter((entry) => entry.name === "cdx:hbom:evidence:commandDiagnostic")
    .map((entry) => JSON.parse(entry.value));
  assert.deepEqual(diagnostics, [
    {
      id: "dmidecode-firmware-board",
      category: "platform",
      command: "dmidecode",
      args: "-t bios -t baseboard -t system",
      issue: "command-error",
      code: "CDX_HBOM_COMMAND_FAILED",
      exitCode: 1,
      message:
        "dmidecode-firmware-board failed with command-error: Command blocked by allowlist: sudo",
    },
  ]);

  await assert.rejects(collect(false), {
    code: "CDX_HBOM_COMMAND_FAILED",
    message: /Command blocked by allowlist: sudo$/u,
  });
});

test("sudo runs when the allowlist has sudo and the command", POSIX_ONLY, async () => {
  await withFakeSudo(async (sudoRan) => {
    const stdout = await withHost(
      { env: { CDX_HBOM_ALLOWED_COMMANDS: "sudo,dmidecode" } },
      () => runCommand(dmidecode(), { includePrivilegedEnrichment: true }),
    );
    assert.equal(stdout, "elevated");
    assert.equal(sudoRan(), true);
  });
});

test("sudo does not run when the allowlist refuses either name", POSIX_ONLY, async () => {
  for (const list of ["dmidecode", "sudo"]) {
    await withFakeSudo(async (sudoRan) => {
      await withHost({ env: { CDXGEN_ALLOWED_COMMANDS: list } }, () =>
        assert.rejects(
          () => runCommand(dmidecode(), { includePrivilegedEnrichment: true }),
          /Command blocked by allowlist/u,
        ),
      );
      assert.equal(sudoRan(), false);
    });
  }
});

test("a refused sudo retry keeps the permission failure and records no retry", POSIX_ONLY, async () => {
  for (const source of [
    { env: { CDX_HBOM_ALLOWED_COMMANDS: process.execPath } },
    { allowedCommands: [process.execPath] },
  ]) {
    await withFakeSudo(async (sudoRan) => {
      const trace = createCollectorTrace();
      const error = await withHost({ env: source.env }, () =>
        runCommand(retryable(), {
          allowedCommands: source.allowedCommands,
          includePrivilegedEnrichment: true,
          trace,
        }).catch((failure) => failure),
      );

      assert.equal(sudoRan(), false);
      assert.equal(error.code, "CDX_HBOM_PERMISSION_DENIED");
      assert.equal(error.stderr, "Permission denied");
      assert.match(error.privilegeHint, /--privileged/u);
      assert.deepEqual(
        trace.activities.map((entry) =>
          [entry.kind, entry.status, entry.command].join(" "),
        ),
        [
          `command failed ${process.execPath}`,
          "command blocked sudo",
          `command-warning warning ${process.execPath}`,
          `command-diagnostic failed ${process.execPath}`,
        ],
      );
      assert.equal(
        trace.activities[1].reason,
        "Command blocked by allowlist: sudo",
      );
    });
  }
});

test("the sudo retry runs when the allowlist has both", POSIX_ONLY, async () => {
  await withFakeSudo(async (sudoRan) => {
    const trace = createCollectorTrace();
    const stdout = await withHost({}, () =>
      runCommand(retryable(), {
        allowedCommands: ["sudo", process.execPath],
        includePrivilegedEnrichment: true,
        trace,
      }),
    );
    assert.equal(stdout, "elevated");
    assert.equal(sudoRan(), true);
    assert.ok(trace.activities.some((entry) => entry.kind === "command-retry"));
  });
});
