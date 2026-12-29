import { createHash } from "node:crypto";
import process from "node:process";

import { findBlockedCommand, safeSpawnSync } from "./safe.js";
import { recordCollectorTrace } from "./trace.js";

// Windows 11 ships its own sudo.exe, so the Linux `sudo -n` elevation paths must
// never run on win32. cdx-hbom never requests elevation there; users who need
// privileged sources start from an elevated prompt themselves.
export const WINDOWS_PRIVILEGE_HINT =
  "Re-run from an elevated (Run as administrator) prompt; cdx-hbom never requests elevation on Windows.";
const LINUX_PRIVILEGE_HINT =
  "Retry with --privileged to allow a non-interactive sudo attempt for permission-sensitive Linux commands.";

function isWindowsHost() {
  return process.platform === "win32";
}

function getPrivilegeHint() {
  return isWindowsHost() ? WINDOWS_PRIVILEGE_HINT : LINUX_PRIVILEGE_HINT;
}

/**
 * @typedef {object} CommandSpec
 * @property {string} id Stable command identifier.
 * @property {string} category Inventory category.
 * @property {string} command Executable path or name.
 * @property {string[]} args Command arguments.
 * @property {string} parser Parser identifier.
 * @property {string} purpose Human-readable rationale.
 * @property {string} phase Rollout phase such as `collector-v1` or `planned-enrichment`.
 * @property {string[]} [sensitiveFields] Field names that should be redacted by default.
 * @property {"none" | "optional" | "required"} [privilege] Privilege expectation for the command.
 * @property {boolean} [sudoRetryOnPermissionDenied] When true, `runCommand()` may retry once with `sudo -n` after an explicit permission-denied failure when privileged enrichment is enabled.
 */

/**
 * Execute a command and return trimmed stdout.
 *
 * @param {CommandSpec} spec Command descriptor.
 * @param {{ timeoutMs?: number, allowedCommands?: string[], dryRun?: boolean, includePrivilegedEnrichment?: boolean, trace?: { activities: object[] } }} [options={}] Execution options.
 * @returns {Promise<string>} Trimmed stdout.
 */
export async function runCommand(spec, options = {}) {
  const timeoutMs = options.timeoutMs ?? spec.timeoutMs ?? 15000;
  const attemptedWithSudo = shouldRunWithSudo(spec, options);
  let result = executeCommand(spec, options, timeoutMs, attemptedWithSudo);

  if (
    shouldRetryWithSudo(spec, options, result, attemptedWithSudo) &&
    process.getuid?.() !== 0
  ) {
    if (
      findBlockedCommand("sudo", buildSudoArgs(spec), options.allowedCommands)
    ) {
      // The call only traces the refusal. The first failure stays the result.
      executeCommand(spec, options, timeoutMs, true);
    } else {
      recordSudoRetry(spec, options, result);
      result = executeCommand(spec, options, timeoutMs, true);
    }
  }

  const stdout = String(result.stdout ?? "").trim();
  const stderr = String(result.stderr ?? "").trim();

  if (stderr) {
    recordCommandWarning(spec, options, stdout, stderr);
  }

  if (result.error || result.status !== 0) {
    throw createCommandFailure(spec, result, options);
  }

  return stdout;
}

function executeCommand(spec, options, timeoutMs, useSudo) {
  const command = useSudo ? "sudo" : spec.command;
  const args = useSudo ? buildSudoArgs(spec) : spec.args;
  return safeSpawnSync(command, args, {
    allowedCommands: options.allowedCommands,
    dryRun: options.dryRun,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    trace: options.trace,
    traceActivity: {
      category: spec.category,
      dryRunReason: `Dry run mode blocks HBOM command '${spec.id}'.`,
      id: spec.id,
      parser: spec.parser,
      phase: spec.phase,
      privileged: useSudo || undefined,
      purpose: spec.purpose,
      requestedCommand: spec.command,
      requestedArgs: [...spec.args],
      // Other specs keep the spawned command line, including any `sudo -n`.
      target: summarizeScriptTarget(spec),
    },
    timeout: timeoutMs,
  });
}

function buildSudoArgs(spec) {
  return ["-n", spec.command, ...spec.args];
}

/**
 * Summarize the arguments of a Windows CIM spec.
 *
 * Windows CIM specs carry a multi-kilobyte PowerShell script as their last
 * argument; replaying it in every trace row, BOM evidence property (and in
 * consumers that copy them verbatim) hides the signal. Such specs summarize
 * the script by its SHA-256 digest instead, while the trace's
 * `args`/`requestedArgs` and the command plan stay complete for auditing.
 *
 * @param {CommandSpec} spec Command descriptor.
 * @returns {string[] | undefined} Summarized args, or undefined for other specs.
 */
