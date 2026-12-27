import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Link2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Table,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  CSV_COLUMNS,
  CsvColumnKey,
  DataWarning,
  FIELD_LABELS,
  Member,
  MemberChange,
  UndoAction,
} from '../types/genealogy';
import { CompareChangesModal } from './CompareChangesModal';
import { buildMemberDiff, SelectedWritePlan } from '../utils/diffCompare';
import type { MemberChangesResult } from '../hooks/useGenealogyStore';
import { VersionConflictError } from '../hooks/useGenealogyStore';
import { detectDataWarnings, markNoteReviewed } from '../utils/genealogyRules';
import { undoTarget, type UndoOps } from '../utils/hoanTac';
import { OrgChartCanvas } from './OrgChartCanvas';
import { ChangeContextFields } from './ChangeContextFields';
import { DataHealthPanel } from './DataHealthPanel';
import { canSaveWithChangeContext, changeContextLockReason } from '../utils/changeLog';
import { matchesQuery } from '../utils/search';
import { coBoDe, LOAI_CON_INFO, LOAI_CON_LIST } from '../utils/loaiCon';
import { LOAI_VO_INFO, LOAI_VO_LIST } from '../utils/nhieuVo';

interface AdminBranchEditorTabProps {
  /** Thông báo nhanh của app (thay hộp alert của trình duyệt). */
  showToast?: (message: string, tone?: 'success' | 'error' | 'info') => void;
  members: Member[];
  unlocked: boolean;
  onVerifyPassword: (password?: string) => boolean;
  undoStack: UndoAction[];
  editorName: string;
  onEditorNameChange: (name: string) => void;
  /** Mục 2: ghi theo kế hoạch đã xác nhận ở màn hình So sánh. */
  onCommitCompared: (
    plan: SelectedWritePlan,
    label: string,
    ctx: { source: 'admin_direct' | 'undo'; confirmedBy: string; changedBy: string },
    consumeUndo?: boolean,
  ) => Promise<void>;
  fetchChangesForMembers?: (ids: string[]) => Promise<MemberChangesResult>;
  fetchFreshMembers?: () => Promise<Member[]>;
  prepareProposed?: (proposed: Member[], replaceAll: boolean) => Member[];
  onOpenDirectEditModal: (member: Member, isNew?: boolean) => void;
  generateNextMemberId: (doi: number, vaiTro: Member['vai_tro'], husbandId?: string) => string;
  /** Bản Nâng cấp: member_id → URL ảnh đại diện. */
  avatarUrls?: Map<string, string>;
}

const EXCEL_EDIT_COLUMNS: CsvColumnKey[] = [
  'ho_ten',
  'ten_khac',
  'vai_tro',
  'gioi_tinh',
  'doi',
  'id_bo',
  'id_chong',
  'id_me',
  'loai_con',
  'id_bo_de',
  'loai_vo',
  'thu_tu',
  'trang_thai',
  'nam_sinh',
  'ngay_mat',
  'ngay_gio_am',
  'thong_tin_chong',
  'nghe_nghiep',
  'noi_cong_tac',
  'hoc_vi',
  'hoc_ham',
  'giai_thuong',
  'so_dien_thoai',
  'dia_chi',
  'ghi_chu',
  'chua_xac_minh',
];

const EMPTY_PATCH: Partial<Member> = {};
const SELECT_CLS =
  'px-1.5 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700';

/**
 * Ô chọn người (bố / chồng / mẹ). Chỉ dựng đầy đủ <select> khi đang sửa ô này;
 * còn lại là một nút hiện tên đang chọn, để bảng nghìn dòng không dựng hàng
 * trăm nghìn <option>.
 */
const PersonPickCell = React.memo(function PersonPickCell({
  memberId,
  col,
  value,
  selected,
  candidates,
  emptyLabel,
  withGeneration,
  disabled,
  title,
  ariaLabel,
  excludeId,
  onCell,
}: {
  memberId: string;
  col: CsvColumnKey;
  value: string;
  selected: Member | undefined;
  candidates: Member[];
  emptyLabel: string;
  withGeneration: boolean;
  disabled?: boolean;
  title?: string;
  ariaLabel: string;
  /** Bỏ người này khỏi danh sách chọn (ví dụ chính người đang sửa). */
  excludeId?: string;
  onCell: (memberId: string, col: CsvColumnKey, rawValue: string | boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (editing) selectRef.current?.focus();
  }, [editing]);

  const inList = !!selected && candidates.some((c) => c.id === selected.id);
  const orphan = value && !inList ? selected : undefined;

  if (!editing) {
    return (
      <button
        type="button"
        disabled={disabled}
        title={title}
        aria-label={`${ariaLabel}: ${selected ? selected.ho_ten : value || emptyLabel}. Bấm để sửa`}
        onClick={() => setEditing(true)}
        className={`w-44 px-1.5 py-1 rounded text-left cat-ngang cursor-pointer hover:bg-stone-100 disabled:text-stone-400 disabled:cursor-default ${selected ? '' : 'text-stone-400'}`}
      >
        {selected ? selected.ho_ten : value || '—'}
      </button>
    );
  }
  return (
    <select
      ref={selectRef}
      value={value}
      title={title}
      aria-label={ariaLabel}
      // Không thu về nút khi đổi giá trị: dùng phím mũi tên trên ô chọn đang
      // đóng cũng phát sự kiện change; chỉ thu về khi rời ô.
      onChange={(e) => onCell(memberId, col, e.target.value)}
      onBlur={() => setEditing(false)}
      className={`w-44 ${SELECT_CLS}`}
    >
      <option value="">{emptyLabel}</option>
      {orphan && <option value={orphan.id}>{orphan.ho_ten} — hiện tại</option>}
      {value && !selected && <option value={value}>{value} — không còn trên cây</option>}
      {(excludeId ? candidates.filter((c) => c.id !== excludeId) : candidates).map((c) => (
        <option key={c.id} value={c.id}>
          {withGeneration ? `[Đời ${c.doi}] ${c.ho_ten}` : c.ho_ten}
        </option>
      ))}
    </select>
  );
});

interface ExcelRowProps {
  row: Member;
  patch: Partial<Member>;
  idx: number;
  byId: Map<string, Member>;
  boList: Member[];
  chongList: Member[];
  wivesByHusband: Map<string, Member[]>;
  onCell: (memberId: string, col: CsvColumnKey, rawValue: string | boolean) => void;
}

