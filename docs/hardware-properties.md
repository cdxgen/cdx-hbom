# Custom properties

`cdx-hbom` emits **official CycloneDX 1.7 JSON documents** and carries hardware-specific detail via custom `properties`.

All currently emitted custom property names use the `cdx:hbom:` prefix. This page is intended to describe the properties emitted by the current source tree, including Darwin camera/APFS enrichment, the newer Linux sensor, TPM, NVMe, MMC, graphics, and audio fields, and the Windows CIM collector fields.

## Document-level properties

These properties appear at the BOM top level in `properties`.

| Property                                   | Meaning                                                        | Example                                              |
| ------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------- |
| `cdx:hbom:targetPlatform`                  | Host operating system family that was inspected                | `darwin`                                             |
| `cdx:hbom:targetArchitecture`              | Host CPU architecture                                          | `arm64`                                              |
| `cdx:hbom:identifierPolicy`                | Identifier privacy mode used for the document                  | `redacted-by-default`                                |
| `cdx:hbom:collectorProfile`                | Collector profile / target flavor                              | `darwin-arm64-v1`                                    |
| `cdx:hbom:osName`                          | Operating system name observed during collection               | `Ubuntu`                                             |
| `cdx:hbom:osVersion`                       | Operating system version observed during collection            | `24.04`                                              |
| `cdx:hbom:evidence:fileCount`              | Number of files read during collection                         | `12`                                                 |
| `cdx:hbom:evidence:file`                   | A file read during collection                                  | `/proc/cpuinfo`                                      |
| `cdx:hbom:evidence:commandCount`           | Number of commands used during collection                      | `6`                                                  |
| `cdx:hbom:evidence:command`                | A command used during collection                               | `lscpu-json,cpu-memory,lscpu -J`                     |
| `cdx:hbom:evidence:commandDiagnosticCount` | Number of optional command diagnostics captured                | `2`                                                  |
| `cdx:hbom:evidence:commandDiagnostic`      | JSON-serialized skipped-command diagnostic with issue and hint | `{"id":"drm-info-json","issue":"permission-denied"}` |
| `cdx:hbom:architectureSource`              | Windows: where the emitted architecture came from (`Win32_Processor` or the collector process) | `Win32_Processor`                    |
| `cdx:hbom:collectorProcessArchitecture`    | Windows: collector process architecture when emulation makes it differ from the detected architecture | `amd64` |
| `cdx:hbom:evidence:powershellVersion`      | Windows: PowerShell version of the CIM run (envelope `psVersion`) | `5.1.26100.9457`                                  |
| `cdx:hbom:evidence:languageMode`           | Windows: PowerShell language mode of the CIM run (envelope `languageMode`) | `FullLanguage`                              |
| `cdx:hbom:evidence:elevated`               | Windows: whether the CIM batch ran elevated (envelope `elevated`) | `true`                                             |

## Metadata component properties

These properties commonly appear on `metadata.component`, which describes the host device itself.

| Property                         | Meaning                                                     |
| -------------------------------- | ----------------------------------------------------------- |
| `cdx:hbom:platform`              | Platform family for the host device                         |
| `cdx:hbom:architecture`          | Host architecture                                           |
| `cdx:hbom:chip`                  | Primary CPU / SoC marketing name                            |
| `cdx:hbom:memory`                | Installed memory summary                                    |
| `cdx:hbom:serialNumber`          | Host serial number, redacted by default                     |
| `cdx:hbom:platformUuid`          | Host platform UUID, redacted by default                     |
| `cdx:hbom:modelNumber`           | Vendor model number / SKU-like identifier                   |
| `cdx:hbom:registryEntryName`     | Low-level Darwin registry entry or hardware node name       |
| `cdx:hbom:boardVendor`           | Mainboard / baseboard vendor                                |
| `cdx:hbom:boardName`             | Mainboard / baseboard product name                          |
| `cdx:hbom:biosVendor`            | Firmware vendor                                             |
| `cdx:hbom:biosVersion`           | Firmware version                                            |
| `cdx:hbom:firmwareDate`          | Firmware release date if reported                           |
| `cdx:hbom:deviceTreeRevision`    | Linux device-tree revision or board revision string         |
| `cdx:hbom:deviceTreeLinuxSerial` | Linux device-tree serial, redacted by default               |
| `cdx:hbom:deviceTreeCompatible`  | Linux device-tree compatible values                         |
| `cdx:hbom:chassisType`           | Host chassis type or form factor                            |
| `cdx:hbom:powerSource`           | Current host power source summary such as `AC` or `Battery` |
| `cdx:hbom:isAcAttached`          | Whether the host currently reports AC power attached        |
| `cdx:hbom:warningLevel`          | Host or battery warning level when available                |
| `cdx:hbom:identifierPolicy`      | Identifier privacy mode applied to the host component       |
| `cdx:hbom:systemFamily`          | Windows: system family (`Win32_ComputerSystem.SystemFamily`) |
| `cdx:hbom:pcSystemType`          | Windows: system type from `Win32_ComputerSystem.PCSystemTypeEx`, such as `desktop` or `slate` |
| `cdx:hbom:hypervisorPresent`     | Windows: whether a hypervisor is present (`Win32_ComputerSystem.HypervisorPresent`) |
| `cdx:hbom:smbiosVersion`         | Windows: SMBIOS version as `major.minor` (`Win32_BIOS.SMBIOSMajorVersion`/`SMBIOSMinorVersion`) |
| `cdx:hbom:vbsStatus`             | Windows: virtualization-based security state from `Win32_DeviceGuard.VirtualizationBasedSecurityStatus` (`off`, `enabled`, `running`) |
| `cdx:hbom:securityServicesConfigured` | Windows: configured VBS services (`Win32_DeviceGuard.SecurityServicesConfigured`), comma-separated: `none`, `credential-guard`, `memory-integrity`, `system-guard-secure-launch`, `smm-firmware-measurement`, `kernel-mode-hardware-enforced-stack-protection`, the same `-audit`, `hypervisor-enforced-paging-translation` |
| `cdx:hbom:securityServicesRunning` | Windows: running VBS services (`Win32_DeviceGuard.SecurityServicesRunning`), same vocabulary |
| `cdx:hbom:codeIntegrityPolicyEnforcement` | Windows: kernel-mode code integrity policy state (`Win32_DeviceGuard.CodeIntegrityPolicyEnforcementStatus`: `off`, `audit`, `enforced`) |
| `cdx:hbom:usermodeCodeIntegrityPolicyEnforcement` | Windows: user-mode code integrity policy state (`UsermodeCodeIntegrityPolicyEnforcementStatus`, same vocabulary) |
| `cdx:hbom:availableSecurityProperties` | Windows: platform security properties available for VBS (`AvailableSecurityProperties`): `hypervisor-support`, `secure-boot`, `dma-protection`, `secure-memory-overwrite`, `nx-protections`, `smm-mitigations`, `mbec-gmet`, `apic-virtualization` |
| `cdx:hbom:requiredSecurityProperties` | Windows: properties VBS requires (`RequiredSecurityProperties`), same vocabulary |
| `cdx:hbom:secureBootEnabled`     | Windows: UEFI Secure Boot state, from `Confirm-SecureBootUEFI` with `--privileged` or from the registry value `SecureBoot\State\UEFISecureBootEnabled` otherwise |
| `cdx:hbom:secureBootSource`      | Windows: `Confirm-SecureBootUEFI` or `registry`, naming where `secureBootEnabled` came from |
| `cdx:hbom:firmwareType`          | Windows: `UEFI`, emitted only when a Secure Boot state could be read (the state lives in UEFI variables); `BIOS` is never inferred |

## Shared component classification property

