import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
} from "node:fs";
import { basename, resolve, win32 } from "node:path";
import process from "node:process";

import { recordCollectorTrace } from "./trace.js";

/**
 * @typedef {{ activities: object[] }} CollectorTrace
 */

/**
 * @typedef {{
 *   recursive?: boolean,
 *   mode?: number,
 *   suppressErrors?: boolean,
 *   dryRun?: boolean,
 *   trace?: CollectorTrace,
 * }} SafeMkdirOptions
 */

/**
 * @typedef {{
 *   encoding?: string | null,
 *   maxBytes?: number,
 *   suppressErrors?: boolean,
 *   trace?: CollectorTrace,
 * }} SafeReadFileOptions
 */

/**
 * @typedef {{
 *   suppressErrors?: boolean,
 *   trace?: CollectorTrace,
 * }} SafeReaddirOptions
 */

/**
 * @typedef {{
 *   suppressErrors?: boolean,
 *   trace?: CollectorTrace,
 * }} SafeReadlinkOptions
 */

/**
 * @typedef {{
 *   dryRunReason?: string,
 *   [key: string]: unknown,
 * }} CommandTraceActivity
 */

/**
 * @typedef {{
 *   cwd?: string,
 *   env?: Record<string, string | undefined>,
 *   encoding?: string | "buffer",
 *   input?: string | Uint8Array,
 *   maxBuffer?: number,
 *   shell?: boolean,
 *   timeout?: number,
 *   windowsHide?: boolean,
 *   allowedCommands?: string[],
 *   dryRun?: boolean,
 *   trace?: CollectorTrace,
 *   traceActivity?: CommandTraceActivity,
 * }} SafeSpawnOptions
 */

/**
 * Commands executed through the safe child-process wrapper.
 *
 * @type {Set<string>}
 */
export const commandsExecuted = new Set();

const DEFAULT_MAX_BUFFER = 10 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15000;

/**
 * Safely test whether a path exists.
 *
 * The function never throws for ordinary filesystem errors and is suitable for
 * discovery code that should degrade gracefully when probing the local host.
 *
 * @param {string} filePath Candidate path.
 * @returns {boolean} True when the path exists and is readable enough for `existsSync`.
 */
export function safeExistsSync(filePath) {
  try {
    return existsSync(filePath);
  } catch {
    return false;
  }
}

/**
 * Safely create a directory.
 *
 * `EEXIST` is treated as success. Other errors are re-thrown unless
 * `suppressErrors` is enabled.
 *
 * @param {string} filePath Directory path.
 * @param {SafeMkdirOptions} [options={}] mkdir options.
 * @returns {string | undefined} The input path when created or already present.
 */
export function safeMkdirSync(filePath, options = {}) {
  if (options.dryRun === true) {
    recordCollectorTrace(options.trace, {
      kind: "mkdir",
      path: filePath,
      reason: "Dry run mode blocks directory creation.",
      status: "blocked",
      target: filePath,
    });
    return undefined;
  }
  try {
    mkdirSync(filePath, options);
    recordCollectorTrace(options.trace, {
      kind: "mkdir",
      path: filePath,
      status: "completed",
      target: filePath,
    });
    return filePath;
  } catch (error) {
    if (error?.code === "EEXIST") {
      recordCollectorTrace(options.trace, {
        kind: "mkdir",
        path: filePath,
        reason: "Directory already exists.",
        status: "completed",
        target: filePath,
      });
      return filePath;
    }
    if (options.suppressErrors === true) {
      return undefined;
    }
    recordCollectorTrace(options.trace, {
      kind: "mkdir",
      path: filePath,
      reason: error?.message,
      status: "failed",
      target: filePath,
    });
    throw error;
  }
}

/**
 * Safely read a text or binary file.
 *
 * Ordinary filesystem errors are suppressed unless `suppressErrors` is set to
 * `false`. With `maxBytes`, which needs `encoding: null`, the read stops after
 * that many bytes. A caller that must tell a long file from one that just fits
 * passes one byte more than its limit.
 *
 * @param {string} filePath File path.
 * @param {SafeReadFileOptions} [options={}] Read options.
 * @returns {string | Uint8Array | undefined} File contents or undefined when suppressed.
 */
