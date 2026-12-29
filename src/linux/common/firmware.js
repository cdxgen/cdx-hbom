// System firmware sources of the Linux collector: the UEFI boot variables, the
// EFI System Resource Table (ESRT) with fwupd's view of the same resource, and
// fwupd's Host Security ID (HSI) attributes. Everything read here is written by
// firmware, boot loaders or anyone who can set a UEFI variable, so all lengths
// and counts are bounded and text is cleaned before it reaches the BOM.

import { Buffer } from "node:buffer";
import { posix } from "node:path";

import {
  safeExistsSync,
  safeReaddirSync,
  safeReadFileSync,
} from "../../common/safe.js";
import {
  compact,
  createProperty,
  isPlaceholderIdentity,
  redactIdentifier,
} from "../../common/shape.js";

const { join } = posix;

const EFI_GLOBAL_VARIABLE_GUID = "8be4df61-93ca-11d2-aa0d-00e098032b8c";
const BOOT_ENTRY_FILE = new RegExp(
  `^Boot([0-9A-Fa-f]{4})-${EFI_GLOBAL_VARIABLE_GUID}$`,
  "u",
);

const MAX_VARIABLE_BYTES = 64 * 1024;
const MAX_BOOT_ENTRIES = 256;
const MAX_BOOT_ORDER_ENTRIES = 1024;
const MAX_DEVICE_PATH_NODES = 128;
const MAX_DESCRIPTION_SCAN = 512;
const MAX_DESCRIPTION_LENGTH = 128;
const MAX_ESRT_ENTRIES = 64;
const MAX_HSI_ATTRIBUTES = 256;

const LOAD_OPTION_ACTIVE = 0x1;
const MIN_SERIAL_LENGTH = 6;

/**
 * @typedef {object} BootEntry
 * @property {string} number Four upper-case hex digits of the `Boot####` name.
 * @property {string} description Description as stored by the firmware.
 * @property {boolean} active Whether LOAD_OPTION_ACTIVE is set.
 * @property {string} class `disk`, `network-pxe`, `network-http`, `vendor` or `other`.
 * @property {string[]} ipVersions `IPv4` and `IPv6`, as named by the device path.
 * @property {string} [macAddress] Address of the first MAC node.
 */

/**
 * @typedef {object} UefiBoot
 * @property {boolean} present Whether the host exposes UEFI at all.
 * @property {"efivars" | "efibootmgr"} [source] Where the entries were read.
 * @property {BootEntry[]} entries Parsed boot entries.
 * @property {boolean} entriesComplete Whether every boot entry was understood.
 * @property {string[]} [bootOrder] Boot numbers in `BootOrder`.
 * @property {string} [bootCurrent] Boot number in `BootCurrent`.
 * @property {string[]} reasons Why data is missing.
 */

/**
 * @typedef {object} EsrtEntry
 * @property {string} guid Lower-case firmware class GUID.
 * @property {number} [type] ESRT firmware type; 1 is system firmware.
 * @property {string} [version] Current version as a decimal string.
 * @property {string} [lowestSupportedVersion] Lowest supported version.
 * @property {string} [lastAttemptVersion] Version of the last update attempt.
 * @property {number} [lastAttemptStatus] UEFI last attempt status code.
 */

/**
 * @typedef {object} HsiReport
 * @property {string} [reason] Set when no attributes could be read.
 * @property {string} [id] Overall HSI string, for example `HSI:2!`.
 * @property {Array<{ id: string, result?: string, success: boolean, level?: number, obsoleted?: boolean }>} [attributes] HSI attributes.
 */

// ESRT last attempt status codes, UEFI specification 2.10 section 23.4. The
// names match those the Windows collector uses for the same codes.
const ESRT_LAST_ATTEMPT_STATUSES = Object.freeze({
  0: "success",
  1: "unsuccessful",
  2: "insufficient-resources",
  3: "incorrect-version",
  4: "invalid-image-format",
  5: "authentication-error",
  6: "power-event-ac-not-connected",
  7: "power-event-insufficient-battery",
  8: "unsatisfied-dependencies",
});

// FwupdUpdateState values that describe a finished attempt. The other values
// (unknown, pending, needs-reboot) say nothing about its result.
const FWUPD_LAST_ATTEMPT_STATES = Object.freeze({
  2: "success",
  3: "failed",
  5: "failed-transient",
  success: "success",
  failed: "failed",
  "failed-transient": "failed-transient",
});

