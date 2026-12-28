#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/persist/runtime.ts
import { isAbsolute as isAbsolute4, join as join4, resolve as resolve5 } from "path";
import { access, mkdir as mkdir3, readFile as readFile4, readdir as readdirBackups, rename as rename3, unlink as unlinkBackup, writeFile } from "fs/promises";
import { createHash as createHash6, randomUUID as randomUUID7 } from "crypto";
import { fileURLToPath } from "url";
import { gunzipSync as gunzipSyncCulture, gzipSync as gzipSyncCulture } from "node:zlib";

// src/domain/region.ts
var REGION_CODES = ["us", "us-central", "us-mountain", "us-pacific", "us-arizona", "us-alaska", "us-hawaii", "eu", "jp", "sg", "cn", "au", "ca", "de", "fr"];
var RegionResolutionError = class extends Error {
  constructor(source, value) {
    super(`Invalid ${source} region; expected one of: ${REGION_CODES.join(", ")}`);
    this.source = source;
    this.value = value;
    this.name = "RegionResolutionError";
  }
  source;
  value;
  code = "INVALID_REGION";
  validRegions = REGION_CODES;
};
function isRegionCode(value) {
  return typeof value === "string" && REGION_CODES.includes(value);
}
function parseRegionCode(value, source) {
  if (!isRegionCode(value)) {
    throw new RegionResolutionError(source, value);
  }
  return value;
}
function isPresent(value) {
  return value !== void 0;
}
function resolveRegion(input) {
  if (isPresent(input.explicit)) {
    return { code: parseRegionCode(input.explicit, "explicit"), source: "explicit" };
  }
  if (isPresent(input.active)) {
    return { code: parseRegionCode(input.active, "active"), source: "active" };
  }
  if (isPresent(input.preferred)) {
    return { code: parseRegionCode(input.preferred, "preferred"), source: "preferred" };
  }
  return { code: "us", source: "initial_default" };
}

// src/state/repository.ts
import { resolve as resolve3 } from "path";
import { createHash as createHash3 } from "crypto";
import { AsyncLocalStorage as AsyncLocalStorage2 } from "async_hooks";

// src/state/checksum.ts
import { createHash, timingSafeEqual } from "crypto";
var CheckedEnvelopeError = class extends Error {
  code;
  constructor(code, message, options) {
    super(message, options);
    this.name = "CheckedEnvelopeError";
    this.code = code;
  }
};
function readDataProperty(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (descriptor === void 0 || !("value" in descriptor)) {
    throw new CheckedEnvelopeError(
      "UNCANONICAL_VALUE",
      "Canonical JSON values cannot contain getters or setters"
    );
  }
  return descriptor.value;
}
function canonicalize(value, ancestors) {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new CheckedEnvelopeError("UNCANONICAL_VALUE", "Non-finite numbers are not JSON values");
    }
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value !== "object") {
    throw new CheckedEnvelopeError(
      "UNCANONICAL_VALUE",
      `Unsupported JSON value type: ${typeof value}`
    );
  }
  if (ancestors.has(value)) {
    throw new CheckedEnvelopeError("UNCANONICAL_VALUE", "Cyclic values are not JSON values");
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const ownKeys = Reflect.ownKeys(value);
      const hasOnlyArrayIndices = ownKeys.every((key) => {
        if (key === "length") {
          readDataProperty(value, key);
          return true;
        }
        if (typeof key !== "string" || !/^(0|[1-9]\d*)$/u.test(key)) return false;
        const index = Number(key);
        readDataProperty(value, key);
        return Number.isSafeInteger(index) && index >= 0 && index < value.length;
      });
      if (!hasOnlyArrayIndices) {
        throw new CheckedEnvelopeError(
          "UNCANONICAL_VALUE",
          "JSON arrays cannot carry non-index own properties"
        );
      }
      const items = [];
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, index)) {
          throw new CheckedEnvelopeError("UNCANONICAL_VALUE", "Sparse JSON arrays are not supported");
        }
        items.push(canonicalize(readDataProperty(value, String(index)), ancestors));
      }
      return `[${items.join(",")}]`;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new CheckedEnvelopeError("UNCANONICAL_VALUE", "Only plain JSON objects are supported");
    }
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string")) {
      throw new CheckedEnvelopeError(
        "UNCANONICAL_VALUE",
        "Canonical JSON objects cannot contain symbol properties"
      );
    }
    return `{${keys.sort().map(
      (key) => `${JSON.stringify(key)}:${canonicalize(readDataProperty(value, key), ancestors)}`
    ).join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}
function canonicalJson(value) {
  return canonicalize(value, /* @__PURE__ */ new Set());
}
function checksumInput(schema, payload) {
  return {
    envelopeVersion: 1,
    schema,
    algorithm: "sha256",
    payload
  };
}
function computeChecksum(schema, payload) {
  return createHash("sha256").update(canonicalJson(checksumInput(schema, payload))).digest("hex");
}
function createCheckedEnvelope(schema, payload) {
  if (schema.length === 0) {
    throw new CheckedEnvelopeError("INVALID_ENVELOPE", "Envelope schema must not be empty");
  }
  return {
    ...checksumInput(schema, payload),
    checksum: computeChecksum(schema, payload)
  };
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function decodeCheckedEnvelope(serialized2, expectedSchema) {
  let decoded;
  try {
    decoded = JSON.parse(serialized2);
  } catch (error) {
    throw new CheckedEnvelopeError("INVALID_JSON", "Checked file is not valid JSON", {
      cause: error
    });
  }
  const expectedKeys = ["algorithm", "checksum", "envelopeVersion", "payload", "schema"];
  if (!isRecord(decoded) || JSON.stringify(Object.keys(decoded).sort()) !== JSON.stringify(expectedKeys) || decoded.envelopeVersion !== 1 || decoded.algorithm !== "sha256" || typeof decoded.schema !== "string" || typeof decoded.checksum !== "string" || !/^[a-f0-9]{64}$/.test(decoded.checksum)) {
    throw new CheckedEnvelopeError("INVALID_ENVELOPE", "Checked file envelope has an invalid shape");
  }
  if (decoded.schema !== expectedSchema) {
    throw new CheckedEnvelopeError(
      "SCHEMA_MISMATCH",
      `Expected schema ${expectedSchema}, received ${decoded.schema}`
    );
  }
  let actualChecksum;
  try {
    actualChecksum = computeChecksum(decoded.schema, decoded.payload);
  } catch (error) {
    if (error instanceof CheckedEnvelopeError) {
      throw error;
    }
    throw new CheckedEnvelopeError("INVALID_ENVELOPE", "Envelope payload is not canonical JSON", {
      cause: error
    });
  }
  const expectedBytes = Buffer.from(decoded.checksum, "hex");
  const actualBytes = Buffer.from(actualChecksum, "hex");
  if (!timingSafeEqual(expectedBytes, actualBytes)) {
    throw new CheckedEnvelopeError("CHECKSUM_MISMATCH", "Checked file checksum does not match");
  }
  return decoded;
}
function serializeCheckedEnvelope(envelope) {
  return `${canonicalJson(envelope)}
