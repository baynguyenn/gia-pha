import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { DATA_RULES, bypassNoteFor, type DataRuleIssue } from '../utils/dataRules.mjs';

export function dataIssueKey(issue: DataRuleIssue): string {
  return `${issue.rule}|${issue.memberId}|${issue.message}`;
}

/** Mọi lỗi Chặn đều đã có lý do bỏ qua chưa. */
export function allBypassed(
  issues: DataRuleIssue[],
  reasons: Record<string, string>,
): boolean {
  return issues.every((i) => (reasons[dataIssueKey(i)] ?? '').trim().length > 0);
}

/** Chuỗi tiền tố ghi vào ngữ cảnh nhật ký (last_change_note). */
export function bypassNoteFromReasons(
  issues: DataRuleIssue[],
  reasons: Record<string, string>,
): string {
  return issues
    .map((i) => bypassNoteFor(i, reasons[dataIssueKey(i)] ?? ''))
    .join(' ');
}

/**
 * Cổng lỗi mức Chặn (mục 3): liệt kê lỗi mới phát sinh, khóa lưu cho tới
 * khi Admin sửa hết hoặc điền lý do "Bỏ qua" cho từng trường hợp.
 * Lý do được ghi vào nhật ký qua bypassNoteFromReasons.
 */
export const DataRuleGate: React.FC<{
  issues: DataRuleIssue[];
  reasons: Record<string, string>;
  onReasonsChange: (reasons: Record<string, string>) => void;
}> = ({ issues, reasons, onReasonsChange }) => {
  if (issues.length === 0) return null;
  return (
    <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs space-y-2">
      <p className="font-bold text-red-900 inline-flex items-center gap-1.5">
        <ShieldAlert className="w-4 h-4" /> Có {issues.length} lỗi phải xử lý trước khi lưu
      </p>
      <p className="text-red-800">
        Hãy sửa lại cho đúng, hoặc ghi lý do bỏ qua cho từng trường hợp (lý do được ghi vào lịch sử thay đổi).
      </p>
      {issues.map((issue) => {
        const key = dataIssueKey(issue);
        return (
          <div key={key} className="bg-white rounded-lg border border-red-200 p-2.5 space-y-1.5">
            <p className="font-semibold text-stone-900">
              {DATA_RULES.find((r) => r.code === issue.rule)?.short ?? issue.rule}: {issue.memberName} (
              {issue.memberId})
            </p>
            <p className="text-stone-700">{issue.message}</p>
            <input
              type="text"
              value={reasons[key] ?? ''}
              onChange={(e) => onReasonsChange({ ...reasons, [key]: e.target.value })}
              placeholder="Lý do bỏ qua (bắt buộc nếu vẫn muốn lưu)"
              className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
            />
          </div>
        );
      })}
    </div>
  );
};