export function safeReadFileSync(filePath, options = {}) {
  try {
    const value =
      options.encoding === null
        ? options.maxBytes === undefined
          ? readFileSync(filePath)
          : readFilePrefix(filePath, options.maxBytes)
        : readFileSync(filePath, options.encoding ?? "utf8");
    recordCollectorTrace(options.trace, {
      bytes: getReadByteSize(value, options.encoding ?? "utf8"),
      encoding:
        options.encoding === null ? "buffer" : (options.encoding ?? "utf8"),
      kind: "file-read",
      path: filePath,
      status: "completed",
      target: filePath,
    });
    return value;
  } catch (error) {
    if (options.suppressErrors === false) {
      recordCollectorTrace(options.trace, {
        kind: "file-read",
        path: filePath,
        reason: error?.message,
        status: "failed",
        target: filePath,
      });
      throw error;
    }
    return undefined;
  }
}

/**
 * Read at most `maxBytes` from the start of a file.
 *
 * @param {string} filePath File path.
 * @param {number} maxBytes Upper bound for the result.
 * @returns {Buffer} File prefix.
 */
function readFilePrefix(filePath, maxBytes) {
  const descriptor = openSync(filePath, "r");
  try {
    const buffer = Buffer.alloc(maxBytes);
    let length = 0;
    while (length < maxBytes) {
      const count = readSync(
        descriptor,
        buffer,
        length,
        maxBytes - length,
        null,
      );
      if (count === 0) {
        break;
      }
      length += count;
    }
    return buffer.subarray(0, length);
  } finally {
    closeSync(descriptor);
  }
}

/**
 * Safely list a directory.
 *
 * Ordinary filesystem errors are suppressed unless `suppressErrors` is set to
 * `false`.
 *
 * @param {string} directoryPath Directory path.
 * @param {SafeReaddirOptions} [options={}] Read options.
 * @returns {string[]} Directory entries or an empty array when suppressed.
 */
export function safeReaddirSync(directoryPath, options = {}) {
  try {
    const entries = readdirSync(directoryPath);
    recordCollectorTrace(options.trace, {
      entryCount: entries.length,
      kind: "dir-read",
      path: directoryPath,
      status: "completed",
      target: directoryPath,
    });
    return entries;
  } catch (error) {
    if (options.suppressErrors === false) {
      recordCollectorTrace(options.trace, {
        kind: "dir-read",
        path: directoryPath,
        reason: error?.message,
        status: "failed",
        target: directoryPath,
      });
      throw error;
    }
    return [];
  }
}

/**
 * Safely resolve a symlink target.
 *
 * @param {string} linkPath Symlink path.
 * @param {SafeReadlinkOptions} [options={}] Read options.
 * @returns {string | undefined} Resolved target when available.
 */
export function safeReadlinkSync(linkPath, options = {}) {
  try {
    const target = readlinkSync(linkPath);
    recordCollectorTrace(options.trace, {
      kind: "symlink-read",
      path: linkPath,
      status: "completed",
      target: linkPath,
      value: target,
    });
    return target;
  } catch (error) {
    if (options.suppressErrors === false) {
      recordCollectorTrace(options.trace, {
        kind: "symlink-read",
        path: linkPath,
        reason: error?.message,
        status: "failed",
        target: linkPath,
      });
      throw error;
    }
    return undefined;
  }
}

/**
 * Safely execute a command synchronously.
 *
 * This is a deliberately small, dependency-free reimplementation of the ideas
 * behind `cdxgen`'s `safeSpawnSync`, adapted for `cdx-hbom`:
 *
 * - default timeout and maxBuffer
 * - opt-in command allowlist via `CDX_HBOM_ALLOWED_COMMANDS`, which for
 *   `sudo -n <command>` must allow both `sudo` and `<command>`
 * - executed-command tracking via `commandsExecuted`
 * - shell execution disabled by default
 * - Windows shell hijack guard when `shell: true`
 *
 * Unlike `cdxgen`, this helper intentionally avoids policy/audit side effects so
 * `cdx-hbom` stays small and standalone during early development.
 *
 * @param {string} command Executable path or name.
 * @param {string[]} [args=[]] Command arguments.
 * @param {SafeSpawnOptions} [options={}] Execution options.
 * @returns {{
 *   pid?: number,
 *   output?: Array<string | Uint8Array | null | undefined>,
 *   stdout?: string | Uint8Array,
 *   stderr?: string | Uint8Array,
 *   status: number | null,
 *   signal?: string | null,
 *   error?: Error
 * }} Spawn result object.
 */
