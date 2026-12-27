import React, { useEffect, useId, useMemo, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import { AlertTriangle, ArrowUpDown, CheckCircle2, GitCompareArrows, ShieldAlert, X } from 'lucide-react';
import { Member, MemberChange } from '../types/genealogy';
import { applySelectedDiff, buildMemberDiff, SelectedWritePlan } from '../utils/diffCompare';
import { changeSourceLabel, formatChangeValue } from '../utils/changeLog';
import { newBlockingIssues } from '../utils/dataRules.mjs';
import { siblingOrderChanges, type SiblingOrderChange } from '../utils/genealogyRules';
import { DataRuleGate, allBypassed, bypassNoteFromReasons } from './DataRuleGate';

export interface CompareChangesModalProps {
  open: boolean;
  title: string;
  /** Dữ liệu hiện tại tại thời điểm mở so sánh (căn cứ khóa version). */
  current: Member[];
  /** Dữ liệu sắp ghi (partial: chỉ hàng sắp ghi; replaceAll: toàn bộ danh sách mới). */
  proposed: Member[];
  mode: 'partial' | 'replaceAll';
  /** Lịch sử member_changes của các người liên quan (để gắn cờ Lùi phiên bản). */
  history?: MemberChange[];
  /** false = nhật ký chưa kích hoạt, không gắn được cờ Lùi phiên bản. */
  historyAvailable?: boolean;
  /** Thay toàn bộ: bắt buộc nhập lại mật khẩu Admin mới lưu được. */
  requireAdminPassword?: boolean;
  /** Thông báo hiện đầu màn hình (vd vừa lệch version, đã tải bản mới). */
  notice?: string;
  onVerifyAdminPassword?: (password?: string) => boolean;
  onCancel: () => void;
  /** Người dùng xác nhận: nhận kế hoạch ghi theo các ô được giữ lại. */
  onConfirm: (plan: SelectedWritePlan) => Promise<void>;
  /**
   * Mở ra chưa tích ô nào (người dùng tự chọn từng ô). Dùng khi đề xuất là
   * một ảnh chụp cả cây cũ: tích sẵn mọi ô sẽ trả cả thay đổi của người khác
   * về cũ.
   */
  startUnselected?: boolean;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Màn hình So sánh trước khi lưu/nhập/hoàn tác (mục 2 cải tiến 12/12/2026):
 * người · cột · giá trị hiện tại · giá trị mới; cờ đỏ Lùi phiên bản phải
 * tích xác nhận riêng từng dòng; nút Lưu chỉ mở khi đã tích
 * "Tôi đã xem các thay đổi" (và nhập lại mật khẩu Admin nếu thay toàn bộ).
 * Hủy = không ghi gì.
 * Khung "App sẽ tự đổi số thứ tự": những anh chị em app tự đổi số khi ghi
 * (không có ô tích riêng), kèm số cũ → số mới, để người duyệt thấy trước.
 */
export const CompareChangesModal: React.FC<CompareChangesModalProps> = ({
  open,
  title,
  current,
  proposed,
  mode,
  history = [],
  historyAvailable = true,
  requireAdminPassword = false,
  notice,
  onVerifyAdminPassword,
  onCancel,
  onConfirm,
  startUnselected = false,
}) => {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose: onCancel, closeOnEsc: true, labelledBy: titleId });
  const diff = useMemo(
    () => buildMemberDiff(current, proposed, { mode, history }),
    [current, proposed, mode, history],
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [regressionAck, setRegressionAck] = useState<Set<string>>(new Set());
  const [reviewed, setReviewed] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bypassReasons, setBypassReasons] = useState<Record<string, string>>({});

  // Mỗi lần mở: mặc định giữ mọi thay đổi (trừ khi startUnselected), chưa
  // tích xem/xác nhận lùi phiên bản.
  useEffect(() => {
    if (!open) return;
    setSelected(startUnselected ? new Set() : new Set(diff.cells.map((c) => c.key)));
    setRegressionAck(new Set());
    setReviewed(false);
    setAdminPassword('');
    setBypassReasons({});
    setError('');
    setBusy(false);
    // diff đổi theo current/proposed của lần mở này.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const selectedCells = diff.cells.filter((c) => selected.has(c.key));
  const selectedRegression = selectedCells.filter((c) => c.regression);
  const unackedRegression = selectedRegression.filter((c) => !regressionAck.has(c.key));
  // Thay toàn bộ dữ liệu: phải là Admin đang đăng nhập VÀ gõ đúng chữ THAY
  // (chặn bấm nhầm; mật khẩu không gõ lại ở đây vì phiên Admin đã xác thực).
  const passwordOk =
    !requireAdminPassword ||
    ((onVerifyAdminPassword?.() ?? false) && adminPassword.trim().toLocaleUpperCase('vi-VN') === 'THAY');
  // Mục 3: lỗi mức Chặn mới phát sinh từ các ô đang giữ khóa nút Lưu,
  // trừ khi Admin điền lý do bỏ qua từng trường hợp.
  const selectedPlan = applySelectedDiff(current, proposed, diff, selected);
  const resultingMembers = (() => {
    const deleteSet = new Set(selectedPlan.deleteIds);
    const writtenById = new Map(selectedPlan.rowsToWrite.map((r) => [r.id, r]));
    const next = current
      .filter((m) => !deleteSet.has(m.id))
      .map((m) => writtenById.get(m.id) ?? m);
    for (const row of selectedPlan.rowsToWrite) {
      if (!current.some((m) => m.id === row.id)) next.push(row);
    }
    return next;
  })();
  const gateIssues =
    diff.totalChanges > 0 ? newBlockingIssues(current, resultingMembers) : [];
  // Cùng phép xếp commitComparedChanges chạy lúc ghi. Màn này chỉ Admin mở
  // được (tab Sửa & Nối, nhập tệp), mà Admin ghi được mọi người.
  const orderChanges = siblingOrderChanges(
    current,
    resultingMembers,
    new Set([...selectedPlan.rowsToWrite.map((r) => r.id), ...selectedPlan.deleteIds]),
    () => true,
  );
  const orderGroups = new Map<string, SiblingOrderChange[]>();
  for (const c of orderChanges) {
    const list = orderGroups.get(c.idBo);
    if (list) list.push(c);
    else orderGroups.set(c.idBo, [c]);
  }
  const gateOk = allBypassed(gateIssues, bypassReasons);
  const canSave =
    diff.totalChanges > 0 &&
    selectedCells.length > 0 &&
    reviewed &&
    unackedRegression.length === 0 &&
    passwordOk &&
    gateOk &&
    !busy;

  const toggleCell = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!canSave) return;
    setBusy(true);
    setError('');
    try {
      const plan = applySelectedDiff(current, proposed, diff, selected);
      if (gateIssues.length > 0) {
        plan.bypassNote = bypassNoteFromReasons(gateIssues, bypassReasons);
      }
      await onConfirm(plan);
    } catch (err: any) {
      setError(err?.message || 'Chưa lưu được. Vui lòng thử lại.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-[1px]">
      <div {...dialogProps} className="bg-[#fdfaf3] w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden outline-none">
        <div className="px-5 py-4 bg-gradient-to-r from-red-900 to-stone-900 text-white flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 id={titleId} className="font-bold text-base flex items-center gap-2">
              <GitCompareArrows className="w-5 h-5 text-amber-300" /> So sánh trước khi lưu
            </h2>
            <p className="text-xs text-amber-200/90 mt-0.5">{title}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
            aria-label="Hủy, không ghi gì"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 text-xs shrink-0">
          {notice && (
            <p className="mb-1.5 font-bold text-red-800 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> {notice}
            </p>
          )}
          {diff.totalChanges === 0 ? (
            <div className="flex items-center gap-2 font-bold text-emerald-800">
              <CheckCircle2 className="w-4 h-4" /> 0 thay đổi — dữ liệu sắp ghi giống hệt dữ liệu
              hiện tại. Không cần lưu.
            </div>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold text-stone-800">
              <span>
                {diff.changedPeople} người đổi · {diff.changedCells} ô đổi
              </span>
              <span className="text-emerald-800">Thêm {diff.addedPeople} người</span>
              <span className="text-red-800">Xóa {diff.deletedPeople} người</span>
              {diff.regressionCells > 0 && (
                <span className="text-red-700 inline-flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" /> {diff.regressionCells} ô Lùi phiên bản
                </span>
              )}
              {orderChanges.length > 0 && (
                <span className="text-sky-800 inline-flex items-center gap-1">
                  <ArrowUpDown className="w-3.5 h-3.5" /> App tự đổi số thứ tự {orderChanges.length} người
                </span>
              )}
              <span className="text-stone-500">
                Đang giữ {selectedCells.length}/{diff.cells.length} dòng
              </span>
            </div>
          )}
          {!historyAvailable && diff.totalChanges > 0 && (
            <p className="mt-1.5 text-amber-800 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Chưa đọc được lịch sử thay đổi nên chưa gắn được
              cờ "Lùi phiên bản". Hãy soát kỹ từng dòng.
            </p>
          )}
          {mode === 'replaceAll' && diff.deletedPeople > 0 && (
            <p className="mt-1.5 font-bold text-red-800">
              Thay toàn bộ sẽ xóa {diff.deletedPeople} người không có trong dữ liệu mới (tên liệt
              kê ở các dòng "Xóa người" bên dưới).
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-3">
          {orderChanges.length > 0 && (
            <div className="mb-3 p-3 rounded-xl border border-sky-300 bg-sky-50 text-xs text-sky-950">
              <p className="font-bold flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 shrink-0" /> App sẽ tự đổi số thứ tự của{' '}
                {orderChanges.length} người
              </p>
              <p className="mt-1 text-sky-900">
                Nhà đã đủ năm sinh thì xếp theo tuổi. Nhà còn người chưa rõ năm sinh thì giữ thứ tự
                trong phả, app chỉ lùi số những người đứng sau người vừa được đặt số. Các số dưới
                đây được ghi kèm lần lưu này và không có ô tích riêng.
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {[...orderGroups].map(([idBo, list]) => (
                  <li key={idBo}>
                    <span className="font-semibold">Con của {list[0].tenBo || idBo}</span>
                    <ul className="mt-0.5 ml-3 list-disc list-inside">
                      {list.map((c) => (
                        <li key={c.id}>
                          {c.hoTen || c.id} ({c.namSinh ? `sinh ${c.namSinh}` : 'không rõ năm sinh'}):{' '}
                          {c.current === c.from
                            ? `thứ ${c.from} → thứ ${c.to}`
                            : `số sắp ghi ${c.from}, app xếp thành thứ ${c.to}`}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {diff.cells.length === 0 ? (
            <p className="text-xs text-stone-600 py-6 text-center">
              Không có ô nào khác dữ liệu hiện tại.
            </p>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-stone-500 border-b border-stone-200">
                  <th className="py-1.5 pr-2 w-8">Giữ</th>
                  <th className="py-1.5 pr-2">Người</th>
                  <th className="py-1.5 pr-2">Cột</th>
                  <th className="py-1.5 pr-2">Giá trị hiện tại</th>
                  <th className="py-1.5">Giá trị mới</th>
                </tr>
              </thead>
              <tbody>
                {diff.cells.map((cell) => {
                  const isSelected = selected.has(cell.key);
                  const acked = regressionAck.has(cell.key);
                  return (
                    <tr
                      key={cell.key}
                      className={`border-b border-stone-100 align-top ${
                        cell.regression ? 'bg-red-50' : ''
                      } ${isSelected ? '' : 'opacity-45'}`}
                    >
                      <td className="py-2 pr-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleCell(cell.key)}
                          className="rounded border-stone-300 cursor-pointer"
                          aria-label={`Giữ thay đổi ${cell.memberName} ${cell.fieldLabel}`}
                        />
                      </td>
                      <td className="py-2 pr-2 font-semibold text-stone-900">
                        {cell.memberName}
                        
                      </td>
                      <td className="py-2 pr-2 text-stone-700">{cell.fieldLabel}</td>
                      <td className="py-2 pr-2 text-stone-600 break-words">
                        {cell.kind === 'add'
                          ? '(chưa có)'
                          : formatChangeValue(cell.field, cell.currentValue)}
                      </td>
                      <td className="py-2 break-words">
                        <span
                          className={
                            cell.kind === 'delete'
                              ? 'font-bold text-red-700'
                              : 'font-semibold text-stone-900'
                          }
                        >
                          {cell.kind === 'delete'
                            ? '(xóa người này)'
                            : formatChangeValue(cell.field, cell.newValue)}
                        </span>
                        {cell.regression && (
                          <div className="mt-1.5 p-2 rounded-lg bg-red-100 border border-red-300 text-red-900">
                            <div className="font-bold inline-flex items-center gap-1">
                              <ShieldAlert className="w-3.5 h-3.5" /> Lùi phiên bản
                            </div>
                            <p className="mt-0.5">
                              Giá trị này đã bị sửa đi ngày {formatWhen(cell.regression.changedAt)}
                              {cell.regression.changedBy
                                ? ` bởi ${cell.regression.changedBy}`
                                : ''}
                              {cell.regression.confirmedBy
                                ? `, xác nhận bởi ${cell.regression.confirmedBy}`
                                : ''}{' '}
                              ({changeSourceLabel(cell.regression.source)}), thành "
                              {formatChangeValue(cell.field, cell.regression.replacedWith)}".
                            </p>
                            <label className="mt-1.5 flex items-start gap-1.5 font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={acked}
                                disabled={!isSelected}
                                onChange={(e) =>
                                  setRegressionAck((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(cell.key);
                                    else next.delete(cell.key);
                                    return next;
                                  })
                                }
                                className="mt-0.5 rounded border-red-400 cursor-pointer"
                              />
                              <span>Tôi xác nhận vẫn đặt lại giá trị cũ này</span>
                            </label>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-stone-200 space-y-2.5 text-xs shrink-0">
          {requireAdminPassword && diff.totalChanges > 0 && (
            <div>
              <label className="block font-bold text-red-800 mb-1" htmlFor="ss-go-thay">
                Bạn đang thay TOÀN BỘ dữ liệu gia phả bằng tệp vừa chọn. Gõ chữ THAY vào ô dưới để
                xác nhận.
              </label>
              <input
                id="ss-go-thay"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="THAY"
                className="w-40 px-3 py-2 border border-red-300 rounded-lg bg-white font-bold tracking-widest text-base"
              />
            </div>
          )}
          <label className="flex items-start gap-2 font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={diff.totalChanges === 0}
              onChange={(e) => setReviewed(e.target.checked)}
              className="mt-0.5 rounded border-stone-300 cursor-pointer"
            />
            <span>Tôi đã xem các thay đổi</span>
          </label>
          <DataRuleGate
            issues={gateIssues}
            reasons={bypassReasons}
            onReasonsChange={setBypassReasons}
          />
          {unackedRegression.length > 0 && (
            <p className="text-red-700 font-semibold">
              Còn {unackedRegression.length} dòng Lùi phiên bản chưa tích xác nhận riêng.
            </p>
          )}
          {error && <p className="text-red-700 font-semibold">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="px-4 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
            >
              Hủy, không lưu gì
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canSave}
              className="px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
            >
              {busy ? 'Đang lưu…' : `Lưu ${selectedCells.length} thay đổi đã chọn`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