`;
}

// src/state/durable-file.ts
import {
  lstat,
  open,
  readFile,
  realpath,
  rename,
  unlink
} from "fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "path";
import { createHash as createHash2, randomUUID } from "crypto";

// src/state/internal/native-compare-delete.ts
var trustedNativeAdapters = /* @__PURE__ */ new WeakSet();
function isTrustedNativeCompareDeleteFilesystem(value) {
  return trustedNativeAdapters.has(value);
}
function issueNativeCompareDeleteFilesystem(filesystem) {
  if (filesystem.compareDeleteCapability !== "native-compare-delete" || filesystem.compareAndDelete === void 0) throw new TypeError("Native compare-delete adapter is incomplete");
  trustedNativeAdapters.add(filesystem);
  return filesystem;
}

// src/state/durable-file.ts
function asDurableHandle(handle) {
  return {
    writeFile: (data) => handle.writeFile(data, "utf8").then(() => void 0),
    sync: () => handle.sync(),
    close: () => handle.close()
  };
}
var unsupportedDirectorySyncCodes = /* @__PURE__ */ new Set(["EINVAL", "EPERM"]);
var nodeDurableFileSystem = {
  directorySyncCapability: process.platform === "win32" ? "probe" : "supported",
  // Node cannot make traversal checks and the later open/rename one indivisible operation.
  // T22's native helper must provide native-no-follow for an adversarial same-user race.
  boundarySafety: "identity-checked",
  compareDeleteCapability: "unsupported",
  open: async (path, flags, mode) => asDurableHandle(await open(path, flags, mode)),
  openDirectory: async (path) => {
    const handle = await open(path, "r");
    return { sync: () => handle.sync(), close: () => handle.close() };
  },
  readFile: (path) => readFile(path, "utf8"),
  lstat: (path) => lstat(path, { bigint: true }),
  realpath,
  replace: rename,
  unlink
};
var DurableFileError = class extends Error {
  code;
  possiblyCommitted;
  constructor(code, message, options) {
    super(message, options);
    this.name = "DurableFileError";
    this.code = code;
    this.possiblyCommitted = options?.possiblyCommitted ?? false;
  }
};
function checkedPayloadIdentity(payload) {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload) || typeof payload.snapshotId !== "string") {
    throw new DurableFileError("INVALID_PAYLOAD", "Checked deletion payload requires a snapshot id");
  }
  const payloadFingerprint = createHash2("sha256").update(canonicalJson(payload)).digest("hex");
  return Object.freeze({
    snapshotId: payload.snapshotId,
    payloadFingerprint,
    generationIdentity: `${payload.snapshotId}:${payloadFingerprint}`
  });
}
function assertExpectedIdentity(payload, expected) {
  const actual = checkedPayloadIdentity(payload);
  if (actual.snapshotId !== expected.snapshotId || actual.payloadFingerprint !== expected.payloadFingerprint || actual.generationIdentity !== expected.generationIdentity) {
    throw new DurableFileError("DELETE_FAILED", "Checked deletion identity changed", {
      possiblyCommitted: false
    });
  }
}
function isNodeError(error) {
  return error instanceof Error && typeof error.code === "string";
}
function isMissing(error) {
  return isNodeError(error) && error.code === "ENOENT";
}
function requireBoundaryCapability(required, filesystem) {
  if (required === "native-no-follow" && filesystem.boundarySafety !== "native-no-follow") {
    throw new DurableFileError(
      "BOUNDARY_UNSUPPORTED",
      "The filesystem adapter cannot provide native no-follow boundary safety"
    );
  }
}
async function syncDirectoryDurably(directory, filesystem) {
  if (filesystem.directorySyncCapability === "unsupported") return "unsupported";
  const handle = await filesystem.openDirectory(directory);
  let primaryError;
  let probeError;
  let result2 = "durable";
  try {
    await handle.sync();
  } catch (error) {
    if (filesystem.directorySyncCapability === "probe" && isNodeError(error) && unsupportedDirectorySyncCodes.has(error.code)) {
      probeError = error;
      result2 = "unsupported";
    } else {
      primaryError = error;
    }
  }
  try {
    await handle.close();
  } catch (closeError) {
    const precedingError = primaryError ?? probeError;
    if (precedingError !== void 0) {
      throw new AggregateError(
        [precedingError, closeError],
        "Directory sync and directory close both failed"
      );
    }
    throw closeError;
  }
  if (primaryError !== void 0) throw primaryError;
  return result2;
}
function hasParentSegment(path) {
  return path.split(/[\\/]+/u).some((segment) => segment === "..");
}
var windowsReservedAlias = /^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\..*)?$/iu;
function validateWindowsLiteralPathSyntax(path) {
  if (!/^[A-Za-z]:[\\/]/u.test(path) || /^[\\/]{2}/u.test(path) || path.includes("\0") || path.slice(2).includes(":")) {
    throw new DurableFileError(
      "INVALID_PATH",
      "Windows state paths must use a local drive and cannot use device, UNC, or ADS syntax"
    );
  }
  const segments = path.slice(3).split(/[\\/]/u);
  if (segments.length === 0 || segments.some(
    (segment) => segment.length === 0 || segment === "." || segment === ".." || /[. ]$/u.test(segment) || /[<>"|?*\u0000-\u001f]/u.test(segment) || windowsReservedAlias.test(segment)
  )) {
    throw new DurableFileError(
      "INVALID_PATH",
      "Windows state paths cannot contain empty, alias, reserved, or trailing-dot/space segments"
    );
  }
}
function canonicalPath(path) {
  return resolve(path).replace(/[\\/]+$/u, "");
}
function normalizedForComparison(path) {
  const normalized = canonicalPath(path);
  return process.platform === "win32" ? normalized.toLocaleLowerCase("en-US") : normalized;
}
function isStrictDescendant(root, target) {
  const normalizedRoot = normalizedForComparison(root);
  const normalizedTarget = normalizedForComparison(target);
  const prefix = normalizedRoot.endsWith(sep) ? normalizedRoot : `${normalizedRoot}${sep}`;
  return normalizedTarget.startsWith(prefix);
}
function stableIdentity(stat2) {
  if (typeof stat2.dev !== "bigint" || typeof stat2.ino !== "bigint") {
    throw new DurableFileError(
      "BOUNDARY_UNSUPPORTED",
      "The filesystem adapter does not expose stable directory identity"
    );
  }
  return `${String(stat2.dev)}:${String(stat2.ino)}`;
}
function isCanonicalWithinRoot(realRoot, candidate, rootIdentity, candidateIdentity) {
  const canonicalRoot = canonicalPath(realRoot);
  const canonicalCandidate = canonicalPath(candidate);
  if (canonicalCandidate === canonicalRoot) return candidateIdentity === rootIdentity;
  if (canonicalCandidate.startsWith(`${canonicalRoot}${sep}`)) return true;
  return normalizedForComparison(canonicalCandidate) === normalizedForComparison(canonicalRoot) && candidateIdentity === rootIdentity;
}
function isSameBoundaryPath(actual, expected, actualIdentity, expectedIdentity) {
  return canonicalPath(actual) === canonicalPath(expected) || normalizedForComparison(actual) === normalizedForComparison(expected) && actualIdentity === expectedIdentity;
}
async function assertBoundaryStable(snapshot, filesystem) {
  for (const [path, expectedRealPath, expectedIdentity] of [
    [snapshot.rootPath, snapshot.rootRealPath, snapshot.rootIdentity],
    [snapshot.parentPath, snapshot.parentRealPath, snapshot.parentIdentity]
  ]) {
    const stat2 = await filesystem.lstat(path);
    const realPath = await filesystem.realpath(path);
    const actualIdentity = stableIdentity(stat2);
    if (stat2.isSymbolicLink() || !stat2.isDirectory() || !isSameBoundaryPath(realPath, expectedRealPath, actualIdentity, expectedIdentity) || actualIdentity !== expectedIdentity) {
      throw new DurableFileError(
        "REPARSE_BOUNDARY",
        `State boundary identity changed during the operation: ${path}`
      );
    }
  }
}
async function validateSafeTarget(stateRoot, filePath, filesystem) {
  if (process.platform === "win32") {
    validateWindowsLiteralPathSyntax(stateRoot);
    validateWindowsLiteralPathSyntax(filePath);
  }
  if (!isAbsolute(stateRoot) || !isAbsolute(filePath) || hasParentSegment(stateRoot) || hasParentSegment(filePath) || !isStrictDescendant(stateRoot, filePath)) {
    throw new DurableFileError(
      "INVALID_PATH",
      "State paths must be absolute literal descendants of the supplied state root"
    );
  }
  const absoluteRoot = resolve(stateRoot);
  const absoluteTarget = resolve(filePath);
  try {
    const rootStat = await filesystem.lstat(absoluteRoot);
    if (rootStat.isSymbolicLink()) {
      throw new DurableFileError("REPARSE_BOUNDARY", "The supplied state root is a reparse point");
    }
    if (!rootStat.isDirectory()) {
      throw new DurableFileError("INVALID_PATH", "The supplied state root is not a directory");
    }
    const realRoot = await filesystem.realpath(absoluteRoot);
    const rootIdentity = stableIdentity(rootStat);
    const segments = relative(absoluteRoot, absoluteTarget).split(/[\\/]+/u);
    let cursor = absoluteRoot;
    for (const segment of segments) {
      cursor = resolve(cursor, segment);
      try {
        const stat2 = await filesystem.lstat(cursor);
        if (stat2.isSymbolicLink()) {
          throw new DurableFileError(
            "REPARSE_BOUNDARY",
            `State path crosses a reparse point: ${cursor}`
          );
        }
        const realCursor = await filesystem.realpath(cursor);
        if (!isCanonicalWithinRoot(realRoot, realCursor, rootIdentity, stableIdentity(stat2))) {
          throw new DurableFileError(
            "REPARSE_BOUNDARY",
            `State path resolves outside the supplied state root: ${cursor}`
          );
        }
      } catch (error) {
        if (isMissing(error)) break;
        throw error;
      }
    }
    const parentPath = dirname(absoluteTarget);
    const parentStat = await filesystem.lstat(parentPath);
    if (parentStat.isSymbolicLink()) {
      throw new DurableFileError("REPARSE_BOUNDARY", "The state-file parent is a reparse point");
    }
    if (!parentStat.isDirectory()) {
      throw new DurableFileError("INVALID_PATH", "The state-file parent is not a directory");
    }
    const realParent = await filesystem.realpath(parentPath);
    if (!isCanonicalWithinRoot(realRoot, realParent, rootIdentity, stableIdentity(parentStat))) {
      throw new DurableFileError(
        "REPARSE_BOUNDARY",
        "The state-file parent resolves outside the supplied state root"
      );
    }
    return {
      rootPath: absoluteRoot,
      parentPath,
      rootRealPath: realRoot,
      parentRealPath: realParent,
      rootIdentity,
      parentIdentity: stableIdentity(parentStat)
    };
  } catch (error) {
    if (error instanceof DurableFileError) throw error;
    throw new DurableFileError("IO", "Unable to validate the state path boundary", { cause: error });
  }
}
async function validateDurablePathBoundary(stateRoot, filePath, filesystem = nodeDurableFileSystem, requiredBoundarySafety) {
  requireBoundaryCapability(requiredBoundarySafety, filesystem);
  await validateSafeTarget(stateRoot, filePath, filesystem);
}
async function readGeneration(path, schema, filesystem, boundary, validatePayload) {
  await assertBoundaryStable(boundary, filesystem);
  let serialized2;
  let readError;
  try {
    serialized2 = await filesystem.readFile(path);
  } catch (error) {
    readError = error;
  }
  await assertBoundaryStable(boundary, filesystem);
  if (readError !== void 0) {
    return isMissing(readError) ? { kind: "missing", path, cause: readError } : { kind: "io", path, cause: readError };
  }
  if (serialized2 === void 0) {
    return { kind: "io", path, cause: new Error("Filesystem returned no checked-file bytes") };
  }
  let envelope;
  try {
    envelope = decodeCheckedEnvelope(serialized2, schema);
  } catch (error) {
    if (error instanceof CheckedEnvelopeError) {
      return { kind: "corrupt", path, cause: error };
    }
    return { kind: "io", path, cause: error };
  }
  if (validatePayload !== void 0) {
    try {
      if (!validatePayload(envelope.payload)) {
        return { kind: "corrupt", path, cause: new Error("Payload schema validation failed") };
      }
    } catch (error) {
      return { kind: "corrupt", path, cause: error };
    }
  }
  return { kind: "valid", payload: envelope.payload };
}
async function readCheckedFile(options) {
  const filesystem = options.filesystem ?? nodeDurableFileSystem;
  requireBoundaryCapability(options.requiredBoundarySafety, filesystem);
  const currentBoundary = await validateSafeTarget(options.stateRoot, options.filePath, filesystem);
  const current = await readGeneration(
    options.filePath,
    options.schema,
    filesystem,
    currentBoundary,
    options.validatePayload
  );
  if (current.kind === "valid") {
    return { kind: "ok", source: "current", degraded: false, payload: current.payload };
  }
  const previousPath = `${options.filePath}.prev`;
  const previousBoundary = await validateSafeTarget(options.stateRoot, previousPath, filesystem);
  const previous = await readGeneration(
    previousPath,
    options.schema,
    filesystem,
    previousBoundary,
    options.validatePayload
  );
  if (previous.kind === "valid") {
    return {
      kind: "ok",
      source: "previous",
      degraded: true,
      payload: previous.payload,
      currentFailure: current
    };
  }
  if (current.kind === "missing" && previous.kind === "missing") {
    return { kind: "missing" };
  }
  if (current.kind === "io" || previous.kind === "io") {
    throw new DurableFileError("IO", "No valid checked generation could be read due to I/O failure", {
      cause: current.kind === "io" ? current.cause : previous.cause
    });
  }
  if (current.kind === "corrupt" && previous.kind === "corrupt") {
    throw new DurableFileError("BOTH_INVALID", "Current and previous checked generations are corrupt");
  }
  throw new DurableFileError("CORRUPT", "No valid checked generation is available", {
    cause: current.kind === "corrupt" ? current.cause : previous.cause
  });
}
async function removeOwnedTemp(path, boundary, filesystem) {
  try {
    await assertBoundaryStable(boundary, filesystem);
    await filesystem.unlink(path);
  } catch (error) {
    if (isMissing(error)) return;
  }
}
async function prepareTemp(destination, serialized2, filesystem, boundary, ownedTemps) {
  const tempPath = `${destination}.envalign-tmp-${process.pid}-${randomUUID()}`;
  let handle;
  let primaryError;
  try {
    await assertBoundaryStable(boundary, filesystem);
    handle = await filesystem.open(tempPath, "wx", 384);
    ownedTemps.set(tempPath, boundary);
    await assertBoundaryStable(boundary, filesystem);
    await handle.writeFile(serialized2);
    await handle.sync();
    await assertBoundaryStable(boundary, filesystem);
  } catch (error) {
    primaryError = error;
  }
  if (handle !== void 0) {
    try {
      await handle.close();
    } catch (closeError) {
      if (primaryError !== void 0) {
        throw new AggregateError(
          [primaryError, closeError],
          "Temporary-file operation and close both failed"
        );
      }
      throw closeError;
    }
  }
  if (primaryError !== void 0) throw primaryError;
  return tempPath;
}
async function writeCheckedFile(options) {
  const filesystem = options.filesystem ?? nodeDurableFileSystem;
  requireBoundaryCapability(options.requiredBoundarySafety, filesystem);
  const currentBoundary = await validateSafeTarget(
    options.stateRoot,
    options.filePath,
    filesystem
  );
  if (options.validatePayload !== void 0) {
    try {
      if (!options.validatePayload(options.payload)) {
        throw new DurableFileError(
          "INVALID_PAYLOAD",
          "New checked-file payload failed schema validation"
        );
      }
    } catch (error) {
      if (error instanceof DurableFileError) throw error;
      throw new DurableFileError("INVALID_PAYLOAD", "Payload schema validator failed", {
        cause: error
      });
    }
  }
  const ownedTemps = /* @__PURE__ */ new Map();
  let finalReplaceAttempted = false;
  let directoryDurability = "durable";
  try {
    const nextSerialized = serializeCheckedEnvelope(
      createCheckedEnvelope(options.schema, options.payload)
    );
    const nextTemp = await prepareTemp(
      options.filePath,
      nextSerialized,
      filesystem,
      currentBoundary,
      ownedTemps
    );
    const current = await readGeneration(
      options.filePath,
      options.schema,
      filesystem,
      currentBoundary,
      options.validatePayload
    );
    if (current.kind === "io") throw current.cause;
    if (current.kind === "valid") {
      const previousPath = `${options.filePath}.prev`;
      const previousBoundary = await validateSafeTarget(
        options.stateRoot,
        previousPath,
        filesystem
      );
      const previousSerialized = serializeCheckedEnvelope(
        createCheckedEnvelope(options.schema, current.payload)
      );
      const previousTemp = await prepareTemp(
        previousPath,
        previousSerialized,
        filesystem,
        previousBoundary,
        ownedTemps
      );
      await assertBoundaryStable(previousBoundary, filesystem);
      await filesystem.replace(previousTemp, previousPath);
      await assertBoundaryStable(previousBoundary, filesystem);
      ownedTemps.delete(previousTemp);
      if (await syncDirectoryDurably(dirname(previousPath), filesystem) === "unsupported") {
        directoryDurability = "unsupported";
      }
    }
    await assertBoundaryStable(currentBoundary, filesystem);
    finalReplaceAttempted = true;
    await filesystem.replace(nextTemp, options.filePath);
    await assertBoundaryStable(currentBoundary, filesystem);
    ownedTemps.delete(nextTemp);
    if (await syncDirectoryDurably(dirname(options.filePath), filesystem) === "unsupported") {
      directoryDurability = "unsupported";
    }
  } catch (error) {
    throw new DurableFileError("WRITE_FAILED", "Durable checked-file write failed", {
      cause: error,
      possiblyCommitted: finalReplaceAttempted
    });
  } finally {
    await Promise.all(
      [...ownedTemps].map(([path, boundary]) => removeOwnedTemp(path, boundary, filesystem))
    );
  }
  return { directoryDurability, boundarySafety: filesystem.boundarySafety };
}
async function deleteCheckedFile(options) {
  const filesystem = options.filesystem ?? nodeDurableFileSystem;
  requireBoundaryCapability(options.requiredBoundarySafety, filesystem);
  const readable = await readCheckedFile(options);
  if (readable.kind === "missing") {
    return {
      committed: true,
      possiblyDeleted: false,
      directoryDurability: "durable",
      boundarySafety: filesystem.boundarySafety
    };
  }
  if (filesystem.compareDeleteCapability !== "native-compare-delete" || filesystem.compareAndDelete === void 0 || !isTrustedNativeCompareDeleteFilesystem(filesystem)) {
    throw new DurableFileError(
      "BOUNDARY_UNSUPPORTED",
      "Checked deletion requires an atomic native compare-and-delete adapter"
    );
  }
  const compareAndDelete = filesystem.compareAndDelete.bind(filesystem);
  assertExpectedIdentity(readable.payload, options.expectedIdentity);
  let directoryDurability;
  try {
    const preparation = await writeCheckedFile({
      ...options,
      payload: readable.payload
    });
    directoryDurability = preparation.directoryDurability;
  } catch (error) {
    throw new DurableFileError(
      "DELETE_FAILED",
      "Unable to establish redundant checked generations before deletion",
      { cause: error, possiblyCommitted: false }
    );
  }
  const prepared = await readCheckedFile(options);
  if (prepared.kind === "missing") {
    throw new DurableFileError("DELETE_FAILED", "Redundant checked generations disappeared", {
      possiblyCommitted: false
    });
  }
  assertExpectedIdentity(prepared.payload, options.expectedIdentity);
  try {
    const currentBoundary = await validateSafeTarget(
      options.stateRoot,
      options.filePath,
      filesystem
    );
    await assertBoundaryStable(currentBoundary, filesystem);
    const beforeCurrent = await readCheckedFile(options);
    if (beforeCurrent.kind === "missing") {
      throw new DurableFileError("DELETE_FAILED", "Checked deletion identity disappeared", {
        possiblyCommitted: false
      });
    }
    assertExpectedIdentity(beforeCurrent.payload, options.expectedIdentity);
    const currentSerialized = serializeCheckedEnvelope(
      createCheckedEnvelope(options.schema, beforeCurrent.payload)
    );
    const currentDelete = await compareAndDelete(options.filePath, currentSerialized);
    if (currentDelete === "mismatch") {
      throw new DurableFileError("DELETE_FAILED", "Current generation changed before atomic deletion");
    }
    await assertBoundaryStable(currentBoundary, filesystem);
    if (await syncDirectoryDurably(dirname(options.filePath), filesystem) === "unsupported") {
      directoryDurability = "unsupported";
    }
  } catch (error) {
    throw new DurableFileError("DELETE_FAILED", "Durable checked-file deletion failed", {
      cause: error,
      possiblyCommitted: false
    });
  }
  const previousPath = `${options.filePath}.prev`;
  let previousBoundary;
  let previousPayload;
  try {
    previousBoundary = await validateSafeTarget(options.stateRoot, previousPath, filesystem);
    await assertBoundaryStable(previousBoundary, filesystem);
    const beforePrevious = await readCheckedFile(options);
    if (beforePrevious.kind === "missing") {
      throw new DurableFileError("DELETE_FAILED", "Final checked generation disappeared", {
        possiblyCommitted: false
      });
    }
    assertExpectedIdentity(beforePrevious.payload, options.expectedIdentity);
    previousPayload = beforePrevious.payload;
  } catch (error) {
    throw new DurableFileError("DELETE_FAILED", "Final checked generation is still preserved", {
      cause: error,
      possiblyCommitted: false
    });
  }
  const previousSerialized = serializeCheckedEnvelope(
    createCheckedEnvelope(options.schema, previousPayload)
  );
  let previousDelete;
  try {
    previousDelete = await compareAndDelete(previousPath, previousSerialized);
  } catch (error) {
    try {
      const observed = await readCheckedFile(options);
      if (observed.kind === "missing") {
        return {
          committed: true,
          possiblyDeleted: true,
          directoryDurability: "unsupported",
          boundarySafety: filesystem.boundarySafety
        };
      }
      try {
        assertExpectedIdentity(observed.payload, options.expectedIdentity);
      } catch {
        return {
          committed: true,
          possiblyDeleted: true,
          directoryDurability: "unsupported",
          boundarySafety: filesystem.boundarySafety
        };
      }
    } catch {
      return {
        committed: true,
        possiblyDeleted: true,
        directoryDurability: "unsupported",
        boundarySafety: filesystem.boundarySafety
      };
    }
    throw new DurableFileError("DELETE_FAILED", "Final checked generation is still preserved", {
      cause: error,
      possiblyCommitted: false
    });
  }
  if (previousDelete === "mismatch") {
    throw new DurableFileError("DELETE_FAILED", "Final checked generation changed before atomic deletion", {
      possiblyCommitted: false
    });
  }
  try {
    await assertBoundaryStable(previousBoundary, filesystem);
    if (await syncDirectoryDurably(dirname(previousPath), filesystem) === "unsupported") {
      directoryDurability = "unsupported";
    }
  } catch {
    return {
      committed: true,
      possiblyDeleted: true,
      directoryDurability: "unsupported",
      boundarySafety: filesystem.boundarySafety
    };
  }
  return {
    committed: true,
    possiblyDeleted: false,
    directoryDurability,
    boundarySafety: filesystem.boundarySafety
  };
}

// src/state/internal/capabilities.ts
import { AsyncLocalStorage } from "async_hooks";
import { resolve as resolve2 } from "path";
var heldRootGates = new AsyncLocalStorage();
function mutationRootGateKey(root) {
  const absolute = resolve2(root);
  const normalized = process.platform === "win32" ? absolute.toLocaleLowerCase("en-US") : absolute;
  return `${normalized}\0mutation-root`;
}
function runWithHeldMutationRoot(root, action) {
  const held = new Set(heldRootGates.getStore() ?? []);
  held.add(mutationRootGateKey(root));
  return heldRootGates.run(held, action);
}
function isMutationRootHeld(root) {
  return heldRootGates.getStore()?.has(mutationRootGateKey(root)) === true;
}
var CapabilityError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "CapabilityError";
  }
  code;
};
var lockContexts = /* @__PURE__ */ new WeakSet();
var coordinators = /* @__PURE__ */ new WeakSet();
var authorities = /* @__PURE__ */ new WeakSet();
var reservations = /* @__PURE__ */ new WeakSet();
var reservationLockKeys = /* @__PURE__ */ new WeakMap();
var issuerKey = Object.freeze({});
var MutationLockContext = class {
  request;
  #backend;
  #released = false;
  constructor(request, backend, key) {
    if (key !== issuerKey) throw new CapabilityError("INVALID_CAPABILITY", "Untrusted lock context issuer");
    this.request = Object.freeze({ ...request });
    this.#backend = backend;
    lockContexts.add(this);
  }
  async release() {
    if (this.#released) return;
    await this.#backend.release();
    this.#released = true;
  }
};
var MutationCoordinatorCapability = class {
  #backend;
  constructor(backend, key) {
    if (key !== issuerKey) throw new CapabilityError("INVALID_CAPABILITY", "Untrusted coordinator issuer");
    this.#backend = backend;
    coordinators.add(this);
  }
  async acquire(request) {
    return new MutationLockContext(request, await this.#backend.acquire(request), issuerKey);
  }
};
function isMutationCoordinatorCapability(value) {
  return typeof value === "object" && value !== null && coordinators.has(value);
}
function isMutationLockContext(value) {
  return typeof value === "object" && value !== null && lockContexts.has(value);
}
var RestoreReservation = class {
  snapshot;
  lockKey;
  #authority;
  #backend;
  constructor(authority, backend, snapshot, key) {
    if (key !== issuerKey) throw new CapabilityError("INVALID_CAPABILITY", "Untrusted reservation issuer");
    this.#authority = authority;
    this.#backend = backend;
    this.snapshot = Object.freeze({ ...snapshot });
    this.lockKey = authority.lockKeyForReservation(backend);
    reservations.add(this);
    Object.freeze(this);
  }
  belongsTo(authority) {
    return this.#authority === authority;
  }
  backend() {
    return this.#backend;
  }
};
var VerifiedRestoreAuthorityCapability = class {
  #backend;
  constructor(backend, key) {
    if (key !== issuerKey) throw new CapabilityError("INVALID_CAPABILITY", "Untrusted restore authority issuer");
    this.#backend = backend;
    authorities.add(this);
  }
  async reserve(lock, proof, snapshot) {
    if (!isMutationLockContext(lock)) throw new CapabilityError("INVALID_CAPABILITY", "Invalid lock context");
    const result2 = await this.#backend.reserve(lock, proof, snapshot);
    if (result2.kind !== "accepted") return void 0;
    reservationLockKeys.set(result2.reservation, lock.request.lockKey);
    return new RestoreReservation(this, result2.reservation, snapshot, issuerKey);
  }
  async abort(lock, reservation) {
    this.assertReservation(lock, reservation);
    await this.#backend.abort(lock, reservation.backend());
  }
  async finalize(lock, reservation) {
    this.assertReservation(lock, reservation);
    await this.#backend.finalize(lock, reservation.backend());
  }
  assertReservation(lock, reservation) {
    if (!isMutationLockContext(lock) || !reservations.has(reservation) || !reservation.belongsTo(this) || reservation.lockKey !== lock.request.lockKey) throw new CapabilityError("INVALID_CAPABILITY", "Invalid restore reservation");
  }
  lockKeyForReservation(backend) {
    const lockKey = reservationLockKeys.get(backend);
    if (lockKey === void 0) throw new CapabilityError("INVALID_CAPABILITY", "Unbound restore reservation");
    return lockKey;
  }
};
function isVerifiedRestoreAuthorityCapability(value) {
  return typeof value === "object" && value !== null && authorities.has(value);
}
function isRestoreReservation(value) {
  return typeof value === "object" && value !== null && reservations.has(value);
}
function issueMutationCoordinatorCapability(backend) {
  return new MutationCoordinatorCapability(backend, issuerKey);
}
function issueVerifiedRestoreAuthorityCapability(backend) {
  return new VerifiedRestoreAuthorityCapability(backend, issuerKey);
}

// src/state/paths.ts
import { homedir } from "os";
import { isAbsolute as isAbsolute2, join } from "path";
var STATE_FILE_NAME = "state.json";
var BACKUP_FILE_NAME = "persist-backup.json";
var MIGRATION_EVIDENCE_DIRECTORY_NAME = "migration-evidence";
var TRANSACTION_JOURNAL_FILE_NAME = "transaction-journal.json";
var MUTATION_LOCK_FILE_NAME = "mutation.lock";
function statePaths(root) {
  if (!isAbsolute2(root) || root.split(/[\\/]+/u).some((segment) => segment === "..")) {
    throw new TypeError("State root must be an absolute literal path");
  }
  return {
    state: join(root, STATE_FILE_NAME),
    backup: join(root, BACKUP_FILE_NAME),
    migrationEvidence: join(root, MIGRATION_EVIDENCE_DIRECTORY_NAME),
    journal: join(root, TRANSACTION_JOURNAL_FILE_NAME),
    lock: join(root, MUTATION_LOCK_FILE_NAME)
  };
}
function defaultPersistRoot(environment = process.env) {
  const appData = environment.APPDATA ?? join(homedir(), "AppData", "Roaming");
  return join(appData, "envalign");
}

// src/state/internal/type-guards.ts
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function hasExactKeys(value, keys) {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}
function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

// src/domain/protection.ts
var PROTECTED_MODES = ["standard", "deep", "custom"];
/** 自定义档能勾选的项目。区域名称和区域格式在 Windows 里连在一起，只能一起选。 */
var CUSTOM_ITEMS = Object.freeze({
  timezone: ["system_timezone"],
  environment: ["environment"],
  browser: ["browser_policies"],
  languages: ["user_languages"],
  only_language: ["user_languages"],
  formats: ["locale_name", "user_culture"]
});
function stepsOfItems(items) {
  const names = Array.isArray(items) ? items : String(items ?? "").split(",").map((item) => item.trim()).filter((item) => item !== "");
  if (names.length === 0 || !names.every((name) => Object.hasOwn(CUSTOM_ITEMS, name))) throw new ProtectionRequestError("INVALID_CUSTOM_ITEMS", "custom", false);
  const chosen = new Set(names.flatMap((name) => CUSTOM_ITEMS[name]));
  return ALL_STEP_IDS.filter((id) => chosen.has(id));
}
/** 深度和原版一样，语言列表只留目标语言；自定义里可以选留不留中文。 */
function replacesLanguages(target) {
  return target?.mode === "deep" || target?.mode === "custom" && target.onlyLanguage === true;
}
/** 状态文件里的目标：标准、深度，或自定义（多一个 steps，可能还有 onlyLanguage）。 */
function isTargetShape(value) {
  const keys = Object.keys(value).sort().join(",");
  if (value.mode === "standard" || value.mode === "deep") return keys === "mode,region";
  if (value.mode !== "custom" || !["mode,region,steps", "mode,onlyLanguage,region,steps"].includes(keys) || !Array.isArray(value.steps) || value.steps.length === 0) return false;
  if (Object.hasOwn(value, "onlyLanguage") && (value.onlyLanguage !== true || !value.steps.includes("user_languages"))) return false;
  const chosen = new Set(value.steps);
  return chosen.size === value.steps.length && ALL_STEP_IDS.filter((id) => chosen.has(id)).join() === value.steps.join() && chosen.has("locale_name") === chosen.has("user_culture");
}
var PROTECTION_HEALTH_VALUES = ["healthy", "degraded", "recovery_required"];
var ProtectionRequestError = class extends Error {
  constructor(code, level, deep) {
    super(
      code === "CONFLICTING_PROTECTION_LEVEL" ? "--deep 只能和 --level deep 一起用" : code === "INVALID_CUSTOM_ITEMS" ? "自定义至少要选一项；可选：timezone、environment、browser、languages、only_language、formats" : `Invalid protection level; expected one of: ${PROTECTED_MODES.join(", ")}`
    );
    this.code = code;
    this.level = level;
    this.deep = deep;
    this.name = "ProtectionRequestError";
  }
  code;
  level;
  deep;
  validLevels = PROTECTED_MODES;
};
function parseProtectionLevel(level, deep) {
  if (PROTECTED_MODES.includes(level)) {
    return level;
  }
  throw new ProtectionRequestError("INVALID_PROTECTION_LEVEL", level, deep);
}
function resolveProtectionRequest(request) {
  const deep = request.deep === true;
  const hasExplicitLevel = request.level !== void 0;
  const explicitLevel = hasExplicitLevel ? parseProtectionLevel(request.level, deep) : void 0;
  if (deep && explicitLevel !== void 0 && explicitLevel !== "deep") {
    throw new ProtectionRequestError("CONFLICTING_PROTECTION_LEVEL", request.level, true);
  }
  const mode = deep ? "deep" : explicitLevel ?? (request.currentMode === "daily" ? "standard" : request.currentMode);
  if (mode === "custom") {
    const same = request.items === void 0 && request.currentTarget?.mode === "custom" ? request.currentTarget : null;
    const steps = same !== null ? [...same.steps] : stepsOfItems(request.items);
    const only = same !== null ? same.onlyLanguage === true : (Array.isArray(request.items) ? request.items : String(request.items).split(",").map((item) => item.trim())).includes("only_language");
    return { mode, region: request.resolvedRegion.code, steps, ...only ? { onlyLanguage: true } : {} };
  }
  return { mode, region: request.resolvedRegion.code };
}

// src/state/schema.ts
var BROWSER_POLICY_VALUE_NAMES = {
  acceptLanguage: "AcceptLanguage",
  webrtc: "DefaultWebRtcIPHandlingPolicy",
  applicationLocale: "ApplicationLocaleValue"
};
var WEBRTC_POLICY_VALUE = "disable_non_proxied_udp";
var BROWSER_POLICY_SLOTS = [
  {
    id: "chrome.accept_language",
    browser: "chrome",
    keyPath: "HKCU\\Software\\Policies\\Google\\Chrome",
    valueName: BROWSER_POLICY_VALUE_NAMES.acceptLanguage
  },
  {
    id: "chrome.webrtc",
    browser: "chrome",
    keyPath: "HKCU\\Software\\Policies\\Google\\Chrome",
    valueName: BROWSER_POLICY_VALUE_NAMES.webrtc
  },
  {
    id: "chrome.application_locale",
    browser: "chrome",
    keyPath: "HKCU\\Software\\Policies\\Google\\Chrome",
    valueName: BROWSER_POLICY_VALUE_NAMES.applicationLocale
  },
  {
    id: "edge.accept_language",
    browser: "edge",
    keyPath: "HKCU\\Software\\Policies\\Microsoft\\Edge",
    valueName: BROWSER_POLICY_VALUE_NAMES.acceptLanguage
  },
  {
    id: "edge.webrtc",
    browser: "edge",
    keyPath: "HKCU\\Software\\Policies\\Microsoft\\Edge",
    valueName: BROWSER_POLICY_VALUE_NAMES.webrtc
  },
  {
    id: "edge.application_locale",
    browser: "edge",
    keyPath: "HKCU\\Software\\Policies\\Microsoft\\Edge",
    valueName: BROWSER_POLICY_VALUE_NAMES.applicationLocale
  }
];
function acceptLanguageFromLang(lang) {
  const base = lang.split(".")[0];
  return base.replace("_", "-");
}
function acceptLanguageHeaderFromLang(lang) {
  const tag = acceptLanguageFromLang(lang);
  const primary = tag.split("-")[0];
  return primary === tag ? tag : `${tag},${primary}`;
}
function desiredBrowserPolicies(targetLang) {
  const accept = acceptLanguageHeaderFromLang(targetLang);
  const appLocale = acceptLanguageFromLang(targetLang);
  const entries = BROWSER_POLICY_SLOTS.map((slot) => {
    const value = (() => {
      switch (slot.valueName) {
        case BROWSER_POLICY_VALUE_NAMES.acceptLanguage:
          return accept;
        case BROWSER_POLICY_VALUE_NAMES.applicationLocale:
          return appLocale;
        case BROWSER_POLICY_VALUE_NAMES.webrtc:
          return WEBRTC_POLICY_VALUE;
      }
    })();
    return [slot.id, value];
  });
  return Object.freeze(Object.fromEntries(entries));
}
function storedMissing() {
  return Object.freeze({ kind: "missing" });
}
function storedValue(value) {
  return deepFreeze({ kind: "value", value: cloneImmutable(value) });
}
function isStoredValue(input, validateValue) {
  if (!isSafeJsonValue(input) || !isRecord2(input)) return false;
  if (input.kind === "missing") return hasExactKeys(input, ["kind"]);
  return input.kind === "value" && hasExactKeys(input, ["kind", "value"]) && input.value !== void 0 && validateValue(input.value);
}
function isLanguageEnsure(value) {
  return isRecord2(value) && (hasExactKeys(value, ["ensureLanguage", "dropLanguages"]) || hasExactKeys(value, ["ensureLanguage", "dropLanguages", "base"]) && isLanguageValue(value.base)) && validTag(value.ensureLanguage) && Array.isArray(value.dropLanguages) && value.dropLanguages.every(validTag);
}
function languageTagsOf(value) {
  return Array.isArray(value) ? value : value.languages.map((item) => item.languageTag);
}
/** Windows 会把 zh-CN 记成 zh-Hans-CN，把 ja-JP 记成中性标签 ja；这些写法表示同一种语言。 */
function fullLanguageTag(tag) {
  const full = tag.replace(/^zh-(cn|sg)$/iu, "zh-Hans-$1").replace(/^zh-(tw|hk|mo)$/iu, "zh-Hant-$1");
  return /^ja$/iu.test(full) ? "ja-JP" : full;
}
function sameLanguage(left, right) {
  return fullLanguageTag(left).toLowerCase() === fullLanguageTag(right).toLowerCase();
}
/** 写语言列表时 PowerShell 按字符串比标签：查找/移除日语既要含 ja-JP，也要含 Windows 实际返回的 ja。 */
function languageTagAliases(tag) {
  return [...new Set([tag, fullLanguageTag(tag), tag.split("-")[0]].map((item) => item.toLowerCase()))];
}
function hasLanguageTag(value, tag) {
  return languageTagsOf(value).some((item) => sameLanguage(item, tag));
}
function languageEnsureSatisfied(ensure, actual) {
  return hasLanguageTag(actual, ensure.ensureLanguage) && ensure.dropLanguages.every((tag) => !hasLanguageTag(actual, tag)) && (ensure.base === void 0 || languageTagsOf(ensure.base).every((tag) => hasLanguageTag(actual, tag)));
}
var LANGUAGE_SECTION = /^\[HKEY_CURRENT_USER\\Control Panel\\International\\User Profile(?:\\[^\]]*)?\]$/iu;
function decodeRegistryExport(encoded) {
  return gunzipSyncCulture(Buffer.from(encoded, "base64")).toString("utf16le").replace(/^\uFEFF/u, "").replace(/\r\n/gu, "\n");
}
/** 区域格式快照里的“国家/地区”是 International\Geo\Nation（同一数值也是 HomeLocation 的 GeoId）。
 * 区域格式可以和国家/地区不同，例如“日语格式 + 中国”。还原整份快照时必须按快照里的地理位置设置，
 * 不能看语言名反推；否则 Windows 会把 Geo 改回语言默认国家，读回比较就永远对不上。 */
function cultureHomeGeoId(profile) {
  try {
    let inside = false;
    for (const line of decodeRegistryExport(profile.international).split("\n")) {
      if (/^\[.+\]\s*$/u.test(line)) {
        inside = /^\[HKEY_CURRENT_USER\\Control Panel\\International\\Geo\]$/iu.test(line.trim());
        continue;
      }
      const match = inside ? /^"Nation"="([1-9]\d{0,3})"\s*$/u.exec(line.trim()) : null;
      if (match !== null) {
        const geoId = Number(match[1]);
        if (Number.isSafeInteger(geoId) && geoId <= 999) return geoId;
      }
    }
  } catch {
  }
  return null;
}
function withoutLanguageSections(text) {
  let included = true;
  return text.split("\n").filter((line) => {
    if (/^\[.+\]\s*$/u.test(line)) included = !LANGUAGE_SECTION.test(line.trim());
    return included;
  }).join("\n");
}
/** 去掉区域格式快照里的语言和键盘部分：用户自己改过语言时，还原区域格式不能把语言一起盖掉。 */
function cultureWithoutLanguages(profile) {
  const encode = (text) => gzipSyncCulture(Buffer.from("\uFEFF" + text.replace(/\n/gu, "\r\n"), "utf16le")).toString("base64");
  return {
    name: profile.name,
    international: encode(withoutLanguageSections(decodeRegistryExport(profile.international))),
    keyboardLayout: encode("Windows Registry Editor Version 5.00\n\n")
  };
}
function storedValueEquals(left, right) {
  if (left.kind === "missing" || right.kind === "missing") return left.kind === right.kind;
  if (isLanguageEnsure(right.value) && (isLanguageValue(left.value))) return languageEnsureSatisfied(right.value, left.value);
  if (isLanguageEnsure(left.value) && (isLanguageValue(right.value))) return languageEnsureSatisfied(left.value, right.value);
  if (Array.isArray(left.value) && validateLanguageProfile(right.value) || validateLanguageProfile(left.value) && Array.isArray(right.value)) {
    return languageListsEquivalent(left.value, right.value);
  }
  if (typeof left.value === "string" && validateCultureProfile(right.value)) {
    return left.value.toLowerCase() === right.value.name.toLowerCase();
  }
  if (validateCultureProfile(left.value) && typeof right.value === "string") {
    return left.value.name.toLowerCase() === right.value.toLowerCase();
  }
  if (validateCultureProfile(left.value) && validateCultureProfile(right.value)) {
    try {
      const internationals = [left, right].map((side) => decodeRegistryExport(side.value.international));
      const keyboards = [left, right].map((side) => decodeRegistryExport(side.value.keyboardLayout));
      const ignoreLanguages = internationals.some((text) => !text.split("\n").some((line) => LANGUAGE_SECTION.test(line.trim())));
      const ignoreKeyboard = keyboards.some((text) => !/^\[/mu.test(text));
      const canonicalRegistryExport = (text) => text.split("\n").map((line) => line.trim()).filter((line) => line.length > 0 && !line.startsWith(";") && !line.startsWith("Windows Registry Editor")).sort().join("\n");
      return left.value.name.toLowerCase() === right.value.name.toLowerCase() && canonicalRegistryExport(ignoreLanguages ? withoutLanguageSections(internationals[0]) : internationals[0]) === canonicalRegistryExport(ignoreLanguages ? withoutLanguageSections(internationals[1]) : internationals[1]) && (ignoreKeyboard || canonicalRegistryExport(keyboards[0]) === canonicalRegistryExport(keyboards[1]));
    } catch {
      return false;
    }
  }
  return canonicalJson(left.value) === canonicalJson(right.value);
}
// —— 还原后键盘表里多出来的值 ——
// reg import 只加、只改，不删备份里没有的值，所以启动时 Windows 加的键盘会留下来，核对也永远对不上。
// 只管 Keyboard Layout\Preload 里的单个值，不删整个键，也不管别的设置。
var PRELOAD_KEY = "HKCU\\Keyboard Layout\\Preload";
var PRELOAD_SECTION = /^\[HKEY_CURRENT_USER\\Keyboard Layout\\Preload\]$/iu;
var PRELOAD_VALUE = /^"([1-9]\d{0,3})"="([0-9a-f]{8})"$/iu;
/** 编号 → 键盘代号。不是这种写法的值不认，也就不会去动。 */
function readPreload(profile) {
  const values = /* @__PURE__ */ new Map();
  let inside = false;
  for (const line of decodeRegistryExport(profile.keyboardLayout).split("\n").map((item) => item.trim())) {
    if (/^\[.+\]$/u.test(line)) inside = PRELOAD_SECTION.test(line);
    else if (inside) {
      const match = PRELOAD_VALUE.exec(line);
      if (match !== null) values.set(match[1], match[2].toLowerCase());
    }
  }
  return values;
}
/**
 * context：original 启动前的备份；applied 刚启动好时的记录，没有就是 null；userAdded 换地区前就认出是用户加的。
 * 三样都对上才算本程序带来的：备份里没有这个编号、记录里有、现在的值和记录一样。缺一样就进 kept，只报告。
 * 编号中间不能空：后面还有要留的，前面的就不删。目标里没有键盘部分时返回 null。
 */
function preloadExtras(target, now, context) {
  if (!/^\[/mu.test(decodeRegistryExport(target.keyboardLayout))) return null;
  const [wanted, actual, original] = [target, now, context.original].map(readPreload);
  const applied = context.applied == null ? /* @__PURE__ */ new Map() : readPreload(context.applied);
  const ours = [];
  const kept = [];
  let blocked = false;
  for (const name of [.../* @__PURE__ */ new Set([...wanted.keys(), ...actual.keys()])].sort((left, right) => Number(right) - Number(left))) {
    const data = actual.get(name);
    if (wanted.has(name)) {
      blocked = true;
      continue;
    }
    const mine = !original.has(name) && applied.get(name) === data && !(context.userAdded ?? []).includes(`${name}=${data}`);
    if (mine && !blocked) ours.push({ name, data });
    else {
      kept.push({ name, data });
      blocked = true;
    }
  }
  return { ours, kept: kept.reverse() };
}
/** 除了 kept 里那几个多出来的键盘，别的都要和目标完全一样，而且没有本程序带来的残留。 */
function cultureRestored(actual, expected, context) {
  if (storedValueEquals(actual, expected)) {
    if (context !== void 0) context.kept = [];
    return true;
  }
  if (context === void 0 || ![actual, expected].every((side) => side.kind === "value" && validateCultureProfile(side.value))) return false;
  try {
    const extras = preloadExtras(expected.value, actual.value, context);
    if (extras === null || extras.ours.length > 0 || extras.kept.length === 0) return false;
    const names = new Set(extras.kept.map((item) => item.name));
    let inside = false;
    const lines = decodeRegistryExport(actual.value.keyboardLayout).split("\n").filter((line) => {
      if (/^\[.+\]$/u.test(line.trim())) inside = PRELOAD_SECTION.test(line.trim());
      return !(inside && names.has(PRELOAD_VALUE.exec(line.trim())?.[1]));
    });
    const keyboardLayout = gzipSyncCulture(Buffer.from("\uFEFF" + lines.join("\r\n"), "utf16le")).toString("base64");
    if (!storedValueEquals(storedValue({ ...actual.value, keyboardLayout }), expected)) return false;
    context.kept = extras.kept;
    return true;
  } catch {
    return false;
  }
}
var KEYBOARD_NAMES = { "0804": "中文", "0404": "繁体中文", "0411": "日语", "0412": "韩语", "0409": "美式英语", "0809": "英式英语", "0407": "德语", "040c": "法语" };
function keyboardNotice(context) {
  const kept = context?.kept ?? [];
  if (kept.length === 0) return {};
  return { notice: `键盘表比启动前多 ${kept.length} 条（${kept.map((item) => KEYBOARD_NAMES[item.data.slice(4)] ?? `代号 ${item.data}`).join("、")}）。是你加的，或者查不清是谁加的，所以没删` };
}
function deepFreeze(value, seen = /* @__PURE__ */ new Set()) {
  if (typeof value !== "object" || value === null || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}
function cloneImmutable(value) {
  if (!isSafeJsonValue(value)) throw new TypeError("Immutable values must be dense plain JSON");
  return deepFreeze(structuredClone(value));
}
function isSafeJsonValue(value, ancestors = /* @__PURE__ */ new Set()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || ancestors.has(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (Array.isArray(value)) {
    if (prototype !== Array.prototype) return false;
  } else if (prototype !== Object.prototype && prototype !== null) return false;
  const keys = Reflect.ownKeys(value);
  if (keys.some((key) => typeof key !== "string")) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Array.isArray(value)) {
    const expected = ["length", ...Array.from({ length: value.length }, (_, index) => String(index))].sort();
    if (JSON.stringify(keys.sort()) !== JSON.stringify(expected)) return false;
  }
  ancestors.add(value);
  try {
    for (const key of keys) {
      if (key === "length" && Array.isArray(value)) continue;
      const descriptor = descriptors[key];
      if (descriptor === void 0 || !("value" in descriptor) || !descriptor.enumerable) return false;
      if (!isSafeJsonValue(descriptor.value, ancestors)) return false;
    }
    return true;
  } finally {
    ancestors.delete(value);
  }
}
function isProtectionTarget(value) {
  return isRecord2(value) && isTargetShape(value) && isRegionCode(value.region);
}
function isStrictRfc3339(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/u.exec(value);
  if (match === null) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = offsetHourText === void 0 ? 0 : Number(offsetHourText);
  const offsetMinute = offsetMinuteText === void 0 ? 0 : Number(offsetMinuteText);
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59 || offsetHour > 23 || offsetMinute > 59) return false;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= maxDay && Number.isFinite(Date.parse(value));
}
function isDegradationReason(value) {
  return isRecord2(value) && hasExactKeys(value, ["kind", "slot", "cause"]) && value.kind === "browser_policy_unaligned" && BROWSER_POLICY_SLOTS.some((slot) => slot.id === value.slot) && value.cause === "access_denied";
}
function isProtectionState(value) {
  if (!isSafeJsonValue(value) || !isRecord2(value) || !hasExactKeys(value, [
    "schemaVersion",
    "revision",
    "committedTarget",
    "preferredRegion",
    "health",
    "degradation",
    "activeTransactionId",
    "updatedAt",
    ...(Object.hasOwn(value,"chromiumApplied") ? ["chromiumApplied"] : [])
  ])) return false;
  if(Object.hasOwn(value,"chromiumApplied") && !validChromiumApplied(value.chromiumApplied)) return false;
  if (value.schemaVersion !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0 || !(value.committedTarget === null || isProtectionTarget(value.committedTarget)) || !isRegionCode(value.preferredRegion) || !PROTECTION_HEALTH_VALUES.includes(value.health) || !Array.isArray(value.degradation) || !value.degradation.every(isDegradationReason) || !(value.activeTransactionId === null || typeof value.activeTransactionId === "string" && value.activeTransactionId.length > 0 && value.activeTransactionId.length <= 128) || !isStrictRfc3339(value.updatedAt)) return false;
  const uniqueReasons = new Set(value.degradation.map((reason) => reason.slot));
  if (uniqueReasons.size !== value.degradation.length) return false;
  return value.health === "degraded" ? value.degradation.length > 0 : value.degradation.length === 0;
}
var BACKUP_AUTHORITY_IDS = [
  "environment.TZ",
  "environment.LANG",
  "environment.LC_ALL",
  "systemTimezone",
  "browser.chrome.accept_language",
  "browser.chrome.webrtc",
  "browser.chrome.application_locale",
  "browser.edge.accept_language",
  "browser.edge.webrtc",
  "browser.edge.application_locale",
  "localeName",
  "userLanguageList",
  "culture"
];
function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}
function isStringOrNull(value) {
  return typeof value === "string" || value === null;
}
function isStringArrayOrNull(value) {
  return value === null || Array.isArray(value) && value.every((item) => typeof item === "string");
}
function isBase64(value) {
  return typeof value === "string" && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value) && Buffer.from(value, "base64").toString("base64") === value;
}
function isRegistryValue(value) {
  if (!isRecord2(value) || typeof value.registryType !== "string") return false;
  if ([
    "REG_NONE",
    "REG_BINARY",
    "REG_RESOURCE_LIST",
    "REG_FULL_RESOURCE_DESCRIPTOR",
    "REG_RESOURCE_REQUIREMENTS_LIST"
  ].includes(value.registryType)) {
    return hasExactKeys(value, ["registryType", "valueBase64"]) && isBase64(value.valueBase64);
  }
  if (["REG_SZ", "REG_EXPAND_SZ", "REG_LINK"].includes(value.registryType)) {
    return hasExactKeys(value, ["registryType", "value"]) && typeof value.value === "string";
  }
  if (value.registryType === "REG_DWORD" || value.registryType === "REG_DWORD_BIG_ENDIAN") {
    return hasExactKeys(value, ["registryType", "value"]) && Number.isInteger(value.value) && value.value >= 0 && value.value <= 4294967295;
  }
  if (value.registryType === "REG_MULTI_SZ") {
    return hasExactKeys(value, ["registryType", "value"]) && Array.isArray(value.value) && value.value.every((item) => typeof item === "string");
  }
  return value.registryType === "REG_QWORD" && hasExactKeys(value, ["registryType", "value"]) && typeof value.value === "string" && /^(0|[1-9]\d*)$/u.test(value.value) && value.value.length <= 20 && BigInt(value.value) <= 18446744073709551615n;
}
function isExactAuthoritySet(value) {
  return Array.isArray(value) && value.length === BACKUP_AUTHORITY_IDS.length && value.every((item, index) => item === BACKUP_AUTHORITY_IDS[index]);
}
function isBrowserPolicyBackups(value) {
  if (!isRecord2(value) || !hasExactKeys(value, BROWSER_POLICY_SLOTS.map((slot) => slot.id))) return false;
  return BROWSER_POLICY_SLOTS.every((slot) => {
    const candidate = value[slot.id];
    return isRecord2(candidate) && hasExactKeys(candidate, ["keyPath", "valueName", "value"]) && candidate.keyPath === slot.keyPath && candidate.valueName === slot.valueName && isStoredValue(candidate.value, isRegistryValue);
  });
}
function isBackupSnapshotV4(value) {
  if (!isSafeJsonValue(value) || !isRecord2(value) || !hasExactKeys(value, [
    "schemaVersion",
    "snapshotId",
    "createdAt",
    "complete",
    "authoritySet",
    "authorities"
  ])) return false;
  if (value.schemaVersion !== 4 || !isUuid(value.snapshotId) || !isStrictRfc3339(value.createdAt) || value.complete !== true || !isExactAuthoritySet(value.authoritySet) || !isRecord2(value.authorities) || !hasExactKeys(value.authorities, [
    "environment",
    "systemTimezone",
    "browserPolicies",
    "localeName",
    "userLanguageList",
    "culture"
  ])) return false;
  const authorities2 = value.authorities;
  return isRecord2(authorities2.environment) && hasExactKeys(authorities2.environment, ["TZ", "LANG", "LC_ALL"]) && isStoredValue(authorities2.environment.TZ, isStringOrNull) && isStoredValue(authorities2.environment.LANG, isStringOrNull) && isStoredValue(authorities2.environment.LC_ALL, isStringOrNull) && isStoredValue(authorities2.systemTimezone, isStringOrNull) && isBrowserPolicyBackups(authorities2.browserPolicies) && isStoredValue(authorities2.localeName, isStringOrNull) && isStoredValue(authorities2.userLanguageList, isLanguageValue) && isStoredValue(authorities2.culture, isCultureValue);
}

// src/state/repository.ts
function createMutationCoordinatorCapability(backend) {
  return issueMutationCoordinatorCapability(backend);
}
function createVerifiedRestoreAuthorityCapability(backend) {
  return issueVerifiedRestoreAuthorityCapability(backend);
}
function createNativeCompareDeleteFileSystem(filesystem) {
  return issueNativeCompareDeleteFilesystem(filesystem);
}
var STATE_SCHEMA = "cc-fix-state-v1";
var BACKUP_SCHEMA = "cc-fix-backup-v4";
var RepositoryError = class extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.code = code;
    this.name = "RepositoryError";
  }
  code;
};
var RestoreReconciliationRequiredError = class extends RepositoryError {
  constructor(reservation, message, options) {
    super("DELETE_FAILED", message, options);
    this.reservation = reservation;
    this.name = "RestoreReconciliationRequiredError";
  }
  reservation;
  reservationState = "reconcile_required";
};
var mutationQueues = /* @__PURE__ */ new Map();
var heldMutationScopes = new AsyncLocalStorage2();
function mutationKey(path) {
  const absolute = resolve3(path);
  return process.platform === "win32" ? absolute.toLocaleLowerCase("en-US") : absolute;
}
function scopeLockKey(root, filePath) {
  return `${mutationKey(root)}\0${mutationKey(filePath)}`;
}
async function withProcessMutationLock(key, action) {
  const predecessor = mutationQueues.get(key) ?? Promise.resolve();
  let release = () => void 0;
  const turn = new Promise((resolveTurn) => {
    release = resolveTurn;
  });
  const tail = predecessor.catch(() => void 0).then(() => turn);
  mutationQueues.set(key, tail);
  await predecessor.catch(() => void 0);
  try {
    return await action();
  } finally {
    release();
    if (mutationQueues.get(key) === tail) mutationQueues.delete(key);
  }
}
function asJson(value) {
  return value;
}
function backupSnapshotFingerprint(snapshot) {
  if (!isBackupSnapshotV4(snapshot)) {
    throw new RepositoryError("INVALID_BACKUP", "Cannot fingerprint an invalid backup snapshot");
  }
  return createHash3("sha256").update(canonicalJson(snapshot)).digest("hex");
}
var UnknownPayloadSchemaError = class extends Error {
};
function validateStatePayload(payload) {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload) && "schemaVersion" in payload && payload.schemaVersion !== 1) throw new UnknownPayloadSchemaError("Unknown protection state schema version");
  return isProtectionState(payload);
}
function validateBackupPayload(payload) {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload) && "schemaVersion" in payload && payload.schemaVersion !== 4) throw new UnknownPayloadSchemaError("Unknown backup schema version");
  return isBackupSnapshotV4(payload);
}
function isUnknownSchemaFailure(failure) {
  return failure?.cause instanceof UnknownPayloadSchemaError || failure?.cause instanceof CheckedEnvelopeError && failure.cause.code === "SCHEMA_MISMATCH";
}
function fromDurableError(error, corruptCode) {
  if (error instanceof RepositoryError) return error;
  if (error instanceof DurableFileError) {
    const code = ["CORRUPT", "BOTH_INVALID", "INVALID_PAYLOAD"].includes(error.code) ? corruptCode : "IO_FAILED";
    return new RepositoryError(code, `Repository durable file failed: ${error.code}`, {
      cause: error
    });
  }
  return new RepositoryError("IO_FAILED", "Repository operation failed", { cause: error });
}
var RepositoryBase = class {
  filesystem;
  paths;
  requiredBoundarySafety;
  now;
  root;
  mutationCoordinator;
  verifiedRestoreAuthority;
  constructor(options) {
    this.root = options.root;
    this.paths = statePaths(options.root);
    this.filesystem = options.filesystem ?? nodeDurableFileSystem;
    this.requiredBoundarySafety = options.requiredBoundarySafety;
    this.now = options.now ?? (() => (/* @__PURE__ */ new Date()).toISOString());
    this.mutationCoordinator = isMutationCoordinatorCapability(options.mutationCoordinator) ? options.mutationCoordinator : void 0;
    this.verifiedRestoreAuthority = isVerifiedRestoreAuthorityCapability(options.verifiedRestoreAuthority) ? options.verifiedRestoreAuthority : void 0;
  }
  mutate(operation, filePath, action) {
    if (this.mutationCoordinator === void 0) {
      throw new RepositoryError("LOCK_REQUIRED", "A mutation coordinator is required");
    }
    const request = Object.freeze({
      lockKey: scopeLockKey(this.root, filePath),
      stateRoot: this.root,
      filePath,
      operation
    });
    return (async () => {
      if (heldMutationScopes.getStore()?.has(request.lockKey) === true) {
        throw new RepositoryError("LOCK_REENTRY", "Mutation lock reentry is not permitted");
      }
      const rootRequest = Object.freeze({
        lockKey: mutationRootGateKey(this.root),
        stateRoot: this.root,
        filePath: this.root,
        operation
      });
      let rootLock;
      let lock;
      try {
        if (!isMutationRootHeld(this.root)) rootLock = await this.mutationCoordinator.acquire(rootRequest);
        lock = await this.mutationCoordinator.acquire(
          isMutationRootHeld(this.root) ? { ...request, recoveryComplete: true } : request
        );
      } catch (error) {
        await rootLock?.release().catch(() => void 0);
        if (error instanceof CapabilityError && error.code === "LOCK_REENTRY") {
          throw new RepositoryError("LOCK_REENTRY", "Mutation lock reentry is not permitted", { cause: error });
        }
        throw new RepositoryError("LOCK_REQUIRED", "Mutation lock acquisition failed", { cause: error });
      }
      let result2;
      let actionError;
      try {
        const held = new Set(heldMutationScopes.getStore() ?? []);
        held.add(request.lockKey);
        result2 = await heldMutationScopes.run(
          held,
          () => runWithHeldMutationRoot(this.root, () => withProcessMutationLock(request.lockKey, () => action(lock)))
        );
      } catch (error) {
        actionError = error;
      }
      let releaseError;
      try {
        await lock.release();
      } catch (error) {
        releaseError = error;
      }
      try {
        await rootLock?.release();
      } catch (error) {
        releaseError = releaseError === void 0 ? error : new AggregateError([releaseError, error]);
      }
      if (releaseError !== void 0) {
        if (actionError !== void 0) {
          throw new RepositoryError("IO_FAILED", "Mutation and lock release both failed", {
            cause: new AggregateError([actionError, releaseError])
          });
        }
        throw new RepositoryError("IO_FAILED", "Mutation lock release failed", { cause: releaseError });
      }
      if (actionError !== void 0) throw actionError;
      return result2;
    })();
  }
};
var StateRepository = class extends RepositoryBase {
  async readInternal() {
    let result2;
    try {
      result2 = await readCheckedFile({
        stateRoot: this.root,
        filePath: this.paths.state,
        schema: STATE_SCHEMA,
        filesystem: this.filesystem,
        ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
        validatePayload: validateStatePayload
      });
    } catch (error) {
      throw fromDurableError(error, "STATE_CORRUPT");
    }
    if (result2.kind === "missing") return result2;
    if (result2.source === "previous" && isUnknownSchemaFailure(result2.currentFailure)) {
      throw new RepositoryError(
        "STATE_CORRUPT",
        "A newer or unknown protection state schema cannot fall back to a predecessor"
      );
    }
    const value = cloneImmutable(result2.payload);
    return {
      value,
      source: result2.source,
      degraded: result2.degraded,
      recoveredFromPredecessor: result2.degraded,
      ...result2.currentFailure === void 0 ? {} : { currentFailure: result2.currentFailure }
    };
  }
  async read() {
    const result2 = await this.readInternal();
    if ("kind" in result2) throw new RepositoryError("STATE_MISSING", "Protection state is missing");
    return result2;
  }
  async initialize(preferredRegion) {
    const state = {
      schemaVersion: 1,
      revision: 0,
      committedTarget: null,
      preferredRegion,
      health: "healthy",
      degradation: [],
      activeTransactionId: null,
      updatedAt: this.now()
    };
    if (!isProtectionState(state)) {
      throw new RepositoryError("INVALID_STATE", "Initial protection state is invalid");
    }
    const immutable = cloneImmutable(state);
    return this.mutate("state.initialize", this.paths.state, async () => {
      const existing = await this.readInternal();
      if (!("kind" in existing)) {
        throw new RepositoryError("STATE_ALREADY_EXISTS", "Protection state already exists");
      }
      try {
        const durability = await writeCheckedFile({
          stateRoot: this.root,
          filePath: this.paths.state,
          schema: STATE_SCHEMA,
          filesystem: this.filesystem,
          ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
          payload: asJson(immutable),
          validatePayload: validateStatePayload
        });
        return { ...durability, value: immutable };
      } catch (error) {
        throw fromDurableError(error, "STATE_CORRUPT");
      }
    });
  }
  /** T06 migration-only atomic import. It never publishes an intermediate daily state. */
  async initializeImported(state) {
    if (!isProtectionState(state) || state.revision !== 0) {
      throw new RepositoryError("INVALID_STATE", "Imported protection state must be a valid initial revision");
    }
    const immutable = cloneImmutable(state);
    return this.mutate("state.initialize", this.paths.state, async () => {
      const existing = await this.readInternal();
      if (!("kind" in existing)) {
        throw new RepositoryError("STATE_ALREADY_EXISTS", "Protection state already exists");
      }
      try {
        const durability = await writeCheckedFile({
          stateRoot: this.root,
          filePath: this.paths.state,
          schema: STATE_SCHEMA,
          filesystem: this.filesystem,
          ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
          payload: asJson(immutable),
          validatePayload: validateStatePayload
        });
        return { ...durability, value: immutable };
      } catch (error) {
        throw fromDurableError(error, "STATE_CORRUPT");
      }
    });
  }
  async commit(expectedRevision, next) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw new RepositoryError("INVALID_STATE", "Expected revision must be a nonnegative safe integer");
    }
    if (!isSafeJsonValue(next)) {
      throw new RepositoryError("INVALID_STATE", "Next protection state contains unsafe values");
    }
    const detachedNext = cloneImmutable(next);
    return this.mutate("state.commit", this.paths.state, async () => {
      const current = await this.readInternal();
      if ("kind" in current) throw new RepositoryError("STATE_MISSING", "Protection state is missing");
      if (current.recoveredFromPredecessor) {
        throw new RepositoryError(
          "RECOVERY_REQUIRED",
          "Protection state was recovered from a predecessor and cannot be committed"
        );
      }
      if (current.value.revision !== expectedRevision) {
        throw new RepositoryError("REVISION_MISMATCH", "Protection state revision does not match");
      }
      if (expectedRevision === Number.MAX_SAFE_INTEGER) {
        throw new RepositoryError("INVALID_STATE", "Protection state revision cannot be incremented");
      }
      const state = {
        schemaVersion: 1,
        revision: expectedRevision + 1,
        ...detachedNext,
        updatedAt: this.now()
      };
      if (!isProtectionState(state)) {
        throw new RepositoryError("INVALID_STATE", "Next protection state is invalid");
      }
      const immutable = cloneImmutable(state);
      try {
        const durability = await writeCheckedFile({
          stateRoot: this.root,
          filePath: this.paths.state,
          schema: STATE_SCHEMA,
          filesystem: this.filesystem,
          ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
          payload: asJson(immutable),
          validatePayload: validateStatePayload
        });
        return { ...durability, value: immutable };
      } catch (error) {
        throw fromDurableError(error, "STATE_CORRUPT");
      }
    });
  }
};
var BackupRepository = class extends RepositoryBase {
  async readInternal() {
    let result2;
    try {
      result2 = await readCheckedFile({
        stateRoot: this.root,
        filePath: this.paths.backup,
        schema: BACKUP_SCHEMA,
        filesystem: this.filesystem,
        ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
        validatePayload: validateBackupPayload
      });
    } catch (error) {
      throw fromDurableError(error, "BACKUP_CORRUPT");
    }
    if (result2.kind === "missing") return result2;
    if (result2.source === "previous" && isUnknownSchemaFailure(result2.currentFailure)) {
      throw new RepositoryError(
        "BACKUP_CORRUPT",
        "A newer or unknown backup schema cannot fall back to a predecessor"
      );
    }
    return {
      kind: "value",
      value: cloneImmutable(result2.payload),
      source: result2.source,
      degraded: result2.degraded,
      recoveredFromPredecessor: result2.degraded,
      ...result2.currentFailure === void 0 ? {} : { currentFailure: result2.currentFailure }
    };
  }
  read() {
    return this.readInternal();
  }
  async create(snapshot) {
    if (!isBackupSnapshotV4(snapshot)) {
      throw new RepositoryError("INVALID_BACKUP", "Backup snapshot does not match schema v4");
    }
    const immutable = cloneImmutable(snapshot);
    return this.mutate("backup.create", this.paths.backup, async () => {
      const existing = await this.readInternal();
      if (existing.kind === "value") {
        throw new RepositoryError("BACKUP_ALREADY_EXISTS", "Immutable backup already exists");
      }
      try {
        const durability = await writeCheckedFile({
          stateRoot: this.root,
          filePath: this.paths.backup,
          schema: BACKUP_SCHEMA,
          filesystem: this.filesystem,
          ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
          payload: asJson(immutable),
          validatePayload: validateBackupPayload
        });
        return { ...durability, value: immutable };
      } catch (error) {
        throw fromDurableError(error, "BACKUP_CORRUPT");
      }
    });
  }
  async deleteAfterVerifiedRestore(proof) {
    if (this.verifiedRestoreAuthority === void 0) {
      throw new RepositoryError(
        "RESTORE_VERIFIER_REQUIRED",
        "A verified restore authority is required to delete the immutable backup"
      );
    }
    const verifiedRestoreAuthority = this.verifiedRestoreAuthority;
    return this.mutate("backup.delete", this.paths.backup, async (lock) => {
      const existing = await this.readInternal();
      if (existing.kind === "missing") {
        throw new RepositoryError("BACKUP_MISSING", "Immutable backup is missing");
      }
      const identity = checkedPayloadIdentity(asJson(existing.value));
      const verifiedSnapshot = Object.freeze({ ...identity });
      let reservation;
      try {
        reservation = await verifiedRestoreAuthority.reserve(lock, proof, verifiedSnapshot);
      } catch (error) {
        throw new RepositoryError("RESTORE_PROOF_INVALID", "Restore proof verification failed", {
          cause: error
        });
      }
      if (reservation === void 0) {
        throw new RepositoryError("RESTORE_PROOF_INVALID", "Restore proof rejected");
      }
      let deletion;
      try {
        deletion = await deleteCheckedFile({
          stateRoot: this.root,
          filePath: this.paths.backup,
          schema: BACKUP_SCHEMA,
          filesystem: this.filesystem,
          ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
          validatePayload: validateBackupPayload,
          expectedIdentity: identity
        });
      } catch (error) {
        try {
          await verifiedRestoreAuthority.abort(lock, reservation);
        } catch (abortError) {
          throw new RestoreReconciliationRequiredError(reservation, "Deletion failed and reservation abort requires reconciliation", {
            cause: new AggregateError([error, abortError])
          });
        }
        throw new RepositoryError("DELETE_FAILED", "Verified backup deletion failed", { cause: error });
      }
      if (deletion.committed && !deletion.possiblyDeleted) {
        try {
          await verifiedRestoreAuthority.finalize(lock, reservation);
        } catch {
          return {
            ...deletion,
            reservationState: "reconcile_required",
            reservation
          };
        }
        return { ...deletion, reservationState: "finalized" };
      }
      return {
        ...deletion,
        reservationState: "reconcile_required",
        reservation
      };
    });
  }
  async reconcileVerifiedRestoreDeletion(reservation) {
    if (this.verifiedRestoreAuthority === void 0) {
      throw new RepositoryError(
        "RESTORE_VERIFIER_REQUIRED",
        "A verified restore authority is required to reconcile backup deletion"
      );
    }
    if (!isRestoreReservation(reservation)) {
      throw new RepositoryError("RESTORE_PROOF_INVALID", "Restore reservation is invalid");
    }
    if (reservation.lockKey !== scopeLockKey(this.root, this.paths.backup)) {
      throw new RepositoryError(
        "BACKUP_IDENTITY_MISMATCH",
        "Restore reservation belongs to a different backup lock identity"
      );
    }
    const authority = this.verifiedRestoreAuthority;
    return this.mutate("backup.reconcile_delete", this.paths.backup, async (lock) => {
      const existing = await this.readInternal();
      try {
        if (existing.kind === "missing") {
          await authority.finalize(lock, reservation);
          return { kind: "finalized" };
        }
        const identity = checkedPayloadIdentity(asJson(existing.value));
        if (identity.snapshotId !== reservation.snapshot.snapshotId || identity.payloadFingerprint !== reservation.snapshot.payloadFingerprint || identity.generationIdentity !== reservation.snapshot.generationIdentity) {
          throw new RepositoryError(
            "BACKUP_IDENTITY_MISMATCH",
            "Backup identity changed while deletion required reconciliation"
          );
        }
        await authority.abort(lock, reservation);
        return { kind: "preserved_retryable" };
      } catch (error) {
        if (error instanceof RepositoryError) throw error;
        throw new RepositoryError("RESTORE_PROOF_INVALID", "Restore reservation reconciliation failed", {
          cause: error
        });
      }
    });
  }
};

// src/state/mutation-coordinator.ts
import { createHash as createHash4 } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { join as join2 } from "path";

// src/state/file-lock-store.ts
import { mkdir, open as open2, readFile as readFile2, rename as rename2, unlink as unlink2 } from "fs/promises";
import { dirname as dirname2 } from "path";
import { randomUUID as randomUUID2 } from "crypto";
function serialized(record) {
  return `${JSON.stringify(record)}
