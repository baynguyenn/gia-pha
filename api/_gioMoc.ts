// Mốc nhắc giỗ qua email (dùng chung cho api/remind-gio.ts và test).
//
// Admin đặt "nhắc lần đầu trước N ngày" (reminder_days_before). Thư nhắc
// được gửi ở mốc N, rồi nhắc lại ở các mốc 7, 3, 1 ngày và sáng ngày giỗ
// (0) nếu các mốc đó gần hơn N. Ví dụ N = 7 → 7, 3, 1, 0; N = 3 → 3, 1, 0;
// N = 10 → 10, 7, 3, 1, 0; N = 0 → chỉ sáng ngày giỗ.

/** Các mốc nhắc lại cố định sau lần nhắc đầu. */
export const FOLLOW_UP_MOCS = [7, 3, 1, 0] as const;

/** Danh sách mốc nhắc, từ xa tới gần, không trùng. */
export function reminderMocs(daysBefore: number): number[] {
  const first = Math.min(30, Math.max(0, Math.round(Number(daysBefore) || 0)));
  return [first, ...FOLLOW_UP_MOCS.filter((m) => m < first)];
}

/**
 * Mốc đang tới hạn khi còn `daysLeft` ngày: mốc nhỏ nhất mà vẫn ≥ daysLeft.
 * Cron lỡ một ngày thì hôm sau vẫn thuộc mốc cũ nên vẫn nhắc bù được.
 * Ngoài tầm nhắc (daysLeft > mốc đầu hoặc âm) thì trả null.
 */
export function mocForDaysLeft(daysLeft: number, mocs: readonly number[]): number | null {
  if (!Number.isFinite(daysLeft) || daysLeft < 0) return null;
  let best: number | null = null;
  for (const m of mocs) {
    if (m >= daysLeft && (best === null || m < best)) best = m;
  }
  return best;
}

/** "khi còn 7, 3, 1 ngày và sáng ngày giỗ" / "vào sáng ngày giỗ". */
export function describeMocs(mocs: readonly number[]): string {
  const days = mocs.filter((m) => m > 0);
  const hasDay = mocs.includes(0);
  if (days.length === 0) return hasDay ? 'vào sáng ngày giỗ' : '';
  return `khi còn ${days.join(', ')} ngày${hasDay ? ' và sáng ngày giỗ' : ''}`;
}