export function safeSpawnSync(command, args = [], options = {}) {
  const blockedCommand = findBlockedCommand(
    command,
    args,
    options.allowedCommands,
  );
  const traceActivity = {
    ...options.traceActivity,
    args: [...args],
    command,
    kind: "command",
    target:
      typeof options.traceActivity?.target === "string"
        ? options.traceActivity.target
        : formatCommandTarget(command, args),
  };

  if (blockedCommand !== undefined) {
    const error = new Error(`Command blocked by allowlist: ${blockedCommand}`);
    error.blockedByAllowlist = true;
    recordCollectorTrace(options.trace, {
      ...traceActivity,
      reason: error.message,
      status: "blocked",
    });
    return {
      status: 1,
      stdout: options.encoding === "buffer" ? Buffer.alloc(0) : "",
      stderr:
        options.encoding === "buffer"
          ? Buffer.from(error.message)
          : error.message,
      error,
    };
  }

  if (
    options.shell === true &&
    isWindowsShellHijackRisk(command, options.cwd)
  ) {
    const error = new Error("Blocked potential Windows shell hijack");
    recordCollectorTrace(options.trace, {
      ...traceActivity,
      reason: error.message,
      status: "blocked",
    });
    return {
      status: 1,
      stdout: options.encoding === "buffer" ? Buffer.alloc(0) : "",
      stderr:
        options.encoding === "buffer"
          ? Buffer.from("Blocked potential Windows shell hijack")
          : "Blocked potential Windows shell hijack",
      error,
    };
  }

  if (options.dryRun === true) {
    const error = new Error(
      options.traceActivity?.dryRunReason ||
        "Dry run mode blocks command execution.",
    );
    error.code = "CDX_HBOM_DRY_RUN";
    error.dryRun = true;
    recordCollectorTrace(options.trace, {
      ...traceActivity,
      reason: error.message,
      status: "blocked",
    });
    return {
      status: 1,
      stdout: options.encoding === "buffer" ? Buffer.alloc(0) : "",
      stderr: options.encoding === "buffer" ? Buffer.alloc(0) : "",
      error,
    };
  }

  const spawnOptions = {
    cwd: options.cwd,
    env: options.env,
    encoding: options.encoding ?? "utf8",
    input: options.input,
    maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
    shell: options.shell ?? false,
    timeout: options.timeout ?? DEFAULT_TIMEOUT_MS,
    windowsHide: options.windowsHide ?? true,
  };

  commandsExecuted.add(command);
  const result = spawnSync(command, args, spawnOptions);
  recordCollectorTrace(options.trace, {
    ...traceActivity,
    exitCode: result.status ?? undefined,
    reason:
      result.error?.message ||
      (result.status === 0
        ? undefined
        : `Command exited with status ${result.status ?? "unknown"}.`),
    status: result.error || result.status !== 0 ? "failed" : "completed",
  });
  return result;
}

/**
 * Name the command the allowlist refuses in a command line.
 *
 * `sudo -n <command>` runs only when the allowlist has both `sudo` and
 * `<command>`. Any other `sudo` command line is refused while an allowlist is
 * set, because the command it would run cannot be checked.
 *
 * @param {string} command Executable path or name.
 * @param {string[]} [args=[]] Command arguments.
 * @param {string[] | undefined} [allowedCommands] Explicit allowlist.
 * @returns {string | undefined} Refused command, or undefined when allowed.
 */