`;
}
function parse(text) {
  try {
    const value = JSON.parse(text);
    return Number.isInteger(value.pid) && typeof value.startedAtMs === "number" && typeof value.heartbeatAtMs === "number" && typeof value.lockId === "string" ? Object.freeze({ pid: value.pid, startedAtMs: value.startedAtMs, heartbeatAtMs: value.heartbeatAtMs, lockId: value.lockId }) : void 0;
  } catch {
    return void 0;
  }
}
function missing(error) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
function exists(error) {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}
var claimTurns = /* @__PURE__ */ new Map();
async function withClaimTurn(lockPath, action) {
  const predecessor = claimTurns.get(lockPath) ?? Promise.resolve();
  let releaseTurn = () => void 0;
  const turn = new Promise((resolve6) => {
    releaseTurn = resolve6;
  });
  const tail = predecessor.catch(() => void 0).then(() => turn);
  claimTurns.set(lockPath, tail);
  await predecessor.catch(() => void 0);
  try {
    return await action();
  } finally {
    releaseTurn();
    if (claimTurns.get(lockPath) === tail) claimTurns.delete(lockPath);
  }
}
var FileLockStore = class {
  constructor(path, inspector) {
    this.path = path;
    this.inspector = inspector;
    this.claimPath = `${path}.claim`;
  }
  path;
  inspector;
  claimPath;
  async read() {
    try {
      return parse(await readFile2(this.path, "utf8"));
    } catch (error) {
      if (missing(error)) return void 0;
      throw error;
    }
  }
  async create(record) {
    await mkdir(dirname2(this.path), { recursive: true });
    try {
      const handle = await open2(this.path, "wx", 384);
      try {
        await handle.writeFile(serialized(record), "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      return true;
    } catch (error) {
      if (exists(error)) return false;
      throw error;
    }
  }
  async claim() {
    const own = await this.inspector.current();
    const record = { ...own, heartbeatAtMs: Date.now(), lockId: randomUUID2() };
    if (await this.createAt(this.claimPath, record)) return record;
    let holder;
    try {
      holder = parse(await readFile2(this.claimPath, "utf8"));
    } catch (error) {
      if (!missing(error)) throw error;
    }
    if (holder !== void 0 && await this.inspector.isSameProcess(holder)) return void 0;
    try {
      await unlink2(this.claimPath);
    } catch (error) {
      if (!missing(error)) return void 0;
    }
    return await this.createAt(this.claimPath, record) ? record : void 0;
  }
  async createAt(path, record) {
    try {
      const handle = await open2(path, "wx", 384);
      try {
        await handle.writeFile(serialized(record), "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      return true;
    } catch (error) {
      if (exists(error)) return false;
      throw error;
    }
  }
  async releaseClaim(claim) {
    try {
      if (serialized(parse(await readFile2(this.claimPath, "utf8"))) === serialized(claim)) await unlink2(this.claimPath);
    } catch {
    }
  }
  async replace(expected, next) {
    return withClaimTurn(this.path, async () => {
      const claim = await this.claim();
      if (claim === void 0) return false;
      const temp = `${this.path}.${claim.lockId}.tmp`;
      try {
        if ((await this.read())?.lockId !== expected.lockId) return false;
        const handle = await open2(temp, "wx", 384);
        try {
          await handle.writeFile(serialized(next), "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename2(temp, this.path);
        return true;
      } finally {
        try {
          await unlink2(temp);
        } catch {
        }
        await this.releaseClaim(claim);
      }
    });
  }
  async remove(expected) {
    return withClaimTurn(this.path, async () => {
      const claim = await this.claim();
      if (claim === void 0) return false;
      try {
        if ((await this.read())?.lockId !== expected.lockId) return false;
        await unlink2(this.path);
        return true;
      } finally {
        await this.releaseClaim(claim);
      }
    });
  }
};

// src/state/lock.ts
import { randomUUID as randomUUID3 } from "crypto";
var StateMutationLock = class {
  constructor(store, record) {
    this.store = store;
    this.#record = record;
  }
  store;
  #released = false;
  #record;
  get record() {
    return this.#record;
  }
  async heartbeat(now) {
    if (this.#released) throw new Error("Cannot heartbeat a released lock");
    const next = Object.freeze({ ...this.#record, heartbeatAtMs: now });
    if (!await this.store.replace(this.#record, next)) throw new Error("Lock ownership was lost");
    this.#record = next;
  }
  async release() {
    if (this.#released) return;
    if (!await this.store.remove(this.#record)) throw new Error("Lock ownership was lost");
    this.#released = true;
  }
};
var MAX_ACQUIRE_ATTEMPTS = 16;
async function acquireStateMutationLock(options) {
  const attempts = options.attempts ?? 0;
  if (attempts >= MAX_ACQUIRE_ATTEMPTS) {
    throw new Error("Lock acquisition did not converge after repeated contention");
  }
  const own = await options.inspector.current();
  const proposed = Object.freeze({ ...own, heartbeatAtMs: options.now, lockId: randomUUID3() });
  if (await options.store.create(proposed)) return { kind: "acquired", lock: new StateMutationLock(options.store, proposed) };
  const existing = await options.store.read();
  if (existing === void 0) return acquireStateMutationLock({ ...options, attempts: attempts + 1 });
  if (await options.inspector.isSameProcess(existing)) return { kind: "busy", owner: existing };
  if (!options.recoveryComplete) return { kind: "recovery_required", owner: existing };
  if (!await options.store.replace(existing, proposed)) return acquireStateMutationLock({ ...options, attempts: attempts + 1 });
  return { kind: "acquired", lock: new StateMutationLock(options.store, proposed), previousOwner: existing };
}

// src/state/process-owner.ts
var nodeStartedAtMs = Math.floor(Date.now() - process.uptime() * 1e3);
function createWindowsProcessInspector(queryStartedAtMs) {
  let currentIdentity;
  const QUERY_CACHE_TTL_MS = 5e3;
  const queryCache = /* @__PURE__ */ new Map();
  const cachedQuery = async (pid) => {
    const hit = queryCache.get(pid);
    if (hit !== void 0 && Date.now() - hit.at < QUERY_CACHE_TTL_MS) return hit.value;
    const value = await queryStartedAtMs(pid);
    queryCache.set(pid, { at: Date.now(), value });
    return value;
  };
  return {
    current: async () => currentIdentity ??= (async () => {
      let startedAtMs;
      try {
        startedAtMs = await cachedQuery(process.pid);
      } catch (error) {
        throw new Error("Cannot establish current process start time", { cause: error });
      }
      if (startedAtMs === void 0) throw new Error("Cannot establish current process start time");
      return { pid: process.pid, startedAtMs };
    })(),
    // 查询失败必须上抛（issue #51 M1）："无法确认存活"绝不等于"进程已死"，
    // 否则接管路径会把活着的持锁进程误判为死亡，造成双持锁并发写。
    isSameProcess: async (owner) => await cachedQuery(owner.pid) === owner.startedAtMs
  };
}

// src/state/mutation-coordinator.ts
var execFileAsync = promisify(execFile);
var MutationRecoveryRequiredError = class extends Error {
  constructor(owner) {
    super("A previous mutation owner must be recovered before new writes");
    this.owner = owner;
  }
  owner;
};
var MutationBusyError = class extends Error {
  constructor(owner) {
    super("Another live process owns the mutation lock");
    this.owner = owner;
  }
  owner;
};
async function queryWindowsProcessStartedAtMs(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return void 0;
  const command = `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { $p.StartTime.ToUniversalTime().ToString('o') } else { 'MISSING' }`;
  const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true, encoding: "utf8" });
  const text = stdout.trim();
  if (text === "MISSING") return void 0;
  const value = Date.parse(text);
  if (!Number.isFinite(value)) throw new Error(`Unexpected process start-time output for PID ${pid}`);
  return value;
}
function createFileMutationCoordinator(options) {
  const inspector = options?.inspector ?? createWindowsProcessInspector(queryWindowsProcessStartedAtMs);
  const heartbeatMs = options?.heartbeatMs ?? 5e3;
  const now = options?.now ?? Date.now;
  return createMutationCoordinatorCapability({
    acquire: async (request) => {
      const name = createHash4("sha256").update(request.lockKey).digest("hex");
      const store = new FileLockStore(join2(request.stateRoot, "locks", `${name}.lock`), inspector);
      const result2 = await acquireStateMutationLock({
        store,
        inspector,
        now: now(),
        recoveryComplete: request.recoveryComplete === true
      });
      if (result2.kind === "busy") throw new MutationBusyError(result2.owner);
      if (result2.kind === "recovery_required") throw new MutationRecoveryRequiredError(result2.owner);
      let heartbeatError;
      const timer = setInterval(() => {
        void result2.lock.heartbeat(now()).then(
          () => {
            heartbeatError = void 0;
          },
          (error) => {
            heartbeatError = error;
          }
        );
      }, heartbeatMs);
      timer.unref();
      return { release: async () => {
        clearInterval(timer);
        await result2.lock.release();
        if (heartbeatError !== void 0) throw heartbeatError;
      } };
    }
  });
}

// src/state/journal.ts
import { randomUUID as randomUUID4 } from "crypto";
var TRANSACTION_JOURNAL_SCHEMA = "cc-fix-transaction-journal-v1";
var TRANSACTION_JOURNAL_VALUES_SCHEMA = "cc-fix-transaction-journal-values-v1";
var legalTransitions = {
  planned: ["applying", "compensated", "recovery_required"],
  applying: ["verified", "compensating", "recovery_required"],
  verified: ["applying", "compensating", "recovery_required"],
  compensating: ["compensated", "recovery_required"],
  compensated: [],
  recovery_required: ["applying", "compensating"]
};
function recoveryAction(journal) {
  if (journal.steps.every((step) => step.phase === "verified" || step.phase === "compensated")) return "none";
  return journal.kind === "protect" ? "reverse_compensation" : "forward_restore";
}
function validJournal(value) {
  const structurallyValid = typeof value === "object" && value !== null && !Array.isArray(value) && typeof value.transactionId === "string" && (value.kind === "protect" || value.kind === "restore") && Array.isArray(value.steps) && value.steps.every((step) => typeof step === "object" && step !== null && !Array.isArray(step) && typeof step.id === "string" && ["planned", "applying", "verified", "compensating", "compensated", "recovery_required"].includes(String(step.phase))) && (value.context === void 0 || validContext(value.context));
  if (!structurallyValid) return false;
  const journal = value;
  return journal.context === void 0 || (journal.kind === "protect" ? journal.context.requestedTarget !== null : journal.context.requestedTarget === null);
}
function validContext(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const context = value;
  const keys = Object.keys(context).sort().join(",");
  if (keys !== "previousState,requestedTarget" && keys !== "browserSlots,previousState,requestedTarget") return false;
  if (Object.hasOwn(context,"browserSlots") && (
    !Array.isArray(context.browserSlots) ||
    context.browserSlots.some(id=>!slotIds.includes(id)) ||
    new Set(context.browserSlots).size!==context.browserSlots.length
  )) return false;
  if (typeof context.previousState !== "object" || context.previousState === null || Array.isArray(context.previousState)) return false;
  const previous = context.previousState;
  const previousKeys=Object.keys(previous).sort().join(",");
  if(previousKeys !== "committedTarget,degradation,health,preferredRegion" &&
     previousKeys !== "chromiumApplied,committedTarget,degradation,health,preferredRegion") return false;
  const probe = {
    schemaVersion: 1,
    revision: 0,
    committedTarget: previous.committedTarget,
    preferredRegion: previous.preferredRegion,
    health: previous.health,
    degradation: previous.degradation,
    ...(previous.chromiumApplied === undefined ? {} : {chromiumApplied:previous.chromiumApplied}),
    activeTransactionId: null,
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  if (!isProtectionState(probe)) return false;
  const targetProbe = { ...probe, committedTarget: context.requestedTarget };
  return context.requestedTarget === null || isProtectionState(targetProbe);
}
/** 每记完一步就告诉界面做到哪了。只往外通知，听的人出错也不影响正常操作。 */
var progressListener = null;
function setProgressListener(listener) {
  progressListener = listener;
}
function reportProgress(event) {
  try {
    progressListener?.(event);
  } catch {
  }
}
var describeProgress = (journal) => ({ kind: journal.kind, steps: journal.steps.map((step) => ({ id: step.id, phase: step.phase })) });
var TransactionJournalRepository = class {
  constructor(root, path, filesystem) {
    this.root = root;
    this.path = path;
    this.filesystem = filesystem;
  }
  root;
  path;
  filesystem;
  get valuesPath() {
    return `${this.path}.values`;
  }
  /** 从 journal.json 读 phase 表，缺失值步骤从 values 文件补全（issue #59）。
   * 旧格式（单文件带值）直接返回；新格式无值步骤需匹配的 values 文件，缺失即视为损坏。 */
  async mergeValues(journal) {
    if (journal.steps.some((step) => step.original !== void 0 || step.desired !== void 0)) {
      return journal;
    }
    const valuesResult = await readCheckedFile({
      stateRoot: this.root,
      filePath: this.valuesPath,
      schema: TRANSACTION_JOURNAL_VALUES_SCHEMA,
      ...this.filesystem === void 0 ? {} : { filesystem: this.filesystem },
      validatePayload: validJournalValues
    });
    if (valuesResult.kind !== "ok") {
      throw new DurableFileError("CORRUPT", "Journal phase table exists but its values snapshot is missing or invalid");
    }
    const doc = valuesResult.payload;
    if (doc.transactionId !== journal.transactionId) {
      return null;
    }
    return { ...journal, steps: journal.steps.map((step) => ({ ...step, ...doc.values[step.id] ?? {} })) };
  }
  async read() {
    return (await this.readWithDegradation()).journal;
  }
  /** 记录分两个文件，先写值、后写进度。中间被读到，或者正好断电，两份就对不上：
   * 先重读；还对不上时，上次操作已做完的用不着值，照常返回并注明 valuesMissing；没做完的仍算损坏，不乱还原。 */
  async readWithDegradation() {
    for (let attempt = 1; ; attempt++) {
      const read = await this.readOnce();
      if (read.journal !== null) return read;
      if (recoveryAction(read.phases) === "none") return { journal: read.phases, degraded: read.degraded, valuesMissing: true };
      if (attempt === 5) throw new DurableFileError("CORRUPT", "Journal values snapshot belongs to a different transaction");
    }
  }
  async readOnce() {
    const result2 = await readCheckedFile({ stateRoot: this.root, filePath: this.path, schema: TRANSACTION_JOURNAL_SCHEMA, ...this.filesystem === void 0 ? {} : { filesystem: this.filesystem }, validatePayload: validJournal });
    if (result2.kind === "missing") return { journal: void 0, degraded: false };
    return { journal: await this.mergeValues(result2.payload), phases: result2.payload, degraded: result2.degraded === true };
  }
  /** plan 拆两步：先写 values 快照（含完整 original/desired），再写 phase 表（剥值）。
   * 崩溃窗口安全：values 写完 journal 未写 → journal 缺失，下次 plan 以新 transactionId 覆盖；
   * journal 写完 values 未写不可能（values 先写）。 */
  async plan(kind, steps, context) {
    const ids = steps.map((step) => typeof step === "string" ? step : step.id);
    if (new Set(ids).size !== ids.length) throw new Error("A journal plan needs unique steps");
    const existing = await this.read();
    if (existing !== void 0 && recoveryAction(existing) !== "none") {
      throw new Error("An unfinished transaction requires recovery before a new plan");
    }
    if (context !== void 0 && !validContext(context)) throw new Error("Journal context is invalid");
    const transactionId = randomUUID4();
    const values = {};
    for (const step of steps) {
      if (typeof step === "string") continue;
      values[step.id] = {
        ...step.original === void 0 ? {} : { original: step.original },
        ...step.desired === void 0 ? {} : { desired: step.desired }
      };
    }
    const valuesDocument = { transactionId, values };
    await writeCheckedFile({ stateRoot: this.root, filePath: this.valuesPath, schema: TRANSACTION_JOURNAL_VALUES_SCHEMA, ...this.filesystem === void 0 ? {} : { filesystem: this.filesystem }, payload: valuesDocument, validatePayload: validJournalValues });
    const journal = {
      transactionId,
      kind,
      steps: steps.map((step) => typeof step === "string" ? { id: step, phase: "planned" } : { id: step.id, phase: "planned" }),
      ...context === void 0 ? {} : { context: structuredClone(context) }
    };
    await writeCheckedFile({ stateRoot: this.root, filePath: this.path, schema: TRANSACTION_JOURNAL_SCHEMA, ...this.filesystem === void 0 ? {} : { filesystem: this.filesystem }, payload: journal, validatePayload: validJournal });
    reportProgress(describeProgress(journal));
    return this.mergeValues(journal);
  }
  async transition(journal, id, phase) {
    const index = journal.steps.findIndex((step) => step.id === id);
    if (index < 0) throw new Error("Journal step is not planned");
    if (!legalTransitions[journal.steps[index].phase].includes(phase)) {
      throw new Error(`Illegal journal transition: ${journal.steps[index].phase} -> ${phase}`);
    }
    const stripped = { ...journal, steps: journal.steps.map((step, i) => i === index ? { id: step.id, phase } : { id: step.id, phase: step.phase }) };
    await writeCheckedFile({ stateRoot: this.root, filePath: this.path, schema: TRANSACTION_JOURNAL_SCHEMA, ...this.filesystem === void 0 ? {} : { filesystem: this.filesystem }, payload: stripped, validatePayload: validJournal });
    reportProgress(describeProgress(stripped));
    return { ...journal, steps: journal.steps.map((step, i) => i === index ? { ...step, phase } : { ...step }) };
  }
};
function validJournalValues(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && typeof value.transactionId === "string" && typeof value.values === "object" && value.values !== null;
}

// src/state/migration.ts
import { createHash as createHash5, randomUUID as randomUUID5 } from "crypto";
import { constants } from "fs";
import { chmod, mkdir as mkdir2, open as open3, readFile as readFile3, stat } from "fs/promises";
import { isAbsolute as isAbsolute3, join as join3 } from "path";
var LEGACY_KEYS = [
  "timestamp",
  "schemaVersion",
  "activeRegion",
  "previous",
  "previousSystemTimezone",
  "previousBrowserPolicies",
  "previousLocaleName",
  "previousUserLanguages",
  "previousUserCulture"
];
var LEGACY_POLICY_TO_V4 = Object.freeze({
  "chrome/AcceptLanguage": "chrome.accept_language",
  "chrome/DefaultWebRtcIPHandlingPolicy": "chrome.webrtc",
  "chrome/ApplicationLocaleValue": "chrome.application_locale",
  "edge/AcceptLanguage": "edge.accept_language",
  "edge/DefaultWebRtcIPHandlingPolicy": "edge.webrtc",
  "edge/ApplicationLocaleValue": "edge.application_locale"
});
var LegacyMigrationError = class extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.code = code;
    this.name = "LegacyMigrationError";
  }
  code;
};
var RepositoryMigrationStateStore = class {
  constructor(repository) {
    this.repository = repository;
  }
  repository;
  async read() {
    try {
      return (await this.repository.read()).value;
    } catch (error) {
      if (error instanceof RepositoryError && error.code === "STATE_MISSING") return void 0;
      throw error;
    }
  }
  async initialize(state) {
    await this.repository.initializeImported(state);
  }
};
function validTime(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u.test(value) && Number.isFinite(Date.parse(value));
}
function activeRegion(value) {
  if (value === void 0) return { status: "missing" };
  return isRegionCode(value) ? { value, status: "legal" } : { status: "invalid" };
}
function environmentValue(value) {
  return value === null ? storedMissing() : storedValue(value);
}
function policyValue(value) {
  return value === null ? storedMissing() : storedValue({ registryType: "REG_SZ", value });
}
function parseLegacyBackupV3(bytes) {
  if (!Buffer.isBuffer(bytes)) {
    throw new LegacyMigrationError("legacy_invalid_shape", "Legacy migration parser accepts bytes only");
  }
  if (!Buffer.from(bytes.toString("utf8"), "utf8").equals(bytes)) {
    throw new LegacyMigrationError("legacy_corrupt_json", "Legacy backup is not canonical UTF-8 bytes");
  }
  let input;
  try {
    input = JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    throw new LegacyMigrationError("legacy_corrupt_json", "Legacy backup is not valid JSON", { cause: error });
  }
  if (!isPlainRecord(input)) throw new LegacyMigrationError("legacy_invalid_shape", "Legacy backup must be an object");
  if (!hasOnlyKeys(input, LEGACY_KEYS)) throw new LegacyMigrationError("legacy_invalid_shape", "Legacy backup has unknown fields");
  if (input.schemaVersion !== void 0) {
    if (!Number.isSafeInteger(input.schemaVersion) || input.schemaVersion < 1) {
      throw new LegacyMigrationError("legacy_invalid_shape", "Legacy schemaVersion is invalid");
    }
    if (input.schemaVersion > 3) {
      throw new LegacyMigrationError("legacy_unknown_schema", "A newer backup schema cannot be migrated");
    }
  }
  if (!validTime(input.timestamp)) throw new LegacyMigrationError("legacy_invalid_shape", "Legacy timestamp is invalid");
  const region = activeRegion(input.activeRegion);
  const missingFacts = [];
  if (!isPlainRecord(input.previous) || !hasOnlyKeys(input.previous, ["TZ", "LANG", "LC_ALL"])) {
    throw new LegacyMigrationError("legacy_invalid_shape", "Legacy environment snapshot is invalid");
  }
  const environment = {};
  for (const key of ["TZ", "LANG", "LC_ALL"]) {
    if (!(key in input.previous)) missingFacts.push(`previous.${key}`);
    else if (!(typeof input.previous[key] === "string" || input.previous[key] === null)) {
      throw new LegacyMigrationError("legacy_invalid_shape", `Legacy previous.${key} has an invalid type`);
    } else environment[key] = environmentValue(input.previous[key]);
  }
  if (typeof input.previousSystemTimezone !== "string" || input.previousSystemTimezone.length === 0) {
    missingFacts.push("previousSystemTimezone");
  }
  const browserPolicies = {};
  if (input.previousBrowserPolicies === void 0) {
    missingFacts.push("previousBrowserPolicies");
  } else if (!isPlainRecord(input.previousBrowserPolicies) || !hasOnlyKeys(input.previousBrowserPolicies, Object.keys(LEGACY_POLICY_TO_V4))) {
    throw new LegacyMigrationError("legacy_invalid_shape", "Legacy browser policy snapshot is invalid");
  } else {
    for (const [legacyKey, slotId] of Object.entries(LEGACY_POLICY_TO_V4)) {
      if (!(legacyKey in input.previousBrowserPolicies)) {
        missingFacts.push(`previousBrowserPolicies.${legacyKey}`);
        continue;
      }
      const value = input.previousBrowserPolicies[legacyKey];
      if (!(typeof value === "string" || value === null)) {
        throw new LegacyMigrationError("legacy_invalid_shape", `Legacy browser policy ${legacyKey} has an invalid type`);
      }
      const slot = BROWSER_POLICY_SLOTS.find((candidate) => candidate.id === slotId);
      browserPolicies[slotId] = { keyPath: slot.keyPath, valueName: slot.valueName, value: policyValue(value) };
    }
  }
  if (typeof input.previousLocaleName !== "string") missingFacts.push("previousLocaleName");
  if (!Array.isArray(input.previousUserLanguages) || !input.previousUserLanguages.every((value) => typeof value === "string")) {
    missingFacts.push("previousUserLanguages");
  }
  if (typeof input.previousUserCulture !== "string") missingFacts.push("previousUserCulture");
  if (missingFacts.length > 0) {
    return {
      kind: "incomplete",
      reason: "legacy_daily_facts_incomplete",
      ...region.value === void 0 ? {} : { activeRegion: region.value },
      activeRegionStatus: region.status,
      missingFacts
    };
  }
  const backup = {
    schemaVersion: 4,
    snapshotId: "00000000-0000-4000-8000-000000000000",
    createdAt: input.timestamp,
    complete: true,
    authoritySet: [...BACKUP_AUTHORITY_IDS],
    authorities: {
      environment,
      systemTimezone: storedValue(input.previousSystemTimezone),
      browserPolicies,
      localeName: storedValue(input.previousLocaleName),
      userLanguageList: storedValue(input.previousUserLanguages),
      culture: storedValue(input.previousUserCulture)
    }
  };
  if (!isBackupSnapshotV4(backup)) {
    throw new LegacyMigrationError("legacy_invalid_shape", "Legacy backup cannot form a valid v4 snapshot");
  }
  return {
    kind: "complete",
    ...region.value === void 0 ? {} : { activeRegion: region.value },
    activeRegionStatus: region.status,
    backup
  };
}
function isTarget(value) {
  return isPlainRecord(value) && hasOnlyKeys(value, ["mode", "region"]) && (value.mode === "standard" || value.mode === "deep") && isRegionCode(value.region);
}
function normalizeObservation(observation) {
  if (!isPlainRecord(observation) || !hasOnlyKeys(observation, ["candidates", "health", "degradation"]) || !Array.isArray(observation.candidates) || !observation.candidates.every(isTarget)) return void 0;
  const targets = [...new Map(observation.candidates.map((target) => [`${target.mode}:${target.region}`, target])).values()];
  const health = observation.health ?? "healthy";
  const degradation = observation.degradation ?? [];
  if (!(health === "healthy" || health === "degraded") || !Array.isArray(degradation)) return void 0;
  const probe = {
    schemaVersion: 1,
    revision: 0,
    committedTarget: targets[0] ?? null,
    preferredRegion: targets[0]?.region ?? "us",
    health,
    degradation,
    activeTransactionId: null,
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  if (!isProtectionState(probe)) return void 0;
  return { targets, health, degradation: structuredClone(degradation) };
}
function result(kind, reason, committedTarget, stateWritten, evidence) {
  return Object.freeze({
    kind,
    reason,
    committedTarget,
    stateWritten,
    ...evidence === void 0 ? {} : {
      evidencePath: evidence.path,
      evidenceHash: evidence.hash,
      evidenceDirectoryDurability: evidence.directoryDurability
    }
  });
}
function initialState(preferredRegion, committedTarget, health, degradation, now) {
  return {
    schemaVersion: 1,
    revision: 0,
    committedTarget,
    preferredRegion,
    health,
    degradation,
    activeTransactionId: null,
    updatedAt: now()
  };
}
async function runMigration(options) {
  let existing;
  try {
    existing = await options.stateStore.read();
  } catch {
    return result("failed", "state_read_failed", null, false);
  }
  if (existing !== void 0) return result("noop", "already_initialized", existing.committedTarget, false);
  let bytes;
  try {
    bytes = await options.backupStore.readBytes();
  } catch {
    return result("failed", "backup_conversion_failed", null, false);
  }
  const now = options.now ?? (() => (/* @__PURE__ */ new Date()).toISOString());
  if (bytes === void 0) {
    if (options.preferredRegion !== void 0 && !isRegionCode(options.preferredRegion)) {
      return result("failed", "invalid_preferred_region", null, false);
    }
    const preferred = options.preferredRegion ?? "us";
    try {
      await options.stateStore.initialize(initialState(preferred, null, "healthy", [], now));
      return result("migrated", options.preferredRegion === void 0 ? "daily_initialized_default" : "daily_initialized_preferred", null, true);
    } catch {
      return result("failed", "state_commit_failed", null, false);
    }
  }
  const hash = createHash5("sha256").update(bytes).digest("hex");
  let evidence;
  try {
    evidence = await options.evidenceStore.preserve(options.root, bytes, hash);
    if (evidence.hash !== hash || evidence.readOnly !== true) throw new Error("Evidence verification contract failed");
  } catch {
    return result("failed", "evidence_preservation_failed", null, false);
  }
  let parsed;
  try {
    parsed = parseLegacyBackupV3(bytes);
  } catch (error) {
    return result("failed", error instanceof LegacyMigrationError ? error.code : "legacy_invalid_shape", null, false, evidence);
  }
  if (parsed.kind === "incomplete") {
    return result("recovery_required", parsed.reason, null, false, evidence);
  }
  let observation;
  try {
    observation = normalizeObservation(await options.classifier.classify());
  } catch {
    observation = void 0;
  }
  if (observation === void 0) return result("failed", "legacy_classifier_invalid", null, false, evidence);
  if (observation.targets.length !== 1) {
    return result("recovery_required", "legacy_target_ambiguous", null, false, evidence);
  }
  const target = observation.targets[0];
  if (parsed.activeRegionStatus === "legal" && parsed.activeRegion !== target.region) {
    return result("recovery_required", "legacy_target_mismatch", null, false, evidence);
  }
  let snapshotId;
  try {
    snapshotId = (options.snapshotId ?? randomUUID5)();
  } catch {
    return result("failed", "snapshot_id_failed", null, false, evidence);
  }
  const snapshot = { ...parsed.backup, snapshotId };
  if (!isBackupSnapshotV4(snapshot)) return result("failed", "legacy_invalid_shape", null, false, evidence);
  try {
    await options.backupStore.replaceLegacy(bytes, snapshot);
  } catch {
    return result("failed", "backup_conversion_failed", null, false, evidence);
  }
  try {
    await options.stateStore.initialize(initialState(target.region, target, observation.health, observation.degradation, now));
  } catch {
    try {
      await options.backupStore.restoreLegacy(bytes);
    } catch {
      return result("recovery_required", "legacy_restore_failed", target, false, evidence);
    }
    return Object.freeze({ ...result("recovery_required", "state_commit_failed", target, false, evidence), retryable: true });
  }
  return result("migrated", "legacy_v3_migrated", target, true, evidence);
}
async function migrateLegacyProtection(options) {
  if (!isAbsolute3(options.root) || !isMutationCoordinatorCapability(options.coordinator)) {
    return result("failed", "lock_required", null, false);
  }
  let lock;
  try {
    lock = await options.coordinator.acquire({
      lockKey: mutationRootGateKey(options.root),
      stateRoot: options.root,
      filePath: options.root,
      operation: "migration.run"
    });
  } catch (error) {
    if (!(error instanceof MutationRecoveryRequiredError)) {
      return result("failed", "lock_failed", null, false);
    }
    try {
      lock = await options.coordinator.acquire({
        lockKey: mutationRootGateKey(options.root),
        stateRoot: options.root,
        filePath: options.root,
        operation: "migration.run",
        recoveryComplete: true
      });
    } catch {
      return result("failed", "lock_failed", null, false);
    }
  }
  let migrationResult;
  let releaseFailed = false;
  try {
    migrationResult = await runWithHeldMutationRoot(options.root, () => runMigration(options));
  } finally {
    try {
      await lock.release();
    } catch {
      releaseFailed = true;
    }
  }
  if (releaseFailed) {
    return result(
      migrationResult.stateWritten ? "recovery_required" : "failed",
      "lock_release_failed",
      migrationResult.committedTarget,
      migrationResult.stateWritten,
      migrationResult.evidencePath === void 0 ? void 0 : {
        path: migrationResult.evidencePath,
        hash: migrationResult.evidenceHash,
        directoryDurability: migrationResult.evidenceDirectoryDurability,
        readOnly: true,
        boundarySafety: "identity_checked_non_atomic"
      }
    );
  }
  return migrationResult;
}
var NodeLegacyBackupConversionStore = class {
  constructor(options) {
    this.options = options;
    this.path = statePaths(options.root).backup;
    this.filesystem = options.filesystem ?? nodeDurableFileSystem;
    this.requiredBoundarySafety = options.requiredBoundarySafety;
  }
  options;
  path;
  filesystem;
  requiredBoundarySafety;
  async readBytes() {
    await this.validateBoundary();
    try {
      const bytes = Buffer.from(await this.filesystem.readFile(this.path), "utf8");
      await this.validateBoundary();
      return bytes;
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
      if (code === "ENOENT") return void 0;
      throw error;
    }
  }
  async replaceLegacy(expected, snapshot) {
    if (!isBackupSnapshotV4(snapshot)) throw new Error("Invalid v4 migration snapshot");
    const before = await this.readBytes();
    if (before === void 0 || !before.equals(expected)) throw new Error("Legacy backup changed before conversion");
    try {
      await writeCheckedFile({
        stateRoot: this.options.root,
        filePath: this.path,
        schema: "cc-fix-backup-v4",
        filesystem: this.filesystem,
        ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
        payload: snapshot,
        validatePayload: (payload) => isBackupSnapshotV4(payload)
      });
    } catch (error) {
      const after = await this.readBytes().catch(() => void 0);
      if (after?.equals(expected)) throw error;
      const converted = await this.readConverted(snapshot).catch(() => false);
      if (converted) return;
      await this.restoreLegacy(expected).catch(() => void 0);
      throw new Error("Legacy conversion failed after an uncertain replacement; verified evidence is retained", { cause: error });
    }
    if (!await this.readConverted(snapshot)) throw new Error("Converted v4 backup failed readback verification");
  }
  async restoreLegacy(expected) {
    const text = expected.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(expected)) throw new Error("Legacy bytes are not lossless UTF-8");
    await this.validateBoundary();
    const temporary = `${this.path}.migration-restore-${randomUUID5()}.tmp`;
    let handle;
    try {
      handle = await this.filesystem.open(temporary, "wx");
      await handle.writeFile(text);
      await handle.sync();
      await handle.close();
      handle = void 0;
      await this.filesystem.replace(temporary, this.path);
      await this.validateBoundary();
      const restored = await this.readBytes();
      if (restored === void 0 || !restored.equals(expected)) throw new Error("Legacy byte restoration verification failed");
      let directory;
      try {
        directory = await this.filesystem.openDirectory(this.options.root);
        await directory.sync();
      } catch (error) {
        const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
        if (!(this.filesystem.directorySyncCapability === "unsupported" || code === "EINVAL" || code === "EPERM")) throw error;
      } finally {
        await directory?.close().catch(() => void 0);
      }
    } finally {
      await handle?.close().catch(() => void 0);
      await this.filesystem.unlink(temporary).catch(() => void 0);
    }
  }
  async readConverted(expected) {
    const read = await readCheckedFile({
      stateRoot: this.options.root,
      filePath: this.path,
      schema: "cc-fix-backup-v4",
      filesystem: this.filesystem,
      ...this.requiredBoundarySafety === void 0 ? {} : { requiredBoundarySafety: this.requiredBoundarySafety },
      validatePayload: (payload) => isBackupSnapshotV4(payload)
    });
    return read.kind === "ok" && canonicalJson(read.payload) === canonicalJson(expected);
  }
  async validateBoundary() {
    await validateDurablePathBoundary(
      this.options.root,
      this.path,
      this.filesystem,
      this.requiredBoundarySafety
    );
  }
};
var nodeLegacyEvidenceBackend = {
  ensureDirectory: (path) => mkdir2(path, { recursive: true }).then(() => void 0),
  createExclusive: async (path) => {
    const handle = await open3(path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 384);
    return {
      write: (bytes) => handle.writeFile(bytes).then(() => void 0),
      sync: () => handle.sync(),
      close: () => handle.close()
    };
  },
  readBytes: (path) => readFile3(path),
  setReadOnly: (path) => chmod(path, 292),
  queryReadOnly: async (path) => (await stat(path)).mode & 146 ? false : true,
  syncDirectory: async (path) => {
    let handle;
    try {
      handle = await open3(path, "r");
      await handle.sync();
      return "durable";
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
      if (code === "EINVAL" || code === "EPERM") return "unsupported";
      throw error;
    } finally {
      await handle?.close().catch(() => void 0);
    }
  }
};
var NodeLegacyEvidenceStore = class {
  constructor(backend = nodeLegacyEvidenceBackend, filesystem = nodeDurableFileSystem, requiredBoundarySafety) {
    this.backend = backend;
    this.filesystem = filesystem;
    this.requiredBoundarySafety = requiredBoundarySafety;
  }
  backend;
  filesystem;
  requiredBoundarySafety;
  async preserve(root, bytes, hash) {
    if (!isAbsolute3(root) || !/^[0-9a-f]{64}$/u.test(hash) || createHash5("sha256").update(bytes).digest("hex") !== hash) {
      throw new Error("Invalid migration evidence request");
    }
    const directory = join3(root, "migration-evidence");
    const path = join3(directory, `legacy-v3-sha256-${hash}.json`);
    await this.validateBoundary(root, join3(root, ".legacy-migration-boundary-probe"));
    await this.backend.ensureDirectory(directory);
    await this.validateBoundary(root, path);
    let handle;
    try {
      handle = await this.backend.createExclusive(path);
      await handle.write(bytes);
      await handle.sync();
      await handle.close();
      handle = void 0;
    } catch (error) {
      await handle?.close().catch(() => void 0);
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
      if (code !== "EEXIST") throw error;
      const existing = await this.backend.readBytes(path);
      if (!existing.equals(bytes)) throw new Error("Migration evidence hash-path collision contains different bytes");
    }
    const readback = await this.backend.readBytes(path);
    await this.validateBoundary(root, path);
    if (!readback.equals(bytes) || createHash5("sha256").update(readback).digest("hex") !== hash) {
      throw new Error("Migration evidence readback verification failed");
    }
    await this.backend.setReadOnly(path);
    const afterReadonly = await this.backend.readBytes(path);
    await this.validateBoundary(root, path);
    if (!afterReadonly.equals(bytes) || !await this.backend.queryReadOnly(path)) {
      throw new Error("Migration evidence read-only verification failed");
    }
    const directoryDurability = await this.backend.syncDirectory(directory);
    return Object.freeze({ path, hash, directoryDurability, readOnly: true, boundarySafety: "identity_checked_non_atomic" });
  }
  async validateBoundary(root, path) {
    if (this.backend !== nodeLegacyEvidenceBackend) return;
    await validateDurablePathBoundary(root, path, this.filesystem, this.requiredBoundarySafety);
  }
};

// src/platform/windows/native-backend.ts
import { execFile as execFile2 } from "child_process";
import { promisify as promisify2 } from "util";

// src/platform/windows/browser-policy.ts
var slotIds = BROWSER_POLICY_SLOTS.map((slot) => slot.id);
function isBrowserPolicyProfile(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === slotIds.length && slotIds.every((id) => typeof value[id] === "string" || value[id] === null);
}
const CHROMIUM_BROWSER_IDS = ["chrome", "edge"];

function chromiumPolicyScope(browserIds) {
  if (!Array.isArray(browserIds) || browserIds.some(id => !CHROMIUM_BROWSER_IDS.includes(id)) ||
      new Set(browserIds).size !== browserIds.length) throw new Error("无效的浏览器开关范围");
  return BROWSER_POLICY_SLOTS.filter(slot => browserIds.includes(slot.browser)).map(slot => slot.id);
}

function projectBrowserPolicy(value, original, slots) {
  if (!slots) return value;
  if (value?.kind !== "value" || original?.kind !== "value") {
    throw new Error("浏览器策略缺少可以安全写入的快照");
  }
  const profile = { ...original.value };
  for (const id of slots) profile[id] = value.value[id];
  return storedValue(profile);
}

function scopeChromiumAuthorities(authorities, original, slots) {
  if (!slots) return authorities;
  const browser = authorities.browser_policies;
  return {
    ...authorities,
    browser_policies:{
      read: async () => projectBrowserPolicy(await browser.read(),original,slots),
      write: value => browser.write(value,slots),
    },
  };
}

function validChromiumApplied(value) {
  return isRecord2(value) && Object.entries(value).every(([id,item]) =>
    BROWSER_POLICY_SLOTS.some(slot=>slot.id===id) && (item===null || typeof item==="string"));
}

function chromiumRestoreOrder(target, applied) {
  const standard = managedStepIds(target);
  return applied && Object.keys(applied).length && !standard.includes("browser_policies")
    ? [...standard,"browser_policies"] : standard;
}

function chromiumAppliedAfter(initial, target, scope, desired, observed, result) {
  if (scope === undefined && initial.chromiumApplied === undefined) return undefined;
  const previous = initial.chromiumApplied ?? (manages(initial.committedTarget,"browser_policies")
    ? Object.fromEntries(Object.entries(desiredValues(initial.committedTarget).browser_policies.value)
      .filter(([id])=>!initial.degradation.some(reason=>reason.slot===id)))
    : {});
  const applied={...previous};
  const slots=scope ?? BROWSER_POLICY_SLOTS.map(slot=>slot.id);
  if (manages(target,"browser_policies")) {
    if (!observed.browser_policies) {
      for (const id of slots) {
        if (!result.degraded.some(reason=>reason.slot===id)) applied[id]=desired.browser_policies.value[id];
      }
    }
  } else if (manages(initial.committedTarget,"browser_policies")) {
    for (const id of slots) delete applied[id];
  }
  return applied;
}
function chromiumPreviouslyApplied(state) {
  if (state.chromiumApplied !== undefined) return state.chromiumApplied;
  if (!manages(state.committedTarget,"browser_policies")) return {};
  return Object.fromEntries(Object.entries(desiredValues(state.committedTarget).browser_policies.value)
    .filter(([id])=>!state.degradation.some(reason=>reason.slot===id)));
}

function createBrowserPolicyProfileAuthority(registry) {
  return Object.freeze({
    read: async () => {
      const profile = Object.fromEntries(await Promise.all(slotIds.map(async (id) => [id, await registry.read(id)])));
      if (!isBrowserPolicyProfile(profile)) throw new Error("Invalid browser policy profile read");
      return storedValue(profile);
    },
    write: async (value, slots = slotIds) => {
      if (value.kind === "missing") {
        for (const id of slots) await registry.remove(id);
        return;
      }
      if (!isBrowserPolicyProfile(value.value)) throw new Error("Invalid browser policy profile for write");
      const unaligned = [];
      for (const id of slots) {
        const next = value.value[id];
        if (next === null) {
          await registry.remove(id);
          continue;
        }
        const outcome = await registry.write(id, next);
        if (outcome === "access_denied") {
          unaligned.push(Object.freeze({ kind: "browser_policy_unaligned", slot: id, cause: "access_denied" }));
          continue;
        }
        const actual = await registry.read(id);
        if (actual !== next) throw new Error(`Readback mismatch for browser policy ${id}`);
      }
      return unaligned.length === 0 ? void 0 : Object.freeze({ unaligned });
    }
  });
}

// src/platform/windows/authority.ts
var AuthorityError = class extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.code = code;
  }
  code;
};
function createWindowsAuthority(id, io) {
  async function read() {
    const raw = await io.readRaw();
    if (raw === null) return storedMissing();
    if (!io.validate(raw)) throw new AuthorityError("INVALID_VALUE", `Invalid value read from ${id}`);
    return storedValue(raw);
  }
  const authority = {
    id,
    read,
    matches: (actual, value, context) => io.matches === void 0 ? storedValueEquals(actual, value) : io.matches(actual, value, context),
    write: async (value, context) => {
      if (value.kind === "value" && !io.validate(value.value)) {
        throw new AuthorityError("INVALID_VALUE", `Invalid value for ${id}`);
      }
      if (value.kind === "missing") await io.removeRaw();
      else await io.writeRaw(value.value, context);
      const actual = await read();
      if (!authority.matches(actual, value, context)) throw new AuthorityError("READBACK_MISMATCH", `Readback did not match ${id}`);
    }
  };
  return Object.freeze(authority);
}

/** 只有区域格式这一步带对照；没有 matches 的（测试里的替身）照旧严格比较。 */
function stepContext(id, cultureContext) {
  return id === "user_culture" ? cultureContext : void 0;
}
function stepMatches(authority, actual, expected, context) {
  return authority.matches === void 0 ? storedValueEquals(actual, expected) : authority.matches(actual, expected, context);
}

// src/platform/windows/environment.ts
var MANAGED_ENVIRONMENT_KEYS = ["TZ", "LANG", "LC_ALL"];
function createEnvironmentProfileAuthority(registry) {
  return createWindowsAuthority("environment", {
    readRaw: async () => {
      const [TZ, LANG, LC_ALL] = await Promise.all(MANAGED_ENVIRONMENT_KEYS.map((key) => registry.read(key)));
      return { TZ, LANG, LC_ALL };
    },
    writeRaw: async (value) => {
      for (const key of MANAGED_ENVIRONMENT_KEYS) {
        const next = value[key];
        if (next === null) await registry.remove(key);
        else await registry.write(key, next);
      }
    },
    removeRaw: async () => {
      for (const key of MANAGED_ENVIRONMENT_KEYS) await registry.remove(key);
    },
    validate: (value) => typeof value === "object" && value !== null && Object.keys(value).length === 3 && MANAGED_ENVIRONMENT_KEYS.every((key) => typeof value[key] === "string" || value[key] === null)
  });
}

// src/platform/windows/locale.ts
var languageTag = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;
var validTag = (value) => typeof value === "string" && languageTag.test(value);
var languageBase = (tag) => tag.split("-")[0].toLowerCase();
function languageListsEquivalent(desired, actual) {
  const desiredTags = Array.isArray(desired) ? desired : desired.languages.map((item) => item.languageTag);
  const actualTags = Array.isArray(actual) ? actual : actual.languages.map((item) => item.languageTag);
  if (desiredTags.length !== actualTags.length) return false;
  return desiredTags.every((tag, index) => sameLanguage(tag,actualTags[index]));
}
function validateLanguages(value) {
  return Array.isArray(value) && value.every(validTag);
}
function validateLanguageProfile(value) {
  return isRecord2(value) && hasExactKeys(value, ["languages", "defaultInputMethodTip"]) && Array.isArray(value.languages) && value.languages.length <= 256 && value.languages.every((item) => isRecord2(item) && hasExactKeys(item, ["languageTag", "inputMethodTips", "spellchecking", "handwriting"]) && validTag(item.languageTag) && Array.isArray(item.inputMethodTips) && item.inputMethodTips.every((tip) => typeof tip === "string" && tip.length > 0 && tip.length <= 1024) && typeof item.spellchecking === "boolean" && typeof item.handwriting === "boolean") && (value.defaultInputMethodTip === null || typeof value.defaultInputMethodTip === "string" && value.defaultInputMethodTip.length <= 1024);
}
function isLanguageValue(value) {
  return validateLanguages(value) || validateLanguageProfile(value);
}
function validateCultureProfile(value) {
  return isRecord2(value) && hasExactKeys(value, ["name", "international", "keyboardLayout"]) && validTag(value.name) && typeof value.international === "string" && value.international.length > 0 && value.international.length <= 100000 && typeof value.keyboardLayout === "string" && value.keyboardLayout.length > 0 && value.keyboardLayout.length <= 100000;
}
function isCultureValue(value) {
  return validTag(value) || validateCultureProfile(value);
}
function createLocaleAuthorities(registry) {
  return Object.freeze({
    localeName: createWindowsAuthority("locale_name", { readRaw: () => registry.readLocale(), writeRaw: (value) => registry.writeLocale(value), removeRaw: () => registry.removeLocale(), validate: validTag }),
    userLanguages: Object.freeze({
      id: "user_languages",
      read: async () => {
        const raw = await registry.readLanguages();
        if (raw === null) return storedMissing();
        if (!isLanguageValue(raw)) throw new AuthorityError("INVALID_VALUE", "Invalid value read from user_languages");
        return storedValue(raw);
      },
      write: async (value) => {
        if (value.kind === "value") {
          if (isLanguageEnsure(value.value)) {
            await registry.writeLanguages(value.value);
            const afterEnsure = await registry.readLanguages();
            if (afterEnsure === null || !isLanguageValue(afterEnsure) || !languageEnsureSatisfied(value.value, afterEnsure)) {
              throw new AuthorityError("READBACK_MISMATCH", "Readback did not match user_languages");
            }
            return;
          }
          if (!isLanguageValue(value.value)) throw new AuthorityError("INVALID_VALUE", "Invalid value for user_languages");
          await registry.writeLanguages(value.value);
        } else {
          await registry.removeLanguages();
        }
        const actual = await registry.readLanguages();
        const expected = value.kind === "value" ? value.value : [];
        const expectedLength = Array.isArray(expected) ? expected.length : expected.languages.length;
        if (actual === null) {
          if (expectedLength > 0) throw new AuthorityError("READBACK_MISMATCH", "Readback did not match user_languages");
          return;
        }
        if (!isLanguageValue(actual)) throw new AuthorityError("INVALID_VALUE", "Invalid value read from user_languages");
        if (!Array.isArray(expected) && validateLanguageProfile(expected)) {
          if (!storedValueEquals(storedValue(actual), value)) throw new AuthorityError("READBACK_MISMATCH", "Readback did not match user_languages");
          return;
        }
        if (!languageListsEquivalent(expected, actual)) {
          throw new AuthorityError("READBACK_MISMATCH", "Readback did not match user_languages");
        }
      }
    }),
    userCulture: Object.freeze({ tidyKeyboards: registry.tidyKeyboards, ...createWindowsAuthority("user_culture", { readRaw: () => registry.readCulture(), writeRaw: (value, context) => registry.writeCulture(value, context), removeRaw: () => registry.removeCulture(), validate: isCultureValue, matches: cultureRestored }) })
  });
}

// src/platform/windows/timezone.ts
var TIMEZONE_ID_PATTERN = /^[\x20-\x7E]{1,128}$/u;
function createTimezoneAuthority(system) {
  return createWindowsAuthority("system_timezone", {
    readRaw: () => system.read(),
    writeRaw: async (value) => {
      if (await system.read() !== value) {
        await system.write(value);
      }
    },
    removeRaw: async () => {
      throw new Error("System timezone cannot be removed");
    },
    validate: (value) => typeof value === "string" && TIMEZONE_ID_PATTERN.test(value)
  });
}

// src/platform/windows/native-backend.ts
var execFileAsync2 = promisify2(execFile2);
var runWindowsCommand = async (executable, args, options) => {
  const result2 = await execFileAsync2(executable, [...args], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 6e4,
    env: options?.env
  });
  return { stdout: result2.stdout, stderr: result2.stderr };
};
function commandErrorText(error) {
  if (typeof error !== "object" || error === null) return String(error);
  const candidate = error;
  return `${String(candidate.message ?? "")}
