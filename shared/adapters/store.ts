// Data-store adapter — Airtable in live mode (swap to Postgres at scale),
// JSON-file tables under data/mock-store/ in mock mode. Records are
// Airtable-shaped ({ id, fields }) so mock and live are interchangeable.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MODE, requireEnv } from '../config/env';
import { withRetry } from '../lib/retry';
import type { StoreRecord } from '../types/index';

const MOCK_STORE_DIR = path.resolve(__dirname, '../../data/mock-store');

type Fields = Record<string, unknown>;

/** Create a record in a table and return it. */
export async function createRecord(table: string, fields: Fields): Promise<StoreRecord> {
  if (MODE === 'mock') {
    const records = readTable(table);
    const now = new Date().toISOString();
    const record: StoreRecord = {
      id: `rec_${table.toLowerCase()}_${records.length + 1}_${Math.random().toString(36).slice(2, 7)}`,
      created_at: now,
      updated_at: now,
      fields,
    };
    records.push(record);
    writeTable(table, records);
    return record;
  }
  return liveAirtable('POST', table, undefined, { fields }) as Promise<StoreRecord>;
}

/** List records in a table, optionally filtered. */
export async function listRecords(
  table: string,
  filter?: (record: StoreRecord) => boolean
): Promise<StoreRecord[]> {
  let records: StoreRecord[];
  if (MODE === 'mock') {
    records = readTable(table);
  } else {
    records = (await liveAirtable('GET', table)) as StoreRecord[];
  }
  return filter ? records.filter(filter) : records;
}

/** Get a single record by id, or null if absent. */
export async function getRecord(table: string, id: string): Promise<StoreRecord | null> {
  const records = await listRecords(table);
  return records.find((r) => r.id === id) ?? null;
}

/** Merge new field values into an existing record and return the update. */
export async function updateRecord(table: string, id: string, fields: Fields): Promise<StoreRecord> {
  if (MODE === 'mock') {
    const records = readTable(table);
    const record = records.find((r) => r.id === id);
    if (!record) throw new Error(`Record ${id} not found in table ${table}`);
    record.fields = { ...record.fields, ...fields };
    record.updated_at = new Date().toISOString();
    writeTable(table, records);
    return record;
  }
  return liveAirtable('PATCH', table, id, { fields }) as Promise<StoreRecord>;
}

/** MOCK ONLY: drop a table so demos start from a deterministic empty state. */
export async function resetTable(table: string): Promise<void> {
  if (MODE !== 'mock') {
    throw new Error('resetTable is mock-only — refusing to wipe live data.');
  }
  const file = tableFile(table);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

// ─── Mock branch: JSON file per table ────────────────────────────────────────

function tableFile(table: string): string {
  const safe = table.replace(/[^A-Za-z0-9_-]/g, '_');
  return path.join(MOCK_STORE_DIR, `${safe}.json`);
}

function readTable(table: string): StoreRecord[] {
  const file = tableFile(table);
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as StoreRecord[];
}

function writeTable(table: string, records: StoreRecord[]): void {
  fs.mkdirSync(MOCK_STORE_DIR, { recursive: true });
  fs.writeFileSync(tableFile(table), JSON.stringify(records, null, 2), 'utf8');
}

// ─── Live branch: Airtable REST API ──────────────────────────────────────────

// TODO(LIVE): needs AIRTABLE_API_KEY + AIRTABLE_BASE_ID in .env. Tables must
// exist in the base with matching names. List handling is single-page (100
// records) — add offset pagination when a table outgrows that.
async function liveAirtable(
  method: 'GET' | 'POST' | 'PATCH',
  table: string,
  recordId?: string,
  body?: unknown
): Promise<StoreRecord | StoreRecord[]> {
  const apiKey = requireEnv('AIRTABLE_API_KEY');
  const baseId = requireEnv('AIRTABLE_BASE_ID');
  const url = `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(table)}${recordId ? `/${recordId}` : ''}`;

  return withRetry(`store.${method} ${table}`, async () => {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      throw new Error(`Airtable ${method} ${table} failed: HTTP ${res.status} ${await res.text()}`);
    }
    const json = (await res.json()) as {
      records?: { id: string; createdTime: string; fields: Fields }[];
      id?: string;
      createdTime?: string;
      fields?: Fields;
    };
    if (json.records) {
      return json.records.map((r) => toStoreRecord(r.id, r.createdTime, r.fields));
    }
    return toStoreRecord(json.id ?? '', json.createdTime ?? '', json.fields ?? {});
  });
}

function toStoreRecord(id: string, createdTime: string, fields: Fields): StoreRecord {
  return { id, created_at: createdTime, updated_at: createdTime, fields };
}
