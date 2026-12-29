import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";

import { safeReadFileSync } from "../src/common/safe.js";
import {
  cleanBootDescription,
  hsiReportFromError,
  needsEfibootmgr,
  parseBootNumbers,
  parseBootVariable,
  parseEfibootmgr,
  parseFwupdSecurityJson,
  readEsrtEntries,
  readUefiBoot,
} from "../src/linux/common/firmware.js";
import {
  buildLinuxHbom,
  parseFwupdmgrDevicesJson,
} from "../src/linux/common/index.js";

const GLOBAL_GUID = "8be4df61-93ca-11d2-aa0d-00e098032b8c";
const SYSTEM_GUID = "52bbf6bf-735d-4281-83ed-9f6848060100";
const MAC = "02005e100001";
const DMI = { bios_vendor: "Example BIOS", bios_version: "V029" };

const fixture = (name) =>
  readFileSync(
    new URL(`./fixtures/linux/amd64/${name}`, import.meta.url),
    "utf8",
  );

// Device path nodes.
function node(type, subtype, data = Buffer.alloc(0)) {
  const header = Buffer.from([type, subtype, 0, 0]);
  header.writeUInt16LE(4 + data.length, 2);
  return Buffer.concat([header, data]);
}
const END = node(0x7f, 0xff);
const pci = node(1, 1, Buffer.from([0, 2]));
const hd = node(4, 1, Buffer.alloc(38));
const file = node(4, 4, Buffer.from("\\EFI\\example\\boot.efi\0", "utf16le"));
const mac = node(3, 11, Buffer.concat([Buffer.from(MAC, "hex"), Buffer.alloc(27)]));
const ipv4 = node(3, 12, Buffer.alloc(23));
const ipv6 = node(3, 13, Buffer.alloc(56));
const uri = node(
  3,
  24,
  Buffer.from("https://user:secret@boot.example/image.efi"),
);
const venHw = node(1, 4, Buffer.alloc(16));

function loadOption(description, nodes, { active = true, extra } = {}) {
  const path = Buffer.concat(nodes);
  const head = Buffer.alloc(10);
  head.writeUInt32LE(7, 0);
  head.writeUInt32LE(active ? 1 : 0, 4);
  head.writeUInt16LE(path.length, 8);
  return Buffer.concat([
    head,
    Buffer.from(`${description}\0`, "utf16le"),
    path,
    extra ?? Buffer.alloc(0),
  ]);
}

function numbers(...values) {
  const buffer = Buffer.alloc(4 + values.length * 2);
  buffer.writeUInt32LE(7, 0);
  values.forEach((value, index) => buffer.writeUInt16LE(value, 4 + index * 2));
  return buffer;
}