All hardware inventory components use a schema-valid CycloneDX component `type`, currently usually `device`.
The finer-grained hardware role is recorded with:

| Property                 | Meaning                      | Example                                                                |
| ------------------------ | ---------------------------- | ---------------------------------------------------------------------- |
| `cdx:hbom:hardwareClass` | Hardware role/classification | `processor`, `storage`, `camera`, `network-interface`, `power-adapter`, `memory-module` |

## Common hardware properties

These appear across multiple hardware classes.

| Property                    | Meaning                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `cdx:hbom:vendorId`         | Vendor identifier reported by the platform                           |
| `cdx:hbom:productId`        | Product identifier reported by the platform                          |
| `cdx:hbom:firmwareVersion`  | Firmware version                                                     |
| `cdx:hbom:biosRevision`     | BIOS revision when reported                                          |
| `cdx:hbom:hardwareRevision` | Hardware revision                                                    |
| `cdx:hbom:serialNumber`     | Component serial number, redacted by default                         |
| `cdx:hbom:deviceSerial`     | Device serial number, redacted by default                            |
| `cdx:hbom:address`          | Bluetooth or similar address, redacted by default                    |
| `cdx:hbom:macAddress`       | MAC address, redacted by default                                     |
| `cdx:hbom:connectionState`  | Connected / disconnected state                                       |
| `cdx:hbom:transport`        | Transport medium such as `PCIe`, `USB`, or `Built-in`                |
| `cdx:hbom:subsystem`        | Linux subsystem classification                                       |
| `cdx:hbom:status`           | Device, interface, or power-supply status                            |
| `cdx:hbom:state`            | Controller state or runtime state                                    |
| `cdx:hbom:enabled`          | Whether a feature, connector, or output is enabled                   |
| `cdx:hbom:connected`        | Whether the component is currently connected or online               |
| `cdx:hbom:assetTag`         | Asset tag, redacted by default when identifier redaction applies     |
| `cdx:hbom:driver`           | Kernel or platform driver associated with a device                   |
| `cdx:hbom:kernelModule`     | Kernel module associated with a device                               |
| `cdx:hbom:modalias`         | Linux modalias string                                                |
| `cdx:hbom:locationId`       | Darwin location identifier for a device                              |
| `cdx:hbom:revision`         | Generic device revision string                                       |
| `cdx:hbom:index`            | Linux device index when exported by the subsystem                    |
| `cdx:hbom:roles`            | Reported role list for a multi-role component such as an APFS volume |
| `cdx:hbom:pnpInstanceId`    | Windows: PnP device instance ID (`enumerator\device-id\instance`). The instance segment, which can be a USB serial or a Bluetooth address, is redacted by default |
| `cdx:hbom:present`          | Windows: whether the PnP device is currently present (`Win32_PnPEntity.Present`); phantom devices report `false` |
| `cdx:hbom:driverSigned`     | Windows: whether the bound driver package is signed (`Win32_PnPSignedDriver.IsSigned`) |
| `cdx:hbom:driverSigner`     | Windows: signer of the driver package (`Win32_PnPSignedDriver.Signer`), for example `Microsoft Windows` |
| `cdx:hbom:infName`          | Windows: INF file of the bound driver package (`Win32_PnPSignedDriver.InfName`) |
| `cdx:hbom:problemCode`      | Windows: Device Manager problem code (`Win32_PnPEntity.ConfigManagerErrorCode`), only when non-zero; 22 is "disabled", 28 is "drivers not installed" |
| `cdx:hbom:busReportedName`  | Windows: description reported by the bus or the device itself (`DEVPKEY_Device_BusReportedDeviceDesc`), when it differs from the driver-supplied name |
| `cdx:hbom:locationPath`     | Windows: first `DEVPKEY_Device_LocationPaths` entry, the bus-relative device path such as `PCIROOT(0)#PCI(0300)#USBROOT(0)#USB(2)` |
| `cdx:hbom:hardwareIds`      | Windows: PnP hardware IDs, most specific first, comma-separated; IDs that echo the instance segment are redacted |
| `cdx:hbom:compatibleIds`    | Windows: PnP compatible IDs, comma-separated, redacted the same way |

On Windows every component backed by a PnP device instance carries a
deterministic `bom-ref` of the form `windows-pnp:<enumerator>:<device-id>:<n>`
(lower-cased, `n` the 1-based ordinal among identical enumerator/device-ID
pairs), and `dependencies` follow `DEVPKEY_Device_Parent` with the parent
depending on the child, the same direction as the Linux USB topology. Ancestors
without a component (ACPI nodes, root-enumerated and software devices) are
skipped transitively. USB interface functions (`&MI_xx`) fold into their
composite device as `usbInterfaceCount` and `usbInterfaceDrivers`.

## Processor and memory properties