// Device path nodes by `type/subtype`, UEFI specification 2.10 section 10.3.
const DEVICE_PATH_KINDS = Object.freeze({
  "1/4": "vendor",
  "3/1": "storage", // ATAPI
  "3/2": "storage", // SCSI
  "3/5": "storage", // USB; a USB network adapter also has a MAC node
  "3/10": "vendor",
  "3/11": "mac",
  "3/12": "ipv4",
  "3/13": "ipv6",
  "3/15": "storage", // USB class
  "3/16": "storage", // USB WWID
  "3/18": "storage", // SATA
  "3/19": "iscsi",
  "3/22": "storage", // SAS Ex
  "3/23": "storage", // NVMe
  "3/24": "uri",
  "3/25": "storage", // UFS
  "3/26": "storage", // SD
  "3/29": "storage", // eMMC
  "4/1": "storage", // hard drive partition
  "4/2": "storage", // CD-ROM
  "4/3": "vendor",
  "4/4": "file",
});

// The same nodes under the names efibootmgr prints.
const DEVICE_PATH_TEXT_KINDS = Object.freeze({
  ata: "storage",
  cdrom: "storage",
  emmc: "storage",
  file: "file",
  hd: "storage",
  ipv4: "ipv4",
  ipv6: "ipv6",
  iscsi: "iscsi",
  mac: "mac",
  nvme: "storage",
  sas: "storage",
  sata: "storage",
  scsi: "storage",
  sd: "storage",
  ufs: "storage",
  uri: "uri",
  usb: "storage",
  usbclass: "storage",
  usbwwid: "storage",
  venhw: "vendor",
  venmedia: "vendor",
  venmsg: "vendor",
});

/**
 * Classify a device path from the kinds of node it contains.
 *
 * @param {Set<string>} kinds Node kinds.
 * @returns {string} Boot entry class.
 */
function classifyDevicePath(kinds) {
  if (kinds.has("uri")) {
    return "network-http";
  }
  // iSCSI also has MAC and IP nodes, but it is neither PXE nor a local disk.
  if (kinds.has("iscsi")) {
    return "other";
  }
  if (kinds.has("mac") || kinds.has("bbs-network")) {
    return "network-pxe";
  }
  if (kinds.has("storage")) {
    return "disk";
  }
  if (kinds.has("vendor")) {
    return "vendor";
  }
  return kinds.has("file") ? "disk" : "other";
}

function ipVersionsOf(kinds) {
  return compact([
    kinds.has("ipv4") && "IPv4",
    kinds.has("ipv6") && "IPv6",
  ]);
}

function formatMac(hex) {
  return hex.toLowerCase().match(/.{2}/gu).join(":");
}

/**
 * Walk a binary device path up to its end node.
 *
 * @param {Buffer} buffer Device path bytes.
 * @returns {{ kinds: Set<string>, macAddress?: string, malformed: boolean }} Node summary.
 */
function parseDevicePath(buffer) {
  const kinds = new Set();
  let macAddress;
  let offset = 0;

  for (let count = 0; offset < buffer.length; count += 1) {
    if (count >= MAX_DEVICE_PATH_NODES || offset + 4 > buffer.length) {
      return { kinds, macAddress, malformed: true };
    }
    const type = buffer[offset];
    const subtype = buffer[offset + 1];
    const length = buffer.readUInt16LE(offset + 2);
    if (length < 4 || offset + length > buffer.length) {
      return { kinds, macAddress, malformed: true };
    }
    if (type === 0x7f && subtype === 0xff) {
      break;
    }

    const data = buffer.subarray(offset + 4, offset + length);
    // BIOS Boot Specification entry for an embedded network device.
    if (type === 5 && subtype === 1 && data.length >= 2) {
      if (data.readUInt16LE(0) === 6) {
        kinds.add("bbs-network");
      }
    }
    const kind = DEVICE_PATH_KINDS[`${type}/${subtype}`];
    if (kind) {
      kinds.add(kind);
    }
    if (kind === "mac" && !macAddress && data.length >= 6) {
      macAddress = formatMac(data.toString("hex", 0, 6));
    }
    offset += length;
  }

  return { kinds, macAddress, malformed: false };
}