${String(candidate.stderr ?? "")}`;
}
function commandExitCode(error) {
  if (typeof error !== "object" || error === null) return null;
  const code = error.code;
  return typeof code === "number" && Number.isInteger(code) ? code : null;
}
function isAccessDeniedError(error) {
  if (commandExitCode(error) === 5) return true;
  const text = commandErrorText(error);
  return /access is denied|access denied|拒绝访问|权限/iu.test(text);
}
var registryTypeLine = /^[ \t]*\S+[ \t]+(REG_[A-Z_]+)(?:[ \t]+(.*))?[ \t]*$/iu;
/** reg.exe 对“不存在”和很多读取失败都返回 1。这里列出上级来证实真的不存在；证实不了就返回 false。 */
async function isRegistryKeyAbsent(runner, keyPath) {
  const cut = keyPath.lastIndexOf("\\");
  if (cut <= 0) return false;
  const parent = keyPath.slice(0, cut);
  const leaf = keyPath.slice(cut).toLowerCase();
  try {
    const { stdout } = await runner("reg.exe", ["query", parent]);
    return !stdout.split(/\r?\n/u).some((line) => /^HKEY_/iu.test(line) && line.trim().toLowerCase().endsWith(leaf));
  } catch (error) {
    if (commandExitCode(error) !== 1) throw error;
    return isRegistryKeyAbsent(runner, parent);
  }
}
async function isRegistryValueAbsent(runner, keyPath, valueName) {
  try {
    const { stdout } = await runner("reg.exe", ["query", keyPath]);
    const wanted = valueName.toLowerCase();
    return !stdout.split(/\r?\n/u).some((line) => (/^\s+(.+?)\s+REG_[A-Z_]+(?:\s|$)/u.exec(line)?.[1] ?? "").toLowerCase() === wanted);
  } catch (error) {
    if (commandExitCode(error) !== 1) throw error;
    return isRegistryKeyAbsent(runner, keyPath);
  }
}
async function readRegistryString(runner, keyPath, valueName) {
  try {
    const result2 = await runner("reg.exe", ["query", keyPath, "/v", valueName]);
    const match = result2.stdout.split(/\r?\n/u).map((line) => registryTypeLine.exec(line)).find((candidate) => candidate !== null);
    if (match == null) throw new Error(`读取失败：看不懂注册表 ${keyPath} 里 ${valueName} 的返回内容`);
    return match[2] ?? "";
  } catch (error) {
    if (commandExitCode(error) === 1 && await isRegistryValueAbsent(runner, keyPath, valueName)) return null;
    if (commandExitCode(error) === null) throw error;
    throw new Error(`读取失败：读不到注册表 ${keyPath} 里的 ${valueName}（不是“没有设置”）。为了不记错备份，已停止`, { cause: error });
  }
}
async function writeRegistryString(runner, keyPath, valueName, value) {
  await runner("reg.exe", ["add", keyPath, "/v", valueName, "/t", "REG_SZ", "/d", value, "/f"]);
}
async function removeRegistryValue(runner, keyPath, valueName) {
  try {
    await runner("reg.exe", ["delete", keyPath, "/v", valueName, "/f"]);
  } catch (error) {
    if (await readRegistryString(runner, keyPath, valueName) !== null) throw error;
  }
}
var POWERSHELL_JSON_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  "$json=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:ENVALIGN_INPUT_B64))",
  "$value=ConvertFrom-Json -InputObject $json"
].join(";");
var CULTURE_PARTIAL_REPAIR_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
$b=[Convert]::FromBase64String([string]$value.international)
$ms=[IO.MemoryStream]::new($b)
$gz=[IO.Compression.GZipStream]::new($ms,[IO.Compression.CompressionMode]::Decompress)
$out=[IO.MemoryStream]::new()
try{$gz.CopyTo($out)}finally{$gz.Dispose()}
$text=[Text.Encoding]::Unicode.GetString($out.ToArray()).TrimStart([char]0xFEFF)
$logical=[Collections.Generic.List[string]]::new()
foreach($ln in ($text -split '\r?\n')){if($logical.Count -gt 0 -and $logical[$logical.Count-1].EndsWith('\')){$logical[$logical.Count-1]=$logical[$logical.Count-1].TrimEnd('\')+$ln.TrimStart()}else{$logical.Add($ln)}}
$keep=@('Windows Registry Editor Version 5.00','')
$included=$false
foreach($ln in $logical){if($ln -match '^\[(.+)\]\s*$'){$name=$Matches[1];$included=($name -ieq 'HKEY_CURRENT_USER\Control Panel\International\User Profile') -or ($name -like 'HKEY_CURRENT_USER\Control Panel\International\User Profile\*');if($included){$keep+=$ln}}elseif($included -and $ln.Trim().Length -gt 0 -and $ln -notmatch '^"Languages"'){$keep+=$ln}}
$p=Join-Path $env:TEMP ('envalign-partial-'+[guid]::NewGuid().ToString('N')+'.reg')
if($keep.Count -gt 2){try{[IO.File]::WriteAllText($p,(($keep -join [Environment]::NewLine)+[Environment]::NewLine),[Text.Encoding]::Unicode);& reg.exe import $p|Out-Null;if($LASTEXITCODE -ne 0){throw 'partial import failed'}}finally{if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -Force}}}
`;
/** 第一遍导入后，Windows 可能按当前输入习惯把 A 状态里的部分项重写（例如 Show* 开关、
 * 额外的 zh-Hans 语言档案）。等它自己的写回停下后，完整再导入一次快照；这次不再调用
 * Set-Culture，实测这些项才会保留。保留标志位、输入习惯也是“还原日常配置”的一部分。 */