| Property                            | Meaning                                            |
| ----------------------------------- | -------------------------------------------------- |
| `cdx:hbom:coreCount`                | Reported total core count                          |
| `cdx:hbom:logicalCpuCount`          | Reported logical CPU count                         |
| `cdx:hbom:physicalCpuCount`         | Reported physical CPU count                        |
| `cdx:hbom:socketCount`              | Reported CPU socket count                          |
| `cdx:hbom:threadsPerCore`           | Reported threads per core                          |
| `cdx:hbom:cpuFamily`                | CPU family identifier                              |
| `cdx:hbom:model`                    | CPU model identifier                               |
| `cdx:hbom:stepping`                 | CPU stepping                                       |
| `cdx:hbom:clusterCount`             | Reported CPU cluster count                         |
| `cdx:hbom:coresPerCluster`          | Reported CPU cores per cluster                     |
| `cdx:hbom:numaNodeCount`            | Reported NUMA node count                           |
| `cdx:hbom:addressSizes`             | CPU address size capabilities reported by `lscpu`  |
| `cdx:hbom:byteOrder`                | CPU byte order reported by `lscpu`                 |
| `cdx:hbom:opModes`                  | CPU operating modes such as `32-bit, 64-bit`       |
| `cdx:hbom:minClockMHz`              | Minimum reported CPU frequency in MHz              |
| `cdx:hbom:maxClockMHz`              | Maximum reported CPU frequency in MHz              |
| `cdx:hbom:onlineCpuSet`             | Online CPU set reported by `lscpu`                 |
| `cdx:hbom:offlineCpuSet`            | Offline CPU set reported by `lscpu`                |
| `cdx:hbom:scalingPercent`           | CPU scaling percentage summary                     |
| `cdx:hbom:frequencyDriver`          | CPU frequency driver reported by `cpupower`        |
| `cdx:hbom:availableGovernors`       | CPU frequency governors available on the host      |
| `cdx:hbom:governor`                 | Active CPU frequency governor                      |
| `cdx:hbom:hardwareMinFrequency`     | Hardware minimum CPU frequency capability          |
| `cdx:hbom:hardwareMaxFrequency`     | Hardware maximum CPU frequency capability          |
| `cdx:hbom:policyMinFrequency`       | Current cpufreq policy minimum                     |
| `cdx:hbom:policyMaxFrequency`       | Current cpufreq policy maximum                     |
| `cdx:hbom:boostSupported`           | Whether CPU boost/turbo is supported               |
| `cdx:hbom:boostActive`              | Whether CPU boost/turbo is currently active        |
| `cdx:hbom:maximumFrequency`         | Maximum frequency reported by AMD P-State data     |
| `cdx:hbom:nominalFrequency`         | Nominal CPU frequency reported by `cpupower`       |
| `cdx:hbom:lowestNonLinearFrequency` | Lowest non-linear CPU frequency                    |
| `cdx:hbom:lowestFrequency`          | Lowest CPU frequency reported by `cpupower`        |
| `cdx:hbom:currentFrequencies`       | Current per-policy or sampled CPU frequencies      |
| `cdx:hbom:idleDriver`               | CPU idle driver reported by `cpupower idle-info`   |
| `cdx:hbom:idleGovernor`             | CPU idle governor reported by `cpupower idle-info` |
| `cdx:hbom:idleStateCount`           | Number of CPU idle states                          |
| `cdx:hbom:idleStates`               | Idle-state names reported by `cpupower`            |
| `cdx:hbom:idleStateSummary`         | Idle-state summary including latency and usage     |
| `cdx:hbom:size`                     | Human-readable memory size                         |
| `cdx:hbom:sizeBytes`                | Exact size in bytes                                |
| `cdx:hbom:memoryRangeCount`         | Number of memory ranges reported by `lsmem`        |
| `cdx:hbom:memoryOnlineSize`         | Online memory size reported by `lsmem`             |
| `cdx:hbom:currentClockMHz`          | Windows: current CPU frequency (`Win32_Processor.CurrentClockSpeed`) in MHz |
| `cdx:hbom:l2CacheKiB`               | Windows: L2 cache size (`Win32_Processor.L2CacheSize`) in KiB |
| `cdx:hbom:l3CacheKiB`               | Windows: L3 cache size (`Win32_Processor.L3CacheSize`) in KiB |
| `cdx:hbom:virtualizationFirmwareEnabled` | Windows: firmware virtualization enabled (`Win32_Processor.VirtualizationFirmwareEnabled`) |
| `cdx:hbom:slatSupported`            | Windows: second-level address translation support (`Win32_Processor.SecondLevelAddressTranslationExtensions`) |
| `cdx:hbom:vmMonitorModeExtensions`  | Windows: VM monitor mode extensions (`Win32_Processor.VMMonitorModeExtensions`) |
| `cdx:hbom:socketDesignation`        | Windows: processor socket designation (`Win32_Processor.SocketDesignation`) |
| `cdx:hbom:processorInstanceCount`   | Windows: Win32_Processor instance count when it disagrees with the logical CPU count |
| `cdx:hbom:visibleMemoryBytes`       | Windows: `Win32_ComputerSystem.TotalPhysicalMemory` in bytes |
| `cdx:hbom:memoryModuleCount`        | Windows: number of `Win32_PhysicalMemory` modules installed |
| `cdx:hbom:maxCapacityBytes`         | Windows: memory array maximum capacity (`Win32_PhysicalMemoryArray.MaxCapacityEx`, KiB-based) in bytes |
| `cdx:hbom:memoryErrorCorrection`    | Windows: memory array error correction (`Win32_PhysicalMemoryArray.MemoryErrorCorrection`) |
| `cdx:hbom:memoryType`               | Windows: module memory type name from `Win32_PhysicalMemory.SMBIOSMemoryType` (SMBIOS Table 77) |
| `cdx:hbom:formFactor`               | Windows: module form factor name from `Win32_PhysicalMemory.FormFactor` |
| `cdx:hbom:speedMTs`                 | Windows: module speed (`Win32_PhysicalMemory.Speed`) in MT/s |
| `cdx:hbom:configuredSpeedMTs`       | Windows: configured module clock (`Win32_PhysicalMemory.ConfiguredClockSpeed`) in MT/s |
| `cdx:hbom:configuredVoltageMv`      | Windows: configured module voltage (`Win32_PhysicalMemory.ConfiguredVoltage`) in mV |
| `cdx:hbom:bankLabel`                | Windows: module bank label (`Win32_PhysicalMemory.BankLabel`) |
| `cdx:hbom:deviceLocator`            | Windows: module socket label (`Win32_PhysicalMemory.DeviceLocator`) |

On Darwin the processor component also carries topology facts read from
`sysctl`. Each one is present only when the host answers for its key.

| Property                                         | Source key                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| `cdx:hbom:performanceLevelCount`                 | `hw.nperflevels`                                                    |
| `cdx:hbom:performanceCoreCount`                  | `hw.perflevelN.physicalcpu` of the level named `Performance`        |
| `cdx:hbom:efficiencyCoreCount`                   | `hw.perflevelN.physicalcpu` of the level named `Efficiency`         |
| `cdx:hbom:{performance,efficiency}L1iCacheBytes` | `hw.perflevelN.l1icachesize` of that level                          |
| `cdx:hbom:{performance,efficiency}L1dCacheBytes` | `hw.perflevelN.l1dcachesize` of that level                          |
| `cdx:hbom:{performance,efficiency}L2CacheBytes`  | `hw.perflevelN.l2cachesize` of that level                           |
| `cdx:hbom:cacheLineBytes`                        | `hw.cachelinesize`                                                  |
| `cdx:hbom:l1iCacheBytes`                         | `hw.l1icachesize`, only when `hw.nperflevels` is absent             |
| `cdx:hbom:l1dCacheBytes`                         | `hw.l1dcachesize`, only when `hw.nperflevels` is absent             |
| `cdx:hbom:l2CacheBytes`                          | `hw.l2cachesize`, only when `hw.nperflevels` is absent              |
| `cdx:hbom:l3CacheBytes`                          | `hw.l3cachesize`                                                    |
| `cdx:hbom:armFeatures`                           | `hw.optional.arm.FEAT_*` keys that print 1, sorted, comma-separated |
| `cdx:hbom:targetType`                            | `hw.targettype`, the board target such as `J616s`                   |

Levels are matched by name, not by index, and a level with any other name is
skipped. On Apple Silicon the chip-wide `hw.l1icachesize`, `hw.l1dcachesize`
and `hw.l2cachesize` keys describe a single cluster (the Efficiency cluster on
an M4 Pro), which is why the per-level sizes replace them whenever performance
levels exist.

## Storage, APFS, and NVMe properties