export function findBlockedCommand(command, args = [], allowedCommands = undefined) {
  const allowlist = normalizeAllowedCommands(allowedCommands);
  if (!allowlist) {
    return undefined;
  }
  const commandName = getCommandBasename(command);
  if (!isCommandAllowed(allowlist, command, commandName)) {
    return command;
  }
  if (commandName !== "sudo") {
    return undefined;
  }
  const target = args[0] === "-n" ? args[1] : undefined;
  if (typeof target !== "string" || target.startsWith("-")) {
    return command;
  }
  return isCommandAllowed(allowlist, target, getCommandBasename(target))
    ? undefined
    : target;
}

/**
 * Normalize the effective command allowlist.
 *
 * @param {string[] | undefined} allowedCommands Explicit allowlist.
 * @returns {Set<string> | null} Allowlist set or null when not configured.
 */
function normalizeAllowedCommands(allowedCommands) {
  if (Array.isArray(allowedCommands) && allowedCommands.length > 0) {
    return new Set(
      allowedCommands.map((entry) => entry.trim()).filter(Boolean),
    );
  }

  const envValue =
    process.env.CDX_HBOM_ALLOWED_COMMANDS ??
    process.env.CDXGEN_ALLOWED_COMMANDS;

  if (!envValue) {
    return null;
  }

  return new Set(
    envValue
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
  );
}

/**
 * Match a command against the allowlist.
 *
 * Windows file names are case-insensitive, so a Windows-style command
 * (backslash or drive path, or any command on a win32 host) also matches an
 * entry that differs only in case: `POWERSHELL.EXE` allows
 * `C:\Windows\...\powershell.exe`. POSIX commands match exactly.
 *
 * @param {Set<string>} allowedCommands Allowlist.
 * @param {string} command Executable path or name.
 * @param {string} commandName Command basename.
 * @returns {boolean} True when allowed.
 */
function isCommandAllowed(allowedCommands, command, commandName) {
  if (allowedCommands.has(command) || allowedCommands.has(commandName)) {
    return true;
  }
  const windowsStyle =
    process.platform === "win32" || /^[A-Za-z]:\\/u.test(command) || command.includes("\\");
  if (!windowsStyle) {
    return false;
  }
  const candidates = new Set([command.toLowerCase(), commandName.toLowerCase()]);
  for (const entry of allowedCommands) {
    if (candidates.has(entry.toLowerCase())) {
      return true;
    }
  }
  return false;
}

/**
 * Detect the Windows current-working-directory shell hijack case.
 *
 * @param {string} command Executable name.
 * @param {string | undefined} cwd Working directory.
 * @returns {boolean} True when the executable could be shadowed by a local file.
 */
function isWindowsShellHijackRisk(command, cwd) {
  if (process.platform !== "win32" || !cwd || /[\\/]/u.test(command)) {
    return false;
  }

  const candidateBase = command.toLowerCase();
  const pathExt = (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD")
    .split(";")
    .filter(Boolean)
    .map((extension) => extension.toLowerCase());
  const cwdPath = resolve(cwd);
  const candidates = [
    candidateBase,
    ...pathExt.map((extension) => `${candidateBase}${extension}`),
  ];

  return candidates.some((candidate) =>
    safeExistsSync(resolve(cwdPath, candidate)),
  );
}

function formatCommandTarget(command, args) {
  return `${command}${args.length ? ` ${args.join(" ")}` : ""}`;
}

/**
 * Resolve the basename used for allowlist comparisons.
 *
 * Windows collectors invoke `C:\Windows\...\powershell.exe` by absolute path,
 * so a backslash-separated (or drive-absolute) command must be split with
 * win32 semantics even when the collector runs on a POSIX host.
 *
 * @param {string} command Executable path or name.
 * @returns {string} Command basename.
 */
function getCommandBasename(command) {
  return /^[A-Za-z]:\\/u.test(command) || command.includes("\\")
    ? win32.basename(command)
    : basename(command);
}

function getReadByteSize(value, encoding) {
  if (Buffer.isBuffer(value)) {
    return value.length;
  }
  return Buffer.byteLength(
    String(value ?? ""),
    encoding === null ? "utf8" : encoding,
  );
}