var CULTURE_FULL_REPAIR_SCRIPT = String.raw`
$ErrorActionPreference='Stop'
function Repair-Reg([string]$b,[string]$k){
  $id=[guid]::NewGuid().ToString('N')
  $zp=Join-Path $env:TEMP ('envalign-repair-'+$id+'.gz')
  $p=Join-Path $env:TEMP ('envalign-repair-'+$id+'.reg')
  try{
    [IO.File]::WriteAllBytes($zp,[Convert]::FromBase64String($b))
    $in=[IO.File]::OpenRead($zp)
    $out=[IO.File]::Create($p)
    $g=[IO.Compression.GZipStream]::new($in,[IO.Compression.CompressionMode]::Decompress)
    try{$g.CopyTo($out)}finally{$g.Dispose();$out.Dispose();$in.Dispose()}
    if([IO.File]::ReadAllText($p) -match '(?m)^\['){& reg.exe import $p | Out-Null;if($LASTEXITCODE -ne 0){throw ('repair import failed: '+$k)}}
  }finally{if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -Force};if(Test-Path -LiteralPath $zp){Remove-Item -LiteralPath $zp -Force}}
}
Repair-Reg ([string]$value.international) 'HKCU\Control Panel\International'
Repair-Reg ([string]$value.keyboardLayout) 'HKCU\Keyboard Layout'
`;
/**
 * Windows 改完区域格式后会晚一点再覆盖一次注册表。这里不再盲等 20 秒：
 * 轮询读回，直到当前快照连续至少 2 秒都等于要恢复的目标，最多等 20 秒。
 * 两次读回可能落在 Windows 延迟改写之前，必须看它在一小段时间内保持不变。
 * 到点还没稳定就按原流程继续修补，不改变失败处理。
 */
async function waitForWindowsWriteback(readCulture, expected, context) {
  reportProgress({ wait: 20 });
  const expectedValue = storedValue(expected);
  const deadline = Date.now() + 20000;
  let matchingSince = null;
  while (true) {
    let current;
    try { current = await readCulture(); } catch { current = null; }
    if (current !== null && validateCultureProfile(current) && cultureRestored(storedValue(current), expectedValue, context)) {
      if (matchingSince === null) matchingSince = Date.now();
      if (Date.now() - matchingSince >= 2000) return true;
    } else {
      matchingSince = null;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    await new Promise((resolveSleep) => setTimeout(resolveSleep, Math.min(250, remaining)));
  }
}
function encodedInput(value) {
  return { ...process.env, ENVALIGN_INPUT_B64: Buffer.from(JSON.stringify(value), "utf8").toString("base64") };
}
async function runPowerShellJson(runner, script) {
  const result2 = await runner("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
  return JSON.parse(result2.stdout.trim());
}
async function writePowerShellJson(runner, script, value) {
  await runner("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `${POWERSHELL_JSON_SCRIPT};${script}`], {
    env: encodedInput(value)
  });
}
function createNativeEnvironmentRegistry(runner) {
  const path = "HKCU\\Environment";
  return {
    read: (key) => readRegistryString(runner, path, key),
    write: (key, value) => writeRegistryString(runner, path, key, value),
    remove: (key) => removeRegistryValue(runner, path, key)
  };
}
function createNativeTimezoneSystem(runner) {
  return {
    read: async () => (await runner("tzutil.exe", ["/g"])).stdout.trim(),
    write: async (id) => {
      await runner("tzutil.exe", ["/s", id]);
    }
  };
}
function createNativeBrowserPolicyRegistry(runner) {
  const slot = (id) => BROWSER_POLICY_SLOTS.find((candidate) => candidate.id === id);
  return {
    read: async (id) => {
      const value = slot(id);
      return readRegistryString(runner, value.keyPath, value.valueName);
    },
    write: async (id, content) => {
      const value = slot(id);
      try {
        await writeRegistryString(runner, value.keyPath, value.valueName, content);
      } catch (error) {
        if (isAccessDeniedError(error)) return "access_denied";
        throw error;
      }
      return "written";
    },
    remove: async (id) => {
      const value = slot(id);
      await removeRegistryValue(runner, value.keyPath, value.valueName);
    }
  };
}
function createNativeLocaleRegistry(runner) {
  const localePath = "HKCU\\Control Panel\\International";
  const registry = {
    readLocale: () => readRegistryString(runner, localePath, "LocaleName"),
    writeLocale: (value) => writeRegistryString(runner, localePath, "LocaleName", value),
    removeLocale: () => removeRegistryValue(runner, localePath, "LocaleName"),
    readLanguages: () => runPowerShellJson(
      runner,
      `$ErrorActionPreference = 'Stop'
$list = Get-WinUserLanguageList
$items = @(for ($index = 0; $index -lt $list.Count; $index++) {
  $item = $list[$index]
  [pscustomobject]@{
    languageTag = [string]$item.LanguageTag
    inputMethodTips = [string[]]@($item.InputMethodTips)
    spellchecking = [bool]$item.Spellchecking
    handwriting = [bool]$item.Handwriting
  }
})
$override = $null
$current = Get-WinDefaultInputMethodOverride
if ($null -ne $current -and $current.InputMethodTip) {
  $override = [string]$current.InputMethodTip
}
[pscustomobject]@{languages = $items; defaultInputMethodTip = $override} | ConvertTo-Json -Depth 8 -Compress`
    ),
    writeLanguages: async function writeLanguages(value) {
      if (isLanguageEnsure(value)) {
        // 从“只留目标语言”换到“保留中文”：先把原来的语言放回去，再加目标语言
        if (value.base !== void 0) await writeLanguages(value.base);
        return writePowerShellJson(
          runner,
          "$tag=[string]$value.ensureLanguage;$aliases=@($value.ensureAliases|ForEach-Object{[string]$_});$drop=@($value.dropLanguages|ForEach-Object{[string]$_});$list=Get-WinUserLanguageList;foreach($item in @($list|Where-Object{$drop -contains [string]$_.LanguageTag})){$list.Remove($item)|Out-Null};if(@($list|Where-Object{$aliases -contains [string]$_.LanguageTag}).Count -eq 0){$new=New-WinUserLanguageList -Language $tag;$list.Add($new[0])|Out-Null};Set-WinUserLanguageList -LanguageList $list -Force",
          { ensureLanguage: value.ensureLanguage, ensureAliases: languageTagAliases(value.ensureLanguage), dropLanguages: [...new Set(value.dropLanguages.flatMap(languageTagAliases))] }
        );
      }
      if (Array.isArray(value)) {
        return writePowerShellJson(
          runner,
          "$tags=@($value);if($tags.Count -eq 0){Set-WinUserLanguageList -LanguageList @() -Force}else{$list=New-WinUserLanguageList -Language $tags[0];foreach($tag in $tags|Select-Object -Skip 1){$list.Add([string]$tag)|Out-Null};Set-WinUserLanguageList -LanguageList $list -Force}",
          value
        );
      }
      return writePowerShellJson(
        runner,
        "$langs=@($value.languages);if($langs.Count -eq 0){Set-WinUserLanguageList -LanguageList @() -Force}else{$list=New-WinUserLanguageList -Language ([string]$langs[0].languageTag);for($i=1;$i -lt $langs.Count;$i++){$list.Add([string]$langs[$i].languageTag)|Out-Null};for($i=0;$i -lt $langs.Count;$i++){$item=$list[$i];$item.InputMethodTips.Clear();foreach($tip in @($langs[$i].inputMethodTips)){$item.InputMethodTips.Add([string]$tip)};$item.Spellchecking=[bool]$langs[$i].spellchecking;$item.Handwriting=[bool]$langs[$i].handwriting};Set-WinUserLanguageList -LanguageList $list -Force};if($null -ne $value.defaultInputMethodTip -and [string]$value.defaultInputMethodTip -ne ''){Set-WinDefaultInputMethodOverride -InputTip ([string]$value.defaultInputMethodTip)}else{Remove-ItemProperty -LiteralPath 'HKCU:\\Control Panel\\International\\User Profile' -Name 'InputMethodOverride' -ErrorAction SilentlyContinue}",
        value
      );
    },
    removeLanguages: () => writePowerShellJson(
      runner,
      "Set-WinUserLanguageList -LanguageList @() -Force",
      []
    ),
    readCulture: () => runPowerShellJson(runner, "$ErrorActionPreference='Stop';function Pack-Reg([string]$k){$p=Join-Path $env:TEMP ('envalign-'+[guid]::NewGuid().ToString('N')+'.reg');try{& reg.exe export $k $p /y | Out-Null;if($LASTEXITCODE -ne 0){throw ('export failed: '+$k)};$b=[IO.File]::ReadAllBytes($p);$ms=[IO.MemoryStream]::new();$g=[IO.Compression.GZipStream]::new($ms,[IO.Compression.CompressionLevel]::Optimal,$true);try{$g.Write($b,0,$b.Length)}finally{$g.Dispose()};[Convert]::ToBase64String($ms.ToArray())}finally{if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -Force}}};$r=[pscustomobject]@{name=[string](Get-Culture).Name;international=(Pack-Reg 'HKCU\\Control Panel\\International');keyboardLayout=(Pack-Reg 'HKCU\\Keyboard Layout')};ConvertTo-Json -InputObject $r -Compress"),
    // 这次没有连区域格式一起还原（只勾了语言，或者留着用户加的语言）时，单独收拾键盘编号表
    tidyKeyboards: async (context) => {
      await dropExtraKeyboards(context.original, context);
      const left = preloadExtras(context.original, await registry.readCulture(), context);
      if (left === null) return;
      if (left.ours.length > 0) throw new AuthorityError("READBACK_MISMATCH", "Extra keyboards were not removed");
      context.kept = left.kept;
    },
    writeCulture: async (value, context) => {
      const dropExtras = () => context === void 0 || typeof value === "string" ? void 0 : dropExtraKeyboards(value, context);
      const script = "function Apply-Home([string]$c){$g=$null;if($c -eq 'en-US'){$g=244}elseif($c -eq 'en-GB'){$g=242}elseif($c -eq 'ja-JP'){$g=122}elseif($c -eq 'en-SG'){$g=215}elseif($c -eq 'zh-CN'){$g=45}elseif($c -eq 'en-CA'){$g=39}elseif($c -eq 'en-AU'){$g=12}elseif($c -eq 'de-DE'){$g=94}elseif($c -eq 'fr-FR'){$g=84};if($null -ne $g){Set-WinHomeLocation -GeoId $g}};if($value -is [string]){Set-Culture -CultureInfo ([string]$value);Apply-Home ([string]$value)}else{Set-Culture -CultureInfo ([string]$value.name);if($null -ne $value.homeGeoId){Set-WinHomeLocation -GeoId ([int]$value.homeGeoId)}else{Apply-Home ([string]$value.name)};function Unpack-Reg([string]$b,[string]$k){$id=[guid]::NewGuid().ToString('N');$zp=Join-Path $env:TEMP ('envalign-'+$id+'.gz');$p=Join-Path $env:TEMP ('envalign-'+$id+'.reg');try{[IO.File]::WriteAllBytes($zp,[Convert]::FromBase64String($b));$in=[IO.File]::OpenRead($zp);$out=[IO.File]::Create($p);$g=[IO.Compression.GZipStream]::new($in,[IO.Compression.CompressionMode]::Decompress);try{$g.CopyTo($out)}finally{$g.Dispose();$out.Dispose();$in.Dispose()};if([IO.File]::ReadAllText($p) -match '(?m)^\\['){& reg.exe import $p | Out-Null;if($LASTEXITCODE -ne 0){throw ('import failed: '+$k)}}}finally{if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -Force};if(Test-Path -LiteralPath $zp){Remove-Item -LiteralPath $zp -Force}}};Unpack-Reg ([string]$value.international) 'HKCU\\Control Panel\\International';Unpack-Reg ([string]$value.keyboardLayout) 'HKCU\\Keyboard Layout'}";
      // 还原整份快照时按快照自己的 Geo\Nation 设“国家/地区”；只设目标语言名时才按语言映射。
      // 传进去的 homeGeoId 是临时计算值，不写进备份或状态文件（快照的格式仍是原来的三个字段）。
      const input = typeof value === "string" ? value : { ...value, homeGeoId: cultureHomeGeoId(value) };
      // Set-Culture 之后 Windows 的 Get-Culture 偶尔还会短暂返回旧名称，或把延迟写回重新盖上来。
      // 目标语言名也轮询到连续 2 秒读回目标再交给上层校验；偶尔一轮不稳，就重新设置再确认一次。
      // 整份快照若第一遍被 Windows 规范化，先等写回停下，再完整导入一次（不再调用 Set-Culture）。
      let writebackMatched = false;
      for (let attempt = 1; attempt <= 2 && !writebackMatched; attempt++) {
        await writePowerShellJson(runner, script, input);
        await dropExtras();
        writebackMatched = await waitForWindowsWriteback(registry.readCulture, value, context);
        if (typeof value !== "string") {
          await writePowerShellJson(runner, CULTURE_PARTIAL_REPAIR_SCRIPT, value);
          if (!writebackMatched) {
            await writePowerShellJson(runner, CULTURE_FULL_REPAIR_SCRIPT, value);
            await dropExtras();
            writebackMatched = await waitForWindowsWriteback(registry.readCulture, value, context);
          }
        }
      }
    },
    removeCulture: async () => {
      throw new Error("Windows Culture has no safe missing-value representation");
    }
  };
  async function dropExtraKeyboards(target, context) {
    const extras = preloadExtras(target, await registry.readCulture(), context);
    // 从最大的编号删起，中途断了编号也不会空。删之前再读一次，不一样了就停手
    for (const { name, data } of extras?.ours ?? []) {
      if ((await readRegistryString(runner, PRELOAD_KEY, name))?.toLowerCase() !== data) return;
      await removeRegistryValue(runner, PRELOAD_KEY, name);
    }
  }
  return registry;
}
function createNativePersistAuthoritySet(runner = runWindowsCommand) {
  const locale = createLocaleAuthorities(createNativeLocaleRegistry(runner));
  return Object.freeze({
    environment: createEnvironmentProfileAuthority(createNativeEnvironmentRegistry(runner)),
    system_timezone: createTimezoneAuthority(createNativeTimezoneSystem(runner)),
    browser_policies: createBrowserPolicyProfileAuthority(createNativeBrowserPolicyRegistry(runner)),
    locale_name: locale.localeName,
    user_languages: locale.userLanguages,
    user_culture: locale.userCulture
  });
}

// src/persist/steps.ts
var STANDARD_STEP_IDS = ["environment", "system_timezone", "browser_policies"];
var DEEP_ONLY_STEP_IDS = ["locale_name", "user_languages", "user_culture"];
var ALL_STEP_IDS = [...STANDARD_STEP_IDS, ...DEEP_ONLY_STEP_IDS];
function managedStepIds(target) {
  if (target.mode === "custom") return target.steps;
  return target.mode === "deep" ? ALL_STEP_IDS : STANDARD_STEP_IDS;
}
function manages(target, id) {
  return target != null && managedStepIds(target).includes(id);
}

// src/detection/regions.ts
var TARGET_REGIONS = {
  us: {
    code: "us",
    name: "United States",
    country: "US",
    timezone: "America/New_York",
    winTimezone: "Eastern Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  eu: {
    code: "eu",
    name: "Europe",
    country: "GB",
    timezone: "Europe/London",
    winTimezone: "GMT Standard Time",
    lang: "en_GB.UTF-8",
    lcAll: "en_GB.UTF-8"
  },
  jp: {
    code: "jp",
    name: "Japan",
    country: "JP",
    timezone: "Asia/Tokyo",
    winTimezone: "Tokyo Standard Time",
    lang: "ja_JP.UTF-8",
    lcAll: "ja_JP.UTF-8"
  },
  sg: {
    code: "sg",
    name: "Singapore",
    country: "SG",
    timezone: "Asia/Singapore",
    winTimezone: "Singapore Standard Time",
    lang: "en_SG.UTF-8",
    lcAll: "en_SG.UTF-8"
  },
  cn: {
    code: "cn",
    name: "China",
    country: "CN",
    timezone: "Asia/Shanghai",
    winTimezone: "China Standard Time",
    lang: "zh_CN.UTF-8",
    lcAll: "zh_CN.UTF-8"
  },
  "us-central": {
    code: "us-central",
    name: "United States (Central)",
    country: "US",
    timezone: "America/Chicago",
    winTimezone: "Central Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  "us-mountain": {
    code: "us-mountain",
    name: "United States (Mountain)",
    country: "US",
    timezone: "America/Denver",
    winTimezone: "Mountain Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  "us-pacific": {
    code: "us-pacific",
    name: "United States (Pacific)",
    country: "US",
    timezone: "America/Los_Angeles",
    winTimezone: "Pacific Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  "us-arizona": {
    code: "us-arizona",
    name: "United States (Arizona)",
    country: "US",
    timezone: "America/Phoenix",
    winTimezone: "US Mountain Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  "us-alaska": {
    code: "us-alaska",
    name: "United States (Alaska)",
    country: "US",
    timezone: "America/Anchorage",
    winTimezone: "Alaskan Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  "us-hawaii": {
    code: "us-hawaii",
    name: "United States (Hawaii)",
    country: "US",
    timezone: "Pacific/Honolulu",
    winTimezone: "Hawaiian Standard Time",
    lang: "en_US.UTF-8",
    lcAll: "en_US.UTF-8"
  },
  au: {
    code: "au",
    name: "Australia",
    country: "AU",
    timezone: "Australia/Sydney",
    winTimezone: "AUS Eastern Standard Time",
    lang: "en_AU.UTF-8",
    lcAll: "en_AU.UTF-8"
  },
  ca: {
    code: "ca",
    name: "Canada (Eastern)",
    country: "CA",
    timezone: "America/Toronto",
    winTimezone: "Eastern Standard Time",
    lang: "en_CA.UTF-8",
    lcAll: "en_CA.UTF-8"
  },
  de: {
    code: "de",
    name: "Germany",
    country: "DE",
    timezone: "Europe/Berlin",
    winTimezone: "W. Europe Standard Time",
    lang: "de_DE.UTF-8",
    lcAll: "de_DE.UTF-8"
  },
  fr: {
    code: "fr",
    name: "France",
    country: "FR",
    timezone: "Europe/Paris",
    winTimezone: "Romance Standard Time",
    lang: "fr_FR.UTF-8",
    lcAll: "fr_FR.UTF-8"
  }
};
var DEFAULT_REGION = "us";
function getTargetRegion(code) {
  return TARGET_REGIONS[parseRegionCode(code, "explicit")];
}
function autoRegionFromIp(ipIntel) {
  if (!ipIntel || typeof ipIntel !== "object") return null;
  const country = typeof ipIntel.country === "string" ? ipIntel.country.toUpperCase() : "";
  const timezone = typeof ipIntel.timezone === "string" ? ipIntel.timezone : "";
  for (const code of REGION_CODES) {
    const region = TARGET_REGIONS[code];
    if (region.country === country && region.timezone === timezone) return region;
  }
  return null;
}

// src/persist/targets.ts
function desiredValues(target) {
  const region = getTargetRegion(target.region);
  const locale = acceptLanguageFromLang(region.lang);
  const standard = {
    environment: storedValue({ TZ: region.timezone, LANG: region.lang, LC_ALL: region.lcAll }),
    system_timezone: storedValue(region.winTimezone),
    browser_policies: storedValue(desiredBrowserPolicies(region.lang))
  };
  return Object.freeze({
    ...standard,
    locale_name: storedValue(locale),
    user_languages: storedValue([locale]),
    user_culture: storedValue(locale)
  });
}

/** 只留目标语言，或把目标语言加到列表末尾、原有语言和输入法都保留。 */
function desiredValuesKeepingLanguages(target, dropLanguages, base, extras) {
  const locale = acceptLanguageFromLang(getTargetRegion(target.region).lang);
  if (replacesLanguages(target)) return Object.freeze({ ...desiredValues(target), user_languages: storedValue([locale, ...extras.filter((tag) => !sameLanguage(tag, locale))]) });
  return Object.freeze({ ...desiredValues(target), user_languages: storedValue({ ensureLanguage: locale, dropLanguages, ...base === void 0 ? {} : { base } }) });
}
function rawOrNull(value) {
  return value.kind === "missing" ? null : value.value;
}
var FORMAT_SECTION = /^\[HKEY_CURRENT_USER\\Control Panel\\International\]$/iu;
var NOT_FORMATS = /* @__PURE__ */ new Set(["locale", "localename", "slanguage", "scountry", "icountry"]);
var FORMAT_LABELS = { sshortdate: "短日期", slongdate: "长日期", sshorttime: "短时间", stimeformat: "长时间", ifirstdayofweek: "一周第一天", sdecimal: "小数点", sthousand: "千位分隔符", scurrency: "货币符号", imeasure: "度量衡" };
/** 取出“区域格式”顶层的文字值：小写名字 → { line, value }。 */
function readFormats(text) {
  const formats = /* @__PURE__ */ new Map();
  let inside = false;
  for (const line of text.split("\n")) {
    if (/^\[.+\]\s*$/u.test(line)) {
      inside = FORMAT_SECTION.test(line.trim());
      continue;
    }
    const match = inside ? /^"([^"\\]+)"="(.*)"\s*$/u.exec(line) : null;
    if (match !== null && !NOT_FORMATS.has(match[1].toLowerCase())) formats.set(match[1].toLowerCase(), { line: line.trimEnd(), value: match[2] });
  }
  return formats;
}
/** 现在的值和“刚开启时记下的值”、“开启前的值”都不同，才算用户中途改过。 */
function userFormatChanges(before, now, applied) {
  const [old, current, baseline] = [before, now, applied].map((profile) => readFormats(decodeRegistryExport(profile.international)));
  return [...current].filter(([name, item]) => baseline.has(name) && baseline.get(name).value !== item.value && old.get(name)?.value !== item.value).map(([name, item]) => ({ name, line: item.line, current: item.value, original: old.get(name)?.value ?? null }));
}
/** 开启期间用户改过的全部格式：这次认出来的，加上换地区之前就记下的。 */
function allUserFormats(before, now, saved) {
  const fresh = userFormatChanges(before, now, saved.culture);
  const names = new Set(fresh.map((change) => change.name));
  return [...saved.carried.filter((change) => !names.has(change.name)), ...fresh];
}
function withFormats(profile, changes) {
  const pending = new Map(changes.map((change) => [change.name, change.line]));
  let inside = false;
  const lines = [];
  for (const line of decodeRegistryExport(profile.international).split("\n")) {
    if (/^\[.+\]\s*$/u.test(line)) {
      inside = FORMAT_SECTION.test(line.trim());
      lines.push(line);
      if (inside) lines.push(...pending.values());
      continue;
    }
    const name = inside ? /^"([^"\\]+)"=/u.exec(line)?.[1].toLowerCase() : void 0;
    if (name === void 0 || !pending.has(name)) lines.push(line);
  }
  return { ...profile, international: gzipSyncCulture(Buffer.from("\uFEFF" + lines.join("\r\n"), "utf16le")).toString("base64") };
}
function describeFormats(changes, key) {
  const named = changes.filter((change) => FORMAT_LABELS[change.name] !== void 0);
  const shown = named.length > 0 ? named : changes;
  return shown.map((change) => `${FORMAT_LABELS[change.name] ?? change.name} ${change[key] ?? "（未设置）"}`).join("，");
}
/**
 * 算出还原时每一项该写什么：
 * - 这一档没改过的项目：保持现状；
 * - 现在的值是本程序写的，或已经等于开启前：用开启前的值；
 * - 两者都不是：说明用户中途自己改过，记进 changes，默认保留用户的。
 */
