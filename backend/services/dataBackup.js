const { spawn, execFile } = require("child_process");
const { createReadStream } = require("fs");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { pipeline } = require("stream/promises");
const { Transform, Writable } = require("stream");
const zlib = require("zlib");
const { DATA_DIR } = require("../config");
const { atomicWriteFile, withFileLock } = require("../lib/fileUtils");
const { clearJsonCache } = require("../lib/jsonCache");

const BACKUPS_DIR = path.join(__dirname, "..", "backups");
const EXCLUDED_BACKUP_DIR = "whatsapp-connections";
const SAFE_NAME = /^data-backup-\d{8}-\d{6}(?:-\d+)?\.zip$/;
const ZIP32_MAX = 0xffffffff;

let zipCliPromise = null;
let activeJob = null;
let restoreInProgress = false;

const MAX_RESTORE_JSON_FILE_BYTES = 256 * 1024 * 1024;
const MAX_RESTORE_JSON_TOTAL_BYTES = 1024 * 1024 * 1024;
const MAX_RESTORE_JSON_FILES = 5000;

const EXTRACT_JSON_SCRIPT = `
import os, stat, sys, zipfile

MAX_FILE = int(sys.argv[3])
MAX_TOTAL = int(sys.argv[4])
MAX_COUNT = int(sys.argv[5])
EXCLUDED = "whatsapp-connections"

zip_path, dest = sys.argv[1], sys.argv[2]
dest_root = os.path.realpath(dest)
total = 0
count = 0

def fail(message):
    sys.stderr.write(message)
    raise SystemExit(1)

try:
    zf = zipfile.ZipFile(zip_path)
except zipfile.BadZipFile:
    fail("The uploaded file is not a valid zip archive.")

with zf:
    for info in zf.infolist():
        if info.flag_bits & 0x1:
            fail("Encrypted zip files cannot be restored.")
        raw_name = info.filename.replace("\\\\", "/")
        if not raw_name or raw_name.endswith("/"):
            continue
        mode = (info.external_attr >> 16) & 0xFFFF
        if mode and stat.S_ISLNK(mode):
            continue
        parts = []
        unsafe = False
        for part in raw_name.split("/"):
            if part in ("", "."):
                continue
            if part == "..":
                unsafe = True
                break
            parts.append(part)
        if unsafe:
            fail("The backup contains an unsafe path.")
        if not parts or not parts[-1].lower().endswith(".json"):
            continue
        if parts[0] == EXCLUDED or "__MACOSX" in parts:
            continue
        size = int(info.file_size or 0)
        if size > MAX_FILE:
            fail("A JSON file in the backup is too large: " + "/".join(parts))
        total += max(size, 0)
        if total > MAX_TOTAL:
            fail("The JSON files in this backup are too large to restore.")
        count += 1
        if count > MAX_COUNT:
            fail("The backup contains too many JSON files.")
        target = os.path.realpath(os.path.join(dest_root, *parts))
        if target != dest_root and not target.startswith(dest_root + os.sep):
            fail("The backup contains an unsafe path.")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        remaining = MAX_FILE
        with zf.open(info, "r") as src, open(target, "wb") as out:
            while True:
                chunk = src.read(1024 * 1024)
                if not chunk:
                    break
                remaining -= len(chunk)
                if remaining < 0:
                    fail("A JSON file in the backup is too large: " + "/".join(parts))
                out.write(chunk)
        print("file:" + "/".join(parts), flush=True)

print("count:" + str(count), flush=True)
`;