| Property                      | Meaning                                          |
| ----------------------------- | ------------------------------------------------ |
| `cdx:hbom:capacity`           | Human-readable capacity                          |
| `cdx:hbom:capacityBytes`      | Capacity in bytes                                |
| `cdx:hbom:capacityInUse`      | Bytes in use for a volume                        |
| `cdx:hbom:capacityQuota`      | Quota in bytes when reported                     |
| `cdx:hbom:capacityReserve`    | Reserved bytes when reported                     |
| `cdx:hbom:freeBytes`          | Free bytes reported by the platform              |
| `cdx:hbom:busProtocol`        | Bus / interconnect protocol                      |
| `cdx:hbom:smartStatus`        | SMART health summary                             |
| `cdx:hbom:mediaType`          | Media type                                       |
| `cdx:hbom:isInternal`         | Whether the storage is internal                  |
| `cdx:hbom:isRemovable`        | Whether the storage is removable                 |
| `cdx:hbom:isRotational`       | Whether the storage is rotational media          |
| `cdx:hbom:blockSize`          | Block size in bytes                              |
| `cdx:hbom:bsdName`            | Darwin BSD storage name                          |
| `cdx:hbom:deviceTreePath`     | Darwin device-tree path                          |
| `cdx:hbom:wearPercentageUsed` | Flash wear percentage if reported                |
| `cdx:hbom:container`          | Parent container reference for a volume          |
| `cdx:hbom:containerUuid`      | APFS container UUID, redacted by default         |
| `cdx:hbom:volumeUuid`         | APFS or Windows volume UUID, redacted by default |
| `cdx:hbom:physicalStores`     | APFS physical backing stores                     |
| `cdx:hbom:isEncrypted`        | Whether a volume is encrypted                    |
| `cdx:hbom:fileVault`          | Whether FileVault is enabled for a volume        |
| `cdx:hbom:isLocked`           | Whether a volume is locked                       |
| `cdx:hbom:pciAddress`         | PCI address associated with a storage controller |
| `cdx:hbom:namespaceCount`     | Number of NVMe namespaces                        |
| `cdx:hbom:namespaces`         | Namespace identifiers or names                   |
| `cdx:hbom:diskNumber`         | Windows: disk number (`Win32_DiskDrive.Index`, PHYSICALDRIVE*n*) |
| `cdx:hbom:physicalBlockSize`  | Windows: physical sector size (`MSFT_PhysicalDisk.PhysicalSectorSize`) in bytes |
| `cdx:hbom:healthStatus`       | Windows: storage health (`MSFT_PhysicalDisk.HealthStatus`), not SMART |
| `cdx:hbom:operationalStatus`  | Windows: joined CIM operational-status names (`MSFT_PhysicalDisk.OperationalStatus`) |
| `cdx:hbom:fileSystem`         | Windows: volume file system (`Win32_Volume.FileSystem`) |
| `cdx:hbom:mountPoint`         | Windows: volume drive-letter mount point (`Win32_Volume.DriveLetter`) |
| `cdx:hbom:isBootVolume`       | Windows: whether the volume is the boot volume (`Win32_Volume.BootVolume`) |
| `cdx:hbom:isSystemVolume`     | Windows: whether the volume is the system volume (`Win32_Volume.SystemVolume`) |
| `cdx:hbom:protectionStatus`   | Windows: BitLocker protection (`Win32_EncryptableVolume.ProtectionStatus`: `off`, `on`, `unknown`); `isEncrypted` is true for `on`; needs `--privileged` |
| `cdx:hbom:encryptionMethod`   | Windows: BitLocker algorithm (`EncryptionMethod`, the `GetEncryptionMethod` constant names such as `XTS_AES_128`, `AES_256`, `None`, `UNKNOWN`); needs `--privileged` |
| `cdx:hbom:conversionStatus`   | Windows: BitLocker conversion state (`ConversionStatus`: `fully-decrypted`, `fully-encrypted`, `encryption-in-progress`, `decryption-in-progress`, `encryption-paused`, `decryption-paused`); needs `--privileged` |
| `cdx:hbom:bitlockerVolumeType` | Windows: BitLocker volume role (`VolumeType`: `system`, `fixed-disk`, `removable`); needs `--privileged` |
| `cdx:hbom:powerOnHours`       | Windows: hours the disk has been powered on (`MSFT_StorageReliabilityCounter.PowerOnHours`); needs `--privileged`. `wearPercentageUsed` and `temperatureCelsius` come from the same class (`Wear`, `Temperature`) |

## Network and wireless properties

| Property                         | Meaning                                                           |
| -------------------------------- | ----------------------------------------------------------------- |
| `cdx:hbom:mtu`                   | Interface MTU                                                     |
| `cdx:hbom:media`                 | Media selection / negotiated media string                         |
| `cdx:hbom:flags`                 | Interface flag list                                               |
| `cdx:hbom:ipv4Count`             | Number of IPv4 addresses observed                                 |
| `cdx:hbom:ipv6Count`             | Number of IPv6 addresses observed                                 |
| `cdx:hbom:operState`             | Interface operational state such as `up` or `down`                |
| `cdx:hbom:speedMbps`             | Interface speed in Mbps when reported                             |
| `cdx:hbom:duplex`                | Duplex mode                                                       |
| `cdx:hbom:ifindex`               | Interface index                                                   |
| `cdx:hbom:linkType`              | Linux interface/link type                                         |
| `cdx:hbom:busInfo`               | Driver-reported bus location from `ethtool`                       |
| `cdx:hbom:kernelVersion`         | Driver version or kernel version reported by the networking stack |
| `cdx:hbom:supportedPhyModes`     | Wi-Fi PHY modes supported by the adapter                          |
| `cdx:hbom:supportedChannelCount` | Number of supported Wi-Fi channels                                |
| `cdx:hbom:countryCode`           | Wireless country code                                             |
| `cdx:hbom:channel`               | Current wireless channel                                          |
| `cdx:hbom:phyMode`               | Current wireless PHY mode                                         |
| `cdx:hbom:linkRateMbps`          | Current wireless link rate in Mbps                                |
| `cdx:hbom:securityMode`          | Current wireless security mode                                    |
| `cdx:hbom:interfaceName`         | Windows: connection name (`MSFT_NetAdapter.Name`, for example `Ethernet`) |
| `cdx:hbom:driverProvider`        | Windows: driver provider (`MSFT_NetAdapter.DriverProvider`)       |
| `cdx:hbom:driverDate`            | Windows: driver date as `YYYY-MM-DD` (`MSFT_NetAdapter.DriverDate`, `Win32_VideoController.DriverDate`) |
| `cdx:hbom:physicalMedium`        | Windows: NDIS physical medium name (`MSFT_NetAdapter.NdisPhysicalMedium`) |
| `cdx:hbom:adapterType`           | Windows: legacy adapter type (`Win32_NetworkAdapter.AdapterType`) |

## Audio properties

| Property                       | Meaning                                               |
| ------------------------------ | ----------------------------------------------------- |
| `cdx:hbom:transport`           | Audio transport such as built-in or external          |
| `cdx:hbom:inputChannels`       | Number of input channels                              |
| `cdx:hbom:outputChannels`      | Number of output channels                             |
| `cdx:hbom:defaultInput`        | Whether the audio device is the default input         |
| `cdx:hbom:defaultOutput`       | Whether the audio device is the default output        |
| `cdx:hbom:defaultSystemOutput` | Whether the audio device is the default system output |
| `cdx:hbom:sampleRate`          | Single effective sample rate                          |
| `cdx:hbom:sampleRates`         | Multiple supported or observed sample rates           |
| `cdx:hbom:inputSources`        | Input source list                                     |
| `cdx:hbom:outputSources`       | Output source list                                    |
| `cdx:hbom:cardNumber`          | Linux ALSA card number                                |
| `cdx:hbom:cardId`              | Linux ALSA card identifier                            |
| `cdx:hbom:kernelId`            | Linux kernel-facing audio card identifier             |
| `cdx:hbom:longName`            | Extended ALSA card description                        |
| `cdx:hbom:pcmDeviceCount`      | Number of PCM devices attached to a card              |
| `cdx:hbom:deviceNumber`        | Linux PCM device number                               |
| `cdx:hbom:pcmId`               | Linux PCM device identifier                           |
| `cdx:hbom:playbackStreamCount` | Number of playback streams                            |
| `cdx:hbom:captureStreamCount`  | Number of capture streams                             |

## Camera properties

| Property                  | Meaning                                                    |
| ------------------------- | ---------------------------------------------------------- |
| `cdx:hbom:cameraModelId`  | Darwin camera model identifier                             |
| `cdx:hbom:cameraUniqueId` | Darwin camera unique identifier, redacted by default       |
| `cdx:hbom:isVirtual`      | Whether the camera appears to be virtual / software-backed |

## Display, graphics, and video properties

