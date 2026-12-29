import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const SOURCES = [
  {
    tool: 'claude',
    dirs: [join(homedir(), '.claude', 'projects')],
    marker: '"usage"',
    parse: parseClaude,
  },
  {
    tool: 'codex',
    dirs: [join(homedir(), '.codex', 'sessions'), join(homedir(), '.codex', 'archived_sessions')],
    marker: '"token_usage_record"',
    parse: parseCodex,
  },
];

// 대화 내용은 보관하지 않는다. 시각과 토큰 수만 남긴다.
function parseClaude(entry) {
  const { message, requestId, timestamp, type } = entry;
  const usage = message?.usage;
  if (type !== 'assistant' || !usage || message.model === '<synthetic>') return null;
  return {
    key: `${message.id}:${requestId}`,
    time: timestamp,
    input: usage.input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
  };
}

// Codex 의 input_tokens 는 캐시분을 포함하므로 Claude 기준에 맞춰 뺀다.
function parseCodex(entry) {
  const { payload, timestamp, type } = entry;
  const usage = payload?.usage;
  if (type !== 'token_usage_record' || !usage) return null;
  const cacheRead = usage.cached_input_tokens ?? 0;
  const cacheWrite = usage.cache_write_input_tokens ?? 0;
  return {
    key: payload.response_id,
    time: timestamp,
    input: Math.max(0, (usage.input_tokens ?? 0) - cacheRead - cacheWrite),
    output: usage.output_tokens ?? 0,
    cacheRead,
    cacheWrite,
  };
}

async function listLogs(dir) {
  try {
    const entries = await readdir(dir, { withFileTypes: true, recursive: true });
    return entries
      .filter((e) => e.isFile() && e.name.endsWith('.jsonl'))
      .map((e) => join(e.parentPath, e.name));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function readRecords(path, { marker, parse }) {
  const records = [];
  const lines = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes(marker)) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // 기록 중인 마지막 줄은 잘려 있을 수 있다.
    }
    const record = parse(entry);
    if (record) records.push(record);
  }
  return records;
}

// 바뀐 파일만 다시 읽는다.
const fileCache = new Map();

async function recordsFor(source) {
  // 같은 응답이 여러 줄이나 재개된 세션 파일에 반복 기록되므로 응답 단위로 합친다.
  const unique = new Map();
  const paths = (await Promise.all(source.dirs.map(listLogs))).flat();
  for (const path of paths) {
    const { mtimeMs, size } = await stat(path);
    let cached = fileCache.get(path);
    if (cached?.mtimeMs !== mtimeMs || cached?.size !== size) {
      cached = { mtimeMs, size, records: await readRecords(path, source) };
      fileCache.set(path, cached);
    }
    for (const record of cached.records) {
      const existing = unique.get(record.key);
      if (!existing || record.output > existing.output) unique.set(record.key, record);
    }
  }
  return [...unique.values()];
}

export async function loadUsage() {
  const entries = await Promise.all(
    SOURCES.map(async (source) => [source.tool, await recordsFor(source)]),
  );
  return Object.fromEntries(entries);
}