function resolveRestoreValues({ daily, current, target, keepUserChanges = true, applied: saved = null, chromiumApplied, restoring = managedStepIds(target) }) {
  const applied = desiredValues(target);
  const managed = new Set(chromiumRestoreOrder(target,chromiumApplied));
  const values = {};
  const changes = [];
  const text = (value) => value === null || value === void 0 ? null : String(value);
  for (const id of ["environment", "browser_policies"]) {
    if (!managed.has(id) || daily[id].kind !== "value" || current[id].kind !== "value") {
      values[id] = daily[id];
      continue;
    }
    const merged = { ...daily[id].value };
    for (const key of Object.keys(merged)) {
      const now = current[id].value[key];
      if(id==="browser_policies" && chromiumApplied && !Object.hasOwn(chromiumApplied,key)){
        merged[key]=now;
        continue;
      }
      const lastApplied = id==="browser_policies" && chromiumApplied ? chromiumApplied[key] : applied[id].value[key];
      if (now === merged[key] || now === lastApplied) continue;
      changes.push({ id, key, current: text(now), original: text(merged[key]) });
      if (keepUserChanges) merged[key] = now;
    }
    values[id] = storedValue(merged);
  }
  for (const id of ["system_timezone", "locale_name"]) {
    values[id] = daily[id];
    if (!managed.has(id) || storedValueEquals(current[id], daily[id]) || storedValueEquals(current[id], applied[id])) continue;
    changes.push({ id, key: null, current: text(rawOrNull(current[id])), original: text(rawOrNull(daily[id])) });
    if (keepUserChanges) values[id] = current[id];
  }
  values.user_languages = daily.user_languages;
  values.user_culture = daily.user_culture;
  let languagesKept = false;
  if (managed.has("user_languages")) {
    const before = daily.user_languages;
    const now = current.user_languages;
    const added = applied.user_languages.value[0];
    if (replacesLanguages(target)) {
      // 列表被换成了只有目标语言：原来的语言全部放回，用户中途另外加的接在后面
      const extras = before.kind === "value" && now.kind === "value" && validateLanguageProfile(now.value) ? now.value.languages.filter((item) => !sameLanguage(item.languageTag, added) && !hasLanguageTag(before.value, item.languageTag)) : [];
      if (extras.length > 0) {
        const merged = Array.isArray(before.value) ? [...before.value, ...extras.map((item) => item.languageTag)] : { ...before.value, languages: [...before.value.languages, ...extras] };
        changes.push({ id: "user_languages", key: null, current: languageTagsOf(merged).join("、"), original: languageTagsOf(before.value).join("、") });
        if (keepUserChanges) {
          values.user_languages = storedValue(merged);
          languagesKept = true;
        }
      }
    } else if (before.kind === "value" && now.kind === "value" && validateLanguageProfile(now.value)) {
      const ours = !hasLanguageTag(before.value, added);
      const stripped = ours ? { ...now.value, languages: now.value.languages.filter((item) => !sameLanguage(item.languageTag, added)) } : now.value;
      if (stripped.languages.length > 0 && !storedValueEquals(storedValue(stripped), before) && !(now.value.languages.length === 1 && hasLanguageTag(now.value, added))) {
        changes.push({ id: "user_languages", key: null, current: languageTagsOf(stripped).join("、"), original: languageTagsOf(before.value).join("、") });
        if (keepUserChanges) {
          values.user_languages = storedValue(stripped);
          languagesKept = true;
        }
      }
    }
  }
  if (managed.has("user_culture")) {
    const beforeCulture = daily.user_culture;
    const nowCulture = current.user_culture;
    if (beforeCulture.kind === "value" && nowCulture.kind === "value") {
      const nameOf = (value) => typeof value === "string" ? value : value.name;
      const nowName = nameOf(nowCulture.value);
      const touched = nowName.toLowerCase() !== nameOf(beforeCulture.value).toLowerCase() && nowName.toLowerCase() !== applied.user_culture.value.toLowerCase();
      if (touched) changes.push({ id: "user_culture", key: null, current: nowName, original: nameOf(beforeCulture.value) });
      let chosen = touched && keepUserChanges ? nowCulture.value : beforeCulture.value;
      const ours = nowName.toLowerCase() === applied.user_culture.value.toLowerCase();
      if (ours && saved !== null && [beforeCulture.value, nowCulture.value].every(validateCultureProfile)) {
        const formats = allUserFormats(beforeCulture.value, nowCulture.value, saved);
        if (formats.length > 0) {
          changes.push({ id: "user_culture", key: null, current: describeFormats(formats, "current"), original: describeFormats(formats, "original") });
          if (keepUserChanges) chosen = withFormats(chosen, formats);
        }
      }
      values.user_culture = storedValue(typeof chosen !== "string" && (languagesKept || touched && keepUserChanges || !restoring.includes("user_languages")) ? cultureWithoutLanguages(chosen) : chosen);
    }
  }
  for (const id of ALL_STEP_IDS) if (!managed.has(id)) values[id] = current[id];
  return Object.freeze({ values: Object.freeze(values), changes: Object.freeze(changes) });
}
/** 第一次开启前给用户看的“原来的设置”，以及看起来不像原来设置的提醒。 */
function describeOriginals(values, ccFix) {
  const environment = values.environment.value;
  const languages = rawOrNull(values.user_languages);
  const tags = languages === null ? [] : languageTagsOf(languages);
  const timezone = rawOrNull(values.system_timezone);
  const culture = rawOrNull(values.user_culture);
  const policies = Object.entries(values.browser_policies.value).filter(([, value]) => value !== null);
  const warnings = [];
  if (ccFix === "active") warnings.push("CC-Fix 的保护还开着，现在的设置可能是它改过的。请先取消，到 CC-Fix 里还原，再回来开启。");
  if (ccFix === "unknown") warnings.push("发现了 CC-Fix 的记录，但看不出它有没有开着。请先打开 CC-Fix 确认已经还原。");
  const chinese = tags.length > 0 && /^zh(?:-|$)/iu.test(tags[0]);
  if (chinese && !["China Standard Time", "Taipei Standard Time", "Singapore Standard Time"].includes(timezone)) warnings.push(`系统语言是中文，时区却是 ${timezone}，这可能不是你原来的时区。`);
  if (Object.values(environment).some((value) => value !== null)) warnings.push("TZ、LANG 或 LC_ALL 已经有值，可能是别的工具设的。");
  if (policies.length > 0) warnings.push("Chrome 或 Edge 的策略已经有值，可能是别的工具或单位管理员设的。");
  return Object.freeze({
    originals: Object.freeze({
      timezone,
      languages: tags,
      inputMethods: languages === null || Array.isArray(languages) ? [] : languages.languages.flatMap((item) => item.inputMethodTips),
      locale: rawOrNull(values.locale_name),
      culture: culture === null || typeof culture === "string" ? culture : culture.name,
      environment: { ...environment },
      browserPolicies: Object.fromEntries(policies)
    }),
    warnings: Object.freeze(warnings)
  });
}

// src/persist/backup-mapper.ts
import { randomUUID as randomUUID6 } from "crypto";
function requiredProfile(value, id) {
  if (value.kind !== "value" || typeof value.value !== "object" || value.value === null || Array.isArray(value.value)) {
    throw new Error(`Incomplete daily authority profile: ${id}`);
  }
  return value.value;
}
function scalar(value) {
  return value.kind === "missing" ? storedMissing() : storedValue(value.value);
}
function createBackupSnapshotV4(values, now = (/* @__PURE__ */ new Date()).toISOString(), snapshotId = randomUUID6()) {
  const environment = requiredProfile(values.environment, "environment");
  const browser = requiredProfile(values.browser_policies, "browser_policies");
  const snapshot = {
    schemaVersion: 4,
    snapshotId,
    createdAt: now,
    complete: true,
    authoritySet: [...BACKUP_AUTHORITY_IDS],
    authorities: {
      environment: {
        TZ: storedValue(environment.TZ),
        LANG: storedValue(environment.LANG),
        LC_ALL: storedValue(environment.LC_ALL)
      },
      systemTimezone: scalar(values.system_timezone),
      browserPolicies: Object.fromEntries(BROWSER_POLICY_SLOTS.map((slot) => {
        const original = browser[slot.id];
        return [slot.id, {
          keyPath: slot.keyPath,
          valueName: slot.valueName,
          value: original === null ? storedMissing() : storedValue({ registryType: "REG_SZ", value: original })
        }];
      })),
      localeName: scalar(values.locale_name),
      userLanguageList: scalar(values.user_languages),
      culture: scalar(values.user_culture)
    }
  };
  if (!isBackupSnapshotV4(snapshot)) throw new Error("Captured daily authorities cannot form a complete backup");
  return snapshot;
}
function missingIfNull(value) {
  return value.kind === "missing" || value.value === null ? storedMissing() : storedValue(value.value);
}
function backupSnapshotToDailyValues(snapshot) {
  if (!isBackupSnapshotV4(snapshot)) throw new Error("Daily backup does not match schema v4");
  const environment = snapshot.authorities.environment;
  const environmentValue2 = (key) => {
    const value = environment[key];
    return value.kind === "missing" ? null : value.value;
  };
  const browser = Object.fromEntries(BROWSER_POLICY_SLOTS.map((slot) => {
    const value = snapshot.authorities.browserPolicies[slot.id].value;
    if (value.kind === "missing") return [slot.id, null];
    if (value.value.registryType !== "REG_SZ") {
      throw new Error(`Unsupported daily browser policy registry type: ${slot.id}`);
    }
    return [slot.id, value.value.value];
  }));
  return Object.freeze({
    environment: storedValue({
      TZ: environmentValue2("TZ"),
      LANG: environmentValue2("LANG"),
      LC_ALL: environmentValue2("LC_ALL")
    }),
    system_timezone: missingIfNull(snapshot.authorities.systemTimezone),
    browser_policies: storedValue(browser),
    locale_name: missingIfNull(snapshot.authorities.localeName),
    user_languages: missingIfNull(snapshot.authorities.userLanguageList),
    user_culture: missingIfNull(snapshot.authorities.culture)
  });
}

// src/persist/transaction/internal/daily-snapshot.ts
function createRepositoryDailySnapshot(repository, now = () => (/* @__PURE__ */ new Date()).toISOString(), snapshotId) {
  return async (values) => {
    const snapshot = createBackupSnapshotV4(values, now(), snapshotId?.());
    await repository.create(snapshot);
  };
}

// src/persist/transaction/internal/recovery.ts
function decideRecovery(journal) {
  if (journal === void 0 || recoveryAction(journal) === "none") return { kind: "none" };
  return recoveryAction(journal) === "reverse_compensation" ? { kind: "protect_compensation", transactionId: journal.transactionId } : { kind: "restore_convergence", transactionId: journal.transactionId };
}

// src/persist/transaction/internal/executor.ts
async function captureJournalPlan(input) {
  // 这时还没有改任何设置，可以同时读
  return Promise.all(input.steps.filter((step) => step.action !== "noop").map(async (step) => {
    const preRead = input.originals !== void 0 ? input.originals[step.id] : void 0;
    const original = preRead ?? await input.authorities[step.id].read();
    return { id: step.id, original, desired: input.desired[step.id] };
  }));
}
async function captureDailyAuthorityValues(authorities2, ids = ALL_STEP_IDS) {
  const entries = await Promise.all(ids.map(async (id) => [id, await authorities2[id].read()]));
  return Object.freeze(Object.fromEntries(entries));
}
async function executePlan(input) {
  const modified = [];
  const degraded = [];
  try {
    for (const step of input.steps) {
      if (step.action === "noop") continue;
      const authority = input.authorities[step.id];
      const original = (input.originals !== void 0 ? input.originals[step.id] : void 0) ?? await authority.read();
      await input.journal.transition(step.id, "applying");
      modified.push({ id: step.id, original });
      const outcome = await authority.write(input.desired[step.id], stepContext(step.id, input.cultureContext));
      if (outcome !== void 0) {
        if (step.disposition !== "degradable") throw new Error(`Unexpected write denials on required step: ${step.id}`);
        degraded.push(...outcome.unaligned);
        await input.journal.transition(step.id, "verified");
        continue;
      }
      await input.journal.transition(step.id, "verified");
    }
    return degraded.length === 0 ? { kind: "committable", degraded: [] } : { kind: "degraded", degraded };
  } catch {
    let incomplete = false;
    let undoContext;
    const touched = (id) => input.steps.some((step) => step.id === id && step.action !== "noop");
    if (touched("user_culture") || touched("user_languages")) {
      const before = input.originals?.user_culture ?? input.journal.originalOf?.("user_culture");
      // 现场读到的样子不能当记录：用户可能正好在这几秒里自己加了键盘
      if (before?.kind === "value" && validateCultureProfile(before.value)) undoContext = { applied: null, original: before.value };
    }
    const modifiedIds = new Set(modified.map((entry) => entry.id));
    for (const entry of [...modified].reverse()) {
      try {
        await input.journal.transition(entry.id, "compensating");
        await input.authorities[entry.id].write(entry.original, stepContext(entry.id, undoContext));
        await input.journal.transition(entry.id, "compensated");
      } catch {
        incomplete = true;
        try {
          await input.journal.transition(entry.id, "recovery_required");
        } catch {
        }
      }
    }
    // 还没轮到的步骤也可能被前面的写入连带改了：比如改“区域名称/语言”后，
    // Windows 会自己把区域格式也换掉，而区域格式这一步还停在 planned。
    // 退回时不能只把它标成 compensated；先核对实际值，和事务前的原值不同就退回去。
    for (const step of [...input.steps].reverse()) {
      if (step.action === "noop" || modifiedIds.has(step.id)) continue;
      if (input.journal.phaseOf(step.id) !== "planned") continue;
      try {
        const original = input.journal.originalOf(step.id);
        if (original === void 0) throw new Error(`Missing original value for untouched step: ${step.id}`);
        const actual = await input.authorities[step.id].read();
        if (!storedValueEquals(actual, original)) {
          await input.journal.transition(step.id, "applying");
          await input.authorities[step.id].write(original, stepContext(step.id, undoContext));
          await input.journal.transition(step.id, "compensating");
        }
        await input.journal.transition(step.id, "compensated");
      } catch {
        incomplete = true;
        try {
          await input.journal.transition(step.id, "recovery_required");
        } catch {
        }
      }
    }
    if (undoContext !== void 0 && !touched("user_culture")) {
      try {
        // 没有记录就不会删，这里只是看看多了哪几条，好说出来
        await input.authorities.user_culture.tidyKeyboards?.(undoContext);
      } catch {
      }
    }
    return { kind: incomplete ? "recovery_required" : "compensated", degraded: [], ...keyboardNotice(undoContext) };
  }
}

// src/persist/transaction/internal/journal-reporter.ts
function createJournalReporter(repository, initial) {
  let current = initial;
  return Object.freeze({
    transition: async (id, phase) => {
      current = await repository.transition(current, id, phase);
    },
    originalOf: (id) => current.steps.find((step) => step.id === id)?.original,
    phaseOf: (id) => current.steps.find((step) => step.id === id)?.phase
  });
}

// src/persist/transaction/internal/planner.ts
function applyStep(id, aligned) {
  if (aligned === true) return { id, disposition: "skipped", action: "noop" };
  return { id, disposition: id === "browser_policies" ? "degradable" : "required", action: "apply" };
}
function planTransition(input) {
  const { committedTarget: from, requestedTarget: target, observed } = input;
  if (target === null) {
    if (from === null) return { kind: "noop", from, target, steps: [] };
    return { kind: "restore", from, target, steps: ALL_STEP_IDS.map((id) => ({ id, disposition: "required", action: "restore" })) };
  }
  const wanted = new Set(managedStepIds(target));
  const steps = [];
  for (const id of ALL_STEP_IDS) {
    if (wanted.has(id)) steps.push(applyStep(id, observed[id]));
    else if (manages(from, id)) {
      steps.push({ id, disposition: "required", action: "restore" });
    }
  }
  const sameTarget = from?.mode === target.mode && from.region === target.region && managedStepIds(from).join() === managedStepIds(target).join() && replacesLanguages(from) === replacesLanguages(target);
  const kind = sameTarget && steps.every((step) => step.action === "noop") ? "noop" : "protect";
  return { kind, from, target, steps };
}

// src/persist/transaction/internal/service.ts
function derivePersistStatus(state, journal) {
  const transaction = decideRecovery(journal);
  const effectiveTransaction = transaction.kind === "none" && state.activeTransactionId !== null ? { kind: "state_reconciliation", transactionId: state.activeTransactionId } : transaction;
  return {
    mode: state.committedTarget?.mode ?? "daily",
    target: state.committedTarget,
    preferredRegion: state.preferredRegion,
    health: effectiveTransaction.kind === "none" ? state.health : "recovery_required",
    degradation: state.degradation,
    transaction: effectiveTransaction
  };
}
async function runProtectTransaction(input) {
  const plan = planTransition({ committedTarget: input.committedTarget, requestedTarget: input.requestedTarget, observed: input.observed });
  if (plan.kind === "noop") return { kind: "noop", degraded: [] };
  if (input.committedTarget === null) {
    if (input.createDailySnapshot === void 0) throw new Error("Daily snapshot creation is required for initial protection");
    await input.createDailySnapshot(input.snapshotValues ?? await captureDailyAuthorityValues(input.authorities));
  }
  const effectiveDesired = { ...input.desired };
  for (const step of plan.steps) {
    if (step.action !== "restore") continue;
    if (input.dailyValues === void 0) throw new Error("Daily snapshot values are required for a downshift");
    effectiveDesired[step.id] = input.dailyValues[step.id];
  }
  const snapshot = await captureJournalPlan({ steps: plan.steps, desired: effectiveDesired, authorities: input.authorities, ...input.originals === void 0 ? {} : { originals: input.originals } });
  const journal = await input.journalRepository.plan("protect", snapshot, input.journalContext);
  await input.stateTransaction.begin(journal.transactionId);
  const result2 = await executePlan({ steps: plan.steps, desired: effectiveDesired, authorities: input.authorities, cultureContext: input.cultureContext, journal: createJournalReporter(input.journalRepository, journal), ...input.originals === void 0 ? {} : { originals: input.originals } });
  if (result2.kind === "committable" || result2.kind === "degraded") await input.stateTransaction.complete(result2);
  else await input.stateTransaction.fail(result2);
  return result2;
}

// src/persist/transaction/internal/transaction-lock.ts
async function acquireRootGate(root, coordinator, operation) {
  const request = { lockKey: mutationRootGateKey(root), stateRoot: root, filePath: root, operation };
  try {
    return await coordinator.acquire(request);
  } catch (error) {
    if (operation !== "persist.recover" || !(error instanceof MutationRecoveryRequiredError)) throw error;
    return await coordinator.acquire({ ...request, recoveryComplete: true });
  }
}
async function withPersistTransactionLock(root, coordinator, operation, action) {
  const lock = await acquireRootGate(root, coordinator, operation);
  let result2;
  let actionError;
  try {
    result2 = await runWithHeldMutationRoot(root, action);
  } catch (error) {
    actionError = error;
  }
  try {
    await lock.release();
  } catch (releaseError) {
    if (actionError !== void 0) throw new AggregateError([actionError, releaseError], "Persist transaction and lock release both failed");
    throw releaseError;
  }
  if (actionError !== void 0) throw actionError;
  return result2;
}

// src/persist/transaction/internal/backup-cleanup.ts
async function convergeBackupCleanup(input) {
  let current = input.journal;
  try {
    input.assertPreconditions?.();
    const phase = current.steps.find((step) => step.id === "backup_cleanup")?.phase;
    if (phase !== "verified") {
      if (phase !== "applying") current = await input.journalRepository.transition(current, "backup_cleanup", "applying");
      if (input.deleteDailySnapshot !== void 0) await input.deleteDailySnapshot();
      const latest = await input.journalRepository.read();
      if (latest === void 0) throw new Error("Journal disappeared during backup cleanup");
      current = latest;
      const after = latest.steps.find((step) => step.id === "backup_cleanup")?.phase;
      if (after !== "verified") current = await input.journalRepository.transition(latest, "backup_cleanup", "verified");
    }
    return { kind: "verified", journal: current };
  } catch {
    const latest = await input.journalRepository.read();
    if (latest === void 0) return { kind: "recovery_required", journal: void 0 };
    const latestPhase = latest.steps.find((step) => step.id === "backup_cleanup")?.phase;
    if (latestPhase !== "recovery_required") {
      try {
        await input.journalRepository.transition(latest, "backup_cleanup", "recovery_required");
      } catch {
      }
    }
    return { kind: "recovery_required", journal: latest };
  }
}

// src/persist/transaction/internal/restore.ts
async function restoreAll(input) {
  const verified = [];
  const failed = [];
  for (const id of input.order) {
    const outcome = await applyDailyStep({
      id,
      daily: input.daily[id],
      authority: input.authorities[id],
      context: stepContext(id, input.cultureContext),
      write: true,
      beginTransition: () => input.journal.transition(id, "applying"),
      reportVerified: () => input.journal.transition(id, "verified"),
      reportFailure: async () => {
        try {
          await input.journal.transition(id, "recovery_required");
        } catch {
        }
      }
    });
    (outcome === "verified" ? verified : failed).push(id);
  }
  return { verified, failed };
}
async function applyDailyStep(input) {
  try {
    await input.beginTransition();
    if (input.write) {
      const current = await input.authority.read();
      if (!stepMatches(input.authority, current, input.daily, input.context)) {
        const outcome = await input.authority.write(input.daily, input.context);
        if (outcome !== void 0) throw new Error("Restore write denied on " + input.id);
      }
    }
    const actual = await input.authority.read();
    if (!stepMatches(input.authority, actual, input.daily, input.context)) throw new Error("Restore readback mismatch");
    await input.reportVerified();
    return "verified";
  } catch {
    await input.reportFailure();
    return "failed";
  }
}

// src/persist/transaction/internal/restore-service.ts
async function runRestoreTransaction(input) {
  if (!input.protected) return { kind: "noop" };
  const order = input.order ?? ALL_STEP_IDS;
  const authoritySteps = order.map((id) => ({ id, disposition: "required", action: "restore" }));
  const captured = await captureJournalPlan({ steps: authoritySteps, desired: input.daily, authorities: input.authorities, originals: input.originals });
  const journal = await input.journalRepository.plan("restore", [
    ...captured,
    { id: "backup_cleanup" }
  ], input.journalContext);
  await input.stateTransaction.begin(journal.transactionId);
  const restored = await restoreAll({
    order,
    daily: input.daily,
    authorities: input.authorities,
    cultureContext: input.cultureContext,
    journal: createJournalReporter(input.journalRepository, journal)
  });
  if (restored.failed.length === 0) {
    try {
      await input.tidy?.();
    } catch {
      restored.failed.push("user_languages");
    }
  }
  if (restored.failed.length > 0) {
    await input.stateTransaction.failBeforeRestore();
    return { kind: "recovery_required", failed: restored.failed };
  }
  await input.stateTransaction.restored(journal.transactionId);
  const current = await input.journalRepository.read();
  if (current === void 0) throw new Error("Restore journal disappeared before backup cleanup");
  const cleanup = await convergeBackupCleanup({
    journal: current,
    journalRepository: input.journalRepository,
    deleteDailySnapshot: input.deleteDailySnapshot
  });
  if (cleanup.kind === "recovery_required") {
    await input.stateTransaction.failCleanup(journal.transactionId);
    return { kind: "recovery_required", failed: ["backup_cleanup"] };
  }
  await input.stateTransaction.complete();
  return { kind: "restored" };
}