/**
 * Parse a `Boot####` variable as efivarfs exposes it: a 4-byte variable
 * attribute prefix followed by an `EFI_LOAD_OPTION`.
 *
 * @param {string} number Boot number.
 * @param {Uint8Array} contents File contents.
 * @returns {{ entry?: BootEntry, malformed: boolean }} Parsed entry. An entry
 *   whose device path is damaged is returned together with `malformed`.
 */
export function parseBootVariable(number, contents) {
  const buffer = Buffer.from(contents);
  // Prefix (4), load option attributes (4), path list length (2).
  if (buffer.length < 10 || buffer.length > MAX_VARIABLE_BYTES) {
    return { malformed: true };
  }

  const attributes = buffer.readUInt32LE(4);
  const pathLength = buffer.readUInt16LE(8);
  let end = 10;
  while (end + 2 <= buffer.length && buffer.readUInt16LE(end) !== 0) {
    end += 2;
  }
  const pathStart = end + 2;
  if (pathStart + pathLength > buffer.length) {
    return { malformed: true };
  }

  const { kinds, macAddress, malformed } = parseDevicePath(
    buffer.subarray(pathStart, pathStart + pathLength),
  );
  return {
    entry: {
      number: number.toUpperCase(),
      description: buffer.toString("utf16le", 10, end),
      active: (attributes & LOAD_OPTION_ACTIVE) !== 0,
      class: classifyDevicePath(kinds),
      ipVersions: ipVersionsOf(kinds),
      macAddress,
    },
    malformed,
  };
}

/**
 * Parse `BootOrder` or `BootCurrent`: the attribute prefix and 16-bit numbers.
 *
 * @param {Uint8Array} contents File contents.
 * @returns {string[] | undefined} Boot numbers, or undefined when malformed.
 */
export function parseBootNumbers(contents) {
  const buffer = Buffer.from(contents);
  if (
    buffer.length < 4 ||
    buffer.length % 2 !== 0 ||
    buffer.length > 4 + MAX_BOOT_ORDER_ENTRIES * 2
  ) {
    return undefined;
  }
  const numbers = [];
  for (let offset = 4; offset < buffer.length; offset += 2) {
    numbers.push(formatBootNumber(buffer.readUInt16LE(offset)));
  }
  return numbers;
}