export function summarizeScriptArgs(spec) {
  if (spec.parser !== "windows-envelope" || !spec.args?.length) {
    return undefined;
  }
  const digest = createHash("sha256")
    .update(String(spec.args.at(-1)))
    .digest("hex")
    .slice(0, 12);
  return ["-Command", spec.id, "script", `sha256:${digest}`];
}

/**
 * Summarize the trace `target` of a Windows CIM spec.
 *
 * @param {CommandSpec} spec Command descriptor.
 * @returns {string | undefined} Summarized target, or undefined for other specs.
 */
export function summarizeScriptTarget(spec) {
  const args = summarizeScriptArgs(spec);
  return args ? `${spec.command} ${args.join(" ")}` : undefined;
}

function formatSpecTarget(spec) {
  return (
    summarizeScriptTarget(spec) ??
    `${spec.command}${spec.args.length ? ` ${spec.args.join(" ")}` : ""}`
  );
}

function shouldRunWithSudo(spec, options) {
  if (isWindowsHost()) {
    return false;
  }
  return (
    options.includePrivilegedEnrichment === true &&
    (spec.privilege ?? "none") === "required" &&
    process.getuid?.() !== 0
  );
}

function shouldRetryWithSudo(spec, options, result, attemptedWithSudo) {
  if (
    attemptedWithSudo ||
    isWindowsHost() ||
    result.error?.code === "CDX_HBOM_DRY_RUN" ||
    options.includePrivilegedEnrichment !== true ||
    spec.sudoRetryOnPermissionDenied !== true ||
    result.status === 0
  ) {
    return false;
  }

  const stderr = String(result.stderr ?? "").trim();
  const errorText = [result.error?.message, stderr].filter(Boolean).join("\n");

  return isPermissionLikeMessage(errorText);
}

function recordSudoRetry(spec, options, result) {
  const stderr = String(result.stderr ?? "").trim();
  const reason = summarizeCommandIssue(stderr || result.error?.message);

  recordCollectorTrace(options.trace, {
    args: [...spec.args],
    category: spec.category,
    command: spec.command,
    id: spec.id,
    issue: "permission-denied",
    kind: "command-retry",
    privileged: true,
    reason,
    retryCommand: "sudo",
    retryArgs: buildSudoArgs(spec),
    status: "scheduled",
    target: formatSpecTarget(spec),
  });
}

function recordCommandWarning(spec, options, stdout, stderr) {
  const errorType = classifyCommandIssue({ stderr, stdout });
  if (!shouldRecordCommandWarning(errorType)) {
    return;
  }

  recordCollectorTrace(options.trace, {
    args: [...spec.args],
    category: spec.category,
    command: spec.command,
    hint: buildHintMessage(spec, errorType),
    id: spec.id,
    issue: errorType,
    kind: "command-warning",
    reason: summarizeCommandIssue(stderr),
    status: "warning",
    target: formatSpecTarget(spec),
  });
}

function shouldRecordCommandWarning(errorType) {
  return ["missing-command", "permission-denied", "partial-support"].includes(
    errorType,
  );
}

function createCommandFailure(spec, result, options) {
  const privilegeMode = spec.privilege ?? "none";
  const stderr = String(result.stderr ?? "").trim();
  const stdout = String(result.stdout ?? "").trim();
  const errorType = classifyCommandIssue({
    error: result.error,
    stderr,
    stdout,
    status: result.status,
  });
  const issueSummary = summarizeCommandIssue(
    stderr ||
      result.error?.message ||
      `exit code ${result.status ?? "unknown"}`,
  );
  const error = new Error(
    `${spec.id} failed with ${errorType ?? "command-error"}: ${issueSummary}`,
  );

  error.code = mapCommandFailureCode(errorType);
  error.commandId = spec.id;
  error.command = spec.command;
  // Diagnostics land in the BOM, so Windows scripts are summarized there too.
  error.args = summarizeScriptArgs(spec) ?? [...spec.args];
  error.category = spec.category;
  error.phase = spec.phase;
  error.exitCode = result.status ?? undefined;
  error.stderr = stderr || undefined;
  error.stdout = stdout || undefined;
  error.issue = errorType;
  // Neither installing nor elevating lifts an allowlist refusal.
  const blocked = result.error?.blockedByAllowlist === true;
  error.installHint = blocked ? undefined : getInstallHint(spec.command);
  error.privilegeHint =
    privilegeMode === "none" || blocked ? undefined : getPrivilegeHint();
  error.suppressedDiagnostic =
    errorType === "dry-run" ||
    shouldSuppressCommandDiagnostic(spec, errorType, issueSummary);

  if (!error.suppressedDiagnostic) {
    recordCollectorTrace(options.trace, {
      args: [...spec.args],
      category: spec.category,
      command: spec.command,
      exitCode: result.status ?? undefined,
      hint: buildHintMessage(spec, errorType),
      id: spec.id,
      issue: errorType,
      kind: "command-diagnostic",
      reason: issueSummary,
      status: "failed",
      target: formatSpecTarget(spec),
    });
  }

  return error;
}