| Property                          | Meaning                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| `cdx:hbom:resolution`             | Resolution summary                                          |
| `cdx:hbom:connectionType`         | Display connection type                                     |
| `cdx:hbom:displaySerialNumber`    | Display serial number, redacted by default                  |
| `cdx:hbom:displayAdapter`         | Parent graphics adapter for a display connector             |
| `cdx:hbom:displayConnector`       | Display connector or output name                            |
| `cdx:hbom:displayConnectorType`   | DRM/KMS connector type such as `HDMI-A` or `DP`             |
| `cdx:hbom:edidVersion`            | EDID version                                                |
| `cdx:hbom:preferredResolution`    | Preferred resolution from EDID                              |
| `cdx:hbom:physicalSize`           | Physical display dimensions                                 |
| `cdx:hbom:manufactureWeek`        | Display manufacture week                                    |
| `cdx:hbom:manufactureYear`        | Display manufacture year                                    |
| `cdx:hbom:connectorCount`         | Number of graphics/display connectors represented           |
| `cdx:hbom:instanceCount`          | Number of Linux device instances grouped into one component |
| `cdx:hbom:index`                  | Linux video / graphics index                                |
| `cdx:hbom:drmConnectorId`         | Numeric DRM/KMS connector identifier                        |
| `cdx:hbom:dpms`                   | DRM/KMS power-management state for a connector              |
| `cdx:hbom:kernelDevices`          | Kernel device node names represented by the component       |
| `cdx:hbom:drmNode`                | DRM device node such as `/dev/dri/card1`                    |
| `cdx:hbom:drmBusType`             | DRM-reported bus type such as `PCI` or `platform`           |
| `cdx:hbom:drmAvailableNodes`      | Number of DRM node types exposed by the adapter             |
| `cdx:hbom:framebufferMinWidth`    | Minimum framebuffer width supported by the adapter          |
| `cdx:hbom:framebufferMaxWidth`    | Maximum framebuffer width supported by the adapter          |
| `cdx:hbom:framebufferMinHeight`   | Minimum framebuffer height supported by the adapter         |
| `cdx:hbom:framebufferMaxHeight`   | Maximum framebuffer height supported by the adapter         |
| `cdx:hbom:ofName`                 | Open Firmware / device-tree name                            |
| `cdx:hbom:ofCompatible`           | Open Firmware compatible values                             |
| `cdx:hbom:modes`                  | Supported display or video modes                            |
| `cdx:hbom:maxBitsPerChannel`      | Maximum bits-per-channel reported for a connector           |
| `cdx:hbom:colorspace`             | Active or supported DRM colorspace selection                |
| `cdx:hbom:contentProtection`      | DRM content-protection state                                |
| `cdx:hbom:crtcId`                 | Current bound CRTC identifier                               |
| `cdx:hbom:clientCapabilities`     | DRM client capabilities supported by the driver             |
| `cdx:hbom:driverDescription`      | Driver-reported graphics description                        |
| `cdx:hbom:driverVersion`          | Driver-reported graphics version                            |
| `cdx:hbom:kernelRelease`          | Kernel release reported by the DRM driver                   |
| `cdx:hbom:variableRefreshEnabled` | Whether VRR is enabled on the connector                     |
| `cdx:hbom:nonDesktop`             | Whether the DRM connector is marked as non-desktop          |
| `cdx:hbom:subpixel`               | DRM connector subpixel layout code                          |
| `cdx:hbom:encoderId`              | Current encoder identifier bound to the connector           |
| `cdx:hbom:encoderIds`             | Encoder identifiers supported by the connector              |
| `cdx:hbom:bitsPerColorChannel`    | Bits-per-color-channel from EDID or connector capabilities  |
| `cdx:hbom:colorFormats`           | Supported pixel/color formats from `edid-decode`            |
| `cdx:hbom:hdrEotf`                | Supported HDR electro-optical transfer functions            |
| `cdx:hbom:refreshRateHz`          | Windows: current refresh rate (`Win32_VideoController.CurrentRefreshRate`); the 0 (default) and 0xFFFFFFFF (optimal) sentinels are omitted |
| `cdx:hbom:bitsPerPixel`           | Windows: current colour depth (`Win32_VideoController.CurrentBitsPerPixel`) |
| `cdx:hbom:adapterRamBytes`        | Windows: video memory (`Win32_VideoController.AdapterRAM`). The class defines it as a uint32, so adapters with 4 GiB or more cannot report their true size |
| `cdx:hbom:isActive`               | Windows: whether the monitor is the active one (`WmiMonitorID.Active`) |

On Windows, `display` components come from the root/wmi `WmiMonitorID`,
`WmiMonitorBasicDisplayParams` and `WmiMonitorConnectionParams` classes joined
on `InstanceName`: `manufacturer` is the three-letter EDID PnP vendor ID as
reported, `productId` and `version` carry the EDID product code, `physicalSize`
is `W x H cm` from the basic display parameters, `manufactureWeek` is omitted
for the documented unknown values 0 and 255, and `connectionType` is the
lower-cased `D3DKMDT_VIDEO_OUTPUT_TECHNOLOGY` name (`hd15`, `hdmi`,
`displayport`, `internal`, ...) with unknown codes passed through raw.

## Bluetooth properties

| Property                     | Meaning                                                          |
| ---------------------------- | ---------------------------------------------------------------- |
| `cdx:hbom:chipset`           | Bluetooth chipset name                                           |
| `cdx:hbom:state`             | Bluetooth controller state                                       |
| `cdx:hbom:supportedServices` | Bluetooth controller supported services                          |
| `cdx:hbom:services`          | Service list for a paired Bluetooth device                       |
| `cdx:hbom:minorType`         | Bluetooth device minor type                                      |
| `cdx:hbom:rssi`              | Signal strength if reported                                      |
| `cdx:hbom:serialNumberLeft`  | Left-side serial number for paired devices, redacted by default  |
| `cdx:hbom:serialNumberRight` | Right-side serial number for paired devices, redacted by default |

## Thunderbolt / USB4 properties

| Property                         | Meaning                                      |
| -------------------------------- | -------------------------------------------- |
| `cdx:hbom:deviceName`            | Device or bus name                           |
| `cdx:hbom:domainUuid`            | Bus domain UUID, redacted by default         |
| `cdx:hbom:deviceUuid`            | Thunderbolt device UUID, redacted by default |
| `cdx:hbom:switchUid`             | Switch UID, redacted by default              |
| `cdx:hbom:routeString`           | Route string                                 |
| `cdx:hbom:receptacleCount`       | Number of receptacles represented            |
| `cdx:hbom:receptacleIds`         | Receptacle identifiers                       |
| `cdx:hbom:linkStatus`            | Link status summary                          |
| `cdx:hbom:speed`                 | Reported bus speed                           |
| `cdx:hbom:securityLevel`         | Thunderbolt security policy or level         |
| `cdx:hbom:iommuProtection`       | Whether IOMMU protection is enabled          |
| `cdx:hbom:bootAclCount`          | Number of boot ACL entries                   |
| `cdx:hbom:thunderboltGeneration` | Thunderbolt generation label                 |
| `cdx:hbom:authorized`            | Authorization status or timestamp            |
| `cdx:hbom:connectedAt`           | Last connected timestamp if available        |
| `cdx:hbom:policy`                | Thunderbolt authorization policy             |
| `cdx:hbom:key`                   | Thunderbolt security key state               |
| `cdx:hbom:receptacleStatus`      | Receptacle status summary                    |
| `cdx:hbom:microFirmwareVersion`  | Micro firmware version summary               |

## USB properties