const ExcelRow = React.memo(function ExcelRow({
  row,
  patch,
  idx,
  byId,
  boList,
  chongList,
  wivesByHusband,
  onCell,
}: ExcelRowProps) {
  const isDirty = Object.keys(patch).length > 0;
  const merged = { ...row, ...patch };

  return (
    <tr
      className={isDirty ? 'bg-amber-50' : idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/50'}
    >
      <td className="px-2.5 py-1 text-stone-400 font-mono border-r border-stone-200">{idx + 1}</td>
      {EXCEL_EDIT_COLUMNS.map((col) => {
        const val = merged[col];
        if (col === 'id') {
          return (
            <td
              key={col}
              className="px-2.5 py-1 font-mono font-bold text-stone-700 border-r border-stone-200 bg-stone-100/70"
            >
              {row.id}
            </td>
          );
        }
        if (col === 'vai_tro') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <select
                value={String(val)}
                onChange={(e) => onCell(row.id, col, e.target.value)}
                className="w-36 px-1.5 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700 font-semibold"
              >
                <option value="xuat_dinh">Suất đinh</option>
                <option value="vo_dau">Vợ / con dâu</option>
                <option value="con_gai">Con gái</option>
              </select>
            </td>
          );
        }
        if (col === 'gioi_tinh') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <select
                value={String(val)}
                onChange={(e) => onCell(row.id, col, e.target.value)}
                className="w-20 px-1.5 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700"
              >
                <option value="Nam">Nam</option>
                <option value="Nu">Nữ</option>
              </select>
            </td>
          );
        }
        if (col === 'trang_thai') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <select
                value={String(val)}
                onChange={(e) => onCell(row.id, col, e.target.value)}
                className="w-28 px-1.5 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700"
              >
                <option value="con_song">Còn sống</option>
                <option value="da_mat">Đã mất</option>
              </select>
            </td>
          );
        }
        if (col === 'doi' || col === 'thu_tu') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <input
                type="number"
                min={1}
                value={Number(val) || 1}
                onChange={(e) => onCell(row.id, col, e.target.value)}
                className="w-16 px-2 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700"
              />
            </td>
          );
        }

        if (col === 'id_bo' || col === 'id_chong') {
          const v = String(val ?? '');
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <PersonPickCell
                memberId={row.id}
                col={col}
                value={v}
                selected={v ? byId.get(v) : undefined}
                candidates={col === 'id_chong' ? chongList : boList}
                emptyLabel="-- Chưa nối --"
                withGeneration
                ariaLabel={`${FIELD_LABELS[col]} của ${row.ho_ten || row.id}`}
                onCell={onCell}
              />
            </td>
          );
        }

        if (col === 'id_me') {
          const rowFather = merged.id_bo ? byId.get(merged.id_bo) : undefined;
          const candidates =
            rowFather?.vai_tro === 'con_gai'
              ? [rowFather]
              : rowFather
                ? (wivesByHusband.get(rowFather.id) ?? NO_MEMBERS)
                : NO_MEMBERS;
          const v = String(val ?? '');
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <PersonPickCell
                memberId={row.id}
                col={col}
                value={v}
                selected={v ? byId.get(v) : undefined}
                candidates={candidates}
                emptyLabel="-- Chưa gán mẹ --"
                withGeneration={false}
                disabled={merged.vai_tro === 'vo_dau'}
                title="Mẹ — chọn trong các vợ của bố"
                ariaLabel={`${FIELD_LABELS[col]} của ${row.ho_ten || row.id}`}
                onCell={onCell}
              />
            </td>
          );
        }

        if (col === 'loai_con') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <select
                value={String(val ?? '')}
                disabled={merged.vai_tro === 'vo_dau'}
                onChange={(e) => onCell(row.id, col, e.target.value)}
                className="w-36 px-1.5 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700 disabled:text-stone-400"
                title="Con đẻ, con thừa tự, con nuôi hay con riêng của vợ"
              >
                {LOAI_CON_LIST.map((l) => (
                  <option key={l} value={l}>
                    {LOAI_CON_INFO[l].label}
                  </option>
                ))}
              </select>
            </td>
          );
        }

        if (col === 'id_bo_de') {
          const v = String(val ?? '');
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <PersonPickCell
                memberId={row.id}
                col={col}
                value={v}
                selected={v ? byId.get(v) : undefined}
                candidates={boList}
                excludeId={row.id}
                emptyLabel="-- Không có trên cây --"
                withGeneration
                disabled={!coBoDe(merged.loai_con)}
                title="Bố (mẹ) đẻ của con nuôi, con thừa tự"
                ariaLabel={`${FIELD_LABELS[col]} của ${row.ho_ten || row.id}`}
                onCell={onCell}
              />
            </td>
          );
        }

        if (col === 'loai_vo') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200">
              <select
                value={String(val ?? '')}
                disabled={merged.vai_tro !== 'vo_dau'}
                onChange={(e) => onCell(row.id, col, e.target.value)}
                className="w-32 px-1.5 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700 disabled:text-stone-400"
                title="Vợ cả, vợ kế hay vợ lẽ (chỉ vợ / con dâu)"
              >
                {LOAI_VO_LIST.map((l) => (
                  <option key={l} value={l}>
                    {LOAI_VO_INFO[l].label}
                  </option>
                ))}
              </select>
            </td>
          );
        }

        if (col === 'chua_xac_minh') {
          return (
            <td key={col} className="p-0.5 border-r border-stone-200 text-center">
              <input
                type="checkbox"
                checked={val === true || val === '1'}
                onChange={(e) => onCell(row.id, col, e.target.checked)}
                className="w-4 h-4 accent-amber-700 cursor-pointer align-middle"
                title="Chưa xác minh (hiện dấu ?)"
              />
            </td>
          );
        }

        const widthCls =
          col === 'ho_ten'
            ? 'w-48 font-bold'
            : col === 'ghi_chu'
              ? 'w-72'
              : col === 'thong_tin_chong' || col === 'dia_chi'
                ? 'w-52'
                : 'w-32';

        return (
          <td key={col} className="p-0.5 border-r border-stone-200">
            <input
              type="text"
              value={String(val ?? '')}
              onChange={(e) => onCell(row.id, col, e.target.value)}
              className={`${widthCls} px-2 py-1 rounded bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-red-700`}
            />
          </td>
        );
      })}
    </tr>
  );
});

const NO_MEMBERS: Member[] = [];