// src/persist/transaction/internal/recovery-executor.ts
function stepId(step) {
  return ALL_STEP_IDS.includes(step.id) ? step.id : void 0;
}
function stored(input) {
  return input !== void 0 && isStoredValue(input, isSafeJsonValue) ? input : void 0;
}
async function markRecoveryRequired(repository, journal, id) {
  const current = journal.steps.find((step) => step.id === id);
  if (current?.phase === "recovery_required") return journal;
  try {
    return await repository.transition(journal, id, "recovery_required");
  } catch {
    return journal;
  }
}
async function recoverProtectTransaction(input) {
  if (input.journal.kind !== "protect") throw new Error("Protect recovery requires a protect journal");
  let journal = input.journal;
  const failed = [];
  // 区域格式要等语言换回来才核对得上：第一遍没恢复好的，自动再来一遍
  for (let pass = 1; pass <= 2; pass++) {
    failed.length = 0;
    for (const entry of [...journal.steps].reverse()) {
      const id = stepId(entry);
      if (id === void 0) continue;
      const original = stored(entry.original);
      if (original === void 0) {
        if (entry.phase !== "compensated") {
          failed.push(id);
          journal = await markRecoveryRequired(input.journalRepository, journal, id);
        }
        continue;
      }
      try {
        let phase = journal.steps.find((step) => step.id === id).phase;
        if (phase === "compensated") {
          // 旧版对 planned 步骤只改标记、不核对实际值。升级后第一次恢复要再查一遍：
          // 如果它早已被前面的写入连带改了（比如区域格式），现在补退回去。
          const actual = await input.authorities[id].read();
          if (!stepMatches(input.authorities[id], actual, original, stepContext(id, input.cultureContext))) {
            const outcome = await input.authorities[id].write(original, stepContext(id, input.cultureContext));
            if (outcome !== void 0) throw new Error(`Compensation write denied on ${id}`);
            const repaired = await input.authorities[id].read();
            if (!stepMatches(input.authorities[id], repaired, original, stepContext(id, input.cultureContext))) throw new Error("Compensation readback mismatch");
          }
          continue;
        }
        if (phase === "planned") {
          const actual = await input.authorities[id].read();
          if (stepMatches(input.authorities[id], actual, original, stepContext(id, input.cultureContext))) {
            journal = await input.journalRepository.transition(journal, id, "compensated");
            continue;
          }
          // 步骤本身没轮到，但实际值已被连带改了：按事务前的原值退回。
          journal = await input.journalRepository.transition(journal, id, "applying");
          phase = "applying";
        }
        if (phase !== "compensating") journal = await input.journalRepository.transition(journal, id, "compensating");
        const outcome = await input.authorities[id].write(original, stepContext(id, input.cultureContext));
        if (outcome !== void 0) throw new Error(`Compensation write denied on ${id}`);
        const actual = await input.authorities[id].read();
        if (!stepMatches(input.authorities[id], actual, original, stepContext(id, input.cultureContext))) throw new Error("Compensation readback mismatch");
        journal = await input.journalRepository.transition(journal, id, "compensated");
      } catch {
        failed.push(id);
        journal = await markRecoveryRequired(input.journalRepository, journal, id);
      }
    }
    if (failed.length === 0) break;
  }
  return { kind: failed.length === 0 ? "recovered" : "recovery_required", failed };
}
async function recoverRestoreAuthorities(input) {
  if (input.journal.kind !== "restore") throw new Error("Restore recovery requires a restore journal");
  let journal = input.journal;
  const failed = [];
  const planned = ALL_STEP_IDS.filter((id) => journal.steps.some((step) => step.id === id));
  if (planned.length === 0) return { kind: "recovery_required", failed: [...ALL_STEP_IDS] };
  for (const id of planned) {
    const entry = journal.steps.find((step) => step.id === id);
    if (entry.phase === "compensated" || entry.phase === "compensating") {
      failed.push(id);
      continue;
    }
    const actual = await input.authorities[id].read();
    const outcome = await applyDailyStep({
      id,
      daily: input.daily[id],
      authority: input.authorities[id],
      context: stepContext(id, input.cultureContext),
      write: !stepMatches(input.authorities[id], actual, input.daily[id], stepContext(id, input.cultureContext)),
      beginTransition: async () => {
        if (entry.phase !== "applying" && entry.phase !== "verified") {
          journal = await input.journalRepository.transition(journal, id, "applying");
        }
      },
      reportVerified: async () => {
        if (journal.steps.find((step) => step.id === id).phase !== "verified") {
          journal = await input.journalRepository.transition(journal, id, "verified");
        }
      },
      reportFailure: async () => {
        journal = await markRecoveryRequired(input.journalRepository, journal, id);
      }
    });
    if (outcome === "failed") failed.push(id);
  }
  return { kind: failed.length === 0 ? "recovered" : "recovery_required", failed };
}

// src/persist/transaction/internal/state-transition.ts
function createRepositoryStateTransition(repository, initial, requestedTarget, nextChromiumApplied) {
  let revision = initial.revision;
  let dailyPublished = false;
  const commit = async (next) => {
    const result2 = await repository.commit(revision, next);
    revision = result2.value.revision;
  };
  const base = () => ({
    committedTarget: initial.committedTarget,
    preferredRegion: initial.preferredRegion,
    health: initial.health,
    degradation: initial.degradation,
    ...(initial.chromiumApplied===undefined ? {} : {chromiumApplied:initial.chromiumApplied}),
    activeTransactionId: null
  });
  const begin = (transactionId) => commit({ ...base(), activeTransactionId: transactionId });
  return Object.freeze({
    /** protect 事务（等价旧 state-transaction.ts）。 */
    protect: Object.freeze({
      begin,
      complete: (result2) => {
        if (requestedTarget === void 0) throw new Error("Protect transition requires a requested target");
        const chromiumApplied=nextChromiumApplied?.(result2);
        return commit({
          committedTarget: requestedTarget,
          preferredRegion: requestedTarget.region,
          health: result2.kind === "degraded" ? "degraded" : "healthy",
          degradation: [...result2.degraded],
          ...(chromiumApplied===undefined ? {} : {chromiumApplied}),
          activeTransactionId: null
        });
      },
      fail: (result2) => commit({
        ...base(),
        health: result2.kind === "recovery_required" ? "recovery_required" : initial.health,
        degradation: result2.kind === "recovery_required" ? [] : initial.degradation
      })
    }),
    /** restore 事务（等价旧 restore-state-transaction.ts）。 */
    restore: Object.freeze({
      begin,
      restored: (transactionId) => {
        dailyPublished = true;
        return commit({
          committedTarget: null,
          preferredRegion: initial.preferredRegion,
          health: "healthy",
          degradation: [],
          activeTransactionId: transactionId
        });
      },
      complete: () => commit({
        committedTarget: null,
        preferredRegion: initial.preferredRegion,
        health: "healthy",
        degradation: [],
        activeTransactionId: null
      }),
      failBeforeRestore: () => commit({ ...base(), health: "recovery_required", degradation: [] }),
      failCleanup: (transactionId) => commit({
        committedTarget: dailyPublished ? null : initial.committedTarget,
        preferredRegion: initial.preferredRegion,
        health: "recovery_required",
        degradation: [],
        activeTransactionId: transactionId
      })
    }),
    /** recover 事务（等价旧 application.recover 的内联提交）。 */
    recover: Object.freeze({
      /** 按日志上下文重建旧状态并发布；degraded 之外的 health 不带 degradation。 */
      publishPrevious: (previousState, health) => commit({
        committedTarget: previousState.committedTarget,
        preferredRegion: previousState.preferredRegion,
        health,
        degradation: health === "degraded" ? previousState.degradation : [],
        ...(previousState.chromiumApplied===undefined ? {} : {chromiumApplied:previousState.chromiumApplied}),
        activeTransactionId: null
      }),
      publishDaily: (transactionId, preferredRegion) => commit({
        committedTarget: null,
        preferredRegion,
        health: "healthy",
        degradation: [],
        activeTransactionId: transactionId
      }),
      failCleanupDaily: (transactionId, preferredRegion) => commit({
        committedTarget: null,
        preferredRegion,
        health: "recovery_required",
        degradation: [],
        activeTransactionId: transactionId
      }),
      completeDaily: (preferredRegion) => commit({
        committedTarget: null,
        preferredRegion,
        health: "healthy",
        degradation: [],
        activeTransactionId: null
      })
    })
  });
}

// src/persist/transaction/index.ts
var PersistApplicationError = class extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.code = code;
    this.name = "PersistApplicationError";
  }
  code;
};
function valuesEqual(left, right) {
  return storedValueEquals(left, right);
}
function completeValuesEqual(left, right) {
  return Object.keys(left).every((id) => valuesEqual(left[id], right[id]));
}
var POLICY_LABELS = Object.freeze({
  [BROWSER_POLICY_VALUE_NAMES.acceptLanguage]: "首选语言",
  [BROWSER_POLICY_VALUE_NAMES.applicationLocale]: "界面语言",
  [BROWSER_POLICY_VALUE_NAMES.webrtc]: "网页通话"
});
/** 把一项设置写成给人看的几行字。 */
function describeSetting(id, stored, current) {
  const unset = "（未设置）";
  if (stored.kind === "missing") return [unset];
  const value = stored.value;
  if (id === "environment") return ["TZ", "LANG", "LC_ALL"].map((key) => `${key}：${value[key] ?? unset}`);
  if (id === "browser_policies") {
    return [...new Set(BROWSER_POLICY_SLOTS.map((slot) => `${/edge/iu.test(JSON.stringify(slot)) ? "Edge" : "Chrome"} ${POLICY_LABELS[slot.valueName] ?? slot.valueName}：${value[slot.id] ?? unset}`))];
  }
  if (id === "user_languages") {
    if (!isLanguageEnsure(value)) return [languageTagsOf(value).join("、") || unset];
    const base = value.base ?? (current?.kind === "value" ? current.value : []);
    const tags = languageTagsOf(base).filter((tag) => !value.dropLanguages.some((drop) => sameLanguage(drop, tag)));
    if (!tags.some((tag) => sameLanguage(tag, value.ensureLanguage))) tags.push(value.ensureLanguage);
    return [tags.join("、")];
  }
  if (id === "user_culture") return [typeof value === "string" ? value : value.name];
  return [String(value)];
}
// Templates hold a locally captured v4 snapshot plus validated overrides.
// Never accept registry exports, registry paths or commands from the client.
const baseKeys=["system_timezone","locale_name","user_languages","user_culture",...MANAGED_ENVIRONMENT_KEYS,...BROWSER_POLICY_SLOTS.map(s=>s.id)];
const extraKeys=["firefox","brave","chrome","edge"].flatMap(id=>
  (["chrome","edge"].includes(id)?["accept_language","webrtc"]:["application_locale","accept_language","webrtc"]).map(key=>id+"."+key));
function browserRestorePlan(p) {
  const plan={};
  if(p)for(const key of extraKeys){
    const mode=p.fields[key]??(p.snapshot?"source":"current");
    if(mode==="source"){
      if(Object.hasOwn(p.browserSource??{},key))plan[key]={source:p.browserSource[key]};
    }else if(mode!=="daily")plan[key]=REGION_CODES.includes(mode)?{language:getTargetRegion(mode).lang}:{mode};
  }
  return plan;
}
const baseGroup=k=>MANAGED_ENVIRONMENT_KEYS.includes(k)?"environment":k.includes(".")?"browser_policies":k;
function baseField(values,k) {
  const group=baseGroup(k);
  return group===k?rawOrNull(values[k]):values[group].value[k];
}
function shownBase(v,k) {
  if(v==null)return "未设置";
  if(k==="user_languages")return languageTagsOf(v).join("、");
  return typeof v==="string"?v:v.name;
}
function validOverrides(fields,snapshot) {
  return isRecord2(fields)&&Object.keys(fields).every(k=>{
    const val=fields[k];
    if((!baseKeys.includes(k)&&!extraKeys.includes(k))||typeof val!=="string")return false;
    if(val==="daily"||val==="current"||val==="source"&&snapshot!==null)return true;
    if(val==="unset")return baseGroup(k)!==k;
    if(REGION_CODES.includes(val))return true;
    if(k==="user_languages"&&val.startsWith("add:"))return REGION_CODES.includes(val.slice(4));
    if(k==="user_languages"&&val.startsWith("list:")){
      const tags=val.slice(5).split(",");
      const allowed=Object.values(TARGET_REGIONS).map(r=>acceptLanguageFromLang(r.lang));
      return tags.length>0&&tags.length<=allowed.length&&new Set(tags).size===tags.length&&tags.every(t=>allowed.includes(t));
    }
    return MANAGED_ENVIRONMENT_KEYS.includes(k)&&/^text:[a-zA-Z0-9_+./:@-]{1,100}$/u.test(val);
  });
}
function baseItem(name,snapshot,fields={}) {
  return {id:randomUUID7(),name,snapshot,fields,at:new Date().toISOString()};
}
function profileStore(d) {
  const options={stateRoot:d.root,filePath:join4(d.root,"daily-profiles.json"),schema:"envalign-daily-profiles-v1",validatePayload:valid};
  const validName=s=>typeof s==="string"&&s.trim()===s&&s.length>0&&s.length<=30&&!/[\x00-\x1f]/u.test(s);
  function valid(x) {
    return isRecord2(x)&&isUuid(x.revision)&&Array.isArray(x.items)&&x.items.length<=30&&
      x.items.every(p=>isRecord2(p)&&isUuid(p.id)&&validName(p.name)&&isStrictRfc3339(p.at)&&(p.snapshot===null||isBackupSnapshotV4(p.snapshot))&&(!Object.hasOwn(p,"browserSource")||isRecord2(p.browserSource)&&Object.keys(p.browserSource).every(k=>extraKeys.includes(k)))&&validOverrides(p.fields,p.snapshot))&&
      new Set(x.items.map(p=>p.id)).size===x.items.length&&(x.selected===null||x.items.some(p=>p.id===x.selected));
  }
  async function read() {
    const r=await readCheckedFile(options);
    if(r.kind==="missing")return null;
    if(r.degraded)throw Error("模板文件损坏，请检查。开启前的独立备份未被替换");
    return r.payload;
  }
  async function describe(book) {
    let follow=false;
    if(book.armedFor){
      const backup=await d.backupRepository.read();
      follow=backup.kind==="value" && backup.value.snapshotId===book.armedFor;
    }
    return {follow,revision:book.revision,selected:book.selected,items:book.items.map(({id,name,at,fields,snapshot,browserSource})=>{
      const src=snapshot&&backupSnapshotToDailyValues(snapshot);
      const source=src&&Object.fromEntries(baseKeys.filter(k=>!extraKeys.includes(k)).map(k=>[k,shownBase(baseField(src,k),k)]));
      if(source)for(const [k,v] of Object.entries(browserSource??{}))source[k]=v===null?"未设置":Array.isArray(v)?v.join("、"):String(v);
      return {id,name,at,fields,source};
    })};
  }
  const capture=async()=>createBackupSnapshotV4(await captureDailyAuthorityValues(d.authorities));
  async function request({action="list",id,revision,name,fields}={},readBrowsers=async()=>({})) {
    if(action==="list"){const existing=await read();if(existing)return describe(existing)}
    return withPersistTransactionLock(d.root,d.coordinator,"persist.profiles",async()=>{
      const state=(await d.stateRepository.read()).value;
      const journal=await d.journalRepository.read();
      if(state.activeTransactionId!==null || derivePersistStatus(state,journal).health==="recovery_required")throw Error("请先完成当前操作或恢复");
      let book=await read();
      if(action==="list"&&book)return describe(book);
      if(!book){
        if(action!=="list")throw Error("请重新打开初始模板");
        const first=baseItem("首次读取",await capture());
        first.browserSource=await readBrowsers();
        book={items:[first],selected:null};
        if(state.committedTarget!==null){
          const b=await d.backupRepository.read();
          if(b.kind!=="value")throw Error("当前已开启但找不到备份，请先检查");
          const daily=baseItem("对齐前的日常设置",b.value);
          book.items.unshift(daily);
          book.selected=daily.id;
        }
      }else{
        if(revision!==book.revision)throw Error("模板刚有变化，请重新打开");
        const p=book.items.find(p=>p.id===id);
        if(id!=null&&!p)throw Error("找不到这份模板");
        if(action==="arm"){
          const backup=await d.backupRepository.read();
          book.armedFor=id===undefined && name==="auto" && state.committedTarget && backup.kind==="value"?backup.value.snapshotId:null;
        }else if(["edit","copy","capture","blank"].includes(action)){
          if(!validName(name)||book.items.some(q=>q.name===name&&!(action==="edit"&&q===p)))throw Error("名称需要 1 到 30 个字且不能重复");
          if((action==="edit"||action==="copy")&&!p)throw Error("请选择蓝本");
          if(action!=="edit"&&book.items.length>=30)throw Error("最多保存 30 份，请先整理已有模板");
          const snapshot=action==="capture"?await capture():action==="blank"?null:p.snapshot;
          if(!validOverrides(fields,snapshot))throw Error("请检查模板项目、语言标签或环境变量");
          const item=baseItem(name,snapshot,fields);
          item.browserSource=action==="capture"?await readBrowsers():action==="blank"?{}:p.browserSource??{};
          if(action==="edit")Object.assign(p,{...item,id:p.id});
          else book.items.push(item);
        }else if(action==="update"&&p){
          p.snapshot=await capture();p.browserSource=await readBrowsers();p.fields={};p.at=new Date().toISOString();
        }else if(action==="select"&&(p||id===null))book.selected=id;
        else if(action==="delete"&&p){
          book.items=book.items.filter(q=>q!==p);
          if(book.selected===id)book.selected=null;
        }else throw Error("未知的模板操作");
      }
      book.revision=randomUUID7();
      await writeCheckedFile({...options,payload:book});
      return describe(book);
    });
  }
  async function selected(revision) {
    const book=await read();
    if(revision&&revision!==book?.revision)throw Error("初始模板已改变，请重新预览还原");
    return {revision:book?.revision,profile:book?.items.find(p=>p.id===book.selected)};
  }
  return {request,selected};
}
// The user's changes are identified against the real transaction backup, not a named preset.
function chooseProfileValues(resolved,profile,target,keep,current) {
  if(!profile)return resolved;
  const values={...resolved.values};
  const src=profile.snapshot&&backupSnapshotToDailyValues(profile.snapshot);
  for(const k of baseKeys){
    if(extraKeys.includes(k))continue; // Legacy Chromium slots only use their actual backup.
    const id=baseGroup(k);
    if(!manages(target,id))continue;
    const mode=profile.fields[k]??(src?"source":"current");
    if(mode==="daily"||keep&&resolved.changes.some(c=>c.id===id&&(c.key===k||c.key===null)))continue;
    let v;
    if(mode==="current")v=baseField(current,k);
    else if(mode==="source")v=baseField(src,k);
    else if(mode==="unset")v=null;
    else if(mode.startsWith("text:"))v=mode.slice(5);
    else if(mode.startsWith("list:"))v=mode.slice(5).split(",");
    else if(mode.startsWith("add:")){
      const tag=acceptLanguageFromLang(getTargetRegion(mode.slice(4)).lang);
      const base=rawOrNull(resolved.values.user_languages);
      v={ensureLanguage:tag,dropLanguages:[],...(base?{base}:{})};
    }else v=baseField(desiredValues({mode:"deep",region:mode}),k);
    values[id]=id===k?missingIfNull(storedValue(v)):storedValue({...values[id].value,[k]:v});
  }
  const culture=values.user_culture && rawOrNull(values.user_culture);
  if(manages(target,"user_culture")&&validateCultureProfile(culture)&&
    (!manages(target,"user_languages")||(profile.fields.user_languages??"source")!=="source"||keep&&resolved.changes.some(c=>c.id==="user_languages"))){
    values.user_culture=storedValue(cultureWithoutLanguages(culture));
  }
  return {values,changes:resolved.changes};
}