function formatBootNumber(value) {
  return value.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Read the UEFI boot configuration from efivarfs.
 *
 * @param {string} efiRoot Usually `/sys/firmware/efi`.
 * @param {string[]} observedFiles Mutable list of successfully observed files.
 * @returns {UefiBoot} Boot configuration.
 */
export function readUefiBoot(efiRoot, observedFiles) {
  if (!safeExistsSync(efiRoot)) {
    return {
      present: false,
      entries: [],
      entriesComplete: false,
      reasons: ["no-uefi"],
    };
  }

  const efivars = join(efiRoot, "efivars");
  const names = safeReaddirSync(efivars);
  if (!names.length) {
    return {
      present: true,
      entries: [],
      entriesComplete: false,
      reasons: ["efivars-unavailable"],
    };
  }

  const reasons = new Set();
  const readVariable = (name) => {
    const filePath = join(efivars, name);
    const contents = safeReadFileSync(filePath, {
      encoding: null,
      maxBytes: MAX_VARIABLE_BYTES + 1,
    });
    if (contents === undefined) {
      reasons.add("unreadable-variable");
      return undefined;
    }
    observedFiles.push(filePath);
    return contents;
  };
  const readNumbers = (variable) => {
    const name = `${variable}-${EFI_GLOBAL_VARIABLE_GUID}`;
    if (!names.includes(name)) {
      reasons.add(variable === "BootOrder" ? "no-boot-order" : "no-boot-current");
      return undefined;
    }
    const contents = readVariable(name);
    const numbers = contents && parseBootNumbers(contents);
    if (contents && !numbers?.length) {
      reasons.add("malformed-variable");
      return undefined;
    }
    return numbers;
  };

  const bootOrder = readNumbers("BootOrder");
  const bootCurrent = readNumbers("BootCurrent")?.[0];

  const files = new Map();
  for (const name of [...names].sort()) {
    const number = BOOT_ENTRY_FILE.exec(name)?.[1].toUpperCase();
    if (number && !files.has(number)) {
      files.set(number, name);
    }
  }
  // Entries the firmware will use come first, so the limit drops unused ones.
  const numbers = [
    ...new Set(compact([bootCurrent, ...(bootOrder ?? []), ...files.keys()])),
  ].filter((number) => files.has(number));

  let entriesComplete = numbers.length <= MAX_BOOT_ENTRIES;
  if (!entriesComplete) {
    reasons.add("entry-limit");
  }
  const entries = [];
  for (const number of numbers.slice(0, MAX_BOOT_ENTRIES)) {
    const contents = readVariable(files.get(number));
    const parsed = contents && parseBootVariable(number, contents);
    if (parsed?.entry) {
      entries.push(parsed.entry);
    }
    if (parsed?.malformed) {
      reasons.add("malformed-variable");
    }
    if (!parsed || parsed.malformed) {
      entriesComplete = false;
    }
  }

  return {
    present: true,
    source: "efivars",
    entries,
    entriesComplete,
    bootOrder,
    bootCurrent,
    reasons: [...reasons],
  };
}

/**
 * Whether `efibootmgr` could add anything to what efivarfs gave.
 *
 * @param {UefiBoot | undefined} uefiBoot Result of `readUefiBoot`.
 * @returns {boolean} True on a UEFI host where no boot entry could be read.
 */
export function needsEfibootmgr(uefiBoot) {
  return Boolean(
    uefiBoot?.present &&
      !uefiBoot.entries.length &&
      !uefiBoot.entriesComplete,
  );
}

/**
 * Parse `efibootmgr -v` output.
 *
 * @param {string} stdout Command stdout.
 * @returns {UefiBoot} Boot configuration.
 */
export function parseEfibootmgr(stdout) {
  const entries = new Map();
  const reasons = new Set();
  let bootOrder;
  let bootCurrent;
  let entriesComplete = true;

  for (const line of stdout.split(/\r?\n/u)) {
    const order = /^BootOrder:\s*([0-9A-Fa-f,\s]+)$/u.exec(line);
    if (order) {
      bootOrder ??= order[1]
        .split(",")
        .map((entry) => entry.trim().toUpperCase())
        .filter((entry) => /^[0-9A-F]{4}$/u.test(entry))
        .slice(0, MAX_BOOT_ORDER_ENTRIES);
      continue;
    }
    const current = /^BootCurrent:\s*([0-9A-Fa-f]{4})\s*$/u.exec(line);
    if (current) {
      bootCurrent ??= current[1].toUpperCase();
      continue;
    }
    const match = /^Boot([0-9A-Fa-f]{4})([* ])\s?(.*)$/u.exec(line);
    const number = match?.[1].toUpperCase();
    if (!match || entries.has(number)) {
      continue;
    }
    if (entries.size >= MAX_BOOT_ENTRIES) {
      entriesComplete = false;
      reasons.add("entry-limit");
      break;
    }
    const [description, ...rest] = match[3].split("\t");
    const { kinds, macAddress } = parseDevicePathText(rest.join("\t"));
    entries.set(number, {
      number,
      description,
      active: match[2] === "*",
      class: classifyDevicePath(kinds),
      ipVersions: ipVersionsOf(kinds),
      macAddress,
    });
  }

  if (!bootOrder?.length) {
    reasons.add("no-boot-order");
    bootOrder = undefined;
  }
  if (!bootCurrent) {
    reasons.add("no-boot-current");
  }
  return {
    present: true,
    source: "efibootmgr",
    entries: [...entries.values()],
    entriesComplete,
    bootOrder,
    bootCurrent,
    reasons: [...reasons],
  };
}

function parseDevicePathText(text) {
  // A file name may contain anything, so it must not be read as nodes.
  const path = text
    .slice(0, MAX_VARIABLE_BYTES)
    .replace(/File\([^)]*\)/gu, "File()");
  const kinds = new Set();
  for (const [, name] of path.matchAll(/(?:^|[/,])([A-Za-z0-9]+)\(/gu)) {
    const kind = DEVICE_PATH_TEXT_KINDS[name.toLowerCase()];
    if (kind) {
      kinds.add(kind);
    }
  }
  if (/(?:^|\/)BBS\(Network,/iu.test(path)) {
    kinds.add("bbs-network");
  }
  const mac = /(?:^|\/)MAC\(([0-9A-Fa-f]{12})/u.exec(path)?.[1];
  return { kinds, macAddress: mac ? formatMac(mac) : undefined };
}

/**
 * Prepare a boot entry description for the BOM.
 *
 * Control, format and unassigned characters are removed. A URI is dropped
 * together with everything after it, whatever the redaction policy, because it
 * may carry credentials. MAC addresses, long hex runs and serial numbers known
 * from other sources follow the normal redaction policy: firmware commonly
 * puts them in the descriptions it generates.
 *
 * @param {string} description Raw description.
 * @param {string[]} serials Serial numbers seen elsewhere on this host.
 * @param {{ includeSensitiveIdentifiers?: boolean }} options Redaction options.
 * @returns {string} Description, at most 128 characters.
 */
export function cleanBootDescription(description, serials, options) {
  let text = String(description ?? "")
    .replace(/[\t\r\n\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\p{C}/gu, "");
  if (text.length > MAX_DESCRIPTION_SCAN) {
    // Drop the word at the cut, which may be part of an identifier.
    text = text.slice(0, MAX_DESCRIPTION_SCAN).replace(/\S+$/u, "");
  }
  const redact = (match) => redactIdentifier(match, options);
  text = text
    .replace(/[a-z][a-z0-9+.-]*:\/\/.*$/iu, "redacted-uri")
    .replace(
      // The lookbehind keeps the label "MAC" from being read as hex digits.
      /(?<!M(?=AC)|MA(?=C))(?:(?:[0-9a-f]{2}[:-]){5,}[0-9a-f]{2}|[0-9a-f]{12,})/giu,
      redact,
    );
  for (const serial of serials) {
    text = text.replace(
      new RegExp(serial.replace(/[\\^$.*+?()[\]{}|/-]/gu, "\\$&"), "giu"),
      redact,
    );
  }
  return [...text.replace(/\s+/gu, " ").trim()]
    .slice(0, MAX_DESCRIPTION_LENGTH)
    .join("");
}

/**
 * Keep the serial numbers worth looking for in a description.
 *
 * @param {unknown[]} values Candidate serial numbers.
 * @returns {string[]} Distinct serial numbers, longest first.
 */
function usableSerials(values) {
  return [
    ...new Set(
      values
        .filter((value) => typeof value === "string")
        .map((value) => value.trim())
        .filter(
          (value) =>
            value.length >= MIN_SERIAL_LENGTH && !isPlaceholderIdentity(value),
        ),
    ),
  ].sort((left, right) => right.length - left.length);
}

/**
 * Build the boot properties of the system firmware component.
 *
 * A `false` summary value is only written when the data proves it. When an
 * entry could not be read, the property is left out instead.
 *
 * @param {UefiBoot | undefined} uefiBoot Boot configuration.
 * @param {unknown[]} serials Serial numbers seen elsewhere on this host.
 * @param {{ includeSensitiveIdentifiers?: boolean }} options Redaction options.
 * @returns {object[]} Properties.
 */
export function createUefiBootProperties(uefiBoot, serials, options) {
  if (!uefiBoot) {
    return [];
  }
  const { entries, entriesComplete, bootOrder, bootCurrent, reasons } =
    uefiBoot;
  const reasonText = reasons.length ? reasons.join(", ") : undefined;
  if (!uefiBoot.present || (!entries.length && !entriesComplete)) {
    return compact([
      createProperty("cdx:hbom:uefiBootStatus", "unavailable"),
      createProperty("cdx:hbom:uefiBootStatusReason", reasonText),
    ]);
  }

  const positionOf = (number) => {
    const index = bootOrder?.indexOf(number) ?? -1;
    return index === -1 ? undefined : index + 1;
  };
  const network = entries.filter((entry) => entry.class.startsWith("network-"));
  const active = network.filter((entry) => entry.active);
  const currentPosition = positionOf(bootCurrent);
  const beforeCurrent = active.some(
    (entry) => positionOf(entry.number) < currentPosition,
  );
  const currentEntry = entries.find((entry) => entry.number === bootCurrent);
  const whenProven = (value, known = entriesComplete) =>
    value || known ? value : undefined;
  const descriptionSerials = usableSerials(serials);

  return compact([
    createProperty(
      "cdx:hbom:uefiBootStatus",
      reasons.length ? "partial" : "available",
    ),
    createProperty("cdx:hbom:uefiBootStatusReason", reasonText),
    createProperty("cdx:hbom:uefiBootSource", uefiBoot.source),
    createProperty("cdx:hbom:bootCurrent", bootCurrent),
    createProperty("cdx:hbom:bootOrder", bootOrder?.join(", ")),
    createProperty("cdx:hbom:bootEntryCount", entries.length),
    createProperty(
      "cdx:hbom:networkBootPresent",
      whenProven(network.length > 0),
    ),
    createProperty("cdx:hbom:networkBootActive", whenProven(active.length > 0)),
    createProperty(
      "cdx:hbom:networkBootBeforeCurrent",
      whenProven(
        beforeCurrent,
        entriesComplete && currentPosition !== undefined,
      ),
    ),
    createProperty(
      "cdx:hbom:networkBootCurrent",
      currentEntry ? network.includes(currentEntry) : undefined,
    ),
    createProperty(
      "cdx:hbom:networkBootIpVersions",
      ["IPv4", "IPv6"]
        .filter((version) =>
          network.some((entry) => entry.ipVersions.includes(version)),
        )
        .join(", "),
    ),
    ...entries.map((entry) =>
      createProperty(
        "cdx:hbom:bootEntry",
        JSON.stringify({
          number: entry.number,
          description: cleanBootDescription(
            entry.description,
            descriptionSerials,
            options,
          ),
          active: entry.active,
          order: positionOf(entry.number),
          class: entry.class,
          ipVersions: entry.ipVersions.length ? entry.ipVersions : undefined,
          macAddress: redactIdentifier(entry.macAddress, options),
        }),
      ),
    ),
  ]);
}

/**
 * Normalize a GUID to lower case without braces.
 *
 * @param {unknown} value Candidate GUID.
 * @returns {string | undefined} Canonical GUID or undefined.
 */
function normalizeGuid(value) {
  const match =
    /^\{?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\}?$/iu.exec(
      typeof value === "string" ? value.trim() : "",
    );
  return match?.[1].toLowerCase();
}

/**
 * Parse an unsigned 32-bit number written in decimal.
 *
 * @param {unknown} value Candidate number.
 * @returns {number | undefined} Number or undefined.
 */
function parseUint32(value) {
  const text = String(value ?? "").trim();
  if (!/^\d{1,10}$/u.test(text)) {
    return undefined;
  }
  const number = Number(text);
  return number <= 0xffffffff ? number : undefined;
}

/**
 * Read `/sys/firmware/efi/esrt/entries`, which only root can read.
 *
 * @param {string} efiRoot Usually `/sys/firmware/efi`.
 * @param {string[]} observedFiles Mutable list of successfully observed files.
 * @returns {EsrtEntry[]} Readable entries.
 */
export function readEsrtEntries(efiRoot, observedFiles) {
  const basePath = join(efiRoot, "esrt", "entries");
  const names = safeReaddirSync(basePath)
    .filter((name) => /^entry\d{1,4}$/u.test(name))
    .sort((left, right) => Number(left.slice(5)) - Number(right.slice(5)))
    .slice(0, MAX_ESRT_ENTRIES);

  return compact(
    names.map((name) => {
      const read = (field) => {
        const filePath = join(basePath, name, field);
        const value = safeReadFileSync(filePath);
        if (typeof value === "string") {
          observedFiles.push(filePath);
        }
        return value;
      };
      const guid = normalizeGuid(read("fw_class"));
      if (!guid) {
        return undefined;
      }
      return {
        guid,
        type: parseUint32(read("fw_type")),
        version: parseUint32(read("fw_version"))?.toString(),
        lowestSupportedVersion: parseUint32(
          read("lowest_supported_fw_version"),
        )?.toString(),
        lastAttemptVersion: parseUint32(
          read("last_attempt_version"),
        )?.toString(),
        lastAttemptStatus: parseUint32(read("last_attempt_status")),
      };
    }),
  );
}

function fwupdGuids(device) {
  return compact([device?.guid].flat().map(normalizeGuid));
}

/**
 * Pick the fwupd device and the ESRT entry that describe the system firmware.
 *
 * fwupd's `uefi_capsule` plugin (`uefi` before fwupd 1.5) lists one device for
 * each ESRT entry, so a dock or a management engine can appear next to the
 * system firmware. fwupd names the system firmware device and gives it the
 * `computer` icon from the ESRT type.
 *
 * @param {Array<Record<string, unknown>>} fwupdDevices Parsed fwupd devices.
 * @param {EsrtEntry[]} esrtEntries ESRT entries.
 * @returns {{ device?: Record<string, unknown>, esrt?: EsrtEntry }} System firmware records.
 */
export function selectSystemFirmware(fwupdDevices, esrtEntries) {
  const capsules = fwupdDevices.filter((device) =>
    ["uefi_capsule", "uefi"].includes(device.plugin),
  );
  const systemEntries = esrtEntries.filter((entry) => entry.type === 1);
  const device =
    capsules.find((candidate) =>
      systemEntries.some((entry) => fwupdGuids(candidate).includes(entry.guid)),
    ) ??
    capsules.find((candidate) => candidate.name === "System Firmware") ??
    capsules.find((candidate) =>
      [candidate.icons].flat().includes("computer"),
    );
  const guids = fwupdGuids(device);
  return {
    device,
    esrt:
      systemEntries.find((entry) => guids.includes(entry.guid)) ??
      systemEntries[0],
  };
}

/**
 * Build the ESRT properties of the system firmware component.
 *
 * fwupd is the primary source. Each value is followed by a `...Source`
 * property, and values that differ are both recorded in `esrtMismatch`.
 *
 * @param {Record<string, unknown> | undefined} device fwupd system firmware device.
 * @param {EsrtEntry | undefined} esrt ESRT system firmware entry.
 * @returns {object[]} Properties.
 */
export function createEsrtProperties(device, esrt) {
  if (!device && !esrt) {
    return [];
  }
  const guids = fwupdGuids(device);
  // fwupd can add GUIDs it derives from instance IDs. Those are version 5
  // UUIDs, so another version is preferred when the ESRT is not readable.
  const fwupdGuid =
    guids.find((guid) => guid === esrt?.guid) ??
    guids.find((guid) => guid[14] !== "5") ??
    guids[0];
  const fwupdVersion = (raw, formatted) =>
    (parseUint32(raw) ?? parseUint32(formatted))?.toString();
  const fwupdStatus = Object.hasOwn(
    FWUPD_LAST_ATTEMPT_STATES,
    String(device?.updateState),
  )
    ? FWUPD_LAST_ATTEMPT_STATES[String(device.updateState)]
    : undefined;
  const esrtStatus =
    esrt?.lastAttemptStatus === undefined
      ? undefined
      : (ESRT_LAST_ATTEMPT_STATUSES[esrt.lastAttemptStatus] ??
        `0x${esrt.lastAttemptStatus.toString(16)}`);
  // fwupd only tells success from failure. When both sources report a failure
  // they agree, and the ESRT names its cause.
  const bothFailed =
    fwupdStatus?.startsWith("failed") && esrtStatus && esrtStatus !== "success";

  const mismatches = [];
  const field = (name, fromFwupd, fromEsrt) => {
    const agree = fromFwupd !== undefined && fromFwupd === fromEsrt;
    if (!agree && fromFwupd !== undefined && fromEsrt !== undefined) {
      mismatches.push(
        createProperty(
          "cdx:hbom:esrtMismatch",
          JSON.stringify({ property: name, fwupd: fromFwupd, esrt: fromEsrt }),
        ),
      );
    }
    const value = fromFwupd ?? fromEsrt;
    const source = agree
      ? "fwupd, esrt"
      : fromFwupd !== undefined
        ? "fwupd"
        : "esrt";
    return value === undefined
      ? []
      : [
          createProperty(`cdx:hbom:${name}`, value),
          createProperty(`cdx:hbom:${name}Source`, source),
        ];
  };

  const version = fwupdVersion(device?.versionRaw, device?.version);
  const formatted =
    typeof device?.version === "string" ? device.version.trim() : undefined;
  const properties = [
    ...field("esrtGuid", fwupdGuid, esrt?.guid),
    ...field("esrtVersion", version, esrt?.version),
    ...field(
      "esrtLowestSupportedVersion",
      fwupdVersion(device?.versionLowestRaw, device?.versionLowest),
      esrt?.lowestSupportedVersion,
    ),
    ...field(
      "lastAttemptStatus",
      bothFailed ? esrtStatus : fwupdStatus,
      esrtStatus,
    ),
    ...field("lastAttemptVersion", undefined, esrt?.lastAttemptVersion),
    createProperty(
      "cdx:hbom:esrtFormattedVersion",
      formatted === version ? undefined : formatted,
    ),
  ];
  return compact([...properties, ...mismatches]);
}

/**
 * Parse `fwupdmgr security --json` output.
 *
 * @param {string} stdout Command stdout.
 * @returns {HsiReport} HSI report.
 */
export function parseFwupdSecurityJson(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { reason: "fwupd-unsupported" };
  }
  // The key is HostSecurityAttributes in fwupd 1.7 and 1.8.
  const list = parsed?.SecurityAttributes ?? parsed?.HostSecurityAttributes;
  if (!Array.isArray(list)) {
    return { reason: "fwupd-unsupported" };
  }

  const attributes = compact(
    list.slice(0, MAX_HSI_ATTRIBUTES).map((entry) => {
      const id = entry?.AppstreamId;
      if (typeof id !== "string" || !/^[A-Za-z0-9._-]{1,128}$/u.test(id)) {
        return undefined;
      }
      const flags = Array.isArray(entry.Flags) ? entry.Flags : [];
      const result = entry.HsiResult;
      return {
        id,
        result:
          typeof result === "string" && /^[a-z0-9-]{1,64}$/u.test(result)
            ? result
            : undefined,
        success: flags.includes("success"),
        level: parseUint32(entry.HsiLevel),
        obsoleted: flags.includes("obsoleted"),
        runtimeIssue: flags.includes("runtime-issue"),
      };
    }),
  );
  if (!attributes.length) {
    return { reason: "fwupd-unsupported" };
  }
  return { id: calculateHsi(attributes), attributes };
}

/**
 * Work out the overall HSI string from the attributes.
 *
 * `fwupdmgr security --json` leaves the string out, so this follows
 * `fu_security_attrs_calculate_hsi()` in fwupd: the level is the highest one
 * reached before a level with a failed attribute, and `!` marks a failed
 * runtime check. fwupd's version suffix, such as `(v2.0.20)`, is not added.
 *
 * @param {Array<{ level?: number, success: boolean, obsoleted: boolean, runtimeIssue: boolean }>} attributes HSI attributes.
 * @returns {string} HSI string, for example `HSI:2!`.
 */
function calculateHsi(attributes) {
  const current = attributes.filter((entry) => !entry.obsoleted);
  let hsi = 0;
  for (let level = 1; level <= 5; level += 1) {
    const atLevel = attributes.filter((entry) => entry.level === level);
    if (atLevel.some((entry) => !entry.success && !entry.obsoleted)) {
      break;
    }
    if (atLevel.some((entry) => entry.success)) {
      hsi = level;
    }
  }
  const runtimeIssue = current.some(
    (entry) => entry.runtimeIssue && !entry.success,
  );
  return `HSI:${hsi}${runtimeIssue ? "!" : ""}`;
}

/**
 * Explain why `fwupdmgr security --json` failed.
 *
 * @param {Error & { issue?: string, exitCode?: number, stderr?: string }} error Command failure.
 * @returns {HsiReport | undefined} Report, or undefined for a dry run.
 */
export function hsiReportFromError(error) {
  if (error?.issue === "dry-run") {
    return undefined;
  }
  // An exit code means that fwupdmgr itself ran. Old releases print "Command
  // not found" for a subcommand they do not know.
  if (error?.issue === "missing-command" && error.exitCode === undefined) {
    return { reason: "fwupd-missing" };
  }
  return {
    reason:
      /command not found|unknown option|not supported|not yet complete/iu.test(
        error?.stderr ?? "",
      )
        ? "fwupd-unsupported"
        : "fwupd-failed",
  };
}

/**
 * Build the HSI properties of the system firmware component.
 *
 * @param {HsiReport | undefined} hsi HSI report.
 * @returns {object[]} Properties.
 */
export function createHsiProperties(hsi) {
  if (!hsi) {
    return [];
  }
  if (!hsi.attributes) {
    return compact([
      createProperty("cdx:hbom:hsiStatus", "unavailable"),
      createProperty("cdx:hbom:hsiStatusReason", hsi.reason),
    ]);
  }
  return compact([
    createProperty("cdx:hbom:hsiStatus", "available"),
    createProperty("cdx:hbom:hsiId", hsi.id),
    createProperty(
      "cdx:hbom:hsiFailedAttributes",
      [
        ...new Set(
          hsi.attributes
            .filter((entry) => !entry.success && !entry.obsoleted)
            .map((entry) => entry.id),
        ),
      ].join(", "),
    ),
    ...hsi.attributes.map((entry) =>
      createProperty(
        "cdx:hbom:hsiAttribute",
        JSON.stringify({
          id: entry.id,
          result: entry.result,
          success: entry.success,
          level: entry.level,
          obsoleted: entry.obsoleted || undefined,
        }),
      ),
    ),
  ]);
}