export const AdminBranchEditorTab: React.FC<AdminBranchEditorTabProps> = ({
  members,
  unlocked,
  onVerifyPassword,
  undoStack,
  editorName,
  onEditorNameChange,
  onCommitCompared,
  fetchChangesForMembers,
  fetchFreshMembers,
  prepareProposed,
  onOpenDirectEditModal,
  generateNextMemberId,
  avatarUrls,
  showToast,
}) => {
  const notify = (message: string, tone: 'error' | 'info' = 'error') => {
    if (showToast) showToast(message, tone);
    else window.alert(message);
  };
  const [passErr, setPassErr] = useState('');

  const [subMode, setSubMode] = useState<'VISUAL_TREE' | 'EXCEL_TABLE'>('VISUAL_TREE');
  const [activeWarningFilter, setActiveWarningFilter] = useState<
    'all' | 'broken_link' | 'generation_mismatch' | 'ocr_warning'
  >('all');
  const [connectingSource, setConnectingSource] = useState<Member | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ memberId: string; nonce: number } | null>(
    null
  );
  const [focusedRootId, setFocusedRootId] = useState<string | null>(null);

  // Quick dropdown target selector inside Unlinked Tray (for super-easy mobile/PC connect too!)
  const [quickTargetBySource, setQuickTargetBySource] = useState<Record<string, string>>({});

  // Excel mode state
  const [excelSearch, setExcelSearch] = useState('');
  const [excelDoi, setExcelDoi] = useState<number | 'all'>('all');
  const [excelWarningOnly, setExcelWarningOnly] = useState<
    'none' | 'broken_link' | 'generation_mismatch' | 'ocr_warning'
  >('none');
  const [dirtyEdits, setDirtyEdits] = useState<Record<string, Partial<Member>>>({});
  const [savingExcel, setSavingExcel] = useState(false);
  // Nhật ký sửa: người xác nhận / nguồn cho mọi thao tác trong tab này
  // (bảng Excel + nối/ngắt nhánh + khớp đời + đổi thứ tự).
  const [confirmedBy, setConfirmedBy] = useState('');
  // Màn hình So sánh trước khi ghi (mục 2) — state phải ở trên early return.
  const [compareState, setCompareState] = useState<{
    current: Member[];
    proposed: Member[];
    mode: 'partial' | 'replaceAll';
    label: string;
    source: 'admin_direct' | 'undo';
    consumeUndo: boolean;
    history: MemberChange[];
    historyAvailable: boolean;
    notice?: string;
    nonce: number;
    afterConfirm?: () => void;
    /** Hoàn tác theo thao tác: phần chênh lệch để dựng lại đề xuất khi cây đổi. */
    undoOps?: UndoOps;
    /** Hoàn tác theo ảnh chụp cả cây: mở ra chưa tích ô nào. */
    wholeTreeUndo?: boolean;
  } | null>(null);

  const warnings = useMemo(() => detectDataWarnings(members), [members]);
  const brokenWarnings = useMemo(
    () => warnings.filter((w) => w.category === 'broken_link'),
    [warnings]
  );
  const genWarnings = useMemo(
    () => warnings.filter((w) => w.category === 'generation_mismatch'),
    [warnings]
  );
  const ocrWarnings = useMemo(
    () => warnings.filter((w) => w.category === 'ocr_warning'),
    [warnings]
  );

  const warningMemberIds = useMemo(() => new Set(warnings.map((w) => w.memberId)), [warnings]);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Unlinked / Cut members tray
  // A con_gai mother is a valid parent (mother-link exception, e.g. D6_069
  // con nối theo mẹ, ví dụ dữ liệu mẫu).
  const unlinkedMembers = useMemo(() => {
    return members.filter((m) => {
      if (m.vai_tro === 'vo_dau') {
        const h = m.id_chong ? byId.get(m.id_chong) : undefined;
        return !h || h.vai_tro !== 'xuat_dinh';
      }
      if (m.doi > 1) {
        const f = m.id_bo ? byId.get(m.id_bo) : undefined;
        return !f || (f.vai_tro !== 'xuat_dinh' && f.vai_tro !== 'con_gai');
      }
      return false;
    });
  }, [byId, members]);

  const xuatDinhFathers = useMemo(
    () =>
      members
        .filter((m) => m.vai_tro === 'xuat_dinh')
        .sort((a, b) => a.doi - b.doi || a.ho_ten.localeCompare(b.ho_ten, 'vi')),
    [members]
  );

  // Excel Table Filtered Rows — these useMemos MUST stay above the `if (!unlocked)`
  // early return: hooks below it only run after unlock, so React threw
  // "Rendered more hooks than during the previous render" (error #310) and the
  // whole page went blank when the tab was unlocked.
  const warningIdsByCat = useMemo(() => {
    return {
      broken_link: new Set(brokenWarnings.map((w) => w.memberId)),
      generation_mismatch: new Set(genWarnings.map((w) => w.memberId)),
      ocr_warning: new Set(ocrWarnings.map((w) => w.memberId)),
    };
  }, [brokenWarnings, genWarnings, ocrWarnings]);

  const excelRows = useMemo(() => {
    const q = excelSearch.trim();
    return members
      .filter((m) => {
        if (excelDoi !== 'all' && m.doi !== excelDoi) return false;
        if (excelWarningOnly !== 'none' && !warningIdsByCat[excelWarningOnly].has(m.id)) {
          return false;
        }
        if (!q) return true;
        return matchesQuery(q, m.ho_ten, m.ten_khac, m.id, m.ghi_chu, m.nam_sinh, m.nghe_nghiep);
      })
      .sort((a, b) => a.doi - b.doi || a.id.localeCompare(b.id, 'vi'));
  }, [excelDoi, excelSearch, excelWarningOnly, members, warningIdsByCat]);

  // Danh sách ứng viên bố / chồng / mẹ: tính một lần, dùng chung cho mọi hàng.
  const boList = useMemo(() => members.filter((m) => m.vai_tro !== 'vo_dau'), [members]);
  const chongList = useMemo(() => members.filter((m) => m.vai_tro === 'xuat_dinh'), [members]);
  const wivesByHusband = useMemo(() => {
    const map = new Map<string, Member[]>();
    for (const m of members) {
      if (m.vai_tro !== 'vo_dau' || !m.id_chong) continue;
      const arr = map.get(m.id_chong);
      if (arr) arr.push(m);
      else map.set(m.id_chong, [m]);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.thu_tu - b.thu_tu);
    return map;
  }, [members]);

  const updateExcelCell = useCallback(
    (memberId: string, col: CsvColumnKey, rawValue: string | boolean) => {
      const parsedValue =
        col === 'doi' || col === 'thu_tu'
          ? Math.max(1, parseInt(String(rawValue), 10) || 1)
          : col === 'chua_xac_minh'
            ? rawValue === true || rawValue === '1'
            : rawValue;
      setDirtyEdits((prev) => ({
        ...prev,
        [memberId]: {
          ...(prev[memberId] ?? {}),
          [col]: parsedValue,
        },
      }));
    },
    []
  );

  // Password Gate before entering Tab `🛠️ Sửa thông tin & Nối nhánh`
  if (!unlocked) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#fdf8ef]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            // Quyền mở mục này lấy từ phiên đăng nhập Admin (Supabase
            // Auth + RLS), không hỏi lại mật khẩu ở đây.
            if (!onVerifyPassword()) {
              setPassErr('Bạn chưa đăng nhập bằng tài khoản Admin.');
            } else {
              setPassErr('');
            }
          }}
          className="w-full max-w-md bg-white rounded-2xl shadow-xl border-2 border-red-900/20 p-6 space-y-4"
        >
          <div className="flex items-center gap-3 text-red-900">
            <div className="p-3 rounded-xl bg-red-100">
              <Lock className="w-6 h-6 text-red-800" />
            </div>
            <div>
              <h2 className="text-base font-extrabold">
                Mục này chỉ dành cho Admin
              </h2>
              <p className="text-xs text-stone-500">
                Sửa thông tin, nối nhánh và sửa nhanh nhiều người trong một bảng
              </p>
            </div>
          </div>

          <div>
            <p className="text-sm text-stone-700">
              Mục này chỉ mở khi đang đăng nhập bằng tài khoản Admin.
            </p>
            {passErr && <p className="text-xs text-red-700 font-semibold mt-1.5">{passErr}</p>}
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white text-sm font-bold cursor-pointer"
          >
            Mở mục Sửa &amp; Nối nhánh
          </button>
        </form>
      </div>
    );
  }

  // Ngữ cảnh nhật ký cho mọi lần ghi trong tab; thiếu ô bắt buộc thì chặn
  // thao tác kèm nhắc rõ (nút Lưu Excel bị khóa, nối/ngắt báo nhắc).
  const guardChangeContext = (): boolean => {
    if (canSaveWithChangeContext(editorName, confirmedBy)) return true;
    notify(changeContextLockReason(editorName, confirmedBy));
    return false;
  };

  // Mục 2: mọi thao tác ghi nhiều người trong tab (bảng Excel, nối/ngắt
  // nhánh, đổi thứ tự, khớp đời, hoàn tác) mở màn hình So sánh trước khi ghi.
  const requestCompare = async (
    proposedRows: Member[],
    label: string,
    opts: {
      mode?: 'partial' | 'replaceAll';
      source?: 'admin_direct' | 'undo';
      consumeUndo?: boolean;
      afterConfirm?: () => void;
      undoOps?: UndoOps;
      wholeTreeUndo?: boolean;
    } = {},
  ) => {
    const mode = opts.mode ?? 'partial';
    const proposed = prepareProposed
      ? prepareProposed(proposedRows, mode === 'replaceAll')
      : proposedRows;
    const diff = buildMemberDiff(members, proposed, { mode });
    if (diff.totalChanges === 0) {
      notify('Không có gì thay đổi so với gia phả hiện tại nên không cần lưu.', 'info');
      return;
    }
    const involvedIds = [...new Set(diff.cells.map((c) => c.memberId))];
    let history: MemberChange[] = [];
    let historyAvailable = false;
    if (fetchChangesForMembers && involvedIds.length > 0) {
      const res = await fetchChangesForMembers(involvedIds);
      history = res.rows;
      historyAvailable = res.available;
    }
    setCompareState({
      current: members,
      proposed,
      mode,
      label,
      source: opts.source ?? 'admin_direct',
      consumeUndo: opts.consumeUndo ?? false,
      history,
      historyAvailable,
      nonce: Date.now(),
      afterConfirm: opts.afterConfirm,
      undoOps: opts.undoOps,
      wholeTreeUndo: opts.wholeTreeUndo,
      notice: opts.wholeTreeUndo
        ? 'Mục hoàn tác này so với ảnh chụp CẢ CÂY lúc thao tác. Các ô dưới đây gồm cả những gì người khác đã sửa, thêm sau đó. Chỉ tích những ô bạn thật sự muốn trả về cũ.'
        : undefined,
    });
  };

  const handleConfirmCompare = async (plan: SelectedWritePlan) => {
    if (!compareState) return;
    try {
      await onCommitCompared(
        plan,
        compareState.label,
        {
          source: compareState.source,
          confirmedBy:
            compareState.source === 'undo'
              ? `Hoàn tác: ${compareState.label}`
              : confirmedBy.trim(),
          changedBy: editorName.trim(),
        },
        compareState.consumeUndo,
      );
      compareState.afterConfirm?.();
      setCompareState(null);
    } catch (err: any) {
      if (err instanceof VersionConflictError && fetchFreshMembers) {
        const fresh = await fetchFreshMembers();
        // Hoàn tác theo thao tác: dựng lại đề xuất trên cây vừa tải, để
        // không trả thay đổi mới của người khác về bản cũ đang giữ trên máy.
        const proposed = compareState.undoOps ? undoTarget(fresh, compareState.undoOps) : compareState.proposed;
        const diff = buildMemberDiff(fresh, proposed, { mode: compareState.mode });
        const involvedIds = [...new Set(diff.cells.map((c) => c.memberId))];
        let history = compareState.history;
        let historyAvailable = compareState.historyAvailable;
        if (fetchChangesForMembers && involvedIds.length > 0) {
          const res = await fetchChangesForMembers(involvedIds);
          history = res.rows;
          historyAvailable = res.available;
        }
        setCompareState({
          ...compareState,
          current: fresh,
          proposed,
          history,
          historyAvailable,
          notice: err.message,
          nonce: Date.now(),
        });
        return;
      }
      throw err;
    }
  };

  const handleUndoCompare = async () => {
    const latest = undoStack[0];
    if (!latest) return;
    if (!guardChangeContext()) return;
    // Chỉ đảo đúng phần thao tác đó đã đổi, trên cây HIỆN TẠI: những gì người
    // khác sửa, thêm sau thời điểm ấy giữ nguyên. Mục cũ không có phần chênh
    // lệch (ghi dở một phần, nạp thay toàn bộ) thì so với ảnh chụp cả cây,
    // màn So sánh sẽ hiện mọi ô khác để người dùng tự chọn.
    const target = latest.ops ? undoTarget(members, latest.ops) : latest.previousMembers;
    await requestCompare(target, latest.label, {
      mode: 'replaceAll',
      source: 'undo',
      consumeUndo: true,
      undoOps: latest.ops,
      wholeTreeUndo: !latest.ops,
    });
  };

  // Cut link (`✂️`) -> clears id_bo or id_chong so card moves into Unlinked Tray
  const handleCutLink = async (member: Member) => {
    if (!guardChangeContext()) return;
    const updated: Member = {
      ...member,
      id_bo: member.vai_tro === 'vo_dau' ? member.id_bo : '',
      id_chong: member.vai_tro === 'vo_dau' ? '' : member.id_chong,
      // Ngắt khỏi bố thì gỡ luôn gán mẹ để tránh mẹ của nhà cũ còn dính lại.
      id_me: member.vai_tro === 'vo_dau' ? member.id_me : '',
      // Con nuôi / thừa tự / con riêng là quan hệ với nhà vừa ngắt: bỏ luôn.
      loai_con: member.vai_tro === 'vo_dau' ? member.loai_con : '',
      id_bo_de: member.vai_tro === 'vo_dau' ? member.id_bo_de : '',
      // Ngắt vợ khỏi chồng: vợ kế / vợ lẽ là so với nhà chồng cũ, bỏ luôn.
      loai_vo: '',
    };
    await requestCompare([updated], `Ngắt nhánh ${member.ho_ten}`);
  };

  // Connect source card (`🔗`) to a target RED `xuat_dinh` card
  const handleConnectToTarget = async (source: Member, targetRed: Member) => {
    if (targetRed.vai_tro !== 'xuat_dinh' || source.id === targetRed.id) return;
    if (!guardChangeContext()) return;

    if (source.vai_tro === 'vo_dau') {
      const existingWives = members.filter(
        (m) => m.vai_tro === 'vo_dau' && m.id_chong === targetRed.id && m.id !== source.id
      );
      const nextOrder =
        existingWives.length > 0 ? Math.max(...existingWives.map((w) => w.thu_tu)) + 1 : 1;
      const updated: Member = {
        ...source,
        id_chong: targetRed.id,
        id_bo: '',
        id_me: '',
        loai_con: '',
        id_bo_de: '',
        loai_vo: '',
        doi: targetRed.doi,
        thu_tu: nextOrder,
      };
      setConnectingSource(null);
      await requestCompare(
        [updated],
        `Nối vợ ${source.ho_ten} vào chồng ${targetRed.ho_ten}`,
      );
    } else {
      // Prevent circular ancestor loop
      let check: Member | undefined = targetRed;
      const guard = new Set<string>();
      while (check && check.id_bo && !guard.has(check.id)) {
        if (check.id_bo === source.id) {
          notify('Không nối được: người này là bố hoặc ông của người kia nên không thể làm con cháu của họ.');
          return;
        }
        guard.add(check.id);
        check = byId.get(check.id_bo);
      }

      const existingKids = members.filter(
        (m) => m.vai_tro !== 'vo_dau' && m.id_bo === targetRed.id && m.id !== source.id
      );
      const nextOrder =
        existingKids.length > 0 ? Math.max(...existingKids.map((k) => k.thu_tu)) + 1 : 1;
      const targetWives = members.filter(
        (m) => m.vai_tro === 'vo_dau' && m.id_chong === targetRed.id
      );
      const updated: Member = {
        ...source,
        id_bo: targetRed.id,
        id_chong: '',
        // Nối sang bố mới: bố đúng 1 vợ thì gán mẹ là vợ đó; nhiều vợ thì
        // giữ mẹ cũ nếu vẫn là vợ của bố mới, không thì để trống chờ chọn.
        id_me:
          targetWives.length === 1
            ? targetWives[0].id
            : targetWives.some((w) => w.id === source.id_me)
              ? source.id_me
              : '',
        // Nối về đúng bố đẻ đã ghi: thành con đẻ, bỏ ghi con nuôi / thừa tự.
        ...(source.id_bo_de === targetRed.id ? { loai_con: '' as const, id_bo_de: '' } : {}),
        doi: targetRed.doi + 1,
        thu_tu: nextOrder,
      };
      setConnectingSource(null);
      await requestCompare(
        [updated],
        `Nối con ${source.ho_ten} vào bố ${targetRed.ho_ten} (Đời ${targetRed.doi + 1})`,
      );
    }
  };

  // Swap sibling order (`⬅️` / `➡️`) among children of same father
  const handleMoveSiblingOrder = async (member: Member, direction: 'left' | 'right') => {
    if (!member.id_bo || member.vai_tro === 'vo_dau') return;
    if (!guardChangeContext()) return;
    const siblings = members
      .filter((m) => m.vai_tro !== 'vo_dau' && m.id_bo === member.id_bo)
      .sort((a, b) => a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));

    const idx = siblings.findIndex((s) => s.id === member.id);
    if (idx === -1) return;
    const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;

    const reordered = [...siblings];
    const tmp = reordered[idx];
    reordered[idx] = reordered[swapIdx];
    reordered[swapIdx] = tmp;

    // Normalize thu_tu 1..N cleanly
    const updates: Member[] = reordered.map((item, i) => ({
      ...item,
      thu_tu: i + 1,
    }));

    await requestCompare(
      updates,
      `Đổi thứ tự anh/em của ${member.ho_ten} (${direction === 'left' ? 'sang trái' : 'sang phải'})`,
    );
  };

  // 1-click "Khớp Đời ngay" for a single member (and any attached wives!)
  const handleQuickFixDoi = async (member: Member) => {
    if (!guardChangeContext()) return;
    const updates: Member[] = [];
    if (member.vai_tro === 'vo_dau' && member.id_chong) {
      const husband = byId.get(member.id_chong);
      if (husband) {
        updates.push({ ...member, doi: husband.doi });
      }
    } else if (member.id_bo) {
      const father = byId.get(member.id_bo);
      if (father) {
        const newDoi = father.doi + 1;
        updates.push({ ...member, doi: newDoi });
        // Also align wives of this member if he is xuat_dinh
        if (member.vai_tro === 'xuat_dinh') {
          for (const w of members) {
            if (w.vai_tro === 'vo_dau' && w.id_chong === member.id && w.doi !== newDoi) {
              updates.push({ ...w, doi: newDoi });
            }
          }
        }
      }
    }
    if (updates.length > 0) {
      await requestCompare(updates, `Sửa lại đời cho ${member.ho_ten}`);
    }
  };

  // "Đã xem lại" cho một ghi chú cần xem lại: thêm câu "Đã xem lại (nguồn)."
  // vào cuối ghi chú, qua màn hình So sánh như mọi lần ghi khác.
  const handleMarkNoteReviewed = async (member: Member) => {
    if (!guardChangeContext()) return;
    await requestCompare(
      [{ ...member, ghi_chu: markNoteReviewed(member.ghi_chu, confirmedBy) }],
      `Đánh dấu đã xem lại ghi chú của ${member.ho_ten}`,
    );
  };

  // Fix ALL generation mismatches across the tree in 1 click (top-down BFS)
  const handleFixAllGenerations = async () => {
    if (!guardChangeContext()) return;
    const working = new Map(members.map((m) => [m.id, { ...m }]));
    const changedIds = new Set<string>();

    // Multi-pass top-down propagation up to 12 levels
    for (let pass = 0; pass < 12; pass++) {
      for (const m of working.values()) {
        if (m.vai_tro !== 'vo_dau' && m.id_bo) {
          const f = working.get(m.id_bo);
          if (f && m.doi !== f.doi + 1) {
            m.doi = f.doi + 1;
            changedIds.add(m.id);
          }
        }
      }
      for (const m of working.values()) {
        if (m.vai_tro === 'vo_dau' && m.id_chong) {
          const h = working.get(m.id_chong);
          if (h && m.doi !== h.doi) {
            m.doi = h.doi;
            changedIds.add(m.id);
          }
        }
      }
    }

    const updates = Array.from(changedIds).map((id) => working.get(id)!);
    if (updates.length > 0) {
      await requestCompare(updates, `Sửa lại đời cho ${updates.length} người`);
    }
  };

  const jumpToWarningOnTree = (w: DataWarning) => {
    setSubMode('VISUAL_TREE');
    setFocusRequest({ memberId: w.memberId, nonce: Date.now() });
  };

  // Màn hẹp cả tab cuộn dọc: tới một người hoặc bắt đầu nối thì đưa cây vào tầm
  // nhìn (máy tính cây luôn ở sẵn đó nên không đổi gì).
  const treeBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (focusRequest || connectingSource) {
      treeBoxRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [focusRequest, connectingSource]);

  const dirtyCount = Object.keys(dirtyEdits).length;

  const saveAllExcelChanges = async () => {
    if (dirtyCount === 0) return;
    if (!guardChangeContext()) return;
    const updates: Member[] = [];
    for (const [id, patch] of Object.entries(dirtyEdits)) {
      const orig = byId.get(id);
      if (!orig) continue;
      updates.push({ ...orig, ...patch } as Member);
    }
    if (updates.length === 0) return;
    setSavingExcel(true);
    try {
      // Mở màn hình So sánh; chỉ xóa ô đã sửa sau khi lưu thành công.
      await requestCompare(updates, `Lưu bảng sửa nhanh (${updates.length} người)`, {
        afterConfirm: () => setDirtyEdits({}),
      });
    } finally {
      setSavingExcel(false);
    }
  };

  const filteredWarningList =
    activeWarningFilter === 'broken_link'
      ? brokenWarnings
      : activeWarningFilter === 'generation_mismatch'
      ? genWarnings
      : activeWarningFilter === 'ocr_warning'
      ? ocrWarnings
      : [];

  return (
    // Màn hẹp: các khối phía trên đã cao hơn màn hình nên cả tab cuộn dọc, cây và
    // bảng có chiều cao riêng (nếu chỉ co giãn thì còn 0px). Cây thấp hơn vùng cuộn để
    // còn chỗ đặt tay cuộn trang. Từ lg: vừa một màn như cũ.
    <div className="flex-1 flex flex-col min-h-0 max-lg:overflow-y-auto bg-[#fdf8ef]">
      {/* 1. Real-time Warning & Action Toolbar */}
      <div className="px-3 sm:px-5 py-2.5 bg-white border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        {/* Three Real-time Warning Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setActiveWarningFilter((cur) => (cur === 'broken_link' ? 'all' : 'broken_link'))
            }
            className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 border transition cursor-pointer ${
              activeWarningFilter === 'broken_link'
                ? 'bg-rose-700 text-white border-rose-800'
                : 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
            }`}
          >
            <span>🔴 Chưa nối / nối sai: {brokenWarnings.length}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveWarningFilter((cur) =>
                cur === 'generation_mismatch' ? 'all' : 'generation_mismatch'
              )
            }
            className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 border transition cursor-pointer ${
              activeWarningFilter === 'generation_mismatch'
                ? 'bg-orange-600 text-white border-orange-700'
                : 'bg-orange-50 text-orange-900 border-orange-300 hover:bg-orange-100'
            }`}
          >
            <span>🟠 Lệch đời: {genWarnings.length}</span>
          </button>

          {genWarnings.length > 0 && (
            <button
              type="button"
              onClick={handleFixAllGenerations}
              className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" /> Sửa đời cho tất cả
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setActiveWarningFilter((cur) => (cur === 'ocr_warning' ? 'all' : 'ocr_warning'))
            }
            className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 border transition cursor-pointer ${
              activeWarningFilter === 'ocr_warning'
                ? 'bg-amber-600 text-white border-amber-700'
                : 'bg-amber-50 text-amber-950 border-amber-300 hover:bg-amber-100'
            }`}
          >
            <span>🟡 Ghi chú cần xem lại: {ocrWarnings.length}</span>
          </button>
        </div>

        {/* Mode Switcher + Add Member + Undo */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndoCompare}
            disabled={undoStack.length === 0}
            className="px-2.5 py-1 rounded-lg border border-stone-300 bg-stone-100 hover:bg-stone-200 disabled:opacity-40 text-stone-800 font-bold inline-flex items-center gap-1 cursor-pointer"
            title={undoStack[0] ? `Hoàn tác: ${undoStack[0].label}` : 'Chưa có thao tác nào để hoàn tác'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>↩ Hoàn tác ({undoStack.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              // Người đầu tiên của gia phả là Đời 1; về sau mặc định theo đời đang
              // lọc ở bảng, không thì theo đời trẻ nhất hiện có (Admin đổi được).
              const newDoi =
                excelDoi !== 'all' ? excelDoi : members.reduce((max, m) => Math.max(max, m.doi), 1);
              const newId = generateNextMemberId(newDoi, 'xuat_dinh');
              onOpenDirectEditModal(
                {
                  id: newId,
                  ho_ten: '',
                  ten_khac: '',
                  vai_tro: 'xuat_dinh',
                  gioi_tinh: 'Nam',
                  doi: newDoi,
                  id_bo: '',
                  id_chong: '',
                  thu_tu: 1,
                  trang_thai: 'con_song',
                  nam_sinh: '',
                  ngay_mat: '',
                  ngay_gio_am: '',
                  thong_tin_chong: '',
                  nghe_nghiep: '',
                  noi_cong_tac: '',
                  hoc_vi: '',
                  hoc_ham: '',
                  giai_thuong: '',
                  so_dien_thoai: '',
                  dia_chi: '',
                  ghi_chu: '',
                  chua_xac_minh: false,
                  id_me: '',
                  loai_con: '',
                  id_bo_de: '',
                  loai_vo: '',
                  xac_nhan: 'chua',
                  xac_nhan_boi: '',
                  xac_nhan_luc: null,
                  version: 1,
                },
                true
              );
            }}
            className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm người
          </button>

          <div className="flex rounded-lg bg-stone-200 p-0.5">
            <button
              type="button"
              onClick={() => setSubMode('VISUAL_TREE')}
              className={`px-2.5 py-1 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                subMode === 'VISUAL_TREE'
                  ? 'bg-red-800 text-white shadow-2xs'
                  : 'text-stone-700 hover:text-stone-950'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" /> Kéo – Ngắt – Nối
            </button>
            <button
              type="button"
              onClick={() => setSubMode('EXCEL_TABLE')}
              className={`px-2.5 py-1 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                subMode === 'EXCEL_TABLE'
                  ? 'bg-red-800 text-white shadow-2xs'
                  : 'text-stone-700 hover:text-stone-950'
              }`}
            >
              <Table className="w-3.5 h-3.5" /> Bảng sửa nhanh
            </button>
          </div>
        </div>
      </div>

      {/* Nhật ký sửa: hai ô bắt buộc cho bảng Excel + nối/ngắt nhánh */}
      <div className="px-3 sm:px-5 py-2 bg-white border-b border-stone-200 text-xs shrink-0">
        <ChangeContextFields
          compact
          editorName={editorName}
          onEditorNameChange={onEditorNameChange}
          confirmedBy={confirmedBy}
          onConfirmedByChange={setConfirmedBy}
        />
      </div>

      {/* Kiểm tra dữ liệu: đếm theo từng loại lỗi, bấm ra danh sách */}
      <DataHealthPanel members={members} onOpenMember={onOpenDirectEditModal} />

      {/* Expandable Warning Drawer when one of the 3 pills is clicked */}
      {activeWarningFilter !== 'all' && (
        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-300 max-h-44 overflow-y-auto shrink-0">
          <div className="flex items-center justify-between mb-1.5 text-xs">
            <strong className="text-amber-950">
              Danh sách chi tiết ({filteredWarningList.length} mục). Bấm vào một dòng để tới người đó
              hoặc sửa ngay:
            </strong>
            <button
              type="button"
              onClick={() => setActiveWarningFilter('all')}
              className="text-stone-600 hover:text-stone-900 font-semibold cursor-pointer"
            >
              Thu gọn ✕
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
            {filteredWarningList.map((w) => {
              const m = byId.get(w.memberId);
              if (!m) return null;
              return (
                <div
                  key={w.id}
                  className="bg-white rounded-lg border border-amber-200 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div
                    onClick={() => jumpToWarningOnTree(w)}
                    className="min-w-0 flex-1 cursor-pointer hover:text-red-800"
                  >
                    <div className="font-bold cat-ngang">
                      [Đời {w.doi}] {w.memberName} ({w.memberId})
                    </div>
                    <div className="text-[11px] text-stone-600 cat-ngang">{w.message}</div>
                    {w.category === 'ocr_warning' && (
                      <div className="text-[11px] text-stone-800 cat-ngang" title={m.ghi_chu}>
                        Ghi chú: {m.ghi_chu}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {w.category === 'ocr_warning' && (
                      <button
                        type="button"
                        onClick={() => handleMarkNoteReviewed(m)}
                        title="Xem lại xong thì bấm: app thêm câu “Đã xem lại” vào cuối ghi chú và cảnh báo này hết"
                        className="px-2 py-0.5 rounded bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Đã xem lại
                      </button>
                    )}
                    {w.category === 'generation_mismatch' && (
                      <button
                        type="button"
                        onClick={() => handleQuickFixDoi(m)}
                        className="px-2 py-0.5 rounded bg-orange-600 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Sửa lại đời
                      </button>
                    )}
                    {w.category === 'broken_link' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSubMode('VISUAL_TREE');
                          setConnectingSource(m);
                        }}
                        className="px-2 py-0.5 rounded bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                      >
                        🔗 Chọn nối
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenDirectEditModal(m)}
                      className="px-2 py-0.5 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold text-[11px] cursor-pointer"
                    >
                      Sửa
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2A. Visual Drag-Cut-Connect Workspace */}
      {subMode === 'VISUAL_TREE' ? (
        <div className="flex-1 max-lg:flex-none flex flex-col lg:flex-row min-h-0">
          {/* Left/Top Tray: Khay Đang ngắt / Chưa nối nhánh */}
          <div className="w-full lg:w-80 bg-white border-b lg:border-b-0 lg:border-r border-stone-200 flex flex-col max-h-56 lg:max-h-full shrink-0">
            <div className="px-3.5 py-2.5 bg-stone-100 border-b border-stone-200 flex items-center justify-between">
              <div className="text-xs font-extrabold text-stone-900 flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-red-700" />
                Chưa nối vào cây ({unlinkedMembers.length})
              </div>
            </div>

            <div className="p-2.5 text-[11px] text-stone-600 bg-amber-50/60 border-b border-amber-200/70">
              <strong>Cách nối nhanh:</strong> trên máy tính, kéo nút <strong>Nối</strong> rồi thả vào ô
              người bố (hoặc người chồng) trên sơ đồ. Trên điện thoại, chạm <strong>Nối</strong> rồi chạm
              ô người đó, hoặc chọn tên ở ô bên dưới rồi bấm <strong>Gắn</strong>.
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {unlinkedMembers.length === 0 ? (
                <div className="text-center py-6 text-xs text-emerald-700 font-semibold flex flex-col items-center gap-1">
                  <CheckCircle2 className="w-5 h-5" />
                  Mọi người đều đã được nối vào cây.
                </div>
              ) : (
                unlinkedMembers.map((u) => {
                  const isConnecting = connectingSource?.id === u.id;
                  const selectedTarget = quickTargetBySource[u.id] || '';

                  return (
                    <div
                      key={u.id}
                      className={`p-2.5 rounded-xl border-2 text-xs space-y-2 ${
                        isConnecting
                          ? 'border-amber-500 bg-amber-50'
                          : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-stone-900">{u.ho_ten}</div>
                          <div className="text-[10px] text-stone-600">
                            Đời {u.doi} •{' '}
                            {u.vai_tro === 'vo_dau'
                              ? 'Vợ / con dâu (cần nối chồng)'
                              : u.vai_tro === 'con_gai'
                              ? 'Con gái (cần nối bố)'
                              : 'Suất đinh (cần nối bố)'}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', u.id);
                              setConnectingSource(u);
                            }}
                            onClick={() =>
                              setConnectingSource((prev) => (prev?.id === u.id ? null : u))
                            }
                            className={`px-2 py-1 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                              isConnecting
                                ? 'bg-amber-500 text-white'
                                : 'bg-red-800 hover:bg-red-900 text-white'
                            }`}
                          >
                            <Link2 className="w-3 h-3" />
                            {isConnecting ? 'Đang nối…' : 'Nối'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDirectEditModal(u)}
                            className="px-2 py-1 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold text-[11px] cursor-pointer"
                          >
                            Sửa
                          </button>
                        </div>
                      </div>

                      {u.ghi_chu && (
                        <div className="text-[10px] text-amber-900 bg-amber-100/70 px-2 py-1 rounded">
                          {u.ghi_chu}
                        </div>
                      )}

                      {/* Direct select fallback for 1-tap connect on mobile without panning */}
                      <div className="flex items-center gap-1">
                        <select
                          value={selectedTarget}
                          onChange={(e) =>
                            setQuickTargetBySource((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                          className="flex-1 min-w-0 px-2 py-1 text-[11px] border border-stone-300 rounded-lg bg-white"
                        >
                          <option value="">
                            -- Chọn người {u.vai_tro === 'vo_dau' ? 'chồng' : 'bố'} --
                          </option>
                          {xuatDinhFathers
                            .filter((f) => f.id !== u.id)
                            .map((f) => (
                              <option key={f.id} value={f.id}>
                                [Đời {f.doi}] {f.ho_ten}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={!selectedTarget}
                          onClick={() => {
                            const target = byId.get(selectedTarget);
                            if (target) handleConnectToTarget(u, target);
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                        >
                          Gắn
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right/Main Interactive Org Chart Canvas in Editable Mode */}
          {/* min-w-0: không có thì cây rộng kéo giãn khung ra ngoài màn hình, "Mở hết" thấy trống */}
          <div
            ref={treeBoxRef}
            className="flex-1 max-lg:flex-none max-lg:h-[50dvh] min-w-0 min-h-0 flex flex-col"
          >
            <OrgChartCanvas
              members={members}
              selectedMemberId={null}
              highlightedMemberId={focusRequest?.memberId ?? null}
              focusedRootId={focusedRootId}
              onSetFocusedRootId={setFocusedRootId}
              onSelectMember={(m) => onOpenDirectEditModal(m)}
              matchingFilterIds={null}
              pendingTargetIds={new Set()}
              warningMemberIds={warningMemberIds}
              focusRequest={focusRequest}
              avatarUrls={avatarUrls}
              editableMode={true}
              viewStorageScope="sua"
              connectingSource={connectingSource}
              onStartConnect={(m) =>
                setConnectingSource((prev) => (prev?.id === m.id ? null : m))
              }
              onCompleteConnectToTarget={(targetRed) => {
                if (connectingSource) {
                  handleConnectToTarget(connectingSource, targetRed);
                }
              }}
              onCutMemberLink={handleCutLink}
              onMoveSiblingOrder={handleMoveSiblingOrder}
              onQuickFixDoi={handleQuickFixDoi}
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 max-lg:flex-none max-lg:h-[85dvh] flex flex-col min-h-0 bg-white">
          {/* 2B. Excel-style Fast Batch Table Editor */}
          {/* Excel Filter & Batch Save Bar */}
          <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={excelSearch}
                  onChange={(e) => setExcelSearch(e.target.value)}
                  placeholder="Tìm theo họ tên, mã, ghi chú…"
                  className="w-full pl-8 pr-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
                />
              </div>

              <select
                value={excelDoi}
                onChange={(e) =>
                  setExcelDoi(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
              >
                <option value="all">Tất cả các đời</option>
                {Array.from(
                  { length: members.reduce((max, m) => Math.max(max, m.doi), 1) },
                  (_, i) => i + 1,
                ).map((d) => (
                  <option key={d} value={d}>
                    Đời {d}
                  </option>
                ))}
              </select>

              <select
                value={excelWarningOnly}
                onChange={(e) => setExcelWarningOnly(e.target.value as any)}
                className="px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
              >
                <option value="none">Tất cả các dòng ({members.length})</option>
                <option value="ocr_warning">🟡 Chỉ dòng có ghi chú cần xem lại ({ocrWarnings.length})</option>
                <option value="broken_link">🔴 Chỉ dòng chưa nối / nối sai ({brokenWarnings.length})</option>
                <option value="generation_mismatch">
                  🟠 Chỉ dòng lệch đời ({genWarnings.length})
                </option>
              </select>

              <span className="text-stone-500">
                Đang hiện <strong>{excelRows.length}</strong> dòng
              </span>
            </div>

            <div className="flex items-center gap-2">
              {dirtyCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDirtyEdits({})}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100 font-semibold cursor-pointer"
                >
                  Bỏ các ô vừa sửa ({dirtyCount})
                </button>
              )}
              <button
                type="button"
                disabled={
                  dirtyCount === 0 ||
                  savingExcel ||
                  !canSaveWithChangeContext(editorName, confirmedBy)
                }
                title={
                  canSaveWithChangeContext(editorName, confirmedBy)
                    ? undefined
                    : changeContextLockReason(editorName, confirmedBy)
                }
                onClick={saveAllExcelChanges}
                className="px-4 py-1.5 rounded-lg bg-red-800 hover:bg-red-900 disabled:opacity-40 text-white font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingExcel ? 'Đang lưu…' : `Lưu ${dirtyCount} dòng đã sửa`}
              </button>
            </div>
          </div>

          {/* Scrollable 22-Column Spreadsheet */}
          <div className="flex-1 overflow-auto">
            <table className="min-w-max w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-stone-800 text-stone-100">
                <tr>
                  <th className="px-2.5 py-2 text-left font-bold border-r border-stone-700">#</th>
                  {EXCEL_EDIT_COLUMNS.map((col) => (
                    <th
                      key={col}
                      className="px-2.5 py-2 text-left font-bold border-r border-stone-700 whitespace-nowrap"
                    >
                      {FIELD_LABELS[col]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {excelRows.map((row, idx) => (
                  <ExcelRow
                    key={row.id}
                    row={row}
                    patch={dirtyEdits[row.id] ?? EMPTY_PATCH}
                    idx={idx}
                    byId={byId}
                    boList={boList}
                    chongList={chongList}
                    wivesByHusband={wivesByHusband}
                    onCell={updateExcelCell}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {compareState && (
        <CompareChangesModal
          key={compareState.nonce}
          open
          title={compareState.label}
          current={compareState.current}
          proposed={compareState.proposed}
          mode={compareState.mode}
          history={compareState.history}
          historyAvailable={compareState.historyAvailable}
          notice={compareState.notice}
          startUnselected={compareState.wholeTreeUndo === true}
          onCancel={() => setCompareState(null)}
          onConfirm={handleConfirmCompare}
        />
      )}
    </div>
  );
};