function backupError(message, status = 500) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function timestampForName(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function isExcludedBackupRel(rel) {
  const clean = String(rel || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  return clean === EXCLUDED_BACKUP_DIR || clean.startsWith(`${EXCLUDED_BACKUP_DIR}/`);
}

function isSafeBackupName(name) {
  return SAFE_NAME.test(String(name || ""));
}

function resolveBackupPath(name) {
  if (!isSafeBackupName(name)) {
    throw backupError("Invalid backup file.", 400);
  }
  const root = path.resolve(BACKUPS_DIR);
  const full = path.resolve(root, name);
  if (full !== path.join(root, name)) {
    throw backupError("Invalid backup file.", 400);
  }
  return full;
}

async function ensureBackupsDir() {
  await fs.mkdir(BACKUPS_DIR, { recursive: true });
}

function zipCliAvailable() {
  if (!zipCliPromise) {
    zipCliPromise = new Promise((resolve) => {
      execFile("zip", ["-v"], (error) => resolve(!error));
    });
  }
  return zipCliPromise;
}

function runZipCli(sourceDir, zipPath) {
  return new Promise((resolve, reject) => {
    const child = spawn("zip", ["-r", "-y", "-q", zipPath, ".", "-x", EXCLUDED_BACKUP_DIR, `${EXCLUDED_BACKUP_DIR}/*`], {
      cwd: sourceDir,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    child.on("error", (error) => {
      if (error && error.code === "ENOENT") {
        zipCliPromise = Promise.resolve(false);
      }
      reject(error);
    });
    child.on("close", (code) => {
      // Exit 1 and 18 still leave a usable archive when files disappear or
      // cannot be read while the data folder is being written (WhatsApp sessions).
      const warningExit = code === 0 || code === 1 || code === 2 || code === 18;
      fs.stat(zipPath)
        .then(async (stat) => {
          if (!warningExit || !stat.isFile() || stat.size < 22) {
            reject(backupError(stderr.trim() || `Could not create the backup archive (zip exit ${code}).`));
            return;
          }
          const handle = await fs.open(zipPath, "r");
          try {
            const header = Buffer.alloc(2);
            await handle.read(header, 0, 2, 0);
            if (header[0] !== 0x50 || header[1] !== 0x4b) {
              reject(backupError("Backup archive was not created."));
              return;
            }
          } finally {
            await handle.close();
          }
          resolve();
        })
        .catch((error) => {
          if (error && error.status) {
            reject(error);
            return;
          }
          reject(backupError(stderr.trim() || `Could not create the backup archive (zip exit ${code}).`));
        });
    });
  });
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function createCrc32() {
  if (typeof zlib.crc32 === "function") {
    let crc = 0;
    return {
      update(buffer) {
        crc = zlib.crc32(buffer, crc);
      },
      digest() {
        return crc >>> 0;
      },
    };
  }
  let crc = 0xffffffff;
  return {
    update(buffer) {
      for (let i = 0; i < buffer.length; i += 1) {
        crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
      }
    },
    digest() {
      return (crc ^ 0xffffffff) >>> 0;
    },
  };
}

function dosDateTime(date) {
  const value = date instanceof Date ? date : new Date();
  const safe = Number.isNaN(value.getTime()) ? new Date() : value;
  const time = (safe.getHours() << 11) | (safe.getMinutes() << 5) | Math.floor(safe.getSeconds() / 2);
  const day = ((safe.getFullYear() - 1980) << 9) | ((safe.getMonth() + 1) << 5) | safe.getDate();
  return { time, date: day };
}

function writeToStream(stream, chunk) {
  if (stream.write(chunk)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onDrain = () => {
      stream.off("error", onError);
      resolve();
    };
    const onError = (error) => {
      stream.off("drain", onDrain);
      reject(error);
    };
    stream.once("drain", onDrain);
    stream.once("error", onError);
  });
}

async function collectEntries(dir, prefix, entries) {
  const names = await fs.readdir(dir);
  names.sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (isExcludedBackupRel(rel)) continue;
    let stat;
    try {
      stat = await fs.lstat(full);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) {
      entries.push({ type: "symlink", full, rel, stat });
      continue;
    }
    if (stat.isDirectory()) {
      entries.push({ type: "dir", full, rel, stat });
      await collectEntries(full, rel, entries);
      continue;
    }
    if (stat.isFile()) {
      entries.push({ type: "file", full, rel, stat });
    }
  }
}

async function writeAt(handle, chunk, position) {
  let offset = 0;
  while (offset < chunk.length) {
    const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset, position + offset);
    if (!bytesWritten) throw backupError("Could not write the backup archive.");
    offset += bytesWritten;
  }
}

function zip64Extra(values) {
  const extra = Buffer.alloc(4 + values.length * 8);
  extra.writeUInt16LE(0x0001, 0);
  extra.writeUInt16LE(values.length * 8, 2);
  values.forEach((value, index) => {
    extra.writeBigUInt64LE(BigInt(value), 4 + index * 8);
  });
  return extra;
}

async function compressFile(handle, state, filePath, level) {
  let uncompressedSize = 0;
  let compressedSize = 0;
  const crc = createCrc32();
  const countInput = new Transform({
    transform(chunk, _encoding, callback) {
      uncompressedSize += chunk.length;
      crc.update(chunk);
      callback(null, chunk);
    },
  });
  const countOutput = new Transform({
    transform(chunk, _encoding, callback) {
      compressedSize += chunk.length;
      callback(null, chunk);
    },
  });
  const writer = new Writable({
    write(chunk, _encoding, callback) {
      const position = state.offset;
      state.offset += chunk.length;
      writeAt(handle, chunk, position).then(() => callback()).catch(callback);
    },
  });
  await pipeline(createReadStream(filePath), countInput, zlib.createDeflateRaw({ level }), countOutput, writer);
  return { crc: crc.digest(), uncompressedSize, compressedSize, method: 8 };
}

function localHeader({ nameBuf, dos, method, flags, crc, compressedSize, uncompressedSize, version, extraLen }) {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(version, 4);
  header.writeUInt16LE(flags, 6);
  header.writeUInt16LE(method, 8);
  header.writeUInt16LE(dos.time, 10);
  header.writeUInt16LE(dos.date, 12);
  header.writeUInt32LE(crc >>> 0, 14);
  header.writeUInt32LE(compressedSize >>> 0, 18);
  header.writeUInt32LE(uncompressedSize >>> 0, 22);
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(extraLen, 28);
  return header;
}

function centralHeader(record, extraLen) {
  const zip64Sizes = Boolean(record.zip64Sizes);
  const zip64Offset = record.localOffset > ZIP32_MAX;
  const zip64 = zip64Sizes || zip64Offset;
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE((3 << 8) | (zip64 ? 45 : 20), 4);
  header.writeUInt16LE(zip64 ? 45 : 20, 6);
  header.writeUInt16LE(record.flags, 8);
  header.writeUInt16LE(record.method, 10);
  header.writeUInt16LE(record.dos.time, 12);
  header.writeUInt16LE(record.dos.date, 14);
  header.writeUInt32LE(record.crc >>> 0, 16);
  header.writeUInt32LE(zip64Sizes ? ZIP32_MAX : record.compressedSize >>> 0, 20);
  header.writeUInt32LE(zip64Sizes ? ZIP32_MAX : record.uncompressedSize >>> 0, 24);
  header.writeUInt16LE(record.nameBuf.length, 28);
  header.writeUInt16LE(extraLen, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(record.externalAttr >>> 0, 38);
  header.writeUInt32LE(zip64Offset ? ZIP32_MAX : record.localOffset >>> 0, 42);
  return header;
}

function centralExtra(record) {
  const values = [];
  if (record.zip64Sizes) values.push(record.uncompressedSize, record.compressedSize);
  if (record.localOffset > ZIP32_MAX) values.push(record.localOffset);
  return values.length ? zip64Extra(values) : Buffer.alloc(0);
}

async function appendKnownEntry(handle, state, entry, fields) {
  const { nameBuf, dos, method, crc, compressedSize, uncompressedSize, payload, mode, zip64Sizes } = fields;
  const extra = zip64Sizes ? zip64Extra([uncompressedSize, compressedSize]) : Buffer.alloc(0);
  const header = localHeader({
    nameBuf,
    dos,
    method,
    flags: 0,
    crc,
    compressedSize: zip64Sizes ? ZIP32_MAX : compressedSize,
    uncompressedSize: zip64Sizes ? ZIP32_MAX : uncompressedSize,
    version: zip64Sizes ? 45 : 20,
    extraLen: extra.length,
  });
  const localOffset = state.offset;
  await writeAt(handle, header, state.offset);
  state.offset += header.length;
  await writeAt(handle, nameBuf, state.offset);
  state.offset += nameBuf.length;
  if (extra.length) {
    await writeAt(handle, extra, state.offset);
    state.offset += extra.length;
  }
  if (payload && payload.length) {
    await writeAt(handle, payload, state.offset);
    state.offset += payload.length;
  }
  state.records.push({
    nameBuf,
    dos,
    method,
    flags: 0,
    crc,
    compressedSize,
    uncompressedSize,
    localOffset,
    externalAttr: mode << 16,
    zip64Sizes,
  });
}

async function appendZipEntry(handle, state, entry, level) {
  const zipName = entry.type === "dir" ? `${entry.rel}/` : entry.rel;
  const nameBuf = Buffer.from(zipName, "utf8");
  if (nameBuf.length > 0xffff) {
    throw backupError(`Path is too long to store in a zip: ${zipName}`);
  }
  const dos = dosDateTime(entry.stat.mtime);
  const fileSize = entry.type === "file" ? entry.stat.size : 0;
  const zip64File = Boolean(state.forceZip64) || fileSize >= ZIP32_MAX - 8 * 1024 * 1024;

  if (entry.type === "symlink") {
    const target = await fs.readlink(entry.full);
    const payload = Buffer.from(target, "utf8");
    const crc32 = createCrc32();
    crc32.update(payload);
    await appendKnownEntry(handle, state, entry, {
      nameBuf,
      dos,
      method: 0,
      crc: crc32.digest(),
      compressedSize: payload.length,
      uncompressedSize: payload.length,
      payload,
      mode: 0o120777,
      zip64Sizes: zip64File,
    });
  } else if (entry.type !== "file" || fileSize === 0) {
    await appendKnownEntry(handle, state, entry, {
      nameBuf,
      dos,
      method: 0,
      crc: 0,
      compressedSize: 0,
      uncompressedSize: 0,
      payload: null,
      mode: entry.type === "dir" ? 0o040755 : 0o100644,
      zip64Sizes: entry.type === "file" && zip64File,
    });
  } else {
    const localOffset = state.offset;
    const extra = zip64File ? zip64Extra([0, 0]) : Buffer.alloc(0);
    const header = localHeader({
      nameBuf,
      dos,
      method: 8,
      flags: 0x0008,
      crc: 0,
      compressedSize: zip64File ? ZIP32_MAX : 0,
      uncompressedSize: zip64File ? ZIP32_MAX : 0,
      version: zip64File ? 45 : 20,
      extraLen: extra.length,
    });
    await writeAt(handle, header, state.offset);
    state.offset += header.length;
    await writeAt(handle, nameBuf, state.offset);
    state.offset += nameBuf.length;
    const extraSizesPos = extra.length ? state.offset + 4 : 0;
    if (extra.length) {
      await writeAt(handle, extra, state.offset);
      state.offset += extra.length;
    }
    const compressed = await compressFile(handle, state, entry.full, level);
    if (!zip64File && (compressed.compressedSize > ZIP32_MAX || compressed.uncompressedSize > ZIP32_MAX)) {
      throw backupError(`File is too large to store in a standard zip: ${entry.rel}`);
    }
    if (zip64File) {
      const sizes = Buffer.alloc(16);
      sizes.writeBigUInt64LE(BigInt(compressed.uncompressedSize), 0);
      sizes.writeBigUInt64LE(BigInt(compressed.compressedSize), 8);
      await writeAt(handle, sizes, extraSizesPos);
      const descriptor = Buffer.alloc(24);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(compressed.crc, 4);
      descriptor.writeBigUInt64LE(BigInt(compressed.compressedSize), 8);
      descriptor.writeBigUInt64LE(BigInt(compressed.uncompressedSize), 16);
      await writeAt(handle, descriptor, state.offset);
      state.offset += descriptor.length;
    } else {
      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(compressed.crc, 4);
      descriptor.writeUInt32LE(compressed.compressedSize, 8);
      descriptor.writeUInt32LE(compressed.uncompressedSize, 12);
      await writeAt(handle, descriptor, state.offset);
      state.offset += descriptor.length;
    }
    state.records.push({
      nameBuf,
      dos,
      method: 8,
      flags: 0x0008,
      crc: compressed.crc,
      compressedSize: compressed.compressedSize,
      uncompressedSize: compressed.uncompressedSize,
      localOffset,
      externalAttr: 0o100644 << 16,
      zip64Sizes: zip64File,
    });
  }

  if (typeof state.onEntry === "function") {
    state.onEntry(entry.type === "file" ? fileSize : 0);
  }
}

async function writeCentralDirectory(handle, state) {
  const centralOffset = state.offset;
  for (const record of state.records) {
    const extra = centralExtra(record);
    const header = centralHeader(record, extra.length);
    await writeAt(handle, header, state.offset);
    state.offset += header.length;
    await writeAt(handle, record.nameBuf, state.offset);
    state.offset += record.nameBuf.length;
    if (extra.length) {
      await writeAt(handle, extra, state.offset);
      state.offset += extra.length;
    }
  }
  const centralSize = state.offset - centralOffset;
  const count = state.records.length;
  const zip64Archive = Boolean(state.forceZip64) || centralOffset > ZIP32_MAX || centralSize > ZIP32_MAX || count > 0xffff;
  if (zip64Archive) {
    const eocd64Offset = state.offset;
    const eocd64 = Buffer.alloc(56);
    eocd64.writeUInt32LE(0x06064b50, 0);
    eocd64.writeBigUInt64LE(44n, 4);
    eocd64.writeUInt16LE((3 << 8) | 45, 12);
    eocd64.writeUInt16LE(45, 14);
    eocd64.writeUInt32LE(0, 16);
    eocd64.writeUInt32LE(0, 20);
    eocd64.writeBigUInt64LE(BigInt(count), 24);
    eocd64.writeBigUInt64LE(BigInt(count), 32);
    eocd64.writeBigUInt64LE(BigInt(centralSize), 40);
    eocd64.writeBigUInt64LE(BigInt(centralOffset), 48);
    await writeAt(handle, eocd64, state.offset);
    state.offset += eocd64.length;
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    locator.writeUInt32LE(0, 4);
    locator.writeBigUInt64LE(BigInt(eocd64Offset), 8);
    locator.writeUInt32LE(1, 16);
    await writeAt(handle, locator, state.offset);
    state.offset += locator.length;
  }
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count > 0xffff ? 0xffff : count, 8);
  eocd.writeUInt16LE(count > 0xffff ? 0xffff : count, 10);
  eocd.writeUInt32LE(centralSize > ZIP32_MAX ? ZIP32_MAX : centralSize, 12);
  eocd.writeUInt32LE(centralOffset > ZIP32_MAX ? ZIP32_MAX : centralOffset, 16);
  eocd.writeUInt16LE(0, 20);
  await writeAt(handle, eocd, state.offset);
  state.offset += eocd.length;
}

async function zipDirectoryWithNode(sourceDir, zipPath, options = {}) {
  const entries = [];
  await collectEntries(sourceDir, "", entries);
  const totalBytes = entries.reduce((sum, entry) => sum + (entry.type === "file" ? entry.stat.size : 0), 0);
  const level = totalBytes > 512 * 1024 * 1024 ? 1 : 6;
  const handle = await fs.open(zipPath, "w");
  const state = {
    offset: 0,
    records: [],
    forceZip64: Boolean(options.forceZip64),
    onEntry: options.onEntry,
  };
  try {
    for (const entry of entries) {
      await appendZipEntry(handle, state, entry, level);
    }
    await writeCentralDirectory(handle, state);
    await handle.close();
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
}

async function zipDirectory(sourceDir, zipPath, options = {}) {
  if (!options.forceNode && (await zipCliAvailable())) {
    try {
      await runZipCli(sourceDir, zipPath);
      return;
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
  }
  await zipDirectoryWithNode(sourceDir, zipPath, options);
}

async function toBackupRecord(name) {
  const full = resolveBackupPath(name);
  const stat = await fs.stat(full);
  if (!stat.isFile()) {
    throw backupError("Backup file was not found.", 404);
  }
  return {
    name,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  };
}

async function listBackups() {
  await ensureBackupsDir();
  const names = await fs.readdir(BACKUPS_DIR);
  const records = [];
  for (const name of names) {
    if (!isSafeBackupName(name)) continue;
    try {
      records.push(await toBackupRecord(name));
    } catch {
      // Skip entries that disappear while the folder is being read.
    }
  }
  records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return records;
}

async function uniqueBackupName() {
  const base = `data-backup-${timestampForName()}`;
  let name = `${base}.zip`;
  let suffix = 2;
  for (;;) {
    try {
      await fs.access(path.join(BACKUPS_DIR, name));
      name = `${base}-${suffix}.zip`;
      suffix += 1;
    } catch {
      return name;
    }
  }
}

function describeJob(job) {
  if (!job) {
    return {
      status: "idle",
      name: null,
      startedAt: null,
      completedAt: null,
      percent: 0,
      etaSeconds: null,
      processedBytes: 0,
      totalBytes: 0,
      error: null,
    };
  }
  let processed = job.processedBytes;
  if (job.status === "running" && job.guessedProcessed > processed) {
    processed = job.guessedProcessed;
  }
  if (job.status === "running" && job.inflightBytes > 0 && job.bytesPerMs > 0) {
    const guessed = job.processedBytes + Math.min(job.inflightBytes * 0.95, job.bytesPerMs * Math.max(0, Date.now() - job.inflightStartedAt));
    if (guessed > processed) processed = guessed;
  }
  const total = job.totalBytes;
  let percent = 0;
  if (job.status === "completed") percent = 100;
  else if (total > 0) percent = Math.min(99, Math.round((processed / total) * 100));
  let etaSeconds = null;
  if (job.status === "running" && job.bytesPerMs > 0 && processed > 0 && total > processed) {
    etaSeconds = Math.max(1, Math.round((total - processed) / job.bytesPerMs / 1000));
  }
  return {
    status: job.status,
    name: job.name,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    percent,
    etaSeconds,
    processedBytes: Math.round(processed),
    totalBytes: total,
    error: job.error,
  };
}

function getBackupJob() {
  return describeJob(activeJob);
}

function runZipAdd(sourceDir, zipPath, relativePaths) {
  return new Promise((resolve, reject) => {
    const child = spawn("zip", ["-r", "-y", "-q", zipPath, ...relativePaths], {
      cwd: sourceDir,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 2000) stderr += chunk.toString();
    });
    child.on("error", (error) => {
      if (error && error.code === "ENOENT") zipCliPromise = Promise.resolve(false);
      reject(error);
    });
    child.on("close", (code) => {
      const warningExit = code === 0 || code === 1 || code === 2 || code === 12 || code === 18;
      fs.stat(zipPath)
        .then((stat) => {
          if (warningExit && stat.isFile() && stat.size >= 22) {
            resolve();
            return;
          }
          reject(backupError(stderr.trim() || `Could not add files to the backup (zip exit ${code}).`));
        })
        .catch(() => {
          reject(backupError(stderr.trim() || `Could not add files to the backup (zip exit ${code}).`));
        });
    });
  });
}

async function measureDataTree(dir) {
  const files = [];
  let totalBytes = 0;
  async function walk(current, prefix) {
    const names = await fs.readdir(current);
    names.sort((a, b) => a.localeCompare(b));
    for (const name of names) {
      const full = path.join(current, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (isExcludedBackupRel(rel)) continue;
      let stat;
      try {
        stat = await fs.lstat(full);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink() || stat.isFile()) {
        const size = stat.isFile() ? stat.size : 0;
        files.push({ rel, size });
        totalBytes += size;
        continue;
      }
      if (stat.isDirectory()) await walk(full, rel);
    }
  }
  await walk(dir, "");
  return { files, totalBytes };
}

async function readGrowingArchiveBytes(partialPath) {
  const sizes = [];
  try {
    const stat = await fs.stat(partialPath);
    if (stat.isFile()) sizes.push(stat.size);
  } catch {
    // The zip tool writes a temporary file beside the destination until the batch finishes.
  }
  let names = [];
  try {
    names = await fs.readdir(path.dirname(partialPath));
  } catch {
    return sizes.length ? Math.max(...sizes) : 0;
  }
  await Promise.all(names.map(async (name) => {
    if (isSafeBackupName(name) || name.startsWith(".")) return;
    try {
      const stat = await fs.stat(path.join(path.dirname(partialPath), name));
      if (stat.isFile()) sizes.push(stat.size);
    } catch {
      // Ignore files that disappear while zip renames its temporary archive.
    }
  }));
  return sizes.length ? Math.max(...sizes) : 0;
}

function watchArchiveGrowth(partialPath, job) {
  const timer = setInterval(() => {
    if (job.status !== "running" && job.status !== "preparing") return;
    readGrowingArchiveBytes(partialPath).then((bytes) => {
      if (!bytes) return;
      job.outputBytes = Math.max(job.outputBytes || 0, bytes);
      const ratio = job.sourcePerOutput || 1;
      const guessed = Math.min((job.totalBytes || bytes) * 0.98, job.outputBytes * ratio);
      job.guessedProcessed = Math.max(job.processedBytes || 0, guessed);
      const elapsed = Math.max(1, Date.now() - job.startedMs);
      if (job.guessedProcessed > 0 && elapsed >= 2000) {
        job.bytesPerMs = job.guessedProcessed / elapsed;
      }
    }).catch(() => {});
  }, 1000);
  if (typeof timer.unref === "function") timer.unref();
  return () => clearInterval(timer);
}

async function zipTreeWithProgress(sourceDir, zipPath, files, job) {
  if (!(await zipCliAvailable())) {
    await zipDirectory(sourceDir, zipPath, {
      onEntry(bytes) {
        job.processedBytes += bytes;
        job.inflightBytes = 0;
        const elapsed = Math.max(1, Date.now() - job.startedMs);
        if (job.processedBytes > 0) job.bytesPerMs = job.processedBytes / elapsed;
      },
    });
    job.processedBytes = job.totalBytes;
    job.inflightBytes = 0;
    return;
  }
  const batchBytesLimit = 16 * 1024 * 1024;
  const batchFileLimit = 80;
  let batch = [];
  let batchSize = 0;

  async function flushBatch() {
    if (!batch.length) return;
    const paths = batch;
    const size = batchSize;
    batch = [];
    batchSize = 0;
    job.inflightBytes = size;
    job.inflightStartedAt = Date.now();
    const outputBefore = job.outputBytes || 0;
    try {
      await runZipAdd(sourceDir, zipPath, paths);
    } catch (error) {
      if (!error || error.code === "ENOENT") throw error;
      try {
        const stat = await fs.stat(zipPath);
        if (!stat.isFile() || stat.size < 22) throw error;
      } catch (statError) {
        if (statError && statError.status) throw statError;
        throw error;
      }
    }
    job.processedBytes += size;
    job.inflightBytes = 0;
    const outputNow = await readGrowingArchiveBytes(zipPath);
    job.outputBytes = Math.max(job.outputBytes || 0, outputNow);
    const outputDelta = job.outputBytes - outputBefore;
    if (outputDelta > 0) {
      const sample = size / outputDelta;
      job.sourcePerOutput = job.sourcePerOutput ? job.sourcePerOutput * 0.7 + sample * 0.3 : sample;
    }
    const elapsed = Math.max(1, Date.now() - job.startedMs);
    job.bytesPerMs = job.processedBytes / elapsed;
  }

  for (const file of files) {
    batch.push(file.rel);
    batchSize += file.size;
    if (batch.length >= batchFileLimit || batchSize >= batchBytesLimit) {
      await flushBatch();
    }
  }
  await flushBatch();
}

async function runBackupJob(job) {
  let partialPath = "";
  try {
    await fs.access(DATA_DIR);
    await ensureBackupsDir();
    const measured = await measureDataTree(DATA_DIR);
    const name = await uniqueBackupName();
    partialPath = path.join(BACKUPS_DIR, `.partial-${name}`);
    const finalPath = path.join(BACKUPS_DIR, name);
    job.name = name;
    job.totalBytes = measured.totalBytes;
    job.status = "running";
    const stopWatch = watchArchiveGrowth(partialPath, job);
    try {
    if (!measured.files.length) {
      await zipDirectory(DATA_DIR, partialPath);
    } else {
      await zipTreeWithProgress(DATA_DIR, partialPath, measured.files, job);
    }
    const stat = await fs.stat(partialPath);
    if (!stat.isFile() || stat.size < 22) {
      throw backupError("Backup archive was not created.");
    }
    await fs.rename(partialPath, finalPath);
    partialPath = "";
    const record = await toBackupRecord(name);
    job.processedBytes = job.totalBytes;
    job.inflightBytes = 0;
    job.guessedProcessed = job.totalBytes;
    job.status = "completed";
    job.completedAt = record.createdAt;
    job.name = record.name;
    } finally {
      stopWatch();
    }
  } catch (error) {
    job.status = "failed";
    job.inflightBytes = 0;
    job.completedAt = new Date().toISOString();
    if (error && error.code === "ENOENT" && !partialPath) {
      job.error = "Data folder was not found.";
    } else if (error && error.code === "ENOSPC") {
      job.error = "The server does not have enough free disk space for this backup.";
    } else {
      job.error = error?.message || "Failed to create backup.";
    }
    if (partialPath) await fs.unlink(partialPath).catch(() => {});
  }
}

function assertNotRestoring() {
  if (restoreInProgress) {
    throw backupError("A restore is in progress. Wait for it to finish before creating a backup.", 409);
  }
}

function startBackup() {
  assertNotRestoring();
  if (activeJob && (activeJob.status === "preparing" || activeJob.status === "running")) {
    const error = backupError("A backup is already in progress.", 409);
    error.job = describeJob(activeJob);
    throw error;
  }
  const job = {
    status: "preparing",
    name: null,
    startedAt: new Date().toISOString(),
    startedMs: Date.now(),
    completedAt: null,
    processedBytes: 0,
    inflightBytes: 0,
    inflightStartedAt: 0,
    totalBytes: 0,
    bytesPerMs: 0,
    error: null,
  };
  activeJob = job;
  runBackupJob(job).catch((error) => {
    if (job.status === "preparing" || job.status === "running") {
      job.status = "failed";
      job.error = error?.message || "Failed to create backup.";
      job.completedAt = new Date().toISOString();
    }
  });
  return describeJob(job);
}

function spawnExtract(command, args, onFile) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let announced = 0;
    let count = 0;
    const takeLines = () => {
      let index = stdout.indexOf("\n");
      while (index !== -1) {
        const line = stdout.slice(0, index).trim();
        stdout = stdout.slice(index + 1);
        if (line.startsWith("file:")) {
          announced += 1;
          const file = line.slice(5);
          if (file && typeof onFile === "function") onFile(file, announced);
        } else if (line.startsWith("count:")) {
          count = Number(line.slice(6)) || count;
        }
        index = stdout.indexOf("\n");
      }
    };
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      takeLines();
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    child.on("error", (error) => reject(error));
    child.on("close", (code) => {
      takeLines();
      if (code === 0) {
        resolve(count || announced);
        return;
      }
      const error = new Error(stderr.trim() || `Could not read the backup archive (exit ${code}).`);
      error.stderr = stderr.trim();
      reject(error);
    });
  });
}

async function extractJsonWithPython(zipPath, destDir, onFile) {
  const scriptPath = path.join(destDir, ".extract-json.py");
  await fs.writeFile(scriptPath, EXTRACT_JSON_SCRIPT, "utf8");
  const args = [
    scriptPath,
    zipPath,
    destDir,
    String(MAX_RESTORE_JSON_FILE_BYTES),
    String(MAX_RESTORE_JSON_TOTAL_BYTES),
    String(MAX_RESTORE_JSON_FILES),
  ];
  let lastError = null;
  for (const command of ["python3", "python"]) {
    try {
      return await spawnExtract(command, args, onFile);
    } catch (error) {
      if (error && error.code === "ENOENT") {
        lastError = error;
        continue;
      }
      const message = error?.stderr || error?.message || "Could not read the backup archive.";
      throw backupError(message, /not a valid zip|unsafe path|too large|too many|Encrypted/i.test(message) ? 400 : 500);
    }
  }
  throw lastError || backupError("Python is required to restore a backup.");
}

function isSafeJsonRel(rel) {
  const parts = String(rel || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => part === "." || part === "..")) return false;
  if (parts[0] === EXCLUDED_BACKUP_DIR || parts.includes("__MACOSX")) return false;
  return parts[parts.length - 1].toLowerCase().endsWith(".json");
}

