import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Database,
  Filter,
  FolderTree,
  History,
  KeyRound,
  MapPin,
  Printer,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { AdminBranchEditorTab } from './components/AdminBranchEditorTab';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SITE_TITLE, SITE_TITLE_SENTENCE } from './siteTitle';
import { AdminDirectEditModal } from './components/AdminDirectEditModal';
import { ApprovalQueueModal } from './components/ApprovalQueueModal';
import {
  AdminBackupModal,
  LoginModal,
  PwaInstallModal,
} from './components/AuthAndBackupModal';
import { KinshipModal } from './components/KinshipModal';
import { LunarCalendarModal, type LunarCalendarTab } from './components/LunarCalendarModal';
import { VanKhanModal, type VanKhanRequest } from './components/VanKhanModal';
import { GioCountdown } from './components/GioCountdown';
import { MemberDetailDrawer } from './components/MemberDetailDrawer';
import { ChangeHistoryModal, formatChangeTime } from './components/ChangeHistory';
import { OrgChartCanvas } from './components/OrgChartCanvas';
import { PrintModal } from './components/PrintModal';
import { ProposalModal } from './components/ProposalModal';
import { StatisticsModal } from './components/StatisticsModal';
import { ConfirmationPage } from './components/ConfirmationPage';
import { ConfirmationListModal } from './components/ConfirmationListModal';
import {
  AuthLoadingScreen,
  LockedScreen,
  PendingApprovalScreen,
  SignInScreen,
} from './components/AccountScreens';
import { AccountsModal } from './components/AccountsModal';
import { QuyHoModal } from './components/QuyHoModal';
import { EditorIdentityContext } from './lib/editorIdentity';
import type { FinalExportReason } from './components/FinalExportSection';
import { SymbolLegend } from './components/SymbolBadges';
import { TreeControlActions, TreeDisplayControls } from './components/TreeDisplayControls';
import { useGenealogyStore } from './hooks/useGenealogyStore';
import { CsvColumnKey, FIELD_LABELS, Member, MemberChange } from './types/genealogy';
import { branchMemberIds } from './utils/branchScope';
import { searchPeople } from './utils/search';
import { isCreateRequest } from './utils/confirmation';
import { isMartyr } from './utils/dataRules.mjs';
import { detectDataWarnings, hasOcrWarningText } from './utils/genealogyRules';
import { motherConfirmNote } from './utils/motherProposal';
import { daysLeftLabel, upcomingAnniversaries } from './utils/lunar';
import { ngayCungSapToi } from './utils/ngayCung';
import { useGraves } from './lib/graves';
import { GraveListModal } from './components/GraveListModal';
import { FamilyHistoryModal } from './components/FamilyHistoryModal';
import { AdminSystemBanner } from './components/AdminSystemBanner';

/** Thành viên thường: không quản lý chi nào (sổ quỹ chỉ cho xem). */
const NO_BRANCH: Set<string> = new Set();

