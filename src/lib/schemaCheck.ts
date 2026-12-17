/**
 * So phiên bản database với phiên bản code cần (src/schemaVersion.ts), để
 * báo Admin khi đưa code mới lên mà chưa chạy SQL mới trên Supabase, hoặc
 * chạy lại schema.sql mà quên chạy tiếp 101_quy_ho.sql.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { QUY_SCHEMA_VERSION, SCHEMA_VERSION } from '../schemaVersion';

export type VersionState = 'khop' | 'db_cu' | 'code_cu';

/** dbValue = null: hàm chưa có hoặc không gọi được, coi như database cũ. */
export function compareVersion(dbValue: number | null, expected: number): VersionState {
  if (dbValue === null || !Number.isFinite(dbValue) || dbValue < expected) return 'db_cu';
  if (dbValue > expected) return 'code_cu';
  return 'khop';
}

export interface SchemaStatus {
  main: VersionState;
  quy: VersionState;
}

/** Lời nhắc cho Admin; '' khi mọi thứ khớp. */
export function schemaWarning(s: SchemaStatus): string {
  if (s.main === 'db_cu') {
    return 'Database chưa chạy bản SQL mới. Vào Supabase → SQL Editor, chạy lại supabase/schema.sql rồi supabase/migrations/101_quy_ho.sql (đúng thứ tự), rồi tải lại trang.';
  }
  if (s.quy === 'db_cu') {
    return 'Database chưa chạy lại tệp Quỹ họ. Vào Supabase → SQL Editor, chạy supabase/migrations/101_quy_ho.sql, rồi tải lại trang.';
  }
  if (s.main === 'code_cu' || s.quy === 'code_cu') {
    return 'Trang đang chạy bản code cũ hơn database. Hãy đưa bản code mới nhất lên (scripts/trien-khai.mjs), hoặc tải lại trang nếu vừa triển khai.';
  }
  return '';
}

async function rpcNumber(client: SupabaseClient, fn: string): Promise<number | null> {
  try {
    const { data, error } = await client.rpc(fn);
    if (error) return null;
    const n = Number(data);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export async function fetchSchemaStatus(client: SupabaseClient): Promise<SchemaStatus> {
  const [main, quy] = await Promise.all([rpcNumber(client, 'schema_version'), rpcNumber(client, 'quy_schema_version')]);
  return { main: compareVersion(main, SCHEMA_VERSION), quy: compareVersion(quy, QUY_SCHEMA_VERSION) };
}