| Property                             | Meaning                                               |
| ------------------------------------ | ----------------------------------------------------- |
| `cdx:hbom:usbController`             | Parent USB controller name                            |
| `cdx:hbom:usbBus`                    | USB bus number                                        |
| `cdx:hbom:usbDevice`                 | USB device number                                     |
| `cdx:hbom:usbVersion`                | USB version                                           |
| `cdx:hbom:usbKernelName`             | Linux USB kernel device name                          |
| `cdx:hbom:usbDevpath`                | Linux USB device path                                 |
| `cdx:hbom:usbClass`                  | USB class code / class name                           |
| `cdx:hbom:usbClassName`              | USB class name from verbose descriptors               |
| `cdx:hbom:usbSubclass`               | USB subclass                                          |
| `cdx:hbom:usbSubclassName`           | USB subclass name from verbose descriptors            |
| `cdx:hbom:usbProtocol`               | USB protocol                                          |
| `cdx:hbom:usbProtocolName`           | USB protocol name from verbose descriptors            |
| `cdx:hbom:usbInterfaceClasses`       | USB interface class names from verbose descriptors    |
| `cdx:hbom:usbConfigurationCount`     | Number of USB configurations reported                 |
| `cdx:hbom:usbInterfaceCount`         | Number of USB interfaces reported                     |
| `cdx:hbom:usbInterfaceDrivers`       | Drivers bound per interface as `<number>:<driver>` entries, for example `0:HidUsb, 1:HidUsb` (Linux sysfs interfaces; Windows `&MI_xx` functions folded into the composite device) |
| `cdx:hbom:maxPowerMilliAmps`         | USB maximum advertised bus power in mA                |
| `cdx:hbom:selfPowered`               | Whether the USB device reports self-powered operation |
| `cdx:hbom:remoteWakeup`              | Whether the USB device reports remote wakeup support  |
| `cdx:hbom:currentAvailable`          | Available USB bus power/current                       |
| `cdx:hbom:currentRequired`           | Required USB bus power/current                        |
| `cdx:hbom:extraOperatingCurrentUsed` | Additional USB operating current                      |

## Cellular / modem properties

| Property                       | Meaning                                                  |
| ------------------------------ | -------------------------------------------------------- |
| `cdx:hbom:modemPath`           | D-Bus modem path reported by ModemManager                |
| `cdx:hbom:plugin`              | Backend/plugin selected for the modem or firmware device |
| `cdx:hbom:signalQuality`       | Signal quality percentage                                |
| `cdx:hbom:accessTechnologies`  | Active cellular access technologies                      |
| `cdx:hbom:operatorName`        | Current network operator name                            |
| `cdx:hbom:equipmentIdentifier` | Equipment identifier such as IMEI, redacted by default   |
| `cdx:hbom:imei`                | IMEI when separately reported, redacted by default       |
| `cdx:hbom:ownNumbers`          | Subscriber phone numbers, redacted by default            |
| `cdx:hbom:simSlots`            | SIM slot object paths or identifiers                     |

## Firmware-management properties