/** Run a callback against a temporary EFI directory. */
function withEfi(variables, callback) {
  const root = mkdtempSync(join(tmpdir(), "cdx-efi-")).replaceAll("\\", "/");
  try {
    mkdirSync(join(root, "efivars"));
    for (const [name, contents] of Object.entries(variables)) {
      writeFileSync(join(root, "efivars", `${name}-${GLOBAL_GUID}`), contents);
    }
    return callback(root);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

const readBoot = (variables) =>
  withEfi(variables, (root) => readUefiBoot(root, []));

function build(sources, options = {}) {
  const bom = buildLinuxHbom({
    architecture: "amd64",
    sources: { dmiInfo: DMI, ...sources },
    ...options,
  });
  const firmware = bom.components.filter(
    (component) => component.type === "firmware",
  );
  assert.ok(firmware.length <= 1);
  const values = (name) =>
    (firmware[0]?.properties ?? [])
      .filter((property) => property.name === `cdx:hbom:${name}`)
      .map((property) => property.value);
  return {
    bom,
    firmware: firmware[0],
    values,
    value: (name) => values(name)[0],
    entries: () => values("bootEntry").map((entry) => JSON.parse(entry)),
  };
}

const PXE_HOST = {
  BootOrder: numbers(1, 3, 2, 4),
  BootCurrent: numbers(3),
  Boot0001: loadOption(
    "UEFI: PXE IPv4 Example Controller 02005E100001",
    [pci, mac, ipv4, END],
    { extra: Buffer.from("0000424f", "hex") },
  ),
  Boot0002: loadOption(
    "UEFI: PXE IPv6 Example Controller",
    [pci, mac, ipv6, END],
    { active: false },
  ),
  Boot0003: loadOption("Ubuntu", [hd, file, END]),
  Boot0004: loadOption("Windows Boot Manager", [venHw, END], { active: false }),
};

test("a disk-only host proves that no network boot entry exists", () => {
  const uefiBoot = readBoot({
    BootOrder: numbers(3, 0),
    BootCurrent: numbers(3),
    Boot0000: loadOption("Windows Boot Manager", [venHw, END], {
      active: false,
    }),
    Boot0003: loadOption("Ubuntu", [hd, file, END]),
    BootOptionSupport: Buffer.alloc(8),
  });
  const { value, values, entries } = build({ uefiBoot });

  assert.equal(value("uefiBootStatus"), "available");
  assert.equal(value("uefiBootSource"), "efivars");
  assert.equal(value("bootCurrent"), "0003");
  assert.equal(value("bootOrder"), "0003, 0000");
  assert.equal(value("bootEntryCount"), "2");
  for (const name of ["Present", "Active", "BeforeCurrent", "Current"]) {
    assert.equal(value(`networkBoot${name}`), "false", name);
  }
  assert.deepEqual(values("networkBootIpVersions"), []);
  assert.deepEqual(entries(), [
    {
      number: "0003",
      description: "Ubuntu",
      active: true,
      order: 1,
      class: "disk",
    },
    {
      number: "0000",
      description: "Windows Boot Manager",
      active: false,
      order: 2,
      class: "vendor",
    },
  ]);
});

test("IPv4 and IPv6 PXE entries are summarized and MAC addresses redacted", () => {
  const uefiBoot = readBoot(PXE_HOST);
  const { bom, value, entries } = build({ uefiBoot });

  assert.equal(value("networkBootPresent"), "true");
  assert.equal(value("networkBootActive"), "true");
  assert.equal(value("networkBootBeforeCurrent"), "true");
  assert.equal(value("networkBootCurrent"), "false");
  assert.equal(value("networkBootIpVersions"), "IPv4, IPv6");
  const first = entries().find((entry) => entry.number === "0001");
  assert.deepEqual(first, {
    number: "0001",
    description: "UEFI: PXE IPv4 Example Controller redacted:0001",
    active: true,
    order: 1,
    class: "network-pxe",
    ipVersions: ["IPv4"],
    macAddress: "redacted:0:01",
  });
  assert.doesNotMatch(JSON.stringify(bom), /02:?00:?5e:?10:?00/iu);

  const raw = build({ uefiBoot }, { includeSensitiveIdentifiers: true });
  assert.equal(
    raw.entries().find((entry) => entry.number === "0001").macAddress,
    "02:00:5e:10:00:01",
  );
});

test("efibootmgr -v gives the same boot data as the variables", () => {
  const parsed = parseEfibootmgr(fixture("efibootmgr-pxe.txt"));
  const direct = readBoot(PXE_HOST);
  const byNumber = (left, right) => (left.number < right.number ? -1 : 1);

  assert.equal(parsed.source, "efibootmgr");
  assert.deepEqual(parsed.bootOrder, direct.bootOrder);
  assert.equal(parsed.bootCurrent, direct.bootCurrent);
  assert.deepEqual(
    parsed.entries.sort(byNumber),
    direct.entries.sort(byNumber),
  );
});

test("efibootmgr output is not misled by file names and names HTTP boot", () => {
  const parsed = parseEfibootmgr(
    [
      "BootOrder: 0000,0001",
      "Boot0000* Odd\tHD(1,GPT,0,0,0)/File(\\EFI\\x/MAC(1)",
      "Boot0001* Web\tPciRoot(0x0)/MAC(02005e100001,1)/IPv4(0.0.0.0)/Uri(http://u:p@h/x)",
    ].join("\n"),
  );
  assert.deepEqual(
    parsed.entries.map((entry) => entry.class),
    ["disk", "network-http"],
  );
  assert.doesNotMatch(JSON.stringify(parsed), /u:p@h/u);
  assert.deepEqual(parsed.reasons, ["no-boot-current"]);
});

test("an HTTP boot entry never exposes its URI", () => {
  const uefiBoot = readBoot({
    BootOrder: numbers(3, 5),
    BootCurrent: numbers(3),
    Boot0003: loadOption("Ubuntu", [hd, file, END]),
    Boot0005: loadOption("HTTP https://user:sec ret@boot.example/a", [
      pci,
      mac,
      ipv4,
      uri,
      END,
    ]),
  });
  for (const includeSensitiveIdentifiers of [false, true]) {
    const { bom, value, entries } = build(
      { uefiBoot },
      { includeSensitiveIdentifiers },
    );
    assert.equal(value("networkBootActive"), "true");
    assert.equal(value("networkBootBeforeCurrent"), "false");
    const entry = entries().find(({ number }) => number === "0005");
    assert.equal(entry.class, "network-http");
    assert.equal(entry.description, "HTTP redacted-uri");
    assert.doesNotMatch(JSON.stringify(bom), /ret@|secret|boot\.example/u);
  }
});

test("a host that booted from the network says so", () => {
  const { value } = build({
    uefiBoot: readBoot({
      BootOrder: numbers(1),
      BootCurrent: numbers(1),
      Boot0001: PXE_HOST.Boot0001,
    }),
  });
  assert.equal(value("networkBootCurrent"), "true");
  assert.equal(value("networkBootBeforeCurrent"), "false");
});

test("an inactive network entry does not count as running before the current one", () => {
  const { value } = build({
    uefiBoot: readBoot({ ...PXE_HOST, BootOrder: numbers(2, 3) }),
  });
  assert.equal(value("networkBootBeforeCurrent"), "false");
  assert.equal(value("networkBootActive"), "true");
});

test("a host without UEFI records that boot data is unavailable", () => {
  const uefiBoot = withEfi({}, (root) => readUefiBoot(join(root, "none"), []));
  // A device tree board has no DMI data, and still gets a firmware component.
  for (const dmiInfo of [DMI, {}]) {
    const { firmware, value, values } = build({ uefiBoot, dmiInfo });
    assert.equal(firmware.type, "firmware");
    assert.equal(value("uefiBootStatus"), "unavailable");
    assert.equal(value("uefiBootStatusReason"), "no-uefi");
    assert.deepEqual(values("networkBootPresent"), []);
  }
  assert.equal(needsEfibootmgr(uefiBoot), false);
});

test("an empty efivars directory asks for the efibootmgr fallback", () => {
  const uefiBoot = readBoot({});
  assert.equal(needsEfibootmgr(uefiBoot), true);
  assert.equal(needsEfibootmgr(readBoot(PXE_HOST)), false);
  const { value } = build({ uefiBoot });
  assert.equal(value("uefiBootStatus"), "unavailable");
  assert.equal(value("uefiBootStatusReason"), "efivars-unavailable");
});

test("damaged variables are contained and never prove an absence", () => {
  const overrun = loadOption("Overrun", [hd, END]);
  overrun.writeUInt16LE(0xffff, 8);
  const badNode = Buffer.from([4, 1, 2, 0]);
  for (const damaged of [
    Buffer.alloc(0),
    Buffer.alloc(9),
    overrun,
    Buffer.alloc(64 * 1024 + 1, 0x41),
    Buffer.alloc(64, 0x41),
    loadOption("Bad node", [badNode]),
    loadOption("Long node", [Buffer.from([4, 1, 0xff, 0xff])]),
    loadOption("Many nodes", Array(200).fill(pci)),
  ]) {
    assert.equal(parseBootVariable("0007", damaged).malformed, true);
    const { value, values } = build({
      uefiBoot: readBoot({
        BootOrder: numbers(3, 7),
        BootCurrent: numbers(3),
        Boot0003: PXE_HOST.Boot0003,
        Boot0007: damaged,
      }),
    });
    assert.equal(value("uefiBootStatus"), "partial");
    assert.equal(value("uefiBootStatusReason"), "malformed-variable");
    for (const name of ["Present", "Active", "BeforeCurrent"]) {
      assert.deepEqual(values(`networkBoot${name}`), [], name);
    }
  }
  assert.equal(parseBootNumbers(Buffer.alloc(7)), undefined);
  assert.equal(parseBootNumbers(Buffer.alloc(4 + 2 * 1025)), undefined);
});

test("the number of boot entries is limited and used entries are kept", () => {
  const variables = {
    BootOrder: numbers(0xffff),
    BootCurrent: numbers(0xffff),
    BootFFFF: PXE_HOST.Boot0001,
  };
  for (let index = 0; index < 300; index += 1) {
    const number = index.toString(16).toUpperCase().padStart(4, "0");
    variables[`Boot${number}`] = PXE_HOST.Boot0003;
  }
  const { value } = build({ uefiBoot: readBoot(variables) });
  assert.equal(value("bootEntryCount"), "256");
  assert.equal(value("uefiBootStatusReason"), "entry-limit");
  assert.equal(value("networkBootCurrent"), "true");
});

test("unreadable variables are reported", {
  skip:
    process.platform === "win32" || process.getuid?.() === 0
      ? "needs POSIX permissions"
      : false,
}, () => {
  const uefiBoot = withEfi(PXE_HOST, (root) => {
    chmodSync(join(root, "efivars", `Boot0001-${GLOBAL_GUID}`), 0);
    return readUefiBoot(root, []);
  });
  const { value } = build({ uefiBoot });
  assert.equal(value("uefiBootStatus"), "partial");
  assert.equal(value("uefiBootStatusReason"), "unreadable-variable");
  assert.equal(value("bootEntryCount"), "3");
});

test("device paths are classified by their nodes", () => {
  const classify = (...nodes) =>
    parseBootVariable("0000", loadOption("x", [...nodes, END])).entry.class;
  assert.equal(classify(pci, node(3, 23, Buffer.alloc(12))), "disk");
  assert.equal(classify(file), "disk");
  assert.equal(classify(pci, node(3, 5, Buffer.alloc(2)), mac, ipv4), "network-pxe");
  assert.equal(classify(node(5, 1, Buffer.from([6, 0, 0, 0]))), "network-pxe");
  assert.equal(classify(mac, ipv4, node(3, 19, Buffer.alloc(14))), "other");
  assert.equal(classify(node(3, 10, Buffer.alloc(16))), "vendor");
  assert.equal(classify(node(4, 7), node(4, 6)), "other");
});

test("descriptions lose control characters, identifiers and excess length", () => {
  const clean = (text, serials = [], options = {}) =>
    cleanBootDescription(text, serials, options);
  assert.equal(clean("A\u001b[31mB\u0007\u202eC\u200b\ud800\nD"), "A[31mBC D");
  assert.equal(clean("NIC (MAC:02-00-5E-10-00-01)"), "NIC (MAC:redacted:0-01)");
  assert.equal(clean("NIC MAC02005E100001"), "NIC MACredacted:0001");
  assert.equal(clean("NIC 02\u200b005E100001"), "NIC redacted:0001");
  assert.equal(
    clean("UEFI Example SSD serialexample01", ["SERIALEXAMPLE01"]),
    "UEFI Example SSD redacted:le01",
  );
  assert.equal(clean("x".repeat(5000)), "");
  assert.equal(clean("x ".repeat(5000)).length, 128);
  assert.equal(
    clean("SSD SERIALEXAMPLE01", ["SERIALEXAMPLE01"], {
      includeSensitiveIdentifiers: true,
    }),
    "SSD SERIALEXAMPLE01",
  );
});

test("a disk serial number known to the collector is redacted in descriptions", () => {
  const { bom } = build({
    nvmeControllers: [{ name: "nvme0", serial: "SERIALEXAMPLE01" }],
    uefiBoot: readBoot({
      Boot0000: loadOption("UEFI Example SSD SERIALEXAMPLE01", [hd, END]),
    }),
  });
  assert.doesNotMatch(JSON.stringify(bom), /SERIALEXAMPLE/u);
});

/** Read ESRT entries from a temporary directory. */
function readEsrt(...entries) {
  return withEfi({}, (root) => {
    entries.forEach((entry, index) => {
      const directory = join(root, "esrt", "entries", `entry${index}`);
      mkdirSync(directory, { recursive: true });
      for (const [name, value] of Object.entries(entry)) {
        writeFileSync(join(directory, name), `${value}\n`);
      }
    });
    return readEsrtEntries(root, []);
  });
}

const ESRT_DEVICE = {
  fw_class: "2b7f1c5e-0a3d-4c8e-9f21-7d6e5b4a3c2d",
  fw_type: 2,
  fw_version: 7,
  lowest_supported_fw_version: 1,
  last_attempt_version: 0,
  last_attempt_status: 0,
};
const ESRT_SYSTEM = {
  fw_class: SYSTEM_GUID,
  fw_type: 1,
  fw_version: 29,
  lowest_supported_fw_version: 28,
  last_attempt_version: 29,
  last_attempt_status: 0,
};
const capsuleDevices = () =>
  parseFwupdmgrDevicesJson(fixture("fwupd-devices-capsule.json"));

test("fwupd alone puts the ESRT identity on the firmware component", () => {
  const { bom, firmware, value, values } = build({
    fwupdDevices: capsuleDevices(),
  });

  assert.equal(firmware.version, "V029");
  assert.equal(value("esrtGuid"), SYSTEM_GUID);
  assert.equal(value("esrtVersion"), "29");
  assert.equal(value("esrtLowestSupportedVersion"), "28");
  assert.equal(value("lastAttemptStatus"), "success");
  for (const name of [
    "esrtGuid",
    "esrtVersion",
    "esrtLowestSupportedVersion",
    "lastAttemptStatus",
  ]) {
    assert.equal(value(`${name}Source`), "fwupd");
  }
  assert.equal(value("plugin"), "uefi_capsule");
  assert.deepEqual(values("esrtFormattedVersion"), []);
  assert.deepEqual(values("esrtMismatch"), []);
  // Other fwupd devices, a second capsule device among them, are unchanged.
  assert.deepEqual(
    bom.components
      .filter((component) =>
        component.properties?.some(
          (property) => property.value === "firmware-device",
        ),
      )
      .map((component) => component.name),
    ["Example NVMe SSD", "TPM", "UEFI Device Firmware"],
  );
});

test("a readable ESRT confirms fwupd and adds the last attempt version", () => {
  const { value, values } = build({
    fwupdDevices: capsuleDevices(),
    esrtEntries: readEsrt(ESRT_DEVICE, ESRT_SYSTEM),
  });
  assert.equal(value("esrtVersion"), "29");
  assert.equal(value("esrtGuidSource"), "fwupd, esrt");
  assert.equal(value("esrtVersionSource"), "fwupd, esrt");
  assert.equal(value("lastAttemptStatusSource"), "fwupd, esrt");
  assert.equal(value("lastAttemptVersion"), "29");
  assert.equal(value("lastAttemptVersionSource"), "esrt");
  assert.deepEqual(values("esrtMismatch"), []);
});

test("the ESRT is enough without fwupd", () => {
  const { value } = build({
    dmiInfo: {},
    esrtEntries: readEsrt(ESRT_DEVICE, {
      ...ESRT_SYSTEM,
      last_attempt_status: 6,
    }),
  });
  assert.equal(value("esrtGuid"), SYSTEM_GUID);
  assert.equal(value("esrtVersionSource"), "esrt");
  assert.equal(value("lastAttemptStatus"), "power-event-ac-not-connected");
});

test("values that differ between fwupd and the ESRT are both recorded", () => {
  const { value, values } = build({
    fwupdDevices: capsuleDevices(),
    esrtEntries: readEsrt({
      ...ESRT_SYSTEM,
      fw_version: 30,
      last_attempt_status: 0x1001,
    }),
  });
  assert.equal(value("esrtVersion"), "29");
  assert.equal(value("esrtVersionSource"), "fwupd");
  assert.deepEqual(
    values("esrtMismatch").map((entry) => JSON.parse(entry)),
    [
      { property: "esrtVersion", fwupd: "29", esrt: "30" },
      { property: "lastAttemptStatus", fwupd: "success", esrt: "0x1001" },
    ],
  );
});

test("a formatted fwupd version is kept beside the decimal one", () => {
  const [device] = capsuleDevices().slice(-1);
  const formatted = { ...device, version: "0.1.2", versionRaw: 258 };
  const { value } = build({
    fwupdDevices: [{ ...formatted, updateState: 3 }],
    esrtEntries: readEsrt({
      ...ESRT_SYSTEM,
      fw_version: 258,
      last_attempt_status: 5,
    }),
  });
  assert.equal(value("esrtVersion"), "258");
  assert.equal(value("esrtFormattedVersion"), "0.1.2");
  // fwupd only knows that the attempt failed; the ESRT says why.
  assert.equal(value("lastAttemptStatus"), "authentication-error");
  assert.equal(value("lastAttemptStatusSource"), "fwupd, esrt");

  const noRaw = build({
    fwupdDevices: [{ ...formatted, versionRaw: undefined }],
  });
  assert.deepEqual(noRaw.values("esrtVersion"), []);
  assert.equal(noRaw.value("esrtFormattedVersion"), "0.1.2");
});

test("HSI attributes from an AMD host are recorded", () => {
  const { value, values } = build({
    hsi: parseFwupdSecurityJson(fixture("fwupd-security-amd.json")),
  });
  assert.equal(value("hsiStatus"), "available");
  // The string that this host's fwupd daemon reported.
  assert.equal(value("hsiId"), "HSI:2!");
  const attributes = values("hsiAttribute").map((entry) => JSON.parse(entry));
  assert.equal(attributes.length, 27);
  assert.deepEqual(
    attributes.find((entry) => entry.id === "org.fwupd.hsi.Uefi.SecureBoot"),
    {
      id: "org.fwupd.hsi.Uefi.SecureBoot",
      result: "not-enabled",
      success: false,
    },
  );
  const failed = value("hsiFailedAttributes").split(", ");
  assert.ok(failed.includes("org.fwupd.hsi.Uefi.SecureBoot"));
  assert.ok(!failed.includes("org.fwupd.hsi.Amd.SpiWriteProtection"));
});

test("HSI attributes of a recorded Intel host match fwupd", () => {
  // Written by fwupd 2.0.20 from the ThinkPad P1 recording that fwupd ships
  // for its own tests, which is why it has a HostEmulation attribute.
  const { value, values } = build({
    hsi: parseFwupdSecurityJson(fixture("fwupd-security-intel-p1.json")),
  });
  // The string that fwupd itself gave for this recording.
  assert.equal(value("hsiId"), "HSI:2!");
  const attributes = values("hsiAttribute").map((entry) => JSON.parse(entry));
  assert.equal(attributes.length, 31);
  assert.deepEqual(
    attributes.find((entry) => entry.id === "org.fwupd.hsi.IntelBootguard.Acm"),
    {
      id: "org.fwupd.hsi.IntelBootguard.Acm",
      result: "valid",
      success: true,
      level: 2,
    },
  );
  assert.equal(
    value("hsiFailedAttributes"),
    [
      "HostEmulation",
      "Cet.Enabled",
      "PrebootDma",
      "SuspendToIdle",
      "SuspendToRam",
      "EncryptedRam",
    ]
      .map((name) => `org.fwupd.hsi.${name}`)
      .join(", "),
  );
});

test("HSI attributes from an Intel host with the older key are recorded", () => {
  const { value, values } = build({
    hsi: parseFwupdSecurityJson(fixture("fwupd-security-intel.json")),
  });
  assert.equal(value("hsiId"), "HSI:2");
  assert.ok(
    values("hsiAttribute").includes(
      '{"id":"org.fwupd.hsi.Spi.Ble","result":"enabled","success":true,"level":1}',
    ),
  );
  assert.equal(
    value("hsiFailedAttributes"),
    "org.fwupd.hsi.IntelBootguard.Policy, org.fwupd.hsi.SuspendToRam, org.fwupd.hsi.EncryptedRam",
  );
});

test("a missing, old or failing fwupd is named", () => {
  const cases = [
    [{ issue: "missing-command" }, "fwupd-missing"],
    [
      { issue: "missing-command", exitCode: 1, stderr: "Command not found" },
      "fwupd-unsupported",
    ],
    [
      {
        issue: "command-error",
        exitCode: 1,
        stderr: "The HSI specification is not yet complete.",
      },
      "fwupd-unsupported",
    ],
    [{ issue: "timeout" }, "fwupd-failed"],
  ];
  for (const [error, reason] of cases) {
    const { value } = build({ hsi: hsiReportFromError(error) });
    assert.equal(value("hsiStatus"), "unavailable");
    assert.equal(value("hsiStatusReason"), reason);
  }
  for (const stdout of ["", "Host Security ID: HSI:1", "{}", "null"]) {
    assert.deepEqual(parseFwupdSecurityJson(stdout), {
      reason: "fwupd-unsupported",
    });
  }
  assert.equal(hsiReportFromError({ issue: "dry-run" }), undefined);
});

test("safeReadFileSync stops at maxBytes", () => {
  withEfi({ Boot0000: Buffer.alloc(100, 1) }, (root) => {
    const path = join(root, "efivars", `Boot0000-${GLOBAL_GUID}`);
    const read = (maxBytes) =>
      safeReadFileSync(path, { encoding: null, maxBytes });
    assert.equal(read(10).length, 10);
    assert.equal(read(1000).length, 100);
    assert.equal(
      safeReadFileSync(`${path}x`, { encoding: null, maxBytes: 1 }),
      undefined,
    );
  });
});
