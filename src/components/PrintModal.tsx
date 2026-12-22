import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useDialog } from '../hooks/useDialog';
import { X, Printer, Download, Search, BookOpen, Image as ImageIcon } from 'lucide-react';
import type { AppSettings, Member } from '../types/genealogy';
import { checkStatsConsistency, computeDataStats } from '../utils/dataRules.mjs';
import { supabase } from '../lib/supabase';
import { FinalExportSection, type FinalExportReason } from './FinalExportSection';
import { isMobileOrIOS, MOBILE_EXPORT_WARNING } from '../utils/device';
import {
  CanvasExportError,
  canvasToPngBlob,
  countScopeMembers,
  downloadBlob,
  filterMembersForScope,
  findNameMatches,
  getScopeLabel,
  hardPrintPlanInfo,
  listGenerations,
  POSTER_FULL_PX,
  POSTER_HALF_WIDTH_PX,
  posterPlanInfo,
  PRINT_KIND_TITLES,
  renderHardPrintCanvas,
  renderPosterCanvas,
  scopedExportFileName,
  searchBranchRoots,
  type PrintScope,
  type PrintScopeKind,
} from '../utils/printExport';

interface Props {
  open: boolean;
  onClose: () => void;
  members: Member[];
  settings?: AppSettings;
  /** Bản Nâng cấp: member_id → URL ảnh đại diện để in kèm trên ô. */
  avatarUrls?: Map<string, string>;
  /** Mục 4 xuất bản cuối: chỉ Admin; ghi lý do vào nhật ký + exports. */
  isAdmin?: boolean;
  editorName?: string;
  onEditorNameChange?: (name: string) => void;
  onLogFinalExport?: (reasons: FinalExportReason[], fileName: string) => Promise<void>;
  /** Trưởng chi: khi mở hộp in thì chọn sẵn "Theo chi" với gốc chi này. */
  defaultBranchRootId?: string;
  /** Mở "Sách gia phả" khổ A4 (null = cả họ, id = một chi). */
  onOpenBook?: (rootId: string | null) => void;
}

interface PrintEdition {
  id: string;
  created_at: string;
  scope_kind: string;
  scope_label: string;
  people_count: number;
  file_name: string;
}

// Phần in đúng 2 lựa chọn (lệnh CL 012 + bổ sung):
// khổ 120×240 cm đủ đời. Lựa chọn 1 (hàng ngang) được chọn sẵn khi mở hộp in.
type PrintChoice = 'hard' | 'poster';
const PRINT_CHOICES: { id: PrintChoice; title: string; desc: string; fileName: string }[] = [
  {
    id: 'hard',
    title: PRINT_KIND_TITLES.hard,
    desc: 'Mỗi đời một hàng ngang, đường nối đỏ/xanh không chồng nhau — bản in treo nhà thờ họ, khổ 120×240 cm',
    fileName: 'ban-in-gia-pha-120x240.png',
  },
  {
    id: 'poster',
    title: PRINT_KIND_TITLES.poster,
    desc: 'Xếp theo cành, cha nằm giữa trên các con — xem trực quan, khổ 120×240 cm',
    fileName: 'pha-do-truc-quan-120x240.png',
  },
];

const FULL_SIZE_TEXT = `${POSTER_FULL_PX.w}×${POSTER_FULL_PX.h} px`;
const HALF_SIZE_TEXT = `${POSTER_HALF_WIDTH_PX}×${POSTER_HALF_WIDTH_PX / 2} px`;
/** Lời dặn đi kèm bản nửa cỡ: tiệm in phải dùng file đủ cỡ xuất từ máy tính. */
const HALF_SIZE_NOTE = `Bản nửa cỡ chỉ để xem hoặc in thử khổ nhỏ; khi mang ra tiệm in khổ 120×240 cm hãy dùng file đủ cỡ ${FULL_SIZE_TEXT} xuất từ máy tính.`;

/**
 * Nhường trình duyệt vẽ xong một khung hình (để dòng "Đang dựng bản in…" kịp
 * hiện) trước khi chạy bước dựng bố cục đồng bộ có thể mất vài giây.
 */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(() => window.setTimeout(finish, 0));
    // Thẻ trình duyệt đang ẩn thì requestAnimationFrame không chạy.
    window.setTimeout(finish, 150);
  });
}

type DownloadMsg = { kind: 'ok' | 'info' | 'error'; text: string };

const SCOPE_CHOICES: { kind: PrintScopeKind; title: string }[] = [
  { kind: 'poster', title: 'Cả cây' },
  { kind: 'branch', title: 'Theo chi' },
  { kind: 'genRange', title: 'Theo đời' },
];

function formatEditionDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(
    2,
    '0',
  )}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes(),
  ).padStart(2, '0')}`;
}

export function PrintModal({ open, onClose, members, settings, avatarUrls, isAdmin, editorName = '', onEditorNameChange, onLogFinalExport, defaultBranchRootId, onOpenBook }: Props) {
  const titleId = useId();
  const dialogProps = useDialog(open, { onClose, closeOnEsc: false, labelledBy: titleId });
  const [scopeKind, setScopeKind] = useState<PrintScopeKind>('poster');
  const [branchQuery, setBranchQuery] = useState('');
  const [printChoice, setPrintChoice] = useState<PrintChoice>('hard');
  const [branchRootId, setBranchRootId] = useState<string>('');
  const [tuDoi, setTuDoi] = useState<number>(1);
  const [denDoi, setDenDoi] = useState<number>(5);
  const [calligraphyLeft, setCalligraphyLeft] = useState(
    () => localStorage.getItem('gia_pha_thu_phap_trai') ?? '',
  );
  const [calligraphyRight, setCalligraphyRight] = useState(
    () => localStorage.getItem('gia_pha_thu_phap_phai') ?? '',
  );
  const [previewState, setPreviewState] = useState<
    { kind: 'idle' } | { kind: 'loading' } | { kind: 'ready'; width: number; height: number; people: number } | { kind: 'error'; message: string }
  >({ kind: 'idle' });
  const [downloading, setDownloading] = useState(false);
  const onMobile = useMemo(() => isMobileOrIOS(), []);
  const [downloadMsg, setDownloadMsg] = useState<DownloadMsg | null>(null);
  // Hiện nút "Tải bản nửa cỡ" (điện thoại, hoặc sau khi tạo ảnh đủ cỡ thất bại).
  const [offerHalfSize, setOfferHalfSize] = useState(false);
  // Dòng thông tin kỹ thuật của phương án in — chỉ Admin xem.
  const [planInfo, setPlanInfo] = useState('');
  // Mã QR dẫn tới trang gia phả ở góc bản in khổ lớn (mặc định bật).
  const [withQr, setWithQr] = useState(true);
  const [qrSkipped, setQrSkipped] = useState(false);
  const qrUrl = withQr ? `${window.location.origin}/` : undefined;
  const [editions, setEditions] = useState<PrintEdition[]>([]);
  const [editionsNote, setEditionsNote] = useState('');
  const [tabooQuery, setTabooQuery] = useState('');
  const [tabooSearched, setTabooSearched] = useState('');
  const previewRef = useRef<HTMLCanvasElement>(null);
  const renderToken = useRef(0);

  const scope: PrintScope = useMemo(
    () => ({
      kind: scopeKind,
      branchRootId: scopeKind === 'branch' ? branchRootId : undefined,
      tuDoi: scopeKind === 'genRange' ? tuDoi : undefined,
      denDoi: scopeKind === 'genRange' ? denDoi : undefined,
    }),
    [scopeKind, branchRootId, tuDoi, denDoi],
  );

  // Các tổ có thể làm gốc chi (có con, không phải vợ), xếp theo đời rồi thứ tự.
  const branchRoots = useMemo(() => searchBranchRoots(members, '', Number.MAX_SAFE_INTEGER), [members]);
  const branchResults = useMemo(
    () => (open && scopeKind === 'branch' ? searchBranchRoots(members, branchQuery, 30) : []),
    [open, scopeKind, members, branchQuery],
  );
  const generations = useMemo(() => listGenerations(members), [members]);
  const selectedRoot = useMemo(
    () => members.find((m) => m.id === branchRootId),
    [members, branchRootId],
  );
  const selectedRootFather = useMemo(
    () => (selectedRoot?.id_bo ? members.find((m) => m.id === selectedRoot.id_bo)?.ho_ten ?? '' : ''),
    [members, selectedRoot],
  );

  // Trưởng chi mở hộp in: chọn sẵn "Theo chi" với gốc chi của mình.
  useEffect(() => {
    if (open && defaultBranchRootId && members.some((m) => m.id === defaultBranchRootId)) {
      setScopeKind('branch');
      setBranchRootId(defaultBranchRootId);
    }
    // Chỉ áp khi mở hộp in (hoặc đổi người), không ghi đè lựa chọn sau đó của người dùng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultBranchRootId]);

  // Chọn "Theo chi" mà chưa có gốc: lấy người đầu tiên từ đời thứ 2 (đời 1 = cả cây).
  useEffect(() => {
    if (!open) return;
    if (scopeKind === 'branch' && !branchRootId && branchRoots.length > 0) {
      const first = branchRoots.find((r) => r.member.doi > branchRoots[0].member.doi) ?? branchRoots[0];
      setBranchRootId(first.member.id);
    }
  }, [open, scopeKind, branchRootId, branchRoots]);

  // Chọn "Theo đời": hai đầu khoảng phải nằm trong dữ liệu.
  useEffect(() => {
    if (!open || scopeKind !== 'genRange' || generations.length === 0) return;
    if (!generations.some((g) => g.doi === tuDoi)) setTuDoi(generations[0].doi);
    if (!generations.some((g) => g.doi === denDoi)) setDenDoi(generations[generations.length - 1].doi);
  }, [open, scopeKind, tuDoi, denDoi, generations]);

  const scopeCount = useMemo(
    () => (open ? countScopeMembers(members, scope) : 0),
    [open, members, scope],
  );
  const scopeMembers = useMemo(
    () => (open ? filterMembersForScope(members, scope) : []),
    [open, members, scope],
  );
  const scopeReady = scopeMembers.length > 0 && !(scopeKind === 'branch' && !branchRootId);
  const scopeLabel = useMemo(() => {
    if (scopeKind === 'poster' || members.length === 0) return 'Cả cây';
    // "Theo đời": nhãn gốc có đuôi "(khổ 120×240)" để đặt tên file; trên màn
    // hình và trong lịch sử ấn bản chỉ cần "Đời A–B" (khổ giấy đã ghi sẵn).
    if (scopeKind === 'genRange') return tuDoi === denDoi ? `Chỉ Đời ${tuDoi}` : `Đời ${tuDoi}–${denDoi}`;
    return getScopeLabel(scope, members);
  }, [scopeKind, scope, members, tuDoi, denDoi]);
  const choiceInfo = PRINT_CHOICES.find((c) => c.id === printChoice)!;
  const tenHo = settings?.ten_ho;
  const cauDoiTrai = settings?.cau_doi_trai;
  const cauDoiPhai = settings?.cau_doi_phai;

  const loadEditions = useCallback(async () => {
    if (!supabase) {
      setEditionsNote('Bản chạy thử chưa nối máy chủ dữ liệu nên chưa lưu được lịch sử ấn bản.');
      return;
    }
    try {
      const { data, error } = await supabase
        .from('print_editions')
        .select('id, created_at, scope_kind, scope_label, people_count, file_name')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      setEditions((data ?? []) as PrintEdition[]);
      setEditionsNote('');
    } catch (err) {
      // Lỗi kỹ thuật chỉ ghi ra console; người dùng chỉ thấy lời thường.
      console.warn('[in ấn] chưa đọc được lịch sử ấn bản:', err);
      setEditionsNote('Chưa đọc được lịch sử ấn bản. Hãy đóng rồi mở lại hộp In ấn; nếu vẫn vậy thì báo người phụ trách kỹ thuật.');
    }
  }, []);

  /**
   * Ghi một ấn bản vào lịch sử. Chỉ Admin được ghi (máy chủ từ chối người
   * khác), và đây chỉ là việc ghi sổ: lỗi KHÔNG làm hỏng lần tải ảnh, cũng
   * không hiện chữ lỗi kỹ thuật cho người dùng. Trả về false nếu chưa ghi được.
   */
  const recordEdition = useCallback(
    async (row: { scope_kind: string; scope_label: string; people_count: number; file_name: string }) => {
      if (!isAdmin || !supabase) return true;
      try {
        const { error } = await supabase.from('print_editions').insert(row);
        if (error) throw error;
        void loadEditions();
        return true;
      } catch (err) {
        console.warn('[in ấn] chưa ghi được ấn bản vào lịch sử:', err);
        return false;
      }
    },
    [isAdmin, loadEditions],
  );

  useEffect(() => {
    if (open) loadEditions();
  }, [open, loadEditions]);

  // Vẽ ảnh xem trước (tỉ lệ nhỏ) mỗi khi phạm vi đổi.
  useEffect(() => {
    if (!open) return;
    setPlanInfo('');
    if (!scopeReady) {
      renderToken.current++;
      setPreviewState({ kind: 'idle' });
      return;
    }
    const token = ++renderToken.current;
    setPreviewState({ kind: 'loading' });
    let cancelled = false;
    const stale = () => cancelled || token !== renderToken.current;
    (async () => {
      // Dựng bố cục chạy đồng bộ (cây lớn có thể mất vài giây): để dòng
      // "Đang dựng bản in…" hiện ra trước rồi mới bắt đầu.
      await nextPaint();
      if (stale()) return;
      try {
        const res = await (printChoice === 'hard' ? renderHardPrintCanvas : renderPosterCanvas)(scopeMembers, {
          targetWidth: 1200,
          calligraphyLeft,
          calligraphyRight,
          ten_ho: tenHo,
          cau_doi_trai: cauDoiTrai,
          cau_doi_phai: cauDoiPhai,
          qrUrl,
        });
        if (stale()) return;
        setQrSkipped(Boolean(res.qrSkipped));
        const canvas = previewRef.current;
        if (canvas) {
          canvas.width = res.width;
          canvas.height = res.height;
          const ctx = canvas.getContext('2d');
          if (ctx) ctx.drawImage(res.canvas, 0, 0);
        }
        setPreviewState({ kind: 'ready', width: res.width, height: res.height, people: scopeMembers.length });
      } catch (err: unknown) {
        if (stale()) return;
        setPreviewState({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Không vẽ được ảnh xem trước.',
        });
      }
      // Thông tin phương án (đã đo sẵn ở bước trên, không đo lại) — chỉ Admin xem.
      if (isAdmin && !stale()) {
        try {
          setPlanInfo(printChoice === 'hard' ? hardPrintPlanInfo(scopeMembers) : posterPlanInfo(scopeMembers));
        } catch {
          setPlanInfo('');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, scopeReady, scopeMembers, avatarUrls, calligraphyLeft, calligraphyRight, printChoice, tenHo, cauDoiTrai, cauDoiPhai, isAdmin, qrUrl]);

  // Đổi bản in / phạm vi thì lời báo và nút "bản nửa cỡ" của lần tải trước hết đúng.
  useEffect(() => {
    setDownloadMsg(null);
    setOfferHalfSize(false);
  }, [open, printChoice, scope]);

  const handleDownload = async (size: 'full' | 'half' = 'full') => {
    if (size === 'full') {
      // Lệnh 011 bước 2: ảnh đủ cỡ 9600×4800 px điện thoại không tạo được —
      // không thử (dễ treo máy), mời tải bản nửa cỡ để xem.
      if (window.innerWidth < 768) {
        setOfferHalfSize(true);
        setDownloadMsg({
          kind: 'info',
          text: `${choiceInfo.title}: điện thoại không tạo được ảnh đủ cỡ ${FULL_SIZE_TEXT} để mang đi in — hãy xuất trên máy tính. Nếu chỉ cần ảnh để xem hoặc gửi cho con cháu, bấm “Tải bản nửa cỡ” bên dưới.`,
        });
        return;
      }
      // Lệnh 021: máy tính bảng / iOS màn rộng vẫn cho tải nhưng phải xác nhận đã đọc cảnh báo.
      if (onMobile && !window.confirm(`${MOBILE_EXPORT_WARNING}\n\nVẫn tải ảnh trên thiết bị này?`)) {
        return;
      }
    }
    setDownloading(true);
    setDownloadMsg(null);
    try {
      // R8: số liệu sắp in phải khớp members tại lúc in; lệch thì chặn in.
      if (!scopeReady) {
        setDownloadMsg({ kind: 'error', text: 'Phạm vi in đang trống: hãy chọn lại chi hoặc đời.' });
        return;
      }
      const scopeStats = computeDataStats(scopeMembers);
      const r8Issues = checkStatsConsistency(
        members,
        { total: scopeCount, alive: scopeStats.alive, dead: scopeStats.dead },
        scopeMembers,
      );
      if (r8Issues.length > 0) {
        setDownloadMsg({
          kind: 'error',
          text: `Chặn in (R8): ${r8Issues.map((i) => i.message).join(' ')} Hãy tải lại trang để lấy dữ liệu mới nhất.`,
        });
        return;
      }
      // Để nút kịp đổi sang "Đang dựng bản in…" trước khi dựng bố cục đồng bộ.
      await nextPaint();
      const half = size === 'half';
      const rendered = await (printChoice === 'hard' ? renderHardPrintCanvas : renderPosterCanvas)(scopeMembers, {
        targetWidth: half ? POSTER_HALF_WIDTH_PX : undefined,
        calligraphyLeft,
        calligraphyRight,
        ten_ho: tenHo,
        cau_doi_trai: cauDoiTrai,
        cau_doi_phai: cauDoiPhai,
        qrUrl,
      });
      const baseName = scopedExportFileName(choiceInfo.fileName, scope, members);
      const fileName = half ? baseName.replace(/\.png$/i, '-nua-co.png') : baseName;
      const baseLabel = scopeKind === 'poster' ? rendered.label : `${scopeLabel} — ${choiceInfo.title}`;
      // Nén thành file trước; không ra file thì báo lỗi, KHÔNG báo "đã tải".
      const blob = await canvasToPngBlob(rendered.canvas);
      downloadBlob(blob, fileName);
      const recorded = await recordEdition({
        scope_kind: scope.kind,
        scope_label: half ? `${baseLabel} (bản nửa cỡ)` : baseLabel,
        people_count: scopeMembers.length,
        file_name: fileName,
      });
      setOfferHalfSize(false);
      setDownloadMsg({
        kind: 'ok',
        text:
          `Đã tải ${half ? 'bản nửa cỡ' : 'ảnh'} ${fileName} (${rendered.width}×${rendered.height} px, ${scopeMembers.length} người).` +
          (half ? ` ${HALF_SIZE_NOTE}` : '') +
          (recorded ? '' : ' (Lần tải này chưa ghi được vào lịch sử ấn bản.)'),
      });
    } catch (err: unknown) {
      if (err instanceof CanvasExportError && size === 'full') {
        // Thiết bị không đủ bộ nhớ cho ảnh đủ cỡ: nói rõ và mời tải bản nửa cỡ.
        setOfferHalfSize(true);
        setDownloadMsg({
          kind: 'error',
          text: `Chưa tải được ảnh: ${err.message} Bạn có thể bấm “Tải bản nửa cỡ” bên dưới. ${HALF_SIZE_NOTE}`,
        });
      } else if (err instanceof CanvasExportError) {
        setDownloadMsg({
          kind: 'error',
          text: `Chưa tải được ảnh: ${err.message} Hãy mở app trên máy tính để xuất ảnh.`,
        });
      } else {
        setDownloadMsg({
          kind: 'error',
          text: `Chưa tải được ảnh: ${err instanceof Error ? err.message : 'lỗi không rõ.'}`,
        });
      }
    } finally {
      setDownloading(false);
    }
  };

  // Mục 4: xuất bản cuối = PNG đủ đời qua cổng xác nhận (lý do từng
  // người chưa xác nhận ghi vào nhật ký + exports trước khi tải ảnh).
  // Vẽ đúng bản đang chọn ở mục 1 (bản đang xem trước), luôn là cả cây, đủ cỡ.
  const handleFinalExport = async (reasons: FinalExportReason[]) => {
    if (onMobile && !window.confirm(`${MOBILE_EXPORT_WARNING}\n\nVẫn xuất bản cuối trên thiết bị này?`)) {
      throw new Error('Đã dừng xuất: hãy mở app trên máy tính để xuất bản cuối.');
    }
    const finalScope: PrintScope = { kind: 'all' };
    const finalMembers = filterMembersForScope(members, finalScope);
    const scopeStats = computeDataStats(finalMembers);
    const r8Issues = checkStatsConsistency(
      members,
      { total: finalMembers.length, alive: scopeStats.alive, dead: scopeStats.dead },
      finalMembers,
    );
    if (r8Issues.length > 0) {
      throw new Error(`Chặn in (R8): ${r8Issues.map((i) => i.message).join(' ')}`);
    }
    await nextPaint();
    let rendered;
    let blob: Blob;
    try {
      // Cùng tên họ + câu đối Admin đã nhập như nút tải thường.
      rendered = await (printChoice === 'hard' ? renderHardPrintCanvas : renderPosterCanvas)(finalMembers, {
        calligraphyLeft,
        calligraphyRight,
        ten_ho: tenHo,
        cau_doi_trai: cauDoiTrai,
        cau_doi_phai: cauDoiPhai,
        qrUrl,
      });
      // Phải có file thật rồi mới ghi nhật ký "đã xuất bản cuối".
      blob = await canvasToPngBlob(rendered.canvas);
    } catch (err: unknown) {
      if (err instanceof CanvasExportError) {
        throw new Error(`${err.message} Bản cuối phải là ảnh đủ cỡ ${FULL_SIZE_TEXT} — hãy xuất trên máy tính.`);
      }
      throw err;
    }
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const fileName = `gia-pha-ban-cuoi-${ymd}.png`;
    if (onLogFinalExport) await onLogFinalExport(reasons, fileName);
    downloadBlob(blob, fileName);
    const recorded = await recordEdition({
      scope_kind: 'all',
      scope_label: `Bản cuối — ${rendered.label}`,
      people_count: finalMembers.length,
      file_name: fileName,
    });
    setDownloadMsg({
      kind: 'ok',
      text:
        `Đã tải bản cuối ${fileName} (${choiceInfo.title}, ${rendered.width}×${rendered.height} px, ${finalMembers.length} người).` +
        (recorded ? '' : ' (Lần tải này chưa ghi được vào lịch sử ấn bản.)'),
    });
  };

  const tabooResults = useMemo(
    () => (tabooSearched ? findNameMatches(members, tabooSearched) : []),
    [tabooSearched, members],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      onClick={onClose}
    >
      <div
        {...dialogProps}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-stone-200 sticky top-0 bg-white rounded-t-2xl z-10">
          <h2 id={titleId} className="flex items-center gap-2 font-bold text-lg text-red-900">
            <Printer className="w-5 h-5" /> In ấn gia phả
          </h2>
          <button
            type="button"
            className="p-2 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Sách gia phả khổ A4: in máy in thường hoặc lưu PDF gửi con cháu */}
          {onOpenBook && (
            <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
              <h3 className="font-bold text-stone-800 mb-1 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-red-800" /> Sách gia phả khổ A4 (in hoặc lưu PDF)
              </h3>
              <p className="text-sm text-stone-700 mb-3">
                Quyển gia phả đọc như sách: lịch sử họ, phả ký từng đời có số mục để tra, sơ đồ các chi, lịch giỗ, mộ
                phần, bảng vàng. In bằng máy in văn phòng, đóng gáy để ở nhà thờ họ, hoặc lưu PDF gửi con cháu ở xa.
                Không có số điện thoại, địa chỉ.
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenBook(
                    scopeKind === 'branch' && branchRootId
                      ? branchRootId
                      : defaultBranchRootId && members.some((m) => m.id === defaultBranchRootId)
                        ? defaultBranchRootId
                        : null,
                  )
                }
                className="min-h-11 px-4 rounded-xl bg-red-800 hover:bg-red-900 text-white text-base font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-5 h-5" /> Xem và in sách
              </button>
              <p className="text-xs text-stone-600 mt-2">
                {scopeKind === 'branch' && selectedRoot
                  ? `Sẽ mở sách cho chi ${selectedRoot.ho_ten} (đang chọn ở mục 1). Đổi sang cả họ ngay trong màn sách.`
                  : 'Mở sách cả họ; muốn in riêng một chi thì chọn ngay trong màn sách.'}
              </p>
            </section>
          )}

          {/* B1 — Chọn phạm vi + xem trước + tải ảnh */}
          <section>
            <h3 className="font-bold text-stone-800 mb-2 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-red-800" /> 1. Xuất ảnh PNG khổ 120×240 cm
            </h3>
            <p className="text-sm text-stone-600 mb-3">
              Ảnh khổ 120×240 cm, nền rồng + cuốn thư; nam (suất đinh) đỏ, vợ/dâu đen,
              con gái xanh. Chọn phạm vi in (cả cây, một chi, hoặc từ đời nào đến đời nào), rồi chọn một
              trong hai bản dưới đây để mang ra tiệm in khổ lớn.
            </p>
            {onMobile && (
              <div
                role="alert"
                className="mb-3 rounded-xl border-2 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              >
                <b>Lưu ý khi xuất trên điện thoại:</b> {MOBILE_EXPORT_WARNING}
              </div>
            )}
            <div className="mb-3">
              <div className="font-bold text-sm text-stone-800 mb-1">Phạm vi in</div>
              <div className="grid grid-cols-3 gap-2">
                {SCOPE_CHOICES.map((opt) => (
                  <button
                    key={opt.kind}
                    type="button"
                    onClick={() => setScopeKind(opt.kind)}
                    className={`rounded-xl border-2 px-3 py-2 text-base font-bold cursor-pointer transition ${
                      scopeKind === opt.kind
                        ? 'border-red-700 bg-red-50 text-red-900'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    {opt.title}
                  </button>
                ))}
              </div>
              {scopeKind === 'branch' && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
                  <label className="block text-sm font-semibold text-stone-800 mb-1" htmlFor="print-branch-search">
                    Tìm người gốc chi (gõ tên, không cần dấu)
                  </label>
                  <input
                    id="print-branch-search"
                    value={branchQuery}
                    onChange={(e) => setBranchQuery(e.target.value)}
                    placeholder="Ví dụ: duc, nguyen van an…"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base bg-white"
                  />
                  <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
                    {branchResults.length === 0 ? (
                      <div className="px-3 py-2 text-sm text-stone-500">Không có người nào khớp.</div>
                    ) : (
                      branchResults.map(({ member, fatherName }) => (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => setBranchRootId(member.id)}
                          className={`w-full text-left px-3 py-2 text-base cursor-pointer hover:bg-amber-100 ${
                            member.id === branchRootId ? 'bg-red-50 font-bold text-red-900' : 'text-stone-800'
                          }`}
                        >
                          {member.ho_ten} — Đời {member.doi}
                          {fatherName && <span className="text-stone-600"> (con ông/bà {fatherName})</span>}
                        </button>
                      ))
                    )}
                  </div>
                  {branchResults.length >= 30 && (
                    <div className="text-xs text-stone-500 mt-1">Chỉ hiện 30 người đầu — gõ thêm tên để thu hẹp.</div>
                  )}
                  <div className="text-sm text-stone-800 mt-2">
                    Đang chọn:{' '}
                    {selectedRoot ? (
                      <b>
                        Chi {selectedRoot.ho_ten} (Đời {selectedRoot.doi}
                        {selectedRootFather ? `, con ${selectedRootFather}` : ''})
                      </b>
                    ) : (
                      <span className="text-stone-500">chưa chọn</span>
                    )}
                  </div>
                </div>
              )}
              {scopeKind === 'genRange' && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        // Kéo đầu kia theo để "từ" không bao giờ lớn hơn "đến".
                        { id: 'print-tu-doi', label: 'Từ đời', value: tuDoi, pick: (d: number) => { setTuDoi(d); if (d > denDoi) setDenDoi(d); } },
                        { id: 'print-den-doi', label: 'Đến đời', value: denDoi, pick: (d: number) => { setDenDoi(d); if (d < tuDoi) setTuDoi(d); } },
                      ] as const
                    ).map((o) => (
                      <div key={o.id}>
                        <label className="block text-sm font-semibold text-stone-800 mb-1" htmlFor={o.id}>
                          {o.label}
                        </label>
                        <select
                          id={o.id}
                          value={o.value}
                          onChange={(e) => o.pick(Number(e.target.value))}
                          className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base bg-white"
                        >
                          {generations.map((g) => (
                            <option key={g.doi} value={g.doi}>
                              Đời {g.doi} ({g.count} người)
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-stone-600 mt-2">
                    Chỉ in một đời thì chọn hai ô giống nhau. Chia cây thành nhiều tấm thì nên cho hai tấm
                    chung một đời (ví dụ 1–5 và 5–10) để dễ dò từ tấm này sang tấm kia.
                  </p>
                </div>
              )}
              <div className="text-base text-stone-800 mt-2">
                Phạm vi: <b>{scopeLabel}</b> — <b>{scopeCount} người</b>
              </div>
              {scopeKind !== 'poster' && !scopeReady && (
                <div className="text-sm text-red-700 mt-1">
                  {scopeKind === 'branch' ? 'Hãy chọn người gốc chi.' : 'Khoảng đời này chưa có ai để in.'}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {PRINT_CHOICES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPrintChoice(opt.id)}
                  className={`text-left rounded-xl border-2 px-3 py-2 cursor-pointer transition ${
                    printChoice === opt.id
                      ? 'border-red-700 bg-red-50'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  <div className="font-bold text-sm text-stone-900">{opt.title}</div>
                  <div className="text-xs text-stone-600">{opt.desc}</div>
                  <div className="text-xs font-semibold text-red-800 mt-1">{scopeCount} người</div>
                </button>
              ))}
            </div>
            <div className="text-sm text-stone-700 mb-2">
              Đang chọn: <b>{choiceInfo.title}</b> — khổ 120×240 cm{scopeKind === 'poster' ? ' đủ đời' : ` — ${scopeLabel}`} — <b>{scopeCount} người</b>
            </div>
            {isAdmin && planInfo && <div className="text-xs text-stone-500 mb-2">{planInfo}</div>}
            <label className="flex items-center gap-3 min-h-[44px] mb-2 text-base text-stone-800 cursor-pointer">
              <input
                type="checkbox"
                checked={withQr}
                onChange={(e) => setWithQr(e.target.checked)}
                className="w-5 h-5 accent-red-800"
              />
              In mã QR dẫn tới trang gia phả
            </label>
            {withQr && qrSkipped && previewState.kind === 'ready' && (
              <div className="text-sm text-amber-800 mb-2" role="status">
                Bản in này kín chỗ nên không có chỗ đặt mã QR. Mã QR được bỏ qua.
              </div>
            )}
            <div className="rounded-xl border border-stone-200 bg-[#f7ead0] overflow-auto max-h-[46vh]">
              {previewState.kind === 'loading' && (
                <div className="p-8 text-center text-sm text-stone-600" role="status">
                  Đang dựng bản in… (cây lớn có thể mất vài giây)
                </div>
              )}
              {previewState.kind === 'error' && (
                <div className="p-6 text-left text-sm text-red-700 leading-relaxed" role="alert">{previewState.message}</div>
              )}
              <canvas
                ref={previewRef}
                className={`w-full h-auto block ${previewState.kind === 'ready' ? '' : 'hidden'}`}
              />
            </div>
            {previewState.kind === 'ready' && (
              <div className="text-xs text-stone-500 mt-1">
                Xem trước {previewState.width}×{previewState.height} px — ảnh tải về đủ cỡ{' '}
                {FULL_SIZE_TEXT} (in khổ 120×240 cm).
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleDownload('full')}
              disabled={downloading || previewState.kind === 'loading' || !scopeReady}
              className="mt-3 px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Đang dựng bản in…' : `Tải ảnh PNG — ${scopedExportFileName(choiceInfo.fileName, scope, members)}`}
            </button>
            {downloadMsg && (
              <div
                role={downloadMsg.kind === 'error' ? 'alert' : 'status'}
                className={`text-sm mt-2 leading-relaxed ${
                  downloadMsg.kind === 'error'
                    ? 'text-red-700 font-semibold'
                    : downloadMsg.kind === 'ok'
                      ? 'text-emerald-800'
                      : 'text-stone-700'
                }`}
              >
                {downloadMsg.text}
              </div>
            )}
            {offerHalfSize && scopeReady && (
              <button
                type="button"
                onClick={() => void handleDownload('half')}
                disabled={downloading || previewState.kind === 'loading'}
                className="mt-2 px-4 py-2 rounded-xl border-2 border-red-800 bg-white hover:bg-red-50 disabled:opacity-50 text-red-900 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {downloading ? 'Đang dựng bản in…' : `Tải bản nửa cỡ (${HALF_SIZE_TEXT})`}
              </button>
            )}
          </section>



          {isAdmin && onEditorNameChange && (
            <FinalExportSection
              members={members}
              buttonLabel="Xuất bản cuối (PNG đủ đời)"
              editorName={editorName}
              onEditorNameChange={onEditorNameChange}
              onProceed={handleFinalExport}
            />
          )}

          {/* B2 — Lịch sử ấn bản */}
          <section>
            <h3 className="font-bold text-stone-800 mb-2 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-red-800" /> 2. Lịch sử ấn bản (chu kỳ 5–10 năm)
            </h3>
            <p className="text-sm text-stone-600 mb-2">
              Mỗi lần Admin tải ảnh sẽ lưu 1 ấn bản (ngày in + phạm vi + số người) để lần in sau
              đối chiếu xem đã thêm/bớt ai, sửa gì.
            </p>
            {isAdmin && editionsNote && <div className="text-sm text-amber-700 mb-2">{editionsNote}</div>}
            {editions.length === 0 ? (
              <div className="text-sm text-stone-500">Chưa có ấn bản nào.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-stone-500 border-b border-stone-200">
                      <th className="py-1.5 pr-2 font-semibold">Ngày in</th>
                      <th className="py-1.5 pr-2 font-semibold">Phạm vi</th>
                      <th className="py-1.5 pr-2 font-semibold">Số người</th>
                      <th className="py-1.5 font-semibold">Tên file</th>
                    </tr>
                  </thead>
                  <tbody>
                    {editions.map((e) => (
                      <tr key={e.id} className="border-b border-stone-100">
                        <td className="py-1.5 pr-2 whitespace-nowrap">{formatEditionDate(e.created_at)}</td>
                        <td className="py-1.5 pr-2">{e.scope_label}</td>
                        <td className="py-1.5 pr-2">{e.people_count}</td>
                        <td className="py-1.5 text-stone-500 break-all">{e.file_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* B3 — Tra cứu phạm húy */}
          <section>
            <h3 className="font-bold text-stone-800 mb-2 flex items-center gap-2">
              <Search className="w-4 h-4 text-red-800" /> 3. Tra cứu phạm húy (đặt tên cho con)
            </h3>
            <p className="text-sm text-stone-600 mb-2">
              Nhập tên định đặt cho con — app kiểm tra tên gọi có trùng với bề trên nào
              không, so cả tên húy / tên khác (so không dấu). Trùng tên bề trên thì nên
              tránh theo tục lệ.
            </p>
            <div className="flex gap-2">
              <input
                value={tabooQuery}
                onChange={(e) => setTabooQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setTabooSearched(tabooQuery);
                }}
                placeholder="Ví dụ: Mẫu Văn Chính…"
                className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => setTabooSearched(tabooQuery)}
                className="px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white text-sm font-bold cursor-pointer"
              >
                Kiểm tra
              </button>
            </div>
            {tabooSearched && (
              <div className="mt-3">
                {tabooResults.length === 0 ? (
                  <div className="text-sm text-emerald-700 font-semibold">
                    Không trùng tên gọi với ai trong họ — tên “{tabooSearched}” dùng được.
                  </div>
                ) : (
                  <div>
                    <div className="text-sm text-red-700 font-semibold mb-1">
                      Trùng tên với {tabooResults.length} người — nên tránh:
                    </div>
                    <ul className="text-sm space-y-1">
                      {tabooResults.map(({ member, givenName, fromAltName }) => (
                        <li key={member.id} className="flex flex-wrap gap-x-2">
                          <span className="font-bold">{member.ho_ten}</span>
                          <span className="text-stone-600">
                            ({fromAltName ? `tên khác: ${member.ten_khac}` : `tên gọi: ${givenName}`} • Đời {member.doi} • Thứ {member.thu_tu}
                            {member.trang_thai === 'da_mat' ? ' • Đã mất' : ' • Còn sống'})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