| Property                | Meaning                                         |
| ----------------------- | ----------------------------------------------- |
| `cdx:hbom:protocol`     | Update protocol reported by `fwupdmgr`          |
| `cdx:hbom:flags`        | fwupd device capability and lifecycle flags     |
| `cdx:hbom:guids`        | GUIDs associated with an update-managed device  |
| `cdx:hbom:instanceIds`  | fwupd instance identifiers, redacted by default |
| `cdx:hbom:createdEpoch` | Creation/registration epoch reported by fwupd   |
| `cdx:hbom:embeddedControllerVersion` | Windows: embedded controller version (`Win32_BIOS.EmbeddedController*Version`), omitted at 255.255 |
| `cdx:hbom:lastAttemptStatus` | On Linux see [below](#linux-system-firmware-properties). Windows: result of the last UEFI capsule update of an ESRT firmware resource, from `HKLM\SYSTEM\CurrentControlSet\Control\FirmwareResources\{GUID}\LastAttemptStatus` (`success`, `unsuccessful`, `insufficient-resources`, `incorrect-version`, `invalid-image-format`, `authentication-error`, `power-event-ac-not-connected`, `power-event-insufficient-battery`; unknown NTSTATUS values as hex) |
| `cdx:hbom:lastAttemptVersion` | On Linux see [below](#linux-system-firmware-properties). Windows: firmware version of that last update attempt (`LastAttemptVersion`) |

Windows `firmware-device` components are the PnP Firmware-class devices
(`UEFI\RES_{GUID}`): `guids` is the ESRT resource GUID and `firmwareVersion`
the `REV_` token of the versioned hardware ID, emitted as the raw string
because no document states its radix.

### Linux system firmware properties

These properties are on the component with `type: "firmware"`, so that one
component answers which firmware build a host runs and how it boots. The
component also exists on hosts without DMI data, where it is called
`Firmware` or takes the name fwupd gives it.

#### Firmware identity

An ESRT (EFI System Resource Table) entry identifies a firmware build by its
class GUID and a 32-bit version. OEM advisories and the LVFS use the same pair.
fwupd is the primary source, and `/sys/firmware/efi/esrt/entries`, which only
root can read, is the second one.

| Property | Meaning |
| --- | --- |
| `cdx:hbom:esrtGuid` | ESRT firmware class GUID, in lower case without braces, for example `52bbf6bf-735d-4281-83ed-9f6848060100` |
| `cdx:hbom:esrtVersion` | Current firmware version as an unsigned decimal string, for example `29`. Left out when fwupd gives only a formatted version |
| `cdx:hbom:esrtLowestSupportedVersion` | Lowest version the firmware accepts, in the same form. An older build cannot be installed |
| `cdx:hbom:lastAttemptStatus` | Result of the last update attempt: `success`, `unsuccessful`, `insufficient-resources`, `incorrect-version`, `invalid-image-format`, `authentication-error`, `power-event-ac-not-connected`, `power-event-insufficient-battery`, `unsatisfied-dependencies`, or another status as hex. With fwupd alone a failure is `failed` or `failed-transient`. Firmware that was never updated also reports `success` |
| `cdx:hbom:lastAttemptVersion` | Version of that attempt as a decimal string, from the ESRT only |
| `cdx:hbom:esrtGuidSource`, `esrtVersionSource`, `esrtLowestSupportedVersionSource`, `lastAttemptStatusSource`, `lastAttemptVersionSource` (all with the `cdx:hbom:` prefix) | Where the value came from: `fwupd`, `esrt`, or `fwupd, esrt` when both agree |
| `cdx:hbom:esrtMismatch` | One per value on which the sources differ, as JSON: `{"property":"esrtVersion","fwupd":"29","esrt":"30"}`. The property itself then holds the fwupd value |
| `cdx:hbom:esrtFormattedVersion` | fwupd's formatted version, such as `0.1.2`, when it is not the decimal one |

The fwupd `uefi_capsule` device for the system firmware is merged into this
component, which carries its `plugin`, `flags`, `guids` and the other
properties listed above. It is not a second piece of hardware but another
record of the same firmware, and a consumer that looks up a GUID and version
does not have to follow a dependency to find the SMBIOS version. Every other
fwupd device, including `uefi_capsule` devices for docks or management
engines, keeps its own `firmware-device` component.

#### UEFI boot entries

The entries come from the `Boot####`, `BootOrder` and `BootCurrent` variables
under `/sys/firmware/efi/efivars`, which need no root on common distributions.

| Property | Meaning |
| --- | --- |
| `cdx:hbom:uefiBootStatus` | `available`, `partial` when some of the data is missing, or `unavailable` |
| `cdx:hbom:uefiBootStatusReason` | Comma-separated reasons when the status is not `available`: `no-uefi`, `efivars-unavailable`, `unreadable-variable`, `malformed-variable`, `entry-limit` (more than 256 entries), `no-boot-order`, `no-boot-current` |
| `cdx:hbom:uefiBootSource` | `efivars` or `efibootmgr` |
| `cdx:hbom:networkBootPresent` | `true` when any entry boots from the network |
| `cdx:hbom:networkBootActive` | `true` when such an entry is active |
| `cdx:hbom:networkBootBeforeCurrent` | `true` when an active network entry comes before the `BootCurrent` entry in `BootOrder`, so the firmware tries it on every boot. Left out when the current entry is not in `BootOrder` |
| `cdx:hbom:networkBootCurrent` | `true` when the running system was itself booted from a network entry |
| `cdx:hbom:networkBootIpVersions` | IP versions of all network entries: `IPv4`, `IPv6` or `IPv4, IPv6`. Left out when there are none |
| `cdx:hbom:bootCurrent` | Number of the entry that was booted, such as `0003` |
| `cdx:hbom:bootOrder` | Comma-separated entry numbers in boot order |
| `cdx:hbom:bootEntryCount` | Number of `bootEntry` properties |
| `cdx:hbom:bootEntry` | One per entry, as JSON with `number`, `description`, `active`, `order` (position in `BootOrder` from 1, absent when not listed), `class`, `ipVersions` and `macAddress` (redacted by default) |

The first three `networkBoot` properties are `false` only when every entry was
read. When one could not be read or parsed, they are left out unless another
entry already makes them `true`. A disk-only result is a strong sign but no
proof, because some firmware hides network entries until its network stack is
switched on.

The `class` is `network-http` for a path with a `Uri` node, `network-pxe` for
one with a `MAC` node, `disk` for a partition, a storage device or a file,
`vendor` for a vendor-defined path and `other` for the rest, which includes
iSCSI. Some firmware uses a vendor-defined path for network boot, and such an
entry is `vendor`. A `Uri` node can contain credentials, so the URI is never
recorded, not even with `--sensitive`.

#### Host Security ID

| Property | Meaning |
| --- | --- |
| `cdx:hbom:hsiStatus` | `available` or `unavailable`. Left out when commands are disabled |
| `cdx:hbom:hsiStatusReason` | `fwupd-missing`, `fwupd-unsupported` (too old, or built without HSI) or `fwupd-failed` |
| `cdx:hbom:hsiId` | Overall HSI string, for example `HSI:2!`. `fwupdmgr security --json` leaves it out, so it is worked out from the attributes by fwupd's own rules. `!` marks a failed runtime check |
| `cdx:hbom:hsiFailedAttributes` | Comma-separated IDs of the attributes that did not succeed, without obsoleted ones |
| `cdx:hbom:hsiAttribute` | One per attribute, as JSON with fwupd's `id`, `result`, `success`, `level` (absent for runtime checks) and `obsoleted` when true: `{"id":"org.fwupd.hsi.Uefi.SecureBoot","result":"enabled","success":true,"level":1}` |

## PCI properties

| Property                     | Meaning                         |
| ---------------------------- | ------------------------------- |
| `cdx:hbom:pciSlot`           | PCI slot / address summary      |
| `cdx:hbom:pciAddress`        | PCI address as `SSSS:BB:DD.F`. Windows: emitted for network adapters from `MSFT_NetAdapterHardwareInfoSettingData`, which carries the segment; PnP-derived PCI components carry `locationPath` instead because `DEVPKEY_Device_BusNumber`/`Address` have no segment |
| `cdx:hbom:pciClass`          | PCI class description           |
| `cdx:hbom:pciClassCode`      | PCI class code (class and subclass, four hex digits). Windows: from the `CC_` compatible ID |
| `cdx:hbom:subsystemVendor`   | PCI subsystem vendor            |
| `cdx:hbom:subsystemDevice`   | PCI subsystem device            |
| `cdx:hbom:subsystemVendorId` | PCI subsystem vendor identifier |
| `cdx:hbom:subsystemDeviceId` | PCI subsystem device identifier |

## Power properties

| Property                         | Meaning                                              |
| -------------------------------- | ---------------------------------------------------- |
| `cdx:hbom:powerSource`           | Current power source                                 |
| `cdx:hbom:chargePercent`         | Battery charge percentage                            |
| `cdx:hbom:isAcAttached`          | Whether AC power is attached                         |
| `cdx:hbom:isCharging`            | Whether the battery is charging                      |
| `cdx:hbom:scope`                 | Power-supply scope such as `System`                  |
| `cdx:hbom:batteryId`             | Battery runtime identifier, redacted by default      |
| `cdx:hbom:cycleCount`            | Battery cycle count                                  |
| `cdx:hbom:health`                | Battery health summary                               |
| `cdx:hbom:maximumCapacity`       | Maximum capacity percentage                          |
| `cdx:hbom:fullyCharged`          | Whether the battery is fully charged                 |
| `cdx:hbom:atWarningLevel`        | Whether the battery is at warning level              |
| `cdx:hbom:deviceName`            | Battery or charger device name                       |
| `cdx:hbom:cellRevision`          | Battery cell revision                                |
| `cdx:hbom:batterySerialNumber`   | Battery serial number, redacted by default           |
| `cdx:hbom:chargerId`             | Charger identifier                                   |
| `cdx:hbom:family`                | Charger family identifier                            |
| `cdx:hbom:watts`                 | Charger wattage                                      |
| `cdx:hbom:powerSupplyType`       | Linux power-supply type such as `Battery` or `Mains` |
| `cdx:hbom:technology`            | Linux battery chemistry / technology                 |
| `cdx:hbom:powerNow`              | Instantaneous power draw reported by Linux           |
| `cdx:hbom:warningLevel`          | UPower or platform battery warning level             |
| `cdx:hbom:voltageNow`            | Instantaneous voltage reported by Linux              |
| `cdx:hbom:voltageMinDesign`      | Minimum design voltage                               |
| `cdx:hbom:voltageMaxDesign`      | Maximum design voltage                               |
| `cdx:hbom:currentNow`            | Instantaneous current draw                           |
| `cdx:hbom:energyNow`             | Current battery energy                               |
| `cdx:hbom:energyFull`            | Full-charge battery energy                           |
| `cdx:hbom:energyFullDesign`      | Design full-charge battery energy                    |
| `cdx:hbom:chargeNow`             | Current battery charge                               |
| `cdx:hbom:chargeFull`            | Full-charge battery charge                           |
| `cdx:hbom:chargeFullDesign`      | Design full-charge battery charge                    |
| `cdx:hbom:designCapacityPercent` | Full-charge vs. design-capacity percentage           |
| `cdx:hbom:designVoltageMv`       | Windows: battery design voltage in millivolts (`Win32_Battery.DesignVoltage`) |
| `cdx:hbom:estimatedRunTimeMinutes` | Windows: estimated minutes to depletion under the present load (`Win32_Battery.EstimatedRunTime`); the `BATTERY_UNKNOWN_TIME` sentinel (71582788) is omitted |

Windows `power` components come from `Win32_Battery`: `chargePercent` is
`EstimatedChargeRemaining`, `isCharging` is true for BatteryStatus 6-9,
`isAcAttached` for status 2 ("the system has access to AC") or any charging
state, `status` the BatteryStatus name and `technology` the Chemistry name.
The host carries `powerSource` (`AC` or `Battery`) and `isAcAttached` only
when a battery is present.

## Sensor, thermal, and TPM properties

| Property                          | Meaning                                                        |
| --------------------------------- | -------------------------------------------------------------- |
| `cdx:hbom:temperatureSensorCount` | Number of hwmon temperature sensors grouped into the component |
| `cdx:hbom:temperatureReadings`    | Formatted temperature sensor readings                          |
| `cdx:hbom:fanCount`               | Number of fan sensors grouped into the component               |
| `cdx:hbom:fanReadings`            | Formatted fan RPM readings                                     |
| `cdx:hbom:pwmValues`              | PWM values associated with a fan device                        |
| `cdx:hbom:temperatureCelsius`     | Thermal-zone temperature in Celsius                            |
| `cdx:hbom:mode`                   | Thermal-zone mode                                              |
| `cdx:hbom:specVersion`            | Windows: TCG specification version of the TPM, the first field of `Win32_Tpm.SpecVersion` (for example `2.0`); needs `--privileged` |
| `cdx:hbom:isEnabled`              | Windows: `Win32_Tpm.IsEnabled_InitialValue`; needs `--privileged` |
| `cdx:hbom:isActivated`            | Windows: `Win32_Tpm.IsActivated_InitialValue`; needs `--privileged` |
| `cdx:hbom:isOwned`                | Windows: `Win32_Tpm.IsOwned_InitialValue`; needs `--privileged` |

On Windows the `tpm` component's presence comes from the PnP tree (a
SecurityDevices entity whose hardware or compatible IDs include the TPM 2.0
ACPI ID `MSFT0101`) and needs no elevation; `manufacturer` (`ManufacturerIdTxt`),
`firmwareVersion` (`ManufacturerVersion`) and the rows above come from
`Win32_Tpm` and need `--privileged`.

## Linux MMC / SDIO properties

| Property                     | Meaning                                |
| ---------------------------- | -------------------------------------- |
| `cdx:hbom:mmcType`           | MMC/SD card or controller type         |
| `cdx:hbom:mmcName`           | MMC/SD name                            |
| `cdx:hbom:mmcManufacturerId` | MMC manufacturer ID                    |
| `cdx:hbom:mmcOemId`          | MMC OEM ID                             |
| `cdx:hbom:mmcDate`           | MMC manufacture date                   |
| `cdx:hbom:mmcSerialNumber`   | MMC serial number, redacted by default |
| `cdx:hbom:deviceId`          | Device identifier such as SDIO ID      |

## Miscellaneous platform-specific properties

These are emitted in narrower situations but are still part of the current surface area:

| Property                  | Meaning                                             |
| ------------------------- | --------------------------------------------------- |
| `cdx:hbom:busInfo`        | Bus location / topology information                 |
| `cdx:hbom:clockHz`        | Bus or device clock reported by `lshw`              |
| `cdx:hbom:kernelDevices`  | Kernel device nodes grouped into a single component |
| `cdx:hbom:kernelId`       | Kernel-facing identifier                            |
| `cdx:hbom:kernelVersion`  | Kernel or driver version                            |
| `cdx:hbom:isClaimed`      | Whether the Linux device is currently claimed       |
| `cdx:hbom:modes`          | Supported operating or display modes                |
| `cdx:hbom:physicalStores` | Physical stores backing an APFS container           |
| `cdx:hbom:sampleRate`     | Single sample rate                                  |
| `cdx:hbom:sampleRates`    | Multiple sample rates                               |
| `cdx:hbom:width`          | Device width / bit width reported by `lshw`         |

## Privacy-sensitive properties

These properties may contain unique identifiers and remain redacted by default when identifier redaction is enabled:

- `cdx:hbom:address`
- `cdx:hbom:assetTag`
- `cdx:hbom:batteryId`
- `cdx:hbom:batterySerialNumber`
- `cdx:hbom:bootEntry` (only `macAddress`, and MAC addresses, long hex numbers and known serial numbers inside `description`)
- `cdx:hbom:cameraUniqueId`
- `cdx:hbom:containerUuid`
- `cdx:hbom:deviceSerial`
- `cdx:hbom:deviceTreeLinuxSerial`
- `cdx:hbom:displaySerialNumber`
- `cdx:hbom:domainUuid`
- `cdx:hbom:deviceUuid`
- `cdx:hbom:equipmentIdentifier`
- `cdx:hbom:imei`
- `cdx:hbom:instanceIds`
- `cdx:hbom:macAddress`
- `cdx:hbom:mmcSerialNumber`
- `cdx:hbom:platformUuid`
- `cdx:hbom:pnpInstanceId` (the instance segment only; the enumerator and device-ID segments identify the model, not the unit)
- `cdx:hbom:hardwareIds` and `cdx:hbom:compatibleIds` (only entries that echo the device's instance segment or embed a Bluetooth address; the rest identify the model)
- `cdx:hbom:serialNumber`
- `cdx:hbom:serialNumberLeft`
- `cdx:hbom:serialNumberRight`
- `cdx:hbom:switchUid`
- `cdx:hbom:volumeUuid`
- `cdx:hbom:ownNumbers`

## CycloneDX 2.0 overlap

`src/common/cdx20.js` (exported as `@cdxgen/cdx-hbom/cdx20`) maps the
hardware facts that gained native CycloneDX 2.0 fields. cdx-hbom's own 2.0
output (`--spec-version 2.0`) and cdxgen's 2.0 renderer both use it. The
mapping is additive: every `cdx:hbom:*` property stays at 2.0 because the
`hbom-compliance`, `hbom-performance` and `hbom-security` audit rule packs
read them.

| cdx:hbom property | 2.0 field |
| --- | --- |
| `cdx:hbom:serialNumber` | `identifiers[].identities[scheme=serial-number]` |
| `cdx:hbom:assetTag` | `identifiers[].identities[scheme=asset-tag]` |
| `cdx:hbom:macAddress` | `identifiers[].identities[scheme=mac-address]` |
| `cdx:hbom:imei` | `identifiers[].identities[scheme=imei]` |
| `cdx:hbom:modelNumber` | `identifiers[].identities[scheme=model-number]` |
| `cdx:hbom:hardwareClass` | `classification.category` |
| `cdx:hbom:pciClassCode` | `classification.codes[] = { standard: "PCI-SIG class code", value }` |
| `cdx:hbom:usbClass` | `classification.codes[] = { standard: "USB-IF class code", value }` |
| `manufacturer` | `parties[role=manufacturer].organization.name` |
| `bom-ref` | `refId` |

`classification` is set only on `device` and `material` components, the
types the draft allows it on.

Identifiers are asserted identity. A per-unit identifier (serial number,
asset tag, MAC address, IMEI) becomes an identifier only when all of these
hold:

- the caller passed `includeSensitiveIdentifiers: true` (the CLI does so for
  `--sensitive`); the default is `false`
- the recorded `cdx:hbom:identifierPolicy` (on the component, or on the
  document) is absent or `raw-identifiers-enabled`; `redacted-by-default`
  keeps the mapping closed
- the value is not a redaction marker

`cdx:hbom:modelNumber` names a product, not a single unit, and the
collectors do not redact it, so it becomes a `model-number` identifier
whenever its value is not a redaction marker, without the sensitive option
or a raw identifier policy.

A redaction marker is an empty value, or a value that starts with `redacted`
or `withheld` after surrounding whitespace is trimmed, compared without
case. That covers the bare `redacted` and `redacted:<last4>` forms
`redactIdentifier` returns, hand-scrubbed values such as `redacted-serial`
or `Redacted-ABC`, and `withheld`.

The mapper appends its identifier entry after any identifiers the component
already has, such as purl identities, and returns the party refIds it
referenced (`mapCdx20HardwareComponent(...).partyRefIds`) so the caller can
declare them. In cdx-hbom's own 2.0 output the asserting party is:

```json
{
  "refId": "party-cdx-hbom",
  "roles": [{ "role": "asserter" }],
  "system": {
    "label": "cdx-hbom",
    "kind": "automation",
    "ref": "pkg:npm/@cdxgen/cdx-hbom"
  }
}
```

It goes in `definitions.parties` only when an identifier references it.
`system.ref` is the refId of the cdx-hbom tool entry in
`metadata.tools.components`, and is left out when the metadata has no such
entry. The tool entry carries `version` and
`refId: "pkg:npm/@cdxgen/cdx-hbom"` at 2.0 only; the 1.7 tool entry is
unchanged. `version` is read from `package.json` on first use and is left out
when the file cannot be read, for example in a bundle that does not ship it.

Not mapped: `cdx:hbom:deviceType` (package types such as `bga`/`smd` are
packaging, not the draft's device-type taxonomy), `cdx:hbom:quantity` (a
host collector cannot observe it), and the firmware slot labels
(`cdx:hbom:deviceLocator`, `bankLabel`, `socketDesignation`, `pciSlot`).
`boardLocation` is not used: `boardLocation.designators` is reserved for PCB
reference designators such as `U5` or `R12`, so firmware slot labels such as
`DIMM3` stay in `cdx:hbom:*` properties.
