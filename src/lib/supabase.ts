import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  supabaseUrl.startsWith('http') &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseAnonKey.includes('your-anon-public-key');

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  : null;

/**
 * Hỏi Supabase xem project có bật đăng nhập Google không (đường dẫn công
 * khai /auth/v1/settings). Trả null khi không hỏi được (mất mạng, bản cũ):
 * khi đó nơi gọi coi như có bật, giữ cách hiện như trước.
 */
export async function fetchGoogleLoginEnabled(): Promise<boolean | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const res = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { external?: { google?: unknown } } | null;
    return typeof data?.external?.google === 'boolean' ? data.external.google : null;
  } catch {
    return null;
  }
}