function resolveInsideDir(rootDir, rel) {
  if (!isSafeJsonRel(rel)) {
    throw backupError("The backup contains an unsafe path.", 400);
  }
  const root = path.resolve(rootDir);
  const full = path.resolve(root, ...rel.split("/"));
  const relative = path.relative(root, full);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw backupError("The backup contains an unsafe path.", 400);
  }
  return full;
}

async function collectExtractedJson(dir, prefix, out) {
  const names = await fs.readdir(dir);
  for (const name of names) {
    if (name === ".extract-json.py") continue;
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      await collectExtractedJson(full, rel, out);
      continue;
    }
    if (stat.isFile() && isSafeJsonRel(rel)) out.push({ full, rel });
  }
}

async function restoreJsonFromZip(zipPath, targetDir = DATA_DIR, onProgress) {
  if (restoreInProgress) {
    throw backupError("A restore is already in progress.", 409);
  }
  if (activeJob && (activeJob.status === "preparing" || activeJob.status === "running")) {
    throw backupError("A backup is still running. Wait for it to finish before restoring.", 409);
  }
  restoreInProgress = true;
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "data-restore-"));
  let step = "check";
  const report = (event) => {
    if (event?.step) step = event.step;
    if (typeof onProgress === "function") onProgress(event);
  };
  try {
    report({ step: "check", status: "active" });
    let header;
    const handle = await fs.open(zipPath, "r");
    try {
      header = Buffer.alloc(2);
      await handle.read(header, 0, 2, 0);
    } finally {
      await handle.close();
    }
    if (header[0] !== 0x50 || header[1] !== 0x4b) {
      throw backupError("The uploaded file is not a valid zip archive.", 400);
    }

    report({ step: "extract", status: "active", current: 0 });
    await extractJsonWithPython(zipPath, scratch, (file, current) => {
      report({ step: "extract", status: "active", current, file });
    });
    const extracted = [];
    await collectExtractedJson(scratch, "", extracted);
    if (!extracted.length) {
      throw backupError("This backup does not contain any JSON files.", 400);
    }

    const pending = [];
    report({ step: "validate", status: "active", current: 0, total: extracted.length });
    for (let index = 0; index < extracted.length; index += 1) {
      const file = extracted[index];
      report({ step: "validate", status: "active", current: index + 1, total: extracted.length, file: file.rel });
      const target = resolveInsideDir(targetDir, file.rel);
      const raw = await fs.readFile(file.full);
      if (raw.length > MAX_RESTORE_JSON_FILE_BYTES) {
        throw backupError(`A JSON file in the backup is too large: ${file.rel}`, 400);
      }
      const text = raw.toString("utf8").replace(/^\uFEFF/, "");
      try {
        JSON.parse(text);
      } catch {
        throw backupError(`Invalid JSON in ${file.rel}. Nothing was changed.`, 400);
      }
      pending.push({ target, text, file: file.rel });
    }

    const restored = [];
    report({ step: "write", status: "active", current: 0, total: pending.length });
    for (let index = 0; index < pending.length; index += 1) {
      const file = pending[index];
      report({ step: "write", status: "active", current: index + 1, total: pending.length, file: file.file });
      await withFileLock(file.target, () => atomicWriteFile(file.target, file.text));
      restored.push(path.relative(path.resolve(targetDir), file.target).split(path.sep).join("/"));
    }
    clearJsonCache();
    restored.sort((a, b) => a.localeCompare(b));
    return { count: restored.length, files: restored };
  } catch (error) {
    if (error && !error.failedStep) error.failedStep = step;
    throw error;
  } finally {
    restoreInProgress = false;
    await fs.rm(scratch, { recursive: true, force: true }).catch(() => {});
  }
}

async function deleteBackup(name) {
  const full = resolveBackupPath(name);
  try {
    const stat = await fs.stat(full);
    if (!stat.isFile()) throw backupError("Backup file was not found.", 404);
  } catch (error) {
    if (error && error.status) throw error;
    throw backupError("Backup file was not found.", 404);
  }
  await fs.unlink(full);
  return listBackups();
}

module.exports = {
  BACKUPS_DIR,
  isSafeBackupName,
  resolveBackupPath,
  listBackups,
  startBackup,
  getBackupJob,
  deleteBackup,
  restoreJsonFromZip,
  zipDirectory,
};