function createPersistTransactionModule(dependencies) {
  const profiles=profileStore(dependencies);
  const resolveFor = async (snapshot, target, current, keepUserChanges = true, restoring, chromiumApplied) => resolveRestoreValues({
    restoring:restoring ?? chromiumRestoreOrder(target,chromiumApplied),
    chromiumApplied,
    daily: backupSnapshotToDailyValues(snapshot),
    current,
    target,
    keepUserChanges,
    applied: manages(target, "user_culture") ? await (dependencies.readAppliedCulture?.(snapshot.snapshotId) ?? null) : null
  });
  const cultureContextFor = async (snapshot, target) => {
    if (!manages(target, "user_culture") && !manages(target, "user_languages")) return void 0;
    const saved = await (dependencies.readAppliedCulture?.(snapshot.snapshotId) ?? null);
    const original = rawOrNull(backupSnapshotToDailyValues(snapshot).user_culture);
    return validateCultureProfile(original) ? { applied: saved?.culture ?? null, userAdded: saved?.userAdded ?? [], original } : void 0;
  };
  /** 键盘没跟着区域格式一起还原时，单独收拾。 */
  const tidyKeyboards = async (context, target, culture) => {
    if (context === void 0 || !manages(target, "user_languages")) return;
    const covered = manages(target, "user_culture") && culture?.kind === "value" && validateCultureProfile(culture.value) && /^\[/mu.test(decodeRegistryExport(culture.value.keyboardLayout));
    if (!covered) await dependencies.authorities.user_culture.tidyKeyboards?.(context);
  };
  const status = async () => {
    const [state, journal] = await Promise.all([
      dependencies.stateRepository.read(),
      dependencies.journalRepository.read()
    ]);
    return derivePersistStatus(state.value, journal);
  };
  /** 算出每一项现在是什么、要改成什么。只读，不改任何设置；开启和预览共用。 */
  const prepareProtect = async (target, committed, previewOnly = false, browserSlots, previousChromiumApplied) => {
    // 预览只需新旧模板的并集。真正应用前始终重新读取六项，保存完整的日常快照。
    const ids = previewOnly ? ALL_STEP_IDS.filter(id => manages(target, id) || manages(committed, id)) : ALL_STEP_IDS;
    const currentValues = await captureDailyAuthorityValues(dependencies.authorities, ids);
    const committedBackup = committed === null ? { kind: "missing" } : await dependencies.backupRepository.read();
    const dropLanguages = [];
    if (manages(committed, "user_languages") && manages(target, "user_languages") && committedBackup.kind === "value") {
      const previous = acceptLanguageFromLang(getTargetRegion(committed.region).lang);
      const next = acceptLanguageFromLang(getTargetRegion(target.region).lang);
      const before = backupSnapshotToDailyValues(committedBackup.value).user_languages;
      if (previous !== next && before.kind === "value" && !hasLanguageTag(before.value, previous)) dropLanguages.push(previous);
    }
    let languageBase2;
    const extraLanguages = [];
    if (committed !== null && manages(target, "user_languages")) {
      if (replacesLanguages(target)) {
        // 开启期间用户自己加的语言不丢
        const before = committedBackup.kind === "value" ? backupSnapshotToDailyValues(committedBackup.value).user_languages : null;
        const previous = manages(committed, "user_languages") ? acceptLanguageFromLang(getTargetRegion(committed.region).lang) : null;
        if (before?.kind === "value" && currentValues.user_languages.kind === "value") extraLanguages.push(...languageTagsOf(currentValues.user_languages.value).filter((tag) => !hasLanguageTag(before.value, tag) && !(previous !== null && sameLanguage(tag, previous))));
      } else if (replacesLanguages(committed)) {
        if (committedBackup.kind === "missing") throw new PersistApplicationError("BACKUP_REQUIRED", "没有找到备份，不能把原来的语言放回去");
        const original = (await resolveFor(committedBackup.value, committed, currentValues)).values.user_languages;
        if (original.kind === "value") languageBase2 = original.value;
      }
    }
    const baseline = desiredValuesKeepingLanguages(target, dropLanguages, languageBase2, extraLanguages);
    const desired = browserSlots ? {...baseline,browser_policies:
      projectBrowserPolicy(baseline.browser_policies,currentValues.browser_policies,browserSlots)} : baseline;
    const observed = {};
    for (const id of managedStepIds(target)) {
      observed[id] = valuesEqual(currentValues[id], desired[id]);
    }
    let carried = [];
    let userAdded = [];
    if (manages(committed, "user_culture") && manages(target, "user_culture") && observed.user_culture !== true && committedBackup.kind === "value") {
      // 换地区会让 Windows 套用新地区的格式。先记下用户改过的，还原时才找得回来。
      const saved = await (dependencies.readAppliedCulture?.(committedBackup.value.snapshotId) ?? null);
      const before = backupSnapshotToDailyValues(committedBackup.value).user_culture;
      const now = currentValues.user_culture;
      if (saved !== null && [before, now].every((item) => item.kind === "value" && validateCultureProfile(item.value))) {
        carried = allUserFormats(before.value, now.value, saved);
      }
    }
    if (committedBackup.kind === "value") {
      const saved = await (dependencies.readAppliedCulture?.(committedBackup.value.snapshotId) ?? null);
      const before = backupSnapshotToDailyValues(committedBackup.value).user_culture;
      const now = currentValues.user_culture;
      if (saved !== null && [before, now].every((item) => item.kind === "value" && validateCultureProfile(item.value))) {
        // 换地区前就在、又不是上次启动带来的，是用户自己加的。记下来，免得混进新记录里被当成本程序的。
        const known = readPreload(saved.culture);
        const originalKeys = readPreload(before.value);
        userAdded = [...readPreload(now.value)].filter(([name, data]) => originalKeys.get(name) !== data && (known.get(name) !== data || saved.userAdded.includes(`${name}=${data}`))).map(([name, data]) => `${name}=${data}`);
      }
    }
    let dailyValues;
    const released = committed === null ? [] : managedStepIds(committed).filter((id) => !manages(target, id));
    if (released.length > 0) {
      if (committedBackup.kind === "missing") {
        throw new PersistApplicationError("BACKUP_REQUIRED", "没有找到备份，不能减少项目");
      }
      const raw=await resolveFor(committedBackup.value, committed, currentValues, true, released, previousChromiumApplied);
      dailyValues=chooseProfileValues(raw,(await profiles.selected()).profile,committed,true,currentValues).values;
      if(browserSlots && released.includes("browser_policies")) {
        dailyValues={...dailyValues,browser_policies:projectBrowserPolicy(dailyValues.browser_policies,currentValues.browser_policies,browserSlots)};
      }
    }
    const cultureContext = released.includes("user_culture") || released.includes("user_languages") ? await cultureContextFor(committedBackup.value, committed) : void 0;
    return { currentValues, desired, observed, carried, userAdded, dailyValues, released, cultureContext };
  };
  const preview = async (target) => {
    const [stateRead, journal] = await Promise.all([dependencies.stateRepository.read(), dependencies.journalRepository.read()]);
    if (derivePersistStatus(stateRead.value, journal).health === "recovery_required" || stateRead.value.activeTransactionId !== null) {
      throw new PersistApplicationError("RECOVERY_REQUIRED", "上次的操作没有做完，请先“继续恢复”");
    }
    const { currentValues, desired, observed, dailyValues, released } = await prepareProtect(target, stateRead.value.committedTarget, true);
    const rows = [];
    for (const id of ALL_STEP_IDS) {
      // 区域名称和区域格式是一起改的，只列一行
      if (id === "locale_name") continue;
      const restoring = released.includes(id);
      if (!restoring && !manages(target, id)) continue;
      const now = describeSetting(id, currentValues[id]);
      const after = restoring ? describeSetting(id, dailyValues[id]) : describeSetting(id, desired[id], currentValues[id]);
      const same = restoring ? valuesEqual(currentValues[id], dailyValues[id]) : observed[id] === true && (id !== "user_culture" || observed.locale_name === true);
      rows.push({ id, restoring, same, now, after: same ? now : after });
    }
    return { region: target.region, rows };
  };
  const protect = async (target, options = {}) => {
    return withPersistTransactionLock(dependencies.root, dependencies.coordinator, "persist.protect", async () => {
      const [stateRead, journal] = await Promise.all([
        dependencies.stateRepository.read(),
        dependencies.journalRepository.read()
      ]);
      const status2 = derivePersistStatus(stateRead.value, journal);
      if (status2.health === "recovery_required" || stateRead.value.activeTransactionId !== null) {
        throw new PersistApplicationError("RECOVERY_REQUIRED", "上次的操作没有做完，请先“继续恢复”（命令是 envalign persist recover）");
      }
      const committed = stateRead.value.committedTarget;
      if(options.followFrom && (!committed || canonicalJson(committed)!==canonicalJson(options.followFrom) ||
          status2.health!=="healthy" || canonicalJson({...committed,region:target.region})!==canonicalJson(target)))
        throw Error("生效配置已改变，已暂停自动跟随");
      if(options.profileRevision)await profiles.selected(options.profileRevision);
      if (committed === null && options.confirmedOriginals !== true) {
        throw new PersistApplicationError("CONFIRMATION_REQUIRED", "第一次开启前，需要先确认要备份的“原来的设置”");
      }
      const browserSlots = options.chromiumBrowserIds === undefined
        ? undefined : chromiumPolicyScope(options.chromiumBrowserIds).filter(id=>
          id.endsWith(".application_locale") || !options.chromiumModernIds?.includes(id.split(".")[0]));
      const { currentValues, desired, observed, carried, userAdded, dailyValues, cultureContext } = await prepareProtect(target, committed, false, browserSlots,stateRead.value.chromiumApplied);
      const ensureDailySnapshot = async (captured) => {
        const existing = await dependencies.backupRepository.read();
        if (existing.kind === "missing") {
          await createRepositoryDailySnapshot(
            dependencies.backupRepository,
            dependencies.now,
            dependencies.snapshotId
          )(captured);
          return;
        }
        let existingValues;
        try {
          existingValues = backupSnapshotToDailyValues(existing.value);
        } catch (error) {
          throw new PersistApplicationError("BACKUP_CONFLICT", "Existing daily backup cannot be used safely", { cause: error });
        }
        if (!completeValuesEqual(existingValues, captured)) {
          if (options.replaceStaleBackup !== true || dependencies.deleteDailySnapshot === void 0) {
            throw new PersistApplicationError("BACKUP_CONFLICT", "上次开启没有成功，留下的旧备份和现在的设置不一样。请确认后重新备份");
          }
          await dependencies.deleteDailySnapshot(existing.value);
          await createRepositoryDailySnapshot(
            dependencies.backupRepository,
            dependencies.now,
            dependencies.snapshotId
          )(captured);
        }
      };
      const outcome = await runProtectTransaction({
        committedTarget: stateRead.value.committedTarget,
        requestedTarget: target,
        observed,
        desired,
        ...dailyValues === void 0 ? {} : { dailyValues },
        cultureContext,
        authorities: scopeChromiumAuthorities(dependencies.authorities,currentValues.browser_policies,browserSlots),
        snapshotValues: currentValues,
        originals: currentValues,
        journalRepository: dependencies.journalRepository,
        journalContext: {
          previousState: {
            committedTarget: stateRead.value.committedTarget,
            preferredRegion: stateRead.value.preferredRegion,
            health: stateRead.value.health,
            degradation: stateRead.value.degradation,
            ...(stateRead.value.chromiumApplied===undefined ? {} : {chromiumApplied:stateRead.value.chromiumApplied})
          },
          requestedTarget: target,
          ...(browserSlots ? {browserSlots} : {})
        },
        createDailySnapshot: ensureDailySnapshot,
        stateTransaction: createRepositoryStateTransition(
          dependencies.stateRepository,
          stateRead.value,
          target,
          result => chromiumAppliedAfter(stateRead.value,target,browserSlots,desired,observed,result)
        ).protect
      });
      try {
        if (cultureContext !== void 0 && !manages(target, "user_languages") && (outcome.kind === "committable" || outcome.kind === "degraded")) await tidyKeyboards(cultureContext, committed, manages(target, "user_culture") ? void 0 : dailyValues?.user_culture);
      } catch {
      }
      if ((manages(target, "user_culture") ? observed.user_culture !== true : manages(target, "user_languages") && observed.user_languages !== true) && (outcome.kind === "committable" || outcome.kind === "degraded")) {
        // 记下刚开启时的区域格式，还原时才能认出用户后来改了什么。记不下来不影响开启。
        // 步骤做完时 Windows 的写入已经落盘；实测立即读到的快照与等 20 秒后逐字节相同，不再固定等待。
        let appliedSnapshotId = null;
        let appliedStateRevision = null;
        try {
          const saved = await dependencies.backupRepository.read();
          const culture = await dependencies.authorities.user_culture.read();
          if (saved.kind === "value" && culture.kind === "value") {
            appliedSnapshotId = saved.value.snapshotId;
            await dependencies.writeAppliedCulture?.(appliedSnapshotId, culture.value, carried, { userAdded });
            appliedStateRevision = (await dependencies.stateRepository.read()).value.revision;
          }
        } catch {
        }
        // 慢机上 Windows 可能在这次读回成功之后才再写一次区域格式。20 秒后
        // 在后台补记一次，别让旧记录把还原时的正常目标当成“用户中途改的”。
        // 不拖慢本次开启；只有这次开启仍是当前状态（修订号未变、没有进行中的事务、
        // 健康状态正常、同一快照还生效）才补记。开始还原后别的写入不能冒充“刚开启的样子”。
        if (appliedSnapshotId !== null && appliedStateRevision !== null) {
          setTimeout(async () => {
            try {
              const stateNow = await dependencies.stateRepository.read();
              if (stateNow.value.revision !== appliedStateRevision || stateNow.value.activeTransactionId !== null || stateNow.value.health === "recovery_required" || stateNow.value.committedTarget === null) return;
              const backupNow = await dependencies.backupRepository.read();
              if (backupNow.kind !== "value" || backupNow.value.snapshotId !== appliedSnapshotId) return;
              const culture = await dependencies.authorities.user_culture.read();
              if (culture.kind === "value") await dependencies.writeAppliedCulture?.(appliedSnapshotId, culture.value, carried, { userAdded });
            } catch {
            }
          }, 20_000).unref?.();
        }
      }
      return outcome;
    });
  };
  const chromiumStatus = async () => {
    const {value} = await dependencies.stateRepository.read();
    const tracks = chromiumPreviouslyApplied(value);
    return Object.fromEntries(CHROMIUM_BROWSER_IDS.map(browser=>[
      browser, chromiumPolicyScope([browser]).some(id=>Object.hasOwn(tracks,id))
    ]));
  };

  const restoreChromium = async browser => {
    const selected = chromiumPolicyScope([browser]);
    return withPersistTransactionLock(dependencies.root,dependencies.coordinator,"persist.restore",async()=>{
      const [{value:initial}, journal] = await Promise.all([
        dependencies.stateRepository.read(),dependencies.journalRepository.read()
      ]);
      const status = derivePersistStatus(initial,journal);
      if(initial.activeTransactionId!==null || status.health==="recovery_required") {
        return {state:"restore_pending",reason:"请先完成正在进行的恢复"};
      }
      const target=initial.committedTarget;
      const tracked=chromiumPreviouslyApplied(initial);
      const owned=selected.filter(id=>Object.hasOwn(tracked,id));
      if(!target || !owned.length) return {state:"nothing_to_restore"};
      const backup=await dependencies.backupRepository.read();
      if(backup.kind!=="value")return {state:"restore_pending",reason:"没有找到对齐前的备份"};
      const original=backupSnapshotToDailyValues(backup.value).browser_policies;
      const current=await dependencies.authorities.browser_policies.read();
      const write=owned.filter(id=>current.value[id]===tracked[id] && current.value[id]!==original.value[id]);
      const kept=owned.filter(id=>current.value[id]!==tracked[id] && current.value[id]!==original.value[id]);
      const nextTracked={...tracked};
      for(const id of owned)if(!kept.includes(id))delete nextTracked[id];
      const savedPrevious={
        committedTarget:target,preferredRegion:initial.preferredRegion,
        health:initial.health,degradation:initial.degradation,
        ...(initial.chromiumApplied===undefined ? {} : {chromiumApplied:initial.chromiumApplied})
      };
      if(!write.length){
        if(kept.length!==owned.length) {
          await dependencies.stateRepository.commit(initial.revision,{
            ...savedPrevious,chromiumApplied:nextTracked,activeTransactionId:null
          });
        }
        return {state:kept.length?"kept":"restored"};
      }
      const desired=projectBrowserPolicy(original,current,write);
      const row=await dependencies.journalRepository.plan("protect",[
        {id:"browser_policies",original:current,desired}
      ],{previousState:savedPrevious,requestedTarget:target,browserSlots:write});
      const step={id:"browser_policies",action:"restore",disposition:"required"};
      const tx=createRepositoryStateTransition(dependencies.stateRepository,initial,target,()=>nextTracked).protect;
      await tx.begin(row.transactionId);
      const result=await executePlan({
        steps:[step],desired:{browser_policies:desired},originals:{browser_policies:current},
        authorities:scopeChromiumAuthorities(dependencies.authorities,current,write),
        journal:createJournalReporter(dependencies.journalRepository,row)
      });
      if(result.kind!=="committable"){
        await tx.fail(result);
        return {state:"restore_pending",reason:"单独还原未完成，原始备份仍保留"};
      }
      const remaining=initial.degradation.filter(reason=>!owned.includes(reason.slot));
      await tx.complete({kind:remaining.length?"degraded":"committable",degraded:remaining});
      return {state:kept.length?"kept":"restored"};
    });
  };

  const inspectOriginals = async () => {
    const stateRead = await dependencies.stateRepository.read();
    if (stateRead.value.committedTarget !== null) return Object.freeze({ first: false, warnings: Object.freeze([]) });
    const [ccFix, values] = await Promise.all([
      dependencies.detectCcFix?.() ?? "none",
      captureDailyAuthorityValues(dependencies.authorities)
    ]);
    const leftover = await dependencies.backupRepository.read();
    let staleBackup = null;
    if (leftover.kind === "value") {
      const old = backupSnapshotToDailyValues(leftover.value);
      const differs = ALL_STEP_IDS.filter((id) => !valuesEqual(old[id], values[id]));
      if (differs.length > 0) staleBackup = Object.freeze({ createdAt: leftover.value.createdAt, differs });
    }
    return Object.freeze({ first: true, staleBackup, ...describeOriginals(values, ccFix) });
  };
  const inspectRestore = async () => {
    const stateRead = await dependencies.stateRepository.read();
    if (stateRead.value.committedTarget === null) return Object.freeze({ changes: Object.freeze([]) });
    const backup = await dependencies.backupRepository.read();
    if (backup.kind === "missing") return Object.freeze({ changes: Object.freeze([]) });
    const { changes } = await resolveFor(backup.value,stateRead.value.committedTarget,await captureDailyAuthorityValues(dependencies.authorities),true,undefined,stateRead.value.chromiumApplied);
    let sel;
    try{sel=await profiles.selected()}catch{
      return Object.freeze({changes,profileUnavailable:true});
    }
    return Object.freeze({ changes, profileName:sel.profile?.name,revision:sel.revision });
  };
  const restore = async (options = {}) => {
    return withPersistTransactionLock(dependencies.root, dependencies.coordinator, "persist.restore", async () => {
      const [stateRead, journal] = await Promise.all([
        dependencies.stateRepository.read(),
        dependencies.journalRepository.read()
      ]);
      if (stateRead.value.committedTarget === null && stateRead.value.activeTransactionId === null) {
        return { kind: "noop" };
      }
      const status2 = derivePersistStatus(stateRead.value, journal);
      if (status2.health === "recovery_required" || stateRead.value.activeTransactionId !== null) {
        throw new PersistApplicationError("RECOVERY_REQUIRED", "上次的操作没有做完，请先“继续恢复”（命令是 envalign persist recover）");
      }
      const backup = await dependencies.backupRepository.read();
      if (backup.kind === "missing") {
        throw new PersistApplicationError("BACKUP_REQUIRED", "Protected mode cannot be restored without the immutable daily backup");
      }
      if (dependencies.deleteDailySnapshot === void 0) {
        throw new PersistApplicationError(
          "DELETE_BACKEND_REQUIRED",
          "Verified native backup deletion is unavailable"
        );
      }
      const committed = stateRead.value.committedTarget;
      const keepUserChanges = options.keepUserChanges !== false;
      const currentValues = await captureDailyAuthorityValues(dependencies.authorities);
      let sel={};
      if(!options.transactionOnly){
        try{sel=await profiles.selected(options.profileRevision)}
        catch(err){if(options.profileRevision)throw err}
      }
      const tracked=stateRead.value.chromiumApplied;
      const raw=await resolveFor(backup.value, committed, currentValues, keepUserChanges,undefined,tracked);
      const resolved=chooseProfileValues(raw,sel.profile,committed,keepUserChanges,currentValues);
      options.onBrowserPlan?.(browserRestorePlan(sel.profile));
      const browserSlots=tracked===undefined ? undefined : Object.keys(tracked).filter(id=>
        currentValues.browser_policies.value[id] !== resolved.values.browser_policies.value[id]);
      const order=chromiumRestoreOrder(committed,tracked);
      const cultureContext = await cultureContextFor(backup.value, committed);
      const outcome = await runRestoreTransaction({
        protected: true,
        cultureContext,
        tidy: () => tidyKeyboards(cultureContext, committed, resolved.values.user_culture),
        order,
        daily: browserSlots ? {...resolved.values,browser_policies:
          projectBrowserPolicy(resolved.values.browser_policies,currentValues.browser_policies,browserSlots)} : resolved.values,
        // 刚刚读过，不用再读一遍；开启时也是这样
        originals: currentValues,
        authorities: scopeChromiumAuthorities(dependencies.authorities,currentValues.browser_policies,browserSlots),
        journalRepository: dependencies.journalRepository,
        journalContext: {
          previousState: {
            committedTarget: stateRead.value.committedTarget,
            preferredRegion: stateRead.value.preferredRegion,
            health: stateRead.value.health,
            degradation: stateRead.value.degradation,
            ...(stateRead.value.chromiumApplied===undefined ? {} : {chromiumApplied:stateRead.value.chromiumApplied})
          },
          requestedTarget: null,
          ...(browserSlots ? {browserSlots} : {})
        },
        deleteDailySnapshot: () => dependencies.deleteDailySnapshot(backup.value),
        stateTransaction: createRepositoryStateTransition(
          dependencies.stateRepository,
          stateRead.value
        ).restore
      });
      return outcome.kind === "restored" ? { ...outcome, kept: keepUserChanges ? resolved.changes : [], ...keyboardNotice(cultureContext) } : outcome;
    });
  };
  const recover = async () => {
    return withPersistTransactionLock(dependencies.root, dependencies.coordinator, "persist.recover", async () => {
      const stateRead = await dependencies.stateRepository.read();
      const state = stateRead.value;
      const journalRead = await dependencies.journalRepository.readWithDegradation();
      let journal = journalRead.journal;
      if (journal === void 0) {
        if (state.activeTransactionId === null && state.health !== "recovery_required") {
          return { kind: "noop", failed: [] };
        }
        throw new PersistApplicationError("RECOVERY_CONTEXT_INVALID", "Recovery journal is missing");
      }
      if (recoveryAction(journal) === "none" && state.activeTransactionId === null && state.health !== "recovery_required") {
        return { kind: "noop", failed: [] };
      }
      if (journalRead.valuesMissing) throw new DurableFileError("CORRUPT", "Journal values snapshot belongs to a different transaction");
      if (journal.context === void 0 || state.activeTransactionId !== null && state.activeTransactionId !== journal.transactionId) {
        throw new PersistApplicationError("RECOVERY_CONTEXT_INVALID", "Recovery journal context does not match state");
      }
      const context = journal.context;
      const transition = createRepositoryStateTransition(dependencies.stateRepository, stateRead.value);
      if (journal.kind === "protect") {
        const before = journal.steps.find((step) => step.id === "user_culture")?.original;
        let undoContext = before?.kind === "value" && validateCultureProfile(before.value) ? { applied: null, original: before.value } : void 0;
        const result2 = await recoverProtectTransaction({
          journal,
          // 启动时断的，没有“刚启动好”的记录：多出来的键盘不删，只报告
          cultureContext: undoContext,
          journalRepository: dependencies.journalRepository,
          authorities: scopeChromiumAuthorities(dependencies.authorities,
            stored(journal.steps.find(entry=>entry.id==="browser_policies")?.original), context.browserSlots),
          // issue #57：journal 走 .prev 回退时 phase 滞后于崩溃现场，恢复按最保守解释执行。
          journalDegraded: journalRead.degraded
        });
        if (result2.kind === "recovered") {
          // 只勾语言时，日志里没有启动前的键盘；第一次启动有备份可以对照
          if (before === void 0 && context.previousState.committedTarget === null && manages(context.requestedTarget, "user_languages")) {
            try {
              const saved = await dependencies.backupRepository.read();
              const original = saved.kind === "value" ? rawOrNull(backupSnapshotToDailyValues(saved.value).user_culture) : null;
              if (validateCultureProfile(original)) undoContext = { applied: null, original };
              await tidyKeyboards(undoContext, context.requestedTarget);
            } catch {
            }
          }
          await transition.recover.publishPrevious(context.previousState, context.previousState.health);
          return { kind: "recovered", failed: [], ...keyboardNotice(undoContext) };
        }
        await transition.recover.publishPrevious(context.previousState, "recovery_required");
        return { kind: "recovery_required", failed: result2.failed };
      }
      let restoreContext;
      const backup = await dependencies.backupRepository.read();
      const initialCleanupPhase = journal.steps.find((step) => step.id === "backup_cleanup")?.phase;
      if (backup.kind === "missing") {
        if (initialCleanupPhase === void 0 || !["applying", "verified", "recovery_required"].includes(initialCleanupPhase)) {
          throw new PersistApplicationError("BACKUP_REQUIRED", "Restore recovery requires the immutable daily backup");
        }
        if (state.committedTarget !== null) {
          throw new PersistApplicationError(
            "RECOVERY_CONTEXT_INVALID",
            "A missing restore backup is only safe after daily state was published"
          );
        }
      } else {
        // 照着还原开始时定下的值继续写，用户当时选的“保留”或“全部改回”才不会变。
        const decided = Object.fromEntries(journal.steps.filter((step) => step.desired !== void 0).map((step) => [step.id, step.desired]));
        const daily = {
            ...context.previousState.committedTarget === null ? backupSnapshotToDailyValues(backup.value) : (await resolveFor(backup.value, context.previousState.committedTarget, await captureDailyAuthorityValues(dependencies.authorities))).values,
            ...decided
          };
        restoreContext = context.previousState.committedTarget === null ? void 0 : await cultureContextFor(backup.value, context.previousState.committedTarget);
        const result2 = await recoverRestoreAuthorities({
          journal,
          cultureContext: restoreContext,
          journalRepository: dependencies.journalRepository,
          daily,
          authorities: scopeChromiumAuthorities(dependencies.authorities,
            stored(journal.steps.find(entry=>entry.id==="browser_policies")?.original),context.browserSlots)
        });
        let failedSteps = result2.failed;
        if (result2.kind !== "recovery_required" && restoreContext !== void 0) {
          try {
            await tidyKeyboards(restoreContext, context.previousState.committedTarget, daily.user_culture);
          } catch {
            failedSteps = ["user_languages"];
          }
        }
        if (failedSteps.length > 0) {
          await transition.recover.publishPrevious(context.previousState, "recovery_required");
          return { kind: "recovery_required", failed: failedSteps };
        }
      }
      if (state.committedTarget !== null || state.activeTransactionId !== journal.transactionId) {
        await transition.recover.publishDaily(journal.transactionId, context.previousState.preferredRegion);
      }
      journal = await dependencies.journalRepository.read();
      const cleanup = await convergeBackupCleanup({
        journal,
        journalRepository: dependencies.journalRepository,
        ...backup.kind === "value" ? {
          deleteDailySnapshot: () => {
            if (dependencies.deleteDailySnapshot === void 0) {
              throw new PersistApplicationError("DELETE_BACKEND_REQUIRED", "Verified native backup deletion is unavailable");
            }
            return dependencies.deleteDailySnapshot(backup.value);
          }
        } : {},
        assertPreconditions: () => {
          const phase = journal.steps.find((step) => step.id === "backup_cleanup")?.phase;
          if (phase === "verified" && backup.kind === "value") {
            throw new PersistApplicationError(
              "RECOVERY_CONTEXT_INVALID",
              "Restore journal says backup cleanup verified but the immutable backup still exists"
            );
          }
        }
      });
      if (cleanup.kind === "recovery_required") {
        await transition.recover.failCleanupDaily(journal.transactionId, context.previousState.preferredRegion);
        return { kind: "recovery_required", failed: ["backup_cleanup"] };
      }
      await transition.recover.completeDaily(context.previousState.preferredRegion);
      return { kind: "recovered", failed: [], ...keyboardNotice(restoreContext) };
    });
  };
  return Object.freeze({ profiles:profiles.request, status, protect, restore, recover, preview, inspectOriginals, inspectRestore, chromiumStatus, restoreChromium });
}

// src/persist/application.ts
var PersistApplicationService = class {
  transactions;
  constructor(dependencies) {
    this.transactions = createPersistTransactionModule(dependencies);
  }
  status() {
    return this.transactions.status();
  }
  profiles(data,readBrowsers) {
    return this.transactions.profiles(data,readBrowsers);
  }
  chromiumStatus() {
    return this.transactions.chromiumStatus();
  }
  restoreChromium(browser) {
    return this.transactions.restoreChromium(browser);
  }
  protect(target, options) {
    return this.transactions.protect(target, options);
  }
  restore(options) {
    return this.transactions.restore(options);
  }
  preview(target) {
    return this.transactions.preview(target);
  }
  inspectOriginals() {
    return this.transactions.inspectOriginals();
  }
  inspectRestore() {
    return this.transactions.inspectRestore();
  }
  recover() {
    return this.transactions.recover();
  }
};

// src/state/native-helper-filesystem.ts
import { spawn } from "child_process";
import { basename, dirname as dirname3, resolve as resolve4 } from "path";
var runNativeCompareDeleteHelper = (helperPath, root, fileName, expectedContents) => new Promise((resolveResult, reject) => {
  const child = spawn(helperPath, ["compare-delete", root, fileName], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"]
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  child.on("error", reject);
  child.on("close", (code) => {
    const result2 = stdout.trim();
    if (code === 0 && (result2 === "deleted" || result2 === "missing" || result2 === "mismatch")) {
      resolveResult(result2);
      return;
    }
    reject(new Error(`Native compare-delete helper failed (${code ?? "signal"}): ${stderr.trim()}`));
  });
  child.stdin.end(expectedContents, "utf8");
});
function createNativeHelperFileSystem(options) {
  const root = resolve4(options.root);
  const runner = options.runner ?? runNativeCompareDeleteHelper;
  const allowed = /* @__PURE__ */ new Set(["persist-backup.json", "persist-backup.json.prev"]);
  return createNativeCompareDeleteFileSystem({
    ...nodeDurableFileSystem,
    compareDeleteCapability: "native-compare-delete",
    compareAndDelete: async (path, expectedContents) => {
      const absolute = resolve4(path);
      const fileName = basename(absolute);
      if (resolve4(dirname3(absolute)) !== root || !allowed.has(fileName)) {
        throw new Error("Native compare-delete target is outside the fixed backup scope");
      }
      return runner(options.helperPath, root, fileName, expectedContents);
    }
  });
}

// src/persist/verified-backup-delete.ts
function createVerifiedBackupDeleteAuthority() {
  const proofs = /* @__PURE__ */ new WeakMap();
  const reservations2 = /* @__PURE__ */ new WeakMap();
  const capability = createVerifiedRestoreAuthorityCapability({
    reserve: async (_lock, proof, snapshot) => {
      const binding = proofs.get(proof);
      if (binding === void 0 || binding.state !== "available" || binding.snapshotId !== snapshot.snapshotId || binding.payloadFingerprint !== snapshot.payloadFingerprint) return { kind: "rejected" };
      binding.state = "reserved";
      const reservation = Object.freeze({});
      reservations2.set(reservation, { proof, snapshot });
      return { kind: "accepted", reservation };
    },
    abort: async (_lock, reservation) => {
      const binding = reservations2.get(reservation);
      if (binding === void 0) throw new Error("Unknown restore reservation");
      const proof = proofs.get(binding.proof);
      if (proof === void 0 || proof.state !== "reserved") throw new Error("Restore proof is not reserved");
      proof.state = "available";
      reservations2.delete(reservation);
    },
    finalize: async (_lock, reservation) => {
      const binding = reservations2.get(reservation);
      if (binding === void 0) throw new Error("Unknown restore reservation");
      const proof = proofs.get(binding.proof);
      if (proof === void 0 || proof.state !== "reserved") throw new Error("Restore proof is not reserved");
      proof.state = "finalized";
      reservations2.delete(reservation);
    }
  });
  return {
    capability,
    issue: (snapshot) => {
      const proof = Object.freeze({});
      proofs.set(proof, {
        snapshotId: snapshot.snapshotId,
        payloadFingerprint: backupSnapshotFingerprint(snapshot),
        state: "available"
      });
      return proof;
    }
  };
}
function createVerifiedBackupDelete(repository, issuer) {
  return async (snapshot) => {
    const result2 = await repository.deleteAfterVerifiedRestore(issuer.issue(snapshot));
    if (result2.reservationState === "reconcile_required") {
      const reconciliation = await repository.reconcileVerifiedRestoreDeletion(result2.reservation);
      if (reconciliation.kind !== "finalized") {
        throw new Error("Verified backup deletion was preserved and requires retry");
      }
    }
  };
}

// src/persist/runtime.ts
var PersistRuntimeError = class extends Error {
  constructor(code, message, migration) {
    super(message);
    this.code = code;
    this.migration = migration;
    this.name = "PersistRuntimeError";
  }
  code;
  migration;
};
function createAuthorityLegacyClassifier(authorities2) {
  return {
    classify: async () => {
      const actual = Object.fromEntries(await Promise.all(
        [...STANDARD_STEP_IDS, ...DEEP_ONLY_STEP_IDS].map(async (id) => [id, await authorities2[id].read()])
      ));
      const candidates = [];
      for (const region of REGION_CODES) {
        const target = desiredValues({ mode: "deep", region });
        const standardAligned = STANDARD_STEP_IDS.every((id) => storedValueEquals(actual[id], target[id]));
        if (!standardAligned) continue;
        const deepAligned = DEEP_ONLY_STEP_IDS.every((id) => storedValueEquals(actual[id], target[id]));
        candidates.push({ mode: deepAligned ? "deep" : "standard", region });
      }
      return { candidates };
    }
  };
}
async function resolveNativeHelperPath(explicit) {
  const candidates = [];
  if (typeof explicit === "string" && explicit.length > 0) candidates.push(resolve5(explicit));
  candidates.push(join4(fileURLToPath(new URL(".", import.meta.url)), "..", "native", "envalign-native-helper.exe"));
  const fromEnv = process.env.CC_FIX_NATIVE_HELPER;
  if (typeof fromEnv === "string" && fromEnv.length > 0 && isAbsolute4(fromEnv)) candidates.push(fromEnv);
  for (const candidate of candidates) {
    try {
      await access(candidate);
    } catch {
      continue;
    }
    await assertHelperMatchesSidecar(candidate);
    return candidate;
  }
  return void 0;
}
async function assertHelperMatchesSidecar(candidate) {
  let expected;
  try {
    expected = (await readFile4(`${candidate}.sha256`, "utf8")).trim().toLowerCase();
  } catch {
    return;
  }
  const actual = createHash6("sha256").update(await readFile4(candidate)).digest("hex");
  if (!/^[0-9a-f]{64}$/.test(expected) || actual !== expected) {
    throw new PersistRuntimeError(
      "INITIALIZATION_FAILED",
      `Native helper digest mismatch for ${candidate}: sidecar says ${expected || "(malformed)"}, binary is ${actual}`
    );
  }
}
var KEPT_BACKUPS = 3;
var KEPT_BACKUP_NAME = /^restored-\d{8}T\d{6}Z-[0-9a-f]{8}\.json$/u;
/** 删除备份前先另存一份，只留最近 3 份。存不成就抛错，原备份不会被删。 */
async function keepRestoredBackup(root, snapshot, now = /* @__PURE__ */ new Date()) {
  const directory = join4(root, "old-backups");
  await mkdir3(directory, { recursive: true });
  const suffix = `-${snapshot.snapshotId.slice(0, 8).toLowerCase()}.json`;
  const list = async () => (await readdirBackups(directory)).filter((name) => KEPT_BACKUP_NAME.test(name)).sort();
  if (!(await list()).some((name) => name.endsWith(suffix))) {
    const content = serializeCheckedEnvelope(createCheckedEnvelope(BACKUP_SCHEMA, snapshot));
    const file = join4(directory, `restored-${now.toISOString().replace(/[-:]|\.\d+/gu, "")}${suffix}`);
    const temporary = `${file}.${randomUUID7()}.tmp`;
    await writeFile(temporary, content, "utf8");
    if (await readFile4(temporary, "utf8") !== content) throw new Error("旧备份另存后核对不一致");
    await rename3(temporary, file);
  }
  for (const name of (await list()).slice(0, -KEPT_BACKUPS)) await unlinkBackup(join4(directory, name)).catch(() => void 0);
}
async function detectCcFixState(root) {
  const directory = join4(root, "..", "cc-fix");
  const readText = async (name) => {
    try {
      return await readFile4(join4(directory, name), "utf8");
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      return "";
    }
  };
  const state = await readText("state.json");
  if (state === null) return await readText("persist-backup.json") === null ? "none" : "active";
  try {
    const payload = JSON.parse(state).payload;
    if (typeof payload !== "object" || payload === null || !("committedTarget" in payload)) return "unknown";
    return payload.committedTarget !== null || (payload.activeTransactionId ?? null) !== null ? "active" : "none";
  } catch {
    return "unknown";
  }
}
async function createPersistRuntime(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32" && options.authorities === void 0) {
    throw new PersistRuntimeError("UNSUPPORTED_PLATFORM", "Persistent protection is supported on Windows only");
  }
  const root = options.root ?? defaultPersistRoot();
  if (!isAbsolute4(root)) throw new PersistRuntimeError("INITIALIZATION_FAILED", "Persist root must be absolute");
  await mkdir3(root, { recursive: true });
  const coordinator = options.coordinator ?? createFileMutationCoordinator();
  const authorities2 = options.authorities ?? createNativePersistAuthoritySet();
  const helperPath = await resolveNativeHelperPath(options.nativeHelperPath);
  const filesystem = helperPath === void 0 ? void 0 : createNativeHelperFileSystem({ root, helperPath });
  const deleteAuthority = helperPath === void 0 ? void 0 : createVerifiedBackupDeleteAuthority();
  const stateRepository = new StateRepository({ root, mutationCoordinator: coordinator });
  const backupRepository = new BackupRepository({
    root,
    mutationCoordinator: coordinator,
    ...filesystem === void 0 ? {} : { filesystem },
    ...deleteAuthority === void 0 ? {} : { verifiedRestoreAuthority: deleteAuthority.capability }
  });
  let migration;
  if (await readMigrationSentinel(root)) {
    migration = Object.freeze({ kind: "noop", reason: "already_initialized", committedTarget: null, stateWritten: false });
  } else {
    migration = await migrateLegacyProtection({
      root,
      coordinator,
      stateStore: new RepositoryMigrationStateStore(stateRepository),
      backupStore: new NodeLegacyBackupConversionStore({ root, ...filesystem === void 0 ? {} : { filesystem } }),
      evidenceStore: new NodeLegacyEvidenceStore(),
      classifier: createAuthorityLegacyClassifier(authorities2)
    });
    if (migration.kind === "migrated" || migration.kind === "noop") {
      await writeMigrationSentinel(root);
    }
  }
  if (migration.kind === "recovery_required") {
    throw new PersistRuntimeError(
      "MIGRATION_RECOVERY_REQUIRED",
      `Legacy persist state needs explicit recovery: ${migration.reason}`,
      migration
    );
  }
  if (migration.kind === "failed") {
    throw new PersistRuntimeError("INITIALIZATION_FAILED", `Persist state initialization failed: ${migration.reason}`, migration);
  }
  return new PersistApplicationService({
    root,
    coordinator,
    stateRepository,
    backupRepository,
    journalRepository: new TransactionJournalRepository(root, statePaths(root).journal),
    authorities: authorities2,
    detectCcFix: () => detectCcFixState(root),
    readAppliedCulture: async (snapshotId) => {
      try {
        const saved = JSON.parse(await readFile4(join4(root, "applied-culture.json"), "utf8"));
        if (saved.snapshotId !== snapshotId || !validateCultureProfile(saved.culture)) return null;
        const carried = (Array.isArray(saved.carried) ? saved.carried : []).filter((item) => typeof item?.name === "string" && typeof item.current === "string" && typeof item.line === "string" && /^"[^"\\\r\n]+"="[^\r\n]*"$/u.test(item.line));
        const userAdded = (Array.isArray(saved.userAdded) ? saved.userAdded : []).filter((item) => typeof item === "string");
        return { culture: saved.culture, carried, userAdded };
      } catch {
        return null;
      }
    },
    writeAppliedCulture: async (snapshotId, culture, carried = [], extra = {}) => {
      const file = join4(root, "applied-culture.json");
      const temporary = `${file}.${randomUUID7()}.tmp`;
      await writeFile(temporary, JSON.stringify({ snapshotId, culture, carried, userAdded: extra.userAdded ?? [] }), "utf8");
      await rename3(temporary, file);
    },
    ...deleteAuthority === void 0 ? {} : {
      deleteDailySnapshot: async (snapshot) => {
        await keepRestoredBackup(root, snapshot);
        await createVerifiedBackupDelete(backupRepository, deleteAuthority)(snapshot);
      }
    }
  });
}
var MIGRATION_SENTINEL_VERSION = 1;
function migrationSentinelPath(root) {
  return join4(root, "legacy-migration.json");
}
async function readMigrationSentinel(root) {
  try {
    const parsed = JSON.parse(await readFile4(migrationSentinelPath(root), "utf8"));
    return parsed.schemaVersion === MIGRATION_SENTINEL_VERSION;
  } catch {
    return false;
  }
}
async function writeMigrationSentinel(root) {
  try {
    const sentinel = migrationSentinelPath(root);
    const tmp = `${sentinel}.${randomUUID7()}.tmp`;
    await writeFile(tmp, JSON.stringify({ schemaVersion: MIGRATION_SENTINEL_VERSION, migratedAt: (/* @__PURE__ */ new Date()).toISOString() }), "utf8");
    await rename3(tmp, sentinel);
  } catch {
  }
}

export {
  CUSTOM_ITEMS,
  ProtectionRequestError,
  resolveProtectionRequest,
  RegionResolutionError,
  parseRegionCode,
  resolveRegion,
  BROWSER_POLICY_VALUE_NAMES,
  BROWSER_POLICY_SLOTS,
  desiredBrowserPolicies,
  TARGET_REGIONS,
  DEFAULT_REGION,
  getTargetRegion,
  autoRegionFromIp,
  statePaths,
  defaultPersistRoot,
  TransactionJournalRepository,
  setProgressListener,
  RepositoryError,
  MutationRecoveryRequiredError,
  MutationBusyError,
  PersistApplicationError,
  PersistRuntimeError,
  createAuthorityLegacyClassifier,
  resolveNativeHelperPath,
  createPersistRuntime,
  createFileMutationCoordinator,
  withPersistTransactionLock,
  createBrowserPolicyProfileAuthority,
  chromiumPolicyScope,
  projectBrowserPolicy,
  scopeChromiumAuthorities
};
//# sourceMappingURL=chunk-FWUSOEWI.js.map