export function App() {
  const store = useGenealogyStore();

  // Main workspace tab: ORG_CHART vs ADMIN_BRANCH_EDITOR (Admin only!)
  const [activeTab, setActiveTab] = useState<'ORG_CHART' | 'ADMIN_EDITOR'>('ORG_CHART');

  // Header starts collapsed so the tree gets the screen (esp. on phones);
  // tap the down arrow to expand when needed. Choice persists (key v2).
  const [headerCollapsed, setHeaderCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gia_pha_header_collapsed_v2');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  // Chữ to: phóng cỡ chữ cả ứng dụng (lưu trên máy) cho người lớn tuổi dễ đọc.
  const [chuTo, setChuTo] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gia_pha_chu_to_v1') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('chu-to', chuTo);
    try {
      localStorage.setItem('gia_pha_chu_to_v1', chuTo ? '1' : '0');
    } catch {
      /* ignore storage errors */
    }
  }, [chuTo]);
  const toggleHeaderCollapsed = () => {
    setHeaderCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('gia_pha_header_collapsed_v2', next ? '1' : '0');
      } catch {
        /* ignore storage errors */
      }
      return next;
    });
  };

  // If user logs out of admin while inside ADMIN_EDITOR, return to ORG_CHART
  useEffect(() => {
    if (store.role !== 'admin' && activeTab === 'ADMIN_EDITOR') {
      setActiveTab('ORG_CHART');
    }
  }, [activeTab, store.role]);

  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);

  const [filterDoi, setFilterDoi] = useState<number | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'con_song' | 'da_mat'>('all');
  const [filterAcademic, setFilterAcademic] = useState<'all' | 'hoc_vi' | 'liet_sy'>('all');
  const [filterNeedsCheck, setFilterNeedsCheck] = useState<boolean>(false);
  const [showFilterBar, setShowFilterBar] = useState<boolean>(false);
  const [showFilteredResultsDrawer, setShowFilteredResultsDrawer] = useState<boolean>(false);

  // Selected / Focused states on Org Chart
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [highlightedMemberId, setHighlightedMemberId] = useState<string | null>(null);
  const [focusedRootId, setFocusedRootId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ memberId: string; nonce: number } | null>(
    null
  );

  // Modals state
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [lunarModalOpen, setLunarModalOpen] = useState(false);
  const [lunarTab, setLunarTab] = useState<LunarCalendarTab>('gio');
  // Văn khấn tự điền: null = đóng; có giá trị = mở với bài / người / ngày đã chọn.
  const [vanKhanRequest, setVanKhanRequest] = useState<VanKhanRequest | null>(null);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [graveListOpen, setGraveListOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Mộ phần: tải khi đã đăng nhập vào database thật (bản chạy thử không có).
  const graves = useGraves(store.isSupabaseConfigured && store.role !== 'guest');
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [quyHoOpen, setQuyHoOpen] = useState(false);
  const [kinshipModalOpen, setKinshipModalOpen] = useState(false);
  const [kinshipInitialMember, setKinshipInitialMember] = useState<Member | null>(null);
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  // Lệnh 016: danh sách "Xác nhận: X / tổng" cho mọi người đã đăng nhập.
  const [confirmationListOpen, setConfirmationListOpen] = useState(false);
  // Mục 4: link theo chi /xac-nhan/<id> (SPA, cấu hình triển khai đã rewrite mọi
  // đường dẫn về index.html) — vẫn qua cổng mật khẩu Thành viên ở dưới.
  const confirmationRootId = useMemo(() => {
    const match = window.location.pathname.match(/^\/xac-nhan\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
  }, []);
  const [changeHistoryModalOpen, setChangeHistoryModalOpen] = useState(false);
  const [proposalState, setProposalState] = useState<{
    open: boolean;
    member: Member | null;
    mode: 'edit' | 'add_child' | 'add_spouse';
    /** Gửi từ trang xác nhận theo chi: type='xac_nhan', ẩn SĐT/địa chỉ. */
    fromConfirmation?: boolean;
    senderName?: string;
    senderRelation?: string;
  }>({
    open: false,
    member: null,
    mode: 'edit',
  });
  const [accountsModalOpen, setAccountsModalOpen] = useState(false);
  const [directEditState, setDirectEditState] = useState<{
    open: boolean;
    member: Member | null;
    isNew: boolean;
  }>({
    open: false,
    member: null,
    isNew: false,
  });

  // PWA beforeinstallprompt capture
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [pwaModalOpen, setPwaModalOpen] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Tài khoản dùng chung: dải hướng dẫn ngắn, ẩn được trong lượt xem này.
  const [sharedGuideDismissed, setSharedGuideDismissed] = useState(false);

  // Phím Esc đóng bảng đang xem (chỉ các bảng để XEM; bảng đang gõ nội dung
  // như gửi đề xuất, sửa trực tiếp thì không đóng để khỏi mất chữ đang gõ).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const formOpen =
        proposalState.open ||
        directEditState.open ||
        approvalModalOpen ||
        accountsModalOpen ||
        backupModalOpen ||
        printModalOpen;
      if (formOpen) return;
      if (loginModalOpen) setLoginModalOpen(false);
      else if (pwaModalOpen) setPwaModalOpen(false);
      else if (kinshipModalOpen) setKinshipModalOpen(false);
      else if (changeHistoryModalOpen) setChangeHistoryModalOpen(false);
      else if (confirmationListOpen) setConfirmationListOpen(false);
      else if (statsModalOpen) setStatsModalOpen(false);
      else if (lunarModalOpen) setLunarModalOpen(false);
      else if (searchDropdownOpen) setSearchDropdownOpen(false);
      else if (selectedMemberId) setSelectedMemberId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    accountsModalOpen,
    approvalModalOpen,
    backupModalOpen,
    changeHistoryModalOpen,
    confirmationListOpen,
    directEditState.open,
    kinshipModalOpen,
    loginModalOpen,
    lunarModalOpen,
    printModalOpen,
    proposalState.open,
    pwaModalOpen,
    searchDropdownOpen,
    selectedMemberId,
    statsModalOpen,
  ]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-search-wrap]')) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectedMember = useMemo(
    () => (selectedMemberId ? store.members.find((m) => m.id === selectedMemberId) ?? null : null),
    [selectedMemberId, store.members]
  );

  // Real-time warnings
  const warnings = useMemo(() => detectDataWarnings(store.members), [store.members]);
  const warningMemberIds = useMemo(() => new Set(warnings.map((w) => w.memberId)), [warnings]);

  // Người đang có đề xuất chờ duyệt. Đề xuất THÊM người mới chưa có thẻ trên
  // cây nên đánh dấu vào bố / chồng của người sắp được thêm.
  const pendingTargetIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of store.pendingOnly) {
      if (!isCreateRequest(r)) {
        ids.add(r.target_id);
        continue;
      }
      const parent = r.changes?.id_bo?.new || r.changes?.id_chong?.new;
      if (typeof parent === 'string' && parent.trim()) ids.add(parent.trim());
    }
    return ids;
  }, [store.pendingOnly]);

  // Tìm nhanh: không cần dấu, không cần đúng thứ tự từ; người khớp tên
  // (hoặc tên khác) xếp trước người chỉ khớp nhờ năm sinh, ghi chú…
  const searchResults = useMemo(
    () =>
      searchPeople(
        store.members,
        searchQuery,
        (m) => [m.id, m.nam_sinh, m.ngay_gio_am, m.nghe_nghiep, m.dia_chi, m.ghi_chu],
        25,
      ),
    [searchQuery, store.members],
  );

  // Multi-criteria Filter calculation
  const isAnyFilterActive =
    filterDoi !== 'all' ||
    filterStatus !== 'all' ||
    filterAcademic !== 'all' ||
    filterNeedsCheck;

  const filteredMembers = useMemo(() => {
    if (!isAnyFilterActive) return [];
    return store.members.filter((m) => {
      if (filterDoi !== 'all' && m.doi !== filterDoi) return false;
      if (filterStatus !== 'all' && m.trang_thai !== filterStatus) return false;
      if (filterAcademic === 'hoc_vi' && !m.hoc_vi.trim() && !m.hoc_ham.trim()) return false;
      if (filterAcademic === 'liet_sy' && !isMartyr(m)) return false;
      if (filterNeedsCheck && !warningMemberIds.has(m.id) && !hasOcrWarningText(m.ghi_chu)) {
        return false;
      }
      return true;
    });
  }, [
    filterAcademic,
    filterDoi,
    filterNeedsCheck,
    filterStatus,
    isAnyFilterActive,
    store.members,
    warningMemberIds,
  ]);

  const matchingFilterIds = useMemo(
    () => (isAnyFilterActive ? new Set(filteredMembers.map((m) => m.id)) : null),
    [filteredMembers, isAnyFilterActive]
  );

  const jumpAndFocusMember = (member: Member, openDrawer = true) => {
    setActiveTab('ORG_CHART');
    // Đang xem riêng một nhánh mà người cần tới nằm ngoài nhánh đó thì thoát
    // xem riêng; người trong chính nhánh đang xem thì giữ nguyên.
    if (focusedRootId && !branchMemberIds(store.members, [focusedRootId]).has(member.id)) {
      setFocusedRootId(null);
    }
    setHighlightedMemberId(member.id);
    setFocusRequest({ memberId: member.id, nonce: Date.now() });
    if (openDrawer) {
      setSelectedMemberId(member.id);
    }
    setTimeout(() => {
      setHighlightedMemberId((cur) => (cur === member.id ? null : cur));
    }, 3500);
  };

  const resetFilters = () => {
    setFilterDoi('all');
    setFilterStatus('all');
    setFilterAcademic('all');
    setFilterNeedsCheck(false);
    setShowFilteredResultsDrawer(false);
  };

  // Bản Nâng cấp: nhắc giỗ trong app — giỗ (âm lịch) trong 30 ngày tới.
  const upcomingGio = useMemo(() => {
    if (store.role === 'guest') return [];
    // Nhắc giỗ cá nhân: đã chọn danh sách thì banner chỉ hiện giỗ đã chọn;
    // chưa chọn ai thì hiện tất cả như cũ.
    // Chỉ nhắc giỗ người đã mất (người ghi "còn sống" mà lỡ có ngày giỗ thì
    // hiện ở cảnh báo dữ liệu, không nhắc).
    const deceased = store.members.filter((m) => m.trang_thai === 'da_mat');
    const pool =
      store.gioSelectedIds.length > 0
        ? deceased.filter((m) => store.gioSelectedIds.includes(m.id))
        : deceased;
    return upcomingAnniversaries(pool, 30);
  }, [store.gioSelectedIds, store.members, store.role]);
  // Ngày cúng gần nhất (Rằm, mùng Một, lễ tiết) trong 30 ngày: chip nhỏ ở khung nhắc giỗ.
  const nextNgayCung = useMemo(() => ngayCungSapToi(new Date(), { days: 30 })[0] ?? null, []);
  const [gioBannerDismissed, setGioBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gia_pha_gio_banner_dismissed') === new Date().toDateString();
    } catch {
      return false;
    }
  });
  const dismissGioBanner = () => {
    setGioBannerDismissed(true);
    try {
      localStorage.setItem('gia_pha_gio_banner_dismissed', new Date().toDateString());
    } catch {
      /* ignore */
    }
  };
  // Điện thoại: danh sách giỗ xổ xuống + panel "Hướng dẫn hiển thị" xổ xuống.
  const [gioListOpen, setGioListOpen] = useState(false);
  const [displayGuideOpen, setDisplayGuideOpen] = useState(false);
  // 3 thao tác mở/thu cây do OrgChartCanvas đăng ký (một nguồn trạng thái).
  const [treeActions, setTreeActions] = useState<TreeControlActions | null>(null);
  const registerTreeControls = React.useCallback((actions: TreeControlActions | null) => {
    setTreeActions(actions);
  }, []);


  // Ô tìm kiếm dùng chung: màn rộng nằm trong header, điện thoại nằm ngoài
  // header bên phải nút "Hướng dẫn hiển thị" — một trạng thái duy nhất.
  const renderSearchBox = (variant: 'header' | 'mobile', wrapClassName: string) => (
    <div data-search-wrap className={wrapClassName}>
      <Search
        className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
          variant === 'header' ? 'text-amber-200/70' : 'text-amber-900/50'
        }`}
      />
      <input
        type="text"
        value={searchQuery}
        onFocus={() => {
          setSearchDropdownOpen(true);
          setDisplayGuideOpen(false);
        }}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          setSearchDropdownOpen(true);
        }}
        placeholder="Tìm họ tên, năm sinh, ngày giỗ…"
        aria-label="Tìm người trong gia phả"
        className={
          variant === 'header'
            ? 'w-full pl-9 pr-8 py-1.5 rounded-xl bg-red-950/70 border border-amber-300/35 text-xs sm:text-sm text-white placeholder:text-amber-200/55 focus:outline-none focus:ring-2 focus:ring-amber-400'
            : 'w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-amber-300 text-base text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-400'
        }
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          aria-label="Xóa ô tìm kiếm"
          className={`absolute right-1 top-1/2 -translate-y-1/2 p-1.5 cursor-pointer ${
            variant === 'header'
              ? 'text-amber-200/70 hover:text-white'
              : 'text-stone-400 hover:text-stone-700'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      {searchDropdownOpen && searchQuery.trim() && (
        <div
          className={`absolute mt-1.5 bg-white text-stone-900 rounded-xl shadow-2xl border border-stone-200 max-h-72 overflow-y-auto z-50 divide-y divide-stone-100 ${
            variant === 'header'
              ? 'left-0 right-0'
              : 'right-0 w-[min(22rem,calc(100vw-1.5rem))]'
          }`}
        >
          {searchResults.length === 0 ? (
            <div className="p-3 text-xs text-stone-500 text-center">
              Không tìm thấy ai khớp với "{searchQuery.trim()}"
            </div>
          ) : (
            searchResults.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSearchDropdownOpen(false);
                  jumpAndFocusMember(m, true);
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-stone-900 cat-ngang">
                    {m.ho_ten}
                    {m.ten_khac && <span className="font-normal italic text-stone-600"> ({m.ten_khac})</span>}
                  </div>
                  <div className="text-[11px] text-stone-500 cat-ngang">
                    Đời {m.doi}
                    {m.nam_sinh ? ` • Sinh: ${m.nam_sinh}` : ''}
                    {m.ngay_gio_am ? ` • Giỗ: ${m.ngay_gio_am} (âm lịch)` : ''}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    m.vai_tro === 'xuat_dinh'
                      ? 'bg-red-100 text-red-800'
                      : m.vai_tro === 'vo_dau'
                        ? 'bg-stone-200 text-stone-800'
                        : 'bg-sky-100 text-sky-800'
                  }`}
                >
                  {m.vai_tro === 'xuat_dinh'
                    ? 'Suất đinh'
                    : m.vai_tro === 'vo_dau'
                      ? 'Vợ / dâu'
                      : 'Con gái'}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );

  const generationsList = useMemo(() => {
    const set = new Set(store.members.map((m) => m.doi));
    return Array.from(set).sort((a, b) => a - b);
  }, [store.members]);

  // Summary counts shown in the header
  const summaryCounts = useMemo(() => {
    let alive = 0;
    let deceased = 0;
    let martyrs = 0;
    for (const m of store.members) {
      if (m.trang_thai === 'da_mat') deceased += 1;
      else alive += 1;
      if (isMartyr(m)) martyrs += 1;
    }
    return { alive, deceased, martyrs };
  }, [store.members]);

  // Mục 4 xuất bản cuối (PNG/CSV): ghi lý do vào nhật ký + bảng exports.
  const logFinalExport = async (reasons: FinalExportReason[], fileName: string) => {
    await store.logFinalExportReasons(reasons, store.editorName);
    await store.recordExport({
      fileName,
      peopleCount: store.members.length,
      changesCount: 0,
      exportedBy: store.editorName.trim(),
      note:
        reasons.length === 0
          ? 'Xuất bản cuối: toàn họ đã xác nhận đủ.'
          : `Xuất bản cuối, người chưa xác nhận kèm lý do: ${reasons
              .map((r) => `${r.hoTen}: ${r.reason}`)
              .join(' | ')}`,
    });
  };

  // Một khung thông báo dùng chung cho mọi màn hình.
  // Thông báo hiện ở phía TRÊN màn hình: các nút chính (Gửi đề xuất, Lưu,
  // Duyệt…) đều nằm ở phía dưới, để ở dưới thì thông báo che mất nút trên
  // điện thoại. Bấm vào thông báo để ẩn ngay.
  /** Số đề xuất đang chờ mà tài khoản này được duyệt. */
  const pendingReviewCount = store.reviewRequests.filter((r) => r.status === 'PENDING').length;

  const toastNode = store.toast ? (
    <div
      role={store.toast.tone === 'error' ? 'alert' : 'status'}
      onClick={store.dismissToast}
      title="Bấm để ẩn thông báo"
      className={`fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl shadow-xl border text-sm font-bold w-max max-w-[92vw] leading-snug cursor-pointer ${
        store.toast.tone === 'error'
          ? 'bg-rose-900 text-white border-rose-400'
          : store.toast.tone === 'info'
            ? 'bg-stone-900 text-amber-100 border-amber-400/50'
            : 'bg-emerald-900 text-white border-emerald-400'
      }`}
    >
      {store.toast.message}
    </div>
  ) : null;

  // Tên các ông tổ chi mà tài khoản trưởng chi đang quản lý.
  const myBranchRootNames = (store.account?.branch_roots ?? []).map(
    (id) => store.members.find((m) => m.id === id)?.ho_ten ?? id,
  );

  // Cổng đăng nhập (tài khoản cá nhân): chưa có quyền đọc thì không thấy
  // dữ liệu nào. Đã đăng nhập nhưng chờ duyệt / bị khóa thì có màn riêng.
  // Chạy không Supabase (bản thử trên máy) vẫn dùng cổng mật khẩu cũ.
  if (store.role === 'guest' && store.isSupabaseConfigured) {
    if (!store.authReady) return <AuthLoadingScreen />;
    if (store.account?.status === 'cho_duyet') {
      return (
        <PendingApprovalScreen
          account={store.account}
          onSaveIntro={store.updateMyIntro}
          onRefresh={store.refreshAccount}
          onLogout={() => void store.logout()}
        />
      );
    }
    if (store.account?.status === 'khoa') {
      return <LockedScreen account={store.account} onLogout={() => void store.logout()} />;
    }
    return (
      <>
        <SignInScreen
          onGoogle={store.loginWithGoogle}
          googleEnabled={store.googleLoginAvailable === true}
          onSendEmail={store.sendEmailLogin}
          onVerifyCode={store.verifyEmailCode}
          sharedEnabled={store.sharedLoginAvailable}
          onSharedLogin={(password) => store.loginWithPassword(password, false)}
          nameLoginEnabled={store.loginNamesAvailable}
          onNameLogin={store.loginWithUsername}
          adminPasswordEnabled={store.adminPasswordLoginAvailable}
          onOpenAdminPassword={() => setLoginModalOpen(true)}
        />
        <LoginModal
          open={loginModalOpen}
          currentRole={store.role}
          showPasswordForm={store.adminPasswordLoginAvailable}
          onLogin={store.loginWithPassword}
          onLogout={store.logout}
          onClose={() => setLoginModalOpen(false)}
        />
        {toastNode}
      </>
    );
  }

  if (store.role === 'guest') {
    return (
      <div className="h-dvh w-screen flex flex-col items-center justify-center overflow-hidden bg-[#f7ead0] text-stone-900 px-4">
        <div className="relative w-full max-w-xl">
          <img
            src="/images/ui-title-banner.png"
            alt={SITE_TITLE_SENTENCE}
            className="w-full h-auto rounded-xl shadow-lg border-2 border-amber-700/40"
          />
        </div>
        <div className="mt-6 max-w-md w-full bg-white/85 backdrop-blur border border-amber-900/25 rounded-2xl shadow-xl p-6 text-center">
          <h1 className="font-display font-bold text-xl text-red-900">Bản chạy thử</h1>
          <p className="mt-2 text-sm text-stone-600 leading-relaxed">
            Đây là bản chạy thử trên máy, chưa nối với máy chủ gia phả. Dữ liệu
            bạn sửa chỉ lưu trong trình duyệt này, người khác không thấy.
          </p>
          <button
            type="button"
            onClick={() => void store.loginWithPassword('', true).catch(() => undefined)}
            className="mt-4 w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-sm shadow cursor-pointer transition"
          >
            Vào xem bản chạy thử
          </button>
        </div>
        {toastNode}
      </div>
    );
  }

  // Không tải được gia phả (mất mạng, máy chủ lỗi): báo rõ và cho thử lại,
  // không để người xem tưởng gia phả trống.
  if (store.loadError && store.members.length === 0) {
    return (
      <div className="h-dvh w-screen flex flex-col items-center justify-center bg-[#f7ead0] text-stone-900 px-4">
        <div className="max-w-md w-full bg-white/90 border border-amber-900/25 rounded-2xl shadow-xl p-6 text-center">
          <h1 className="font-display font-bold text-xl text-red-900">Chưa tải được gia phả</h1>
          <p className="mt-2 text-sm text-stone-700 leading-relaxed">{store.loadError}</p>
          <button
            type="button"
            onClick={store.reloadData}
            disabled={store.loading}
            className="mt-4 w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-60 text-white font-bold text-sm shadow cursor-pointer transition"
          >
            {store.loading ? 'Đang tải lại…' : 'Thử lại'}
          </button>
          <button
            type="button"
            onClick={() => void store.logout()}
            className="mt-2 w-full py-2.5 rounded-xl border border-stone-300 text-stone-700 font-semibold text-sm hover:bg-stone-100 cursor-pointer"
          >
            Đăng xuất
          </button>
        </div>
        {toastNode}
      </div>
    );
  }

  // Trang xác nhận theo chi (đã qua cổng mật khẩu ở trên).
  if (confirmationRootId) {
    return (
      <div className="min-h-dvh bg-[#fdf8ef]">
        <ConfirmationPage
          rootId={confirmationRootId}
          members={store.members}
          pendingRequests={store.pendingOnly}
          available={store.confirmationAvailable}
          loading={store.loading}
          onSubmitDung={(member, byName) => store.confirmMember(member, byName)}
          onOpenProposal={(member, senderName, relation) =>
            setProposalState({
              open: true,
              member,
              mode: 'edit',
              fromConfirmation: true,
              senderName,
              senderRelation: relation,
            })
          }
        />
        <ProposalModal
          open={proposalState.open}
          targetMember={proposalState.member}
          initialMode="edit"
          allMembers={store.members}
          pendingRequests={store.pendingOnly}
          generateNextMemberId={store.generateNextMemberId}
          onSubmitProposal={store.submitPendingRequest}
          sharedAccount={store.isSharedAccount}
          onClose={() => setProposalState({ open: false, member: null, mode: 'edit' })}
          requestTypeOverride="xac_nhan"
          hidePrivateFields
          editOnly
          initialSenderName={proposalState.senderName}
          initialNote={
            proposalState.senderRelation
              ? `Xác nhận cả họ — quan hệ của người gửi với người được xác nhận: ${proposalState.senderRelation}. `
              : undefined
          }
        />
        {toastNode}
      </div>
    );
  }

  return (
    <EditorIdentityContext.Provider value={{ locked: store.editorNameLocked }}>
    <div className="h-dvh w-screen flex flex-col overflow-hidden bg-[#fdf8ef] text-stone-900">
      {/* Top Heritage Header */}
      <header
        className={`sticky top-0 bg-gradient-to-r from-red-950 via-red-900 to-red-950 text-amber-50 border-b-2 border-amber-500/60 px-3 sm:px-5 shadow-md shrink-0 z-30 ${
          headerCollapsed ? 'py-1.5' : 'py-2 sm:py-2.5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Brand Title & Realtime Indicator */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-400/15 border border-amber-300/60 flex items-center justify-center font-serif font-extrabold text-amber-300 text-base sm:text-lg shrink-0 shadow-inner">
              {(store.settings.ten_ho?.trim() || 'G').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {/* Tên dài: điện thoại cho xuống 2 dòng thay vì cắt mất "NGUYỄN VĂN".
                    line-clamp phải cắt cả chiều dọc nên chừa 0,3em phía trên (bù
                    bằng lề âm, bố cục không đổi) cho dấu ngã của chữ Ễ, Ẫ. */}
                <h1 className="font-extrabold text-xs min-[400px]:text-sm sm:text-lg leading-snug sm:leading-normal tracking-tight text-amber-100 text-balance line-clamp-2 sm:line-clamp-1 pt-[0.3em] -mt-[0.3em]">
                  {SITE_TITLE}
                </h1>
                {/* Realtime Connection Pill */}
                <span
                  className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    store.realtimeStatus === 'connected'
                      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                      : store.realtimeStatus === 'local'
                        ? 'bg-amber-950/70 text-amber-200 border-amber-400/40'
                        : 'bg-stone-800 text-stone-300 border-stone-600'
                  }`}
                  title={
                    store.realtimeStatus === 'connected'
                      ? 'Đang nối với máy chủ: người khác sửa là bạn thấy ngay'
                      : store.realtimeStatus === 'local'
                        ? 'Bản chạy thử trên máy: dữ liệu chỉ lưu trong trình duyệt này'
                        : 'Đang mất kết nối với máy chủ: tải lại trang để xem thay đổi mới nhất'
                  }
                >
                  {store.realtimeStatus === 'connected' ? (
                    <>
                      <Wifi className="w-3 h-3 text-emerald-400" /> Đang đồng bộ
                    </>
                  ) : store.realtimeStatus === 'local' ? (
                    <>
                      <WifiOff className="w-3 h-3 text-amber-300" /> Bản chạy thử
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3 text-amber-300" /> Mất kết nối
                    </>
                  )}
                </span>
              </div>
              {!headerCollapsed && (
                <p className="text-[11px] text-amber-200/80 cat-ngang">
                  Tổng {store.members.length} người • {generationsList.length} đời • Còn sống{' '}
                  {summaryCounts.alive} • Đã mất {summaryCounts.deceased} • Liệt sỹ{' '}
                  {summaryCounts.martyrs}
                </p>
              )}
              {!headerCollapsed && (
                <div className="hidden lg:block">
                  <SymbolLegend />
                </div>
              )}
            </div>
            {/* Thu gọn / Mở rộng phần đầu (để xem cây rộng hơn trên điện thoại) */}
            <button
              type="button"
              onClick={toggleHeaderCollapsed}
              className="shrink-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-100 border border-white/15 transition cursor-pointer inline-flex items-center gap-1"
              aria-expanded={!headerCollapsed}
              title={
                headerCollapsed
                  ? 'Mở các công cụ: tìm kiếm, lọc, lịch giỗ, thống kê, in ấn…'
                  : 'Thu gọn phần đầu để xem cây rộng hơn'
              }
            >
              {headerCollapsed ? (
                <>
                  <span className="text-xs font-bold pl-0.5">Công cụ</span>
                  <ChevronDown className="w-4 h-4" />
                </>
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
            {/* Chữ to: luôn hiện, kể cả khi thu gọn phần đầu */}
            <button
              type="button"
              onClick={() => setChuTo((v) => !v)}
              aria-pressed={chuTo}
              className={`shrink-0 px-2 py-1.5 rounded-lg border transition cursor-pointer inline-flex items-center gap-1 text-xs font-bold ${
                chuTo
                  ? 'bg-amber-400 text-amber-950 border-amber-300'
                  : 'bg-white/10 hover:bg-white/20 text-amber-100 border-white/15'
              }`}
              title={chuTo ? 'Đang bật chữ to — bấm để trở về cỡ chữ thường' : 'Phóng to chữ cho dễ đọc'}
            >
              <span aria-hidden="true" className="font-serif leading-none">
                A<span className="text-[0.7em]">A</span>
              </span>
              <span>Chữ to</span>
              {chuTo && <span aria-hidden="true">✓</span>}
            </button>
          </div>

          {/* Màn rộng (tablet ngang/PC): chú giải màu + Đời 1–4/Mở hết/Thu gọn
              nằm trên vùng đỏ trống của header, cạnh tiêu đề — không nổi che cây. */}
          {activeTab === 'ORG_CHART' && (
            <div className="hidden lg:flex items-center order-2 px-3 py-1.5 rounded-xl bg-black/25 border border-amber-300/25">
              <TreeDisplayControls actions={treeActions} variant="header" />
            </div>
          )}

          {/* Tab switcher gọn khi phần đầu đã thu gọn (chỉ Admin) */}
          {headerCollapsed && store.role === 'admin' && (
            <div className="flex items-center gap-1.5 text-xs order-2">
              <button
                type="button"
                onClick={() => setActiveTab('ORG_CHART')}
                className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                  activeTab === 'ORG_CHART'
                    ? 'bg-amber-400 text-amber-950'
                    : 'bg-white/10 text-amber-100 hover:bg-white/20'
                }`}
              >
                <FolderTree className="w-3.5 h-3.5" />
                Sơ đồ
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ADMIN_EDITOR')}
                className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                  activeTab === 'ADMIN_EDITOR'
                    ? 'bg-amber-400 text-amber-950'
                    : 'bg-white/10 text-amber-100 hover:bg-white/20'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                Sửa &amp; Nối nhánh
              </button>
            </div>
          )}

          {/* Lệnh 016: "Xác nhận X / tổng" vẫn hiện khi phần đầu thu gọn */}
          {headerCollapsed && (
            <button
              type="button"
              onClick={() => setConfirmationListOpen(true)}
              className="order-2 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
              title="Danh sách đã xác nhận / chưa xác nhận"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Xác nhận: {store.members.filter((m) => m.xac_nhan === 'da_xac_nhan').length} / {store.members.length}
            </button>
          )}

          {/* Có đề xuất đang chờ thì nút Duyệt luôn hiện, kể cả khi phần đầu
              thu gọn: người duyệt mở trang là thấy ngay có việc cần xem. */}
          {headerCollapsed && store.canReviewRequests && pendingReviewCount > 0 && (
            <button
              type="button"
              onClick={() => setApprovalModalOpen(true)}
              className="order-2 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-amber-950 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
              title="Có đề xuất đang chờ bạn xem và duyệt"
            >
              <Bell className="w-3.5 h-3.5" />
              Duyệt
              <span className="px-1.5 rounded-full bg-red-900 text-white text-[10px]">
                {pendingReviewCount}
              </span>
            </button>
          )}

          {/* Search: màn rộng trong header; điện thoại chuyển ra ngoài
              header, cạnh nút "Hướng dẫn hiển thị" (không trùng hai ô).
              Màn rộng luôn hiện ô tìm, kể cả khi phần đầu thu gọn (mặc định):
              thanh tìm của điện thoại bị ẩn ở màn rộng nên không còn chỗ tìm. */}
          {renderSearchBox('header', 'relative flex-1 max-w-md min-w-[180px] order-3 w-full lg:w-auto hidden lg:block')}

          {/* Action Buttons & 3-Tier Role Controls */}
          <div
            className={`flex flex-wrap items-center gap-1.5 order-2 lg:order-4 ${
              headerCollapsed ? 'hidden' : ''
            }`}
          >
            {/* Filter Toggle */}
            <button
              type="button"
              onClick={() => setShowFilterBar((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 border transition cursor-pointer ${
                isAnyFilterActive || showFilterBar
                  ? 'bg-amber-400 text-amber-950 border-amber-300 font-bold'
                  : 'bg-white/10 hover:bg-white/20 text-amber-50 border-white/15'
              }`}
              title="Lọc theo đời, còn sống hay đã mất, học vị, cần kiểm tra lại"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Lọc</span>
              {isAnyFilterActive && (
                <span className="px-1.5 rounded-full bg-red-900 text-white text-[10px]">
                  {filteredMembers.length}
                </span>
              )}
            </button>

            {/* Lunar Death Anniversary Calendar */}
            <button
              type="button"
              onClick={() => {
                setLunarTab('gio');
                setLunarModalOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              title="Lịch giỗ theo âm lịch và các ngày cúng trong năm"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-300" />
              <span>Lịch giỗ</span>
            </button>

            {/* Văn khấn tự điền */}
            <button
              type="button"
              onClick={() => setVanKhanRequest({})}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              title="Văn khấn tự điền ngày âm lịch, tên cụ"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-300" />
              <span>Văn khấn</span>
            </button>

            {/* Lịch sử dòng họ (bảng family_history): Admin viết, mọi người đọc */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              title="Lịch sử dòng họ: nguồn gốc, quê gốc, nhà thờ họ, lệ họ"
            >
              <ScrollText className="w-3.5 h-3.5 text-amber-300" />
              <span>Lịch sử họ</span>
            </button>

            {/* Mộ phần: danh sách đi tảo mộ (bảng member_graves) */}
            {store.isSupabaseConfigured && (
              <button
                type="button"
                onClick={() => setGraveListOpen(true)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                title="Mộ phần: nơi an táng, bản đồ, danh sách đi tảo mộ"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-300" />
                <span>Mộ phần</span>
              </button>
            )}

            {/* Clan Statistics */}
            <button
              type="button"
              onClick={() => setStatsModalOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              title="Thống kê dòng họ và Bảng vàng khuyến học"
            >
              <BarChart3 className="w-3.5 h-3.5 text-amber-300" />
              <span>Thống kê</span>
            </button>

            {/* Print family tree as image (nhóm B) */}
            <button
              type="button"
              onClick={() => setPrintModalOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              title="In gia phả: xuất ảnh, lịch sử các bản in, tra cứu phạm húy"
            >
              <Printer className="w-3.5 h-3.5 text-amber-300" />
              <span>In ấn</span>
            </button>

            {/* Sổ quỹ họ (migration 101): ai đã được duyệt cũng xem; Admin, trưởng chi ghi thu */}
            {store.isSupabaseConfigured && (
              <button
                type="button"
                onClick={() => setQuyHoOpen(true)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                title="Quỹ họ — thu đóng góp giỗ họ theo từng chi"
              >
                <Wallet className="w-3.5 h-3.5 text-amber-300" />
                <span>Quỹ họ</span>
              </button>
            )}

            {/* Automatic Kinship Calculator */}
            <button
              type="button"
              onClick={() => {
                setKinshipInitialMember(selectedMember);
                setKinshipModalOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              title="Tra cách xưng hô giữa hai người trong họ"
            >
              <Users className="w-3.5 h-3.5 text-amber-300" />
              <span>Xưng hô</span>
            </button>

            {/* Lệnh 016: Xác nhận X / tổng — mọi người đã đăng nhập */}
            <button
              type="button"
              onClick={() => setConfirmationListOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
              title="Danh sách đã xác nhận / chưa xác nhận"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                Xác nhận: {store.members.filter((m) => m.xac_nhan === 'da_xac_nhan').length} / {store.members.length}
              </span>
            </button>

            {/* Member Quick Proposal Button (visible when role === 'member') */}
            {store.role === 'member' && (
              <button
                type="button"
                onClick={() => {
                  if (selectedMember) {
                    setProposalState({ open: true, member: selectedMember, mode: 'edit' });
                  } else {
                    store.showToast(
                      'Hãy bấm vào tên một người trên cây trước, rồi chọn "Đề xuất sửa", "Thêm con" hoặc "Thêm vợ".',
                      'info',
                    );
                  }
                }}
                title="Gửi đề xuất bổ sung, sửa thông tin một người"
                className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-amber-950 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Đề xuất</span>
              </button>
            )}

            {/* Hàng chờ duyệt: Admin (mọi đề xuất) và trưởng chi (đề xuất trong chi) */}
            {store.canReviewRequests && (
              <button
                type="button"
                onClick={() => setApprovalModalOpen(true)}
                className="relative px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-amber-950 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                title={store.role === 'admin' ? 'Duyệt đề xuất và cài đặt' : 'Duyệt đề xuất trong chi của bạn'}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Duyệt</span>
                <span className="px-1.5 py-0.2 rounded-full bg-red-900 text-white text-[10px]">
                  {pendingReviewCount}
                </span>
              </button>
            )}

            {/* Quản lý tài khoản: Admin và trưởng chi */}
            {store.canManageAccounts && (
              <button
                type="button"
                onClick={() => {
                  void store.fetchAccounts();
                  setAccountsModalOpen(true);
                }}
                className="relative px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                title="Duyệt người xin vào, giao trưởng chi, khóa tài khoản"
              >
                <Users className="w-3.5 h-3.5 text-amber-300" />
                <span>Tài khoản</span>
                {store.pendingAccountCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-700 text-white text-[10px]">
                    {store.pendingAccountCount}
                  </span>
                )}
              </button>
            )}

            {/* ADMIN EXCLUSIVE CONTROLS (Strictly hidden from Guest & Member!) */}
            {store.role === 'admin' && (
              <>

                {/* Nhật ký sửa tổng (kể cả Admin) */}
                <button
                  type="button"
                  onClick={() => setChangeHistoryModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  title="Lịch sử thay đổi: ai sửa gì, lúc nào"
                >
                  <History className="w-3.5 h-3.5 text-amber-300" />
                  <span>Lịch sử thay đổi</span>
                </button>

                {/* Exclusive CSV / JSON Export & Import */}
                <button
                  type="button"
                  onClick={() => setBackupModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  title="Sao lưu và nhập dữ liệu (tệp CSV, JSON)"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Sao lưu</span>
                </button>
              </>
            )}

            {/* PWA Install Guide / Native Install Button */}
            <button
              type="button"
              onClick={() => setPwaModalOpen(true)}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 border border-white/15 transition cursor-pointer"
              title="Cài app ra màn hình chính của điện thoại hoặc máy tính"
              aria-label="Cài app ra màn hình chính"
            >
              <Smartphone className="w-4 h-4" />
            </button>

            {/* Role Badge / Login Switcher */}
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 border transition cursor-pointer ${
                store.role === 'admin'
                  ? 'bg-emerald-400 text-emerald-950 border-emerald-200'
                  : store.role === 'member'
                    ? 'bg-sky-300 text-sky-950 border-sky-200'
                    : 'bg-black/30 hover:bg-black/45 text-amber-100 border-amber-300/30'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {store.role === 'admin'
                  ? 'Admin'
                  : store.isTruongChi
                    ? 'Trưởng chi'
                    : store.isSharedAccount
                      ? 'Dùng chung'
                      : store.role === 'member'
                        ? 'Thành viên'
                        : 'Khách'}
              </span>
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Admin Exclusive Workspace Tab Bar (Only rendered when logged in as Admin!) */}
        {store.role === 'admin' && !headerCollapsed && (
          <div className="mt-1.5 pt-1.5 border-t border-white/15 flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('ORG_CHART')}
              className={`px-3 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'ORG_CHART'
                  ? 'bg-amber-400 text-amber-950 shadow-2xs'
                  : 'bg-white/10 text-amber-100 hover:bg-white/20'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" /> Sơ đồ gia phả
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ADMIN_EDITOR')}
              className={`px-3 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'ADMIN_EDITOR'
                  ? 'bg-amber-400 text-amber-950 shadow-2xs'
                  : 'bg-white/10 text-amber-100 hover:bg-white/20'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" /> Sửa &amp; Nối nhánh
              {warnings.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-red-800 text-amber-200 text-[10px]">
                  {warnings.length}
                </span>
              )}
            </button>
          </div>
        )}
      </header>

      {/* Vùng <main>: mọi thứ dưới phần đầu (thanh lọc, nhắc giỗ, cây hoặc thẻ
          Sửa & Nối nhánh) để trình đọc màn hình nhảy thẳng tới nội dung chính.
          Bảng chi tiết và các hộp thoại nằm ngoài (chúng tự có vai trò dialog). */}
      <main className="flex-1 min-h-0 flex flex-col">
      {store.role === 'admin' && store.isSupabaseConfigured && <AdminSystemBanner />}

      {/* Collapsible Filter Bar (for Guest, Member, Admin on Org Chart) */}
      {showFilterBar && activeTab === 'ORG_CHART' && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 z-20">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-red-900">Lọc:</span>

            <select
              value={filterDoi}
              onChange={(e) =>
                setFilterDoi(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-semibold"
            >
              <option value="all">
                {generationsList.length > 0
                  ? `Tất cả các đời (${generationsList[0]}–${generationsList[generationsList.length - 1]})`
                  : 'Tất cả các đời'}
              </option>
              {generationsList.map((d) => (
                <option key={d} value={d}>
                  Đời thứ {d}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-semibold"
            >
              <option value="all">Còn sống và đã mất</option>
              <option value="con_song">Còn sống</option>
              <option value="da_mat">Đã mất</option>
            </select>

            <select
              value={filterAcademic}
              onChange={(e) => setFilterAcademic(e.target.value as any)}
              className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-semibold"
            >
              <option value="all">Tất cả học vị, danh hiệu</option>
              <option value="hoc_vi">Có học vị hoặc học hàm</option>
              <option value="liet_sy">Liệt sỹ</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={filterNeedsCheck}
                onChange={(e) => setFilterNeedsCheck(e.target.checked)}
              />
              <span>Cần kiểm tra lại</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            {isAnyFilterActive && (
              <>
                <button
                  type="button"
                  onClick={() => setShowFilteredResultsDrawer((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-red-800 text-white font-bold cursor-pointer"
                >
                  Xem {filteredMembers.length} kết quả
                </button>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-semibold cursor-pointer"
                >
                  Xóa lọc
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Filtered Results Quick Jump Bar */}
      {isAnyFilterActive && showFilteredResultsDrawer && activeTab === 'ORG_CHART' && (
        <div className="px-4 py-2 bg-white border-b border-stone-200 max-h-40 overflow-y-auto shrink-0 z-20">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <strong className="text-stone-800">
              Kết quả lọc ({filteredMembers.length} người). Bấm vào tên để tới người đó trên cây:
            </strong>
            <button
              type="button"
              onClick={() => setShowFilteredResultsDrawer(false)}
              className="text-stone-500 hover:text-stone-900 font-semibold cursor-pointer"
            >
              Đóng
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {filteredMembers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => jumpAndFocusMember(m, true)}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  m.vai_tro === 'xuat_dinh'
                    ? 'bg-red-50 border-red-200 text-red-900 hover:bg-red-100'
                    : m.vai_tro === 'vo_dau'
                      ? 'bg-stone-100 border-stone-300 text-stone-900 hover:bg-stone-200'
                      : 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100'
                }`}
              >
                [Đ{m.doi}] {m.ho_ten}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Điện thoại (<lg): chú giải màu + Đời 1–4/Mở hết/Thu gọn gom vào
          nút xổ xuống "Hướng dẫn hiển thị" phía trên cây — cây rộng tối đa. */}
      <div className="lg:hidden relative px-3 py-1.5 bg-amber-50 border-b border-amber-200 shrink-0 z-20">
        <div className="flex items-center gap-2">
          {activeTab === 'ORG_CHART' && (
            <button
              type="button"
              onClick={() => setDisplayGuideOpen((v) => !v)}
              aria-expanded={displayGuideOpen}
              className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-red-900 cursor-pointer"
            >
              Hướng dẫn hiển thị
              {displayGuideOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {renderSearchBox('mobile', 'relative flex-1 min-w-0')}
        </div>
        {activeTab === 'ORG_CHART' && displayGuideOpen && (
          <div className="absolute left-3 right-3 top-full mt-1 bg-white border border-amber-300 rounded-xl shadow-xl px-3 py-2.5 z-30">
            <TreeDisplayControls
              actions={treeActions}
              variant="panel"
              onAction={() => setDisplayGuideOpen(false)}
            />
            <div className="mt-2 pt-2 border-t border-amber-200">
              <SymbolLegend tone="light" />
            </div>
          </div>
        )}
      </div>

      {/* Nhắc giỗ sắp tới (30 ngày) — hiện sau đăng nhập, bấm tên để tới thẻ.
          Điện thoại: hàng gọn xổ xuống thành danh sách; màn rộng: chip ngang. */}
      {upcomingGio.length > 0 && !gioBannerDismissed && (
        <div className="px-3 sm:px-4 py-2 bg-amber-100 border-b border-amber-300 shrink-0 z-20">
          {/* Điện thoại */}
          <div className="sm:hidden">
            <div className="flex items-center gap-2 text-xs">
              <div className="flex-1 min-w-0">
                <GioCountdown
                  compact
                  item={upcomingGio[0]}
                  onVanKhan={() => setVanKhanRequest({ memberId: upcomingGio[0].member.id })}
                  onView={() => jumpAndFocusMember(upcomingGio[0].member, true)}
                />
              </div>
              {upcomingGio.length > 1 && (
                <button
                  type="button"
                  onClick={() => setGioListOpen((v) => !v)}
                  aria-expanded={gioListOpen}
                  aria-label={gioListOpen ? 'Thu lại danh sách giỗ' : `Xem cả ${upcomingGio.length} giỗ sắp tới`}
                  className="shrink-0 min-h-11 px-2.5 rounded-lg bg-amber-200/70 font-bold text-amber-950 inline-flex items-center gap-0.5 cursor-pointer"
                >
                  +{upcomingGio.length - 1}
                  {gioListOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                aria-label="Ẩn nhắc giỗ hôm nay"
                onClick={dismissGioBanner}
                className="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-lg hover:bg-amber-200 text-amber-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {gioListOpen && (
              <div className="mt-2 space-y-1.5 max-h-64 overflow-y-auto">
                {upcomingGio.slice(1).map((item) => (
                  <div key={item.member.id} className="flex items-stretch gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setGioListOpen(false);
                        jumpAndFocusMember(item.member, true);
                      }}
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-white border border-amber-300 hover:bg-amber-50 text-left cursor-pointer"
                    >
                      <span className="block text-xs font-bold text-amber-950">
                        {item.member.ho_ten}
                      </span>
                      <span className="block text-[11px] text-amber-900">
                        Giỗ {item.lunarText} ÂL ({item.solarDate.getDate()}/
                        {item.solarDate.getMonth() + 1}/{item.solarDate.getFullYear()} DL) •{' '}
                        {daysLeftLabel(item.daysLeft)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVanKhanRequest({ memberId: item.member.id })}
                      aria-label={`Văn khấn giỗ ${item.member.ho_ten}`}
                      className="shrink-0 px-2.5 rounded-lg bg-white border border-amber-300 text-red-900 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setGioListOpen(false)}
                  className="w-full min-h-11 px-2.5 py-2 rounded-lg bg-amber-200/70 hover:bg-amber-200 text-xs font-bold text-amber-950 cursor-pointer"
                >
                  Thu lại
                </button>
              </div>
            )}
          </div>
          {/* Màn rộng: chip xuống hàng, hiện trọn vẹn, không cuộn ngang/cắt chữ */}
          <div className="hidden sm:flex items-center gap-3 text-xs min-w-0">
            <GioCountdown
              item={upcomingGio[0]}
              onVanKhan={() => setVanKhanRequest({ memberId: upcomingGio[0].member.id })}
              onView={() => jumpAndFocusMember(upcomingGio[0].member, true)}
            />
            <div className="flex flex-1 min-w-0 flex-wrap items-center gap-1.5 py-0.5">
              {upcomingGio.length > 1 && (
                <span className="font-bold text-amber-950 flex items-center gap-1 shrink-0">
                  <Bell className="w-3.5 h-3.5" /> Sắp tới{store.gioSelectedIds.length > 0 ? ' (đã chọn)' : ''}:
                </span>
              )}
              {upcomingGio.length === 1 && store.gioSelectedIds.length > 0 && (
                <span className="text-amber-900">(Giỗ bạn đã chọn nhắc)</span>
              )}
              {nextNgayCung && (
                <button
                  type="button"
                  onClick={() => {
                    setLunarTab('ngay-cung');
                    setLunarModalOpen(true);
                  }}
                  className="shrink-0 order-last px-2 py-1 lg:text-[11px] rounded-lg bg-amber-50 border border-dashed border-amber-500 hover:bg-white font-semibold text-amber-950 whitespace-nowrap cursor-pointer"
                  title="Xem các ngày cúng trong năm và văn khấn"
                >
                  <Calendar className="w-3 h-3 inline -mt-0.5 mr-1" />
                  {nextNgayCung.name} • {daysLeftLabel(nextNgayCung.daysLeft)}
                </button>
              )}
              {upcomingGio.slice(1).map((item) => (
                <button
                  key={item.member.id}
                  type="button"
                  onClick={() => jumpAndFocusMember(item.member, true)}
                  className="shrink-0 px-2 py-1 lg:text-[11px] rounded-lg bg-white border border-amber-300 hover:bg-amber-50 font-semibold text-amber-950 whitespace-nowrap cursor-pointer"
                  title={`Giỗ ${item.lunarText} Âm lịch (${item.solarDate.getDate()}/${item.solarDate.getMonth() + 1}/${item.solarDate.getFullYear()} Dương lịch)`}
                >
                  {item.member.ho_ten} • Giỗ {item.lunarText} ÂL (
                  {item.solarDate.getDate()}/{item.solarDate.getMonth() + 1} DL) •{' '}
                  {daysLeftLabel(item.daysLeft)}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="Ẩn nhắc giỗ hôm nay"
              title="Ẩn nhắc giỗ hôm nay"
              onClick={dismissGioBanner}
              className="shrink-0 p-2 rounded-lg hover:bg-amber-200 text-amber-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Tài khoản dùng chung: nhắc ngắn cách đóng góp nội dung. */}
      {store.isSharedAccount && !sharedGuideDismissed && (
        <div className="px-3 sm:px-4 py-2 bg-sky-50 border-b border-sky-200 text-sky-950 text-sm flex items-start gap-2 shrink-0 z-20">
          <Send className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="flex-1 min-w-0 leading-snug">
            Bạn đang dùng <strong>tài khoản dùng chung</strong>. Muốn bổ sung hoặc sửa thông tin: bấm
            vào tên một người trên cây, rồi chọn <strong>Đề xuất sửa</strong>, <strong>Thêm con</strong>{' '}
            hoặc <strong>Thêm vợ</strong>. Trưởng họ sẽ xem và cập nhật vào gia phả.
          </p>
          <button
            type="button"
            aria-label="Ẩn hướng dẫn"
            onClick={() => setSharedGuideDismissed(true)}
            className="shrink-0 p-1.5 rounded-lg hover:bg-sky-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      {/* Main workspace: error boundary so a crash in one tab never blanks the whole app */}
      <ErrorBoundary resetKeys={[activeTab]} onReset={() => setActiveTab('ORG_CHART')}>
      {activeTab === 'ORG_CHART' && store.members.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          {store.loading ? (
            <p className="text-stone-600 text-base font-semibold">Đang tải gia phả…</p>
          ) : (
            <div className="max-w-md bg-white border border-amber-200 rounded-2xl shadow p-6">
              <h2 className="font-bold text-lg text-red-900">Gia phả chưa có người nào</h2>
              <p className="mt-2 text-sm text-stone-700 leading-relaxed">
                {store.role === 'admin'
                  ? 'Bấm "Sao lưu" ở phía trên để nhập tệp CSV có sẵn, hoặc mở thẻ "Sửa & Nối nhánh" để thêm người đầu tiên.'
                  : 'Trưởng họ đang chuẩn bị dữ liệu. Mời bạn quay lại sau.'}
              </p>
              <button
                type="button"
                onClick={store.reloadData}
                className="mt-4 px-4 py-2.5 rounded-xl border border-stone-300 text-stone-700 font-semibold text-sm hover:bg-stone-100 cursor-pointer"
              >
                Tải lại
              </button>
            </div>
          )}
        </div>
      ) : activeTab === 'ORG_CHART' ? (
        <OrgChartCanvas
          members={store.members}
          selectedMemberId={selectedMemberId}
          highlightedMemberId={highlightedMemberId}
          focusedRootId={focusedRootId}
          onSetFocusedRootId={setFocusedRootId}
          onSelectMember={(m) => setSelectedMemberId(m.id)}
          matchingFilterIds={matchingFilterIds}
          pendingTargetIds={pendingTargetIds}
          warningMemberIds={warningMemberIds}
          focusRequest={focusRequest}
          avatarUrls={store.avatarUrls}
          hideLegendBar
          onRegisterTreeControls={registerTreeControls}
          chuTo={chuTo}
        />
      ) : (
        <AdminBranchEditorTab
          showToast={store.showToast}
          members={store.members}
          unlocked={store.role === 'admin' || store.editTabUnlocked}
          onVerifyPassword={store.verifyAdminForEditTab}
          undoStack={store.undoStack}
          editorName={store.editorName}
          onEditorNameChange={store.setEditorName}
          onCommitCompared={(plan, label, ctx, consumeUndo) =>
            store.commitComparedChanges({
              plan,
              label,
              source: ctx.source,
              confirmedBy: ctx.confirmedBy,
              changedBy: ctx.changedBy,
              consumeUndo,
            })
          }
          fetchChangesForMembers={store.fetchChangesForMembers}
          fetchFreshMembers={store.fetchFreshMembers}
          prepareProposed={store.prepareProposedWithSpouseSync}
          onOpenDirectEditModal={(member, isNew = false) =>
            setDirectEditState({ open: true, member, isNew })
          }
          generateNextMemberId={store.generateNextMemberId}
          avatarUrls={store.avatarUrls}
        />
      )}
      </ErrorBoundary>
      </main>

      {/* Side Drawer / Bottom Sheet for Member Details */}
      <MemberDetailDrawer
        key={selectedMember?.id ?? 'none'}
        member={selectedMember}
        allMembers={store.members}
        pendingRequests={store.pendingOnly}
        role={store.role}
        canDirectEdit={selectedMember ? store.canEditMember(selectedMember.id) : false}
        grave={selectedMember ? graves.graves.get(selectedMember.id) : undefined}
        graveAvailable={graves.available}
        onSaveGrave={graves.save}
        media={selectedMember ? store.media.filter((x) => x.member_id === selectedMember.id) : []}
        stories={selectedMember ? store.stories.filter((x) => x.member_id === selectedMember.id) : []}
        mediaAvailable={store.mediaAvailable}
        storiesAvailable={store.storiesAvailable}
        avatarUrl={selectedMember ? store.avatarUrls.get(selectedMember.id) : undefined}
        onUploadAvatar={store.uploadAvatar}
        onRemoveAvatar={store.removeAvatar}
        onAddPhotos={store.addPhotos}
        onUpdateCaption={store.updateMediaCaption}
        onDeleteMedia={store.deleteMedia}
        onSaveStory={store.saveStory}
        onDeleteStory={store.deleteStory}
        onAssignChildMother={(child, motherId) => {
          const motherName = motherId
            ? (store.members.find((m) => m.id === motherId)?.ho_ten ?? motherId)
            : '';
          return store.adminUpdateMembers(
            [{ ...child, id_me: motherId }],
            motherId
              ? `Gán mẹ cho ${child.ho_ten}: ${motherName}`
              : `Gỡ gán mẹ của ${child.ho_ten}`,
          );
        }}
        confirmationAvailable={store.confirmationAvailable}
        editorName={store.editorName}
        onConfirmMember={(member, byName) => store.confirmMember(member, byName)}
        onRevokeConfirmation={
          store.role === 'admin'
            ? (member, adminName) => store.adminRevokeConfirmation(member, adminName)
            : undefined
        }
        onConfirmChildMother={async (mother, changes, byName) => {
          // Lệnh 021 lần 3: Thành viên ghi qua RPC set_child_mother (chỉ đổi
          // id_me); đường lưu của Admin (save_members) không nhận Thành viên.
          await store.memberSetChildMother(mother, changes, byName, motherConfirmNote(mother, changes, byName));
        }}
        gioSelected={
          selectedMember ? store.gioSelectedIds.includes(selectedMember.id) : false
        }
        onToggleGioSelected={store.toggleGioSelected}
        onOpenVanKhan={(memberId) => setVanKhanRequest({ memberId })}
        canSeeContact={selectedMember ? store.canSeeContact(selectedMember.id) : true}
        isSharedAccount={store.isSharedAccount}
        fetchMemberChanges={store.fetchMemberChanges}
        onRestoreChange={async (member, change: MemberChange) => {
          // Khôi phục old_value qua đường sửa trực tiếp (ghi dòng nhật ký
          // mới, không xóa dòng cũ). Chưa điền "Bạn là ai" thì nhắc điền
          // trong form sửa Admin trước.
          if (!store.editorName.trim()) {
            store.showToast(
              'Chưa khôi phục được. Hãy mở "Sửa trực tiếp", điền ô "Bạn là ai" rồi thử lại.',
              'error',
            );
            throw new Error('Thiếu tên người sửa');
          }
          const field = change.field as CsvColumnKey;
          const raw = change.old_value ?? '';
          const restored: Member = {
            ...member,
            [field]:
              field === 'doi' || field === 'thu_tu'
                ? Math.max(1, parseInt(raw, 10) || 1)
                : field === 'chua_xac_minh'
                  ? raw === '1' || raw === 'true'
                  : raw,
          } as Member;
          await store.adminUpdateMembers(
            [restored],
            `Khôi phục "${FIELD_LABELS[field] ?? field}" của ${member.ho_ten} từ lịch sử`,
            false,
            {
              source: 'admin_direct',
              confirmedBy: `Khôi phục từ lịch sử ngày ${formatChangeTime(change.created_at)}`,
              changedBy: store.editorName.trim(),
            },
          );
        }}
        showToast={store.showToast}
        onClose={() => setSelectedMemberId(null)}
        onNavigateToMember={(m) => jumpAndFocusMember(m, true)}
        onFocusSubtree={(id) => setFocusedRootId(id)}
        onOpenProposalModal={(member, mode = 'edit') =>
          setProposalState({ open: true, member, mode })
        }
        onOpenDirectAdminEdit={(member) =>
          setDirectEditState({ open: true, member, isNew: false })
        }
        onOpenKinshipFromMember={(member) => {
          setKinshipInitialMember(member);
          setKinshipModalOpen(true);
        }}
      />

      {/* Modals */}
      <LunarCalendarModal
        open={lunarModalOpen}
        members={store.members}
        onClose={() => setLunarModalOpen(false)}
        onSelectMember={(m) => jumpAndFocusMember(m, true)}
        gioSelectedIds={store.gioSelectedIds}
        gioRemindMocs={store.gioRemindMocs}
        editorName={store.editorName}
        onToggleGioSelected={store.toggleGioSelected}
        onClearGioSelected={store.clearGioSelected}
        onGioRemindMocsChange={store.setGioRemindMocs}
        showToast={store.showToast}
        initialTab={lunarTab}
        tenHo={store.settings.ten_ho ?? ''}
        onOpenVanKhan={setVanKhanRequest}
      />

      <VanKhanModal
        open={vanKhanRequest !== null}
        request={vanKhanRequest}
        members={store.members}
        tenHo={store.settings.ten_ho ?? ''}
        myMemberId={store.myMemberId}
        onClose={() => setVanKhanRequest(null)}
      />

      <StatisticsModal
        open={statsModalOpen}
        members={store.members}
        onOpenMember={(member) => {
          setStatsModalOpen(false);
          jumpAndFocusMember(member, true);
        }}
        onClose={() => setStatsModalOpen(false)}
      />

      <FamilyHistoryModal
        open={historyOpen}
        canEdit={store.role === 'admin'}
        onClose={() => setHistoryOpen(false)}
        showToast={store.showToast}
      />

      <GraveListModal
        open={graveListOpen}
        members={store.members}
        graves={graves.graves}
        available={graves.available}
        loading={graves.loading}
        onOpenMember={(member) => {
          setGraveListOpen(false);
          jumpAndFocusMember(member, true);
        }}
        onClose={() => setGraveListOpen(false)}
      />

      <PrintModal
        open={printModalOpen}
        members={store.members}
        settings={store.settings}
        avatarUrls={store.avatarUrls}
        onClose={() => setPrintModalOpen(false)}
        isAdmin={store.role === 'admin'}
        editorName={store.editorName}
        onEditorNameChange={store.setEditorName}
        onLogFinalExport={logFinalExport}
        defaultBranchRootId={store.isTruongChi ? store.account?.branch_roots[0] : undefined}
      />

      <ConfirmationListModal
        open={confirmationListOpen}
        members={store.members}
        onOpenMember={(member) => {
          setConfirmationListOpen(false);
          jumpAndFocusMember(member, true);
        }}
        onClose={() => setConfirmationListOpen(false)}
      />

      <KinshipModal
        open={kinshipModalOpen}
        members={store.members}
        initialMemberA={kinshipInitialMember}
        onClose={() => setKinshipModalOpen(false)}
      />

      <ProposalModal
        open={proposalState.open}
        targetMember={proposalState.member}
        initialMode={proposalState.mode}
        allMembers={store.members}
        pendingRequests={store.pendingOnly}
        generateNextMemberId={store.generateNextMemberId}
        onSubmitProposal={store.submitPendingRequest}
        lockedSenderName={
          store.editorNameLocked && !store.isSharedAccount ? store.editorName : undefined
        }
        sharedAccount={store.isSharedAccount}
        contactHidden={
          proposalState.member ? !store.canSeeContact(proposalState.member.id) : false
        }
        onApplyDirect={
          proposalState.member && store.canEditMember(proposalState.member.id)
            ? store.applyChangesDirect
            : undefined
        }
        onClose={() => setProposalState({ open: false, member: null, mode: 'edit' })}
      />

      {store.canReviewRequests && (
        <>
          <ApprovalQueueModal
            open={approvalModalOpen}
            members={store.members}
            requests={store.reviewRequests}
            settings={store.settings}
            isAdmin={store.role === 'admin'}
            onApprove={store.approvePendingRequest}
            onReject={store.rejectPendingRequest}
            onUpdatePasswords={store.updatePasswords}
            onUpdateReminderSettings={store.updateReminderSettings}
            onClose={() => setApprovalModalOpen(false)}
          />

          <AdminDirectEditModal
            open={directEditState.open}
            member={directEditState.member}
            allMembers={store.members}
            isNew={directEditState.isNew}
            editorName={store.editorName}
            onEditorNameChange={store.setEditorName}
            actorLabel={store.role === 'admin' ? 'Admin' : 'Trưởng chi'}
            onSave={(updated, label, ctx) =>
              store.adminUpdateMembers([updated], label, false, ctx)
            }
            onDelete={store.role === 'admin' ? store.adminDeleteMember : undefined}
            onClose={() => setDirectEditState({ open: false, member: null, isNew: false })}
          />
        </>
      )}

      {store.isSupabaseConfigured && (
        <QuyHoModal
          open={quyHoOpen}
          onClose={() => setQuyHoOpen(false)}
          members={store.members}
          isAdmin={store.role === 'admin'}
          branchIds={store.role === 'admin' ? null : store.isTruongChi ? store.branchIds : NO_BRANCH}
          myName={store.account?.ho_ten?.trim() || store.editorName}
          tenHo={store.settings.ten_ho?.trim() || ''}
          showToast={store.showToast}
        />
      )}

      {store.canManageAccounts && (
        <AccountsModal
          open={accountsModalOpen}
          onClose={() => setAccountsModalOpen(false)}
          accounts={store.accounts}
          accountsAvailable={store.accountsAvailable}
          members={store.members}
          isAdmin={store.role === 'admin'}
          branchIds={store.role === 'admin' ? null : store.branchIds}
          myUserId={store.account?.user_id ?? ''}
          onRefresh={store.fetchAccounts}
          onApprove={store.approveAccount}
          onSetRole={store.setAccountRole}
          onSetStatus={store.setAccountStatus}
          onSaveShared={store.role === 'admin' ? store.saveSharedAccount : undefined}
          onSetShared={store.role === 'admin' ? store.setAccountShared : undefined}
          onProvision={store.role === 'admin' ? store.provisionAccount : undefined}
          onSetPassword={store.role === 'admin' ? store.setAccountPassword : undefined}
        />
      )}

      {store.role === 'admin' && (
        <>
          <AdminBackupModal
            open={backupModalOpen}
            members={store.members}
            requests={store.requests}
            supabaseNeedsSeed={store.supabaseNeedsSeed}
            isSupabaseConfigured={store.isSupabaseConfigured}
            editorName={store.editorName}
            onEditorNameChange={store.setEditorName}
            onSeedBundledToSupabase={store.seedBundledCsvToSupabase}
            onCommitImport={(plan, label, ctx) =>
              store.commitComparedChanges({
                plan,
                label,
                source: 'import_csv',
                confirmedBy: ctx.confirmedBy,
                changedBy: ctx.changedBy,
              })
            }
            fetchAllMemberChanges={store.fetchAllMemberChanges}
            fetchChangesForMembers={store.fetchChangesForMembers}
            fetchChangesSince={store.fetchChangesSince}
            fetchFreshMembers={store.fetchFreshMembers}
            getLastExportAt={store.getLastExportAt}
            recordExport={store.recordExport}
            prepareProposed={store.prepareProposedWithSpouseSync}
            onVerifyAdminPassword={store.verifyAdminPassword}
            contactsReady={store.contactsReady}
            onLogFinalExportReasons={(reasons) =>
              store.logFinalExportReasons(reasons, store.editorName).then(() => undefined)
            }
            onClose={() => setBackupModalOpen(false)}
          />

          <ChangeHistoryModal
            open={changeHistoryModalOpen}
            members={store.members}
            fetchChangeHistory={store.fetchChangeHistory}
            onClose={() => setChangeHistoryModalOpen(false)}
          />

        </>
      )}
      <LoginModal
        open={loginModalOpen}
        currentRole={store.role}
        account={store.account}
        branchRootNames={myBranchRootNames}
        onLogin={store.loginWithPassword}
        onLogout={store.logout}
        onClose={() => setLoginModalOpen(false)}
        onChangePassword={store.changeMyPassword}
        onSetGioReminder={store.setMyGioReminder}
      />

      <PwaInstallModal
        open={pwaModalOpen}
        canNativeInstall={Boolean(deferredInstallPrompt)}
        onTriggerNativeInstall={async () => {
          if (!deferredInstallPrompt) return;
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice;
          setDeferredInstallPrompt(null);
        }}
        onClose={() => setPwaModalOpen(false)}
      />

      {toastNode}
    </div>
    </EditorIdentityContext.Provider>
  );
}

export default App;
