import React from 'react';
import { changeContextLockReason } from '../utils/changeLog';
import { useEditorIdentity } from '../lib/editorIdentity';

interface Props {
  /** "Bạn là ai" — tên người sửa, lưu localStorage để lần sau khỏi nhập lại. */
  editorName: string;
  onEditorNameChange: (name: string) => void;
  /** "Người xác nhận / nguồn" — bắt buộc cho mỗi lần sửa trực tiếp. */
  confirmedBy: string;
  onConfirmedByChange: (value: string) => void;
  compact?: boolean;
}

/**
 * Hai ô bắt buộc để ghi nhật ký sửa kể cả Admin. Thiếu một trong hai thì
 * nút Lưu bị khóa (caller dùng changeContextLockReason) và hiện nhắc rõ ở đây.
 */
export const ChangeContextFields: React.FC<Props> = ({
  editorName,
  onEditorNameChange,
  confirmedBy,
  onConfirmedByChange,
  compact = false,
}) => {
  const lockReason = changeContextLockReason(editorName, confirmedBy);
  const { locked: nameLocked } = useEditorIdentity();
  return (
    <div
      className={`rounded-xl border border-amber-300 bg-amber-50/80 ${
        compact ? 'px-3 py-2' : 'px-3.5 py-3'
      } space-y-2`}
    >
      <div className="font-bold text-amber-950">
        Trước khi lưu: ghi ai sửa và dựa theo đâu
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block font-bold text-stone-700 mb-1">
            Bạn là ai? <span className="text-rose-700">*</span>
          </label>
          <input
            type="text"
            value={editorName}
            readOnly={nameLocked}
            title={nameLocked ? 'Theo tài khoản đang đăng nhập' : undefined}
            onChange={(e) => onEditorNameChange(e.target.value)}
            placeholder="Họ tên người đang sửa (lưu lại cho lần sau)"
            className={`w-full px-2.5 py-1.5 border border-stone-300 rounded-lg ${
              nameLocked ? 'bg-stone-100 text-stone-700' : 'bg-white'
            }`}
          />
        </div>
        <div>
          <label className="block font-bold text-stone-700 mb-1">
            Người xác nhận / nguồn <span className="text-rose-700">*</span>
          </label>
          <input
            type="text"
            value={confirmedBy}
            onChange={(e) => onConfirmedByChange(e.target.value)}
            placeholder="Ví dụ: cụ Ba xác nhận, phả cũ trang 12, anh Nam gửi"
            className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
          />
        </div>
      </div>
      {lockReason && <p className="font-semibold text-amber-900">{lockReason}</p>}
    </div>
  );
};
