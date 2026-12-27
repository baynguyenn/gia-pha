// Dựng Postgres cục bộ (PGlite) giống Supabase ở mức tối thiểu để test
// supabase/schema.sql — KHÔNG đụng Supabase thật. Dùng chung cho các
// test-*.mjs chạy SQL.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
export const schemaPath = join(here, '../supabase/schema.sql');
export const readSchema = () => readFileSync(schemaPath, 'utf8');

// Phần Supabase có sẵn mà schema.sql dựa vào: vai trò anon/authenticated,
// auth.jwt()/auth.uid() đọc từ request.jwt.claims, auth.users, storage.
export const SUPABASE_STUB = `
create role anon; create role authenticated; create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create table auth.users (
  id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}',
  email_confirmed_at timestamptz default now(), encrypted_password text);
create table auth.sessions (id uuid primary key, user_id uuid references auth.users (id) on delete cascade);
create table auth.mfa_amr_claims (
  session_id uuid references auth.sessions (id) on delete cascade, authentication_method text);
grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
create publication supabase_realtime; create schema storage;
create table storage.buckets(id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id serial, bucket_id text, name text, owner uuid,
  owner_id text, metadata jsonb, created_at timestamptz default now());
create function storage.foldername(name text) returns text[] language sql as $$
  select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated;
grant usage, select on all sequences in schema storage to authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
grant usage on schema storage to anon, authenticated;`;

/**
 * @param {{ schema?: boolean }} [opts] schema=false: chỉ dựng phần Supabase,
 *   chưa chạy schema.sql (để test nâng cấp từ bản cũ).
 */
export async function createDb(opts = {}) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  // GIA_PHA_SQL_TRUOC=a.sql,b.sql: chạy các tệp SQL bản cũ trước, để kiểm
  // schema.sql nâng cấp đúng một database đang chạy bản cũ.
  for (const f of (process.env.GIA_PHA_SQL_TRUOC || '').split(',').filter(Boolean)) {
    await db.exec(readFileSync(f, 'utf8'));
  }
  if (opts.schema !== false) await db.exec(readSchema());

  let pass = 0;
  let fail = 0;
  const ok = (cond, msg) => {
    if (cond) { pass++; console.log('OK  ', msg); } else { fail++; console.log('FAIL', msg); }
  };
  // Chạy như SQL Editor (không JWT).
  const sys = async (sql, params) => {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
    return db.query(sql, params);
  };
  // Chạy như một người dùng: claims = null là người chưa đăng nhập (anon).
  const as = async (claims, sql, params) => {
    await db.exec(`reset role; select set_config('request.jwt.claims', '${claims ? JSON.stringify(claims) : ''}', false); set role ${claims ? 'authenticated' : 'anon'};`);
    try {
      const r = await db.query(sql, params);
      return { r, rows: r.rows };
    } catch (e) {
      return { e: e.message };
    } finally {
      await db.exec('reset role');
    }
  };
  // Giá trị đầu tiên của hàng đầu tiên (hoặc lỗi).
  const one = async (claims, sql, params) => {
    const x = await as(claims, sql, params);
    return x.e ? { e: x.e } : { v: x.rows[0] ? Object.values(x.rows[0])[0] : undefined };
  };
  const who = (uid) => ({ sub: uid, role: 'authenticated' });
  const finish = () => {
    console.log(`\n${pass} dat, ${fail} truot`);
    if (fail > 0) process.exit(1);
  };
  return { db, sys, as, one, who, ok, finish };
}