function shouldSuppressCommandDiagnostic(spec, errorType, issueSummary) {
  const id = String(spec?.id ?? "");
  const message = String(issueSummary ?? "").toLowerCase();

  if (
    id.startsWith("ethtool-driver-info:") &&
    ["command-error", "partial-support"].includes(errorType ?? "") &&
    /(operation not supported|cannot get driver information|no data available)/u.test(
      message,
    )
  ) {
    return true;
  }

  if (
    id === "lsmem-json" &&
    ["command-error", "partial-support"].includes(errorType ?? "") &&
    /cannot open \/sys\/devices\/system\/memory/u.test(message)
  ) {
    return true;
  }

  return false;
}

function classifyCommandIssue({ error, stderr, stdout, status }) {
  const text = [error?.message, stderr]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();

  // A dry-run block is an intentional refusal to execute, not a collection
  // failure: it must not surface as a diagnostic anywhere.
  if (error?.code === "CDX_HBOM_DRY_RUN") {
    return "dry-run";
  }
  if (
    error?.code === "ENOENT" ||
    /command not found|not installed/u.test(text)
  ) {
    return "missing-command";
  }
  if (error?.code === "ETIMEDOUT") {
    return "timeout";
  }
  if (isPermissionLikeMessage(text)) {
    return "permission-denied";
  }
  if (status === 0 && !stderr) {
    return undefined;
  }
  if (/operation not supported|not supported/u.test(text) && stdout) {
    return "partial-support";
  }
  return "command-error";
}

function isPermissionLikeMessage(value) {
  return /permission denied|operation not permitted|must be root|can't read memory from \/dev\/mem|a password is required|sudo:/u.test(
    String(value ?? "").toLowerCase(),
  );
}

function buildHintMessage(spec, errorType) {
  if (errorType === "missing-command") {
    return getInstallHint(spec.command);
  }
  if (
    errorType === "permission-denied" &&
    (spec.privilege ?? "none") !== "none"
  ) {
    return getPrivilegeHint();
  }
  return undefined;
}

function summarizeCommandIssue(message) {
  return String(message ?? "")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" | ");
}

function mapCommandFailureCode(errorType) {
  switch (errorType) {
    case "dry-run":
      return "CDX_HBOM_DRY_RUN";
    case "missing-command":
      return "CDX_HBOM_COMMAND_NOT_FOUND";
    case "permission-denied":
      return "CDX_HBOM_PERMISSION_DENIED";
    case "timeout":
      return "CDX_HBOM_COMMAND_TIMEOUT";
    default:
      return "CDX_HBOM_COMMAND_FAILED";
  }
}

export function getInstallHint(command) {
  const hints = {
    boltctl:
      "Command not found: install the Linux package providing boltctl (for example `bolt` on Debian/Ubuntu, Fedora/RHEL, and Arch).",
    cpupower:
      "Command not found: install the Linux package providing cpupower (for example `linux-tools-common` or a matching `linux-tools-*` package on Debian/Ubuntu, `kernel-tools` on Fedora/RHEL, or `cpupower` on Arch).",
    dmidecode: "Command not found: install `dmidecode`.",
    drm_info:
      "Command not found: install the Linux package providing drm_info (commonly `drm-info`).",
    "edid-decode":
      "Command not found: install the Linux package providing edid-decode (commonly `edid-decode`).",
    efibootmgr: "Command not found: install `efibootmgr`.",
    fwupdmgr:
      "Command not found: install the Linux package providing fwupdmgr (commonly `fwupd`).",
    lshw: "Command not found: install `lshw`.",
    lsusb:
      "Command not found: install the Linux package providing lsusb (commonly `usbutils`).",
    lspci:
      "Command not found: install the Linux package providing lspci (commonly `pciutils`).",
    mmcli:
      "Command not found: install the Linux package providing mmcli (commonly `modemmanager`).",
    upower: "Command not found: install `upower`.",
  };

  return hints[specOrCommandName(command)] ?? undefined;
}

function specOrCommandName(command) {
  return (
    String(command ?? "")
      .split(/[\\/]/u)
      .at(-1) ?? String(command ?? "")
  );
}
