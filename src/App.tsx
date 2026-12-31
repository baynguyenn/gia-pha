import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Database,
  Filter,
  Flame,
  FolderTree,
  Heart,
  HeartHandshake,
  History,
  Home,
  Images,
  KeyRound,
  MapPin,
  Megaphone,
  Printer,
  ScrollText,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  UserCog,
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
import { HonNhanModal } from './components/HonNhanModal';
import { LunarCalendarModal, type LunarCalendarTab } from './components/LunarCalendarModal';
import { VanKhanModal, type VanKhanRequest } from './components/VanKhanModal';
import { GioCountdown } from './components/GioCountdown';
import { MemberDetailDrawer } from './components/MemberDetailDrawer';
import { ChangeHistoryModal, formatChangeTime } from './components/ChangeHistory';
import { OrgChartCanvas } from './components/OrgChartCanvas';
import { PrintModal } from './components/PrintModal';
import { SachGiaPhaView } from './components/SachGiaPhaView';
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
import {
  CountBadge,
  DropdownMenu,
  headerButtonClass,
  ToolButton,
  ToolGroup,
  type MenuItem,
} from './components/HeaderMenu';
import { useGenealogyStore } from './hooks/useGenealogyStore';
import { CsvColumnKey, FIELD_LABELS, Member, MemberChange } from './types/genealogy';
import { branchMemberIds } from './utils/branchScope';
import { searchPeople } from './utils/search';
import { isCreateRequest } from './utils/confirmation';
import { isMartyr } from './utils/dataRules.mjs';
import { detectDataWarnings, noteNeedsReview } from './utils/genealogyRules';
import { motherConfirmNote } from './utils/motherProposal';
import { daysLeftLabel, upcomingAnniversaries } from './utils/lunar';
import { ngayCungSapToi } from './utils/ngayCung';
import { useGraves } from './lib/graves';
import { useFamilyNews } from './lib/tinHo';
import { TinHoModal } from './components/TinHoModal';
import { usePhieuSoat } from './lib/phieuSoat';
import { PhieuSoatModal } from './components/PhieuSoatModal';
import { demGopYMoi, docMocDaXem, ghiMocDaXem, mocMoiNhat } from './utils/phieuSoat';
import { latestShownIso, loadNewsSeen, newsToReview, saveNewsSeen, unseenNews } from './utils/tinHo';
import { GraveListModal } from './components/GraveListModal';
import { FamilyHistoryModal } from './components/FamilyHistoryModal';
import { DanhSachHuongModal } from './components/DanhSachHuongModal';
import { EventAlbumModal, type AlbumStart } from './components/EventAlbumModal';
import { useFamilyEvents } from './lib/suKien';
import { SystemStatusModal } from './components/SystemStatusModal';
import { CacCuModal, type CacCuTab } from './components/CacCuModal';
import { useSystemIssueCount } from './lib/heThong';
import { SCHEMA_VERSION } from './schemaVersion';
import { photosOfMember, photosToReview, type AlbumViewer } from './utils/suKien';
import { AdminSystemBanner } from './components/AdminSystemBanner';
import { TrangDau } from './components/TrangDau';
import { LS_TRANG_DAU, moTrangDauKhiVao } from './utils/trangDau';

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
  const saveHeaderCollapsed = (next: boolean) => {
    setHeaderCollapsed(next);
    try {
      localStorage.setItem('gia_pha_header_collapsed_v2', next ? '1' : '0');
    } catch {
      /* ignore storage errors */
    }
  };
  const toggleHeaderCollapsed = () => saveHeaderCollapsed(!headerCollapsed);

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
  const [soHuongOpen, setSoHuongOpen] = useState(false);
  // Mộ phần: tải khi đã đăng nhập vào database thật (bản chạy thử không có).
  const graves = useGraves(store.isSupabaseConfigured && store.role !== 'guest');
  // Sự kiện & Album (bảng family_events, event_photos): như mộ phần, chỉ có
  // trên database thật. null = đóng; có giá trị = mở ở màn đó.
  const album = useFamilyEvents(store.isSupabaseConfigured && store.role !== 'guest');
  const [albumStart, setAlbumStart] = useState<AlbumStart | null>(null);
  const albumViewer = useMemo<AlbumViewer>(
    () => ({
      role: store.role === 'admin' ? 'admin' : store.isTruongChi ? 'truong_chi' : store.role === 'member' ? 'member' : 'guest',
      uid: store.account?.user_id ?? '',
      isShared: store.isSharedAccount,
      branchIds: store.branchIds,
    }),
    [store.role, store.isTruongChi, store.account?.user_id, store.isSharedAccount, store.branchIds],
  );
  const albumReviewCount = useMemo(
    () => (album.available ? photosToReview(album.photos, albumViewer).length : 0),
    [album.available, album.photos, albumViewer],
  );
  // Tin hiếu hỷ (bảng family_news). Số trên nút = tin mới từ lần mở trước +
  // tin chờ mình duyệt. Mốc "đã xem" giữ trong máy (localStorage).
  const news = useFamilyNews(store.isSupabaseConfigured && store.role !== 'guest');
  const [tinHoOpen, setTinHoOpen] = useState(false);
  const [newsSeen, setNewsSeen] = useState(loadNewsSeen);
  const [newsSeenAtOpen, setNewsSeenAtOpen] = useState('');
  const newsReviewCount = useMemo(
    () => (news.available ? newsToReview(news.news, albumViewer).length : 0),
    [news.available, news.news, albumViewer],
  );
  const newsUnseenCount = useMemo(
    () => (news.available ? unseenNews(news.news, newsSeen, albumViewer.uid).length : 0),
    [news.available, news.news, newsSeen, albumViewer.uid],
  );
  const openTinHo = () => {
    setNewsSeenAtOpen(newsSeen);
    const latest = latestShownIso(news.news, newsSeen);
    if (latest !== newsSeen) {
      setNewsSeen(latest);
      saveNewsSeen(latest);
    }
    setTinHoOpen(true);
    void news.reload();
  };
  // Phiếu soát (bảng clan_questions, clan_answers): cả họ góp ý chỗ phả ghi
  // mâu thuẫn. Số đỏ = góp ý mới từ lần mở trước, chỉ hiện cho Admin.
  const phieuSoat = usePhieuSoat(store.role !== 'guest');
  const [phieuSoatOpen, setPhieuSoatOpen] = useState(false);
  const [gopYDaXem, setGopYDaXem] = useState(docMocDaXem);
  const gopYMoi = useMemo(
    () => (store.role === 'admin' ? demGopYMoi(phieuSoat.gopY, gopYDaXem, albumViewer.uid) : 0),
    [store.role, phieuSoat.gopY, gopYDaXem, albumViewer.uid],
  );
  const cauCanGopY = useMemo(
    () => phieuSoat.cauHoi.filter((c) => c.trang_thai === 'dang_hoi').length,
    [phieuSoat.cauHoi],
  );
  // Đang mở phiếu thì coi như đã xem mọi góp ý đang hiện.
  useEffect(() => {
    if (!phieuSoatOpen) return;
    const moc = mocMoiNhat(phieuSoat.gopY, gopYDaXem);
    if (moc === gopYDaXem) return;
    setGopYDaXem(moc);
    ghiMocDaXem(moc);
  }, [phieuSoatOpen, phieuSoat.gopY, gopYDaXem]);
  const openPhieuSoat = () => {
    setPhieuSoatOpen(true);
    void phieuSoat.reload();
  };
  const [printModalOpen, setPrintModalOpen] = useState(false);
  // Sách gia phả A4: null = đóng, '' = cả họ, id = một chi.
  const [bookRootId, setBookRootId] = useState<string | null>(null);
  // Các cụ cao tuổi: tab Mừng thọ / Ghi lời các cụ (null = đóng).
  const [cacCuTab, setCacCuTab] = useState<CacCuTab | null>(null);
  // Tình trạng hệ thống (Admin): số đỏ trên menu = việc cần lo (một Admin, sao lưu hỏng…).
  const [systemStatusOpen, setSystemStatusOpen] = useState(false);
  const systemIssueCount = useSystemIssueCount(
    store.isSupabaseConfigured && store.role === 'admin',
    SCHEMA_VERSION,
    systemStatusOpen,
  );
  const [quyHoOpen, setQuyHoOpen] = useState(false);
  // Trang đầu đơn giản (ô to, ít nút) cho các cụ. Mặc định mở khi vào với
  // Thành viên / tài khoản dùng chung, không mở với Admin, trưởng chi; ai
  // cũng tự bật / tắt được (lưu trên máy). Quyết một lần cho mỗi vai trò:
  // đổi vai trò (đăng nhập Admin) thì xét lại.
  const [homeOpen, setHomeOpen] = useState(false);
  const [homeAuto, setHomeAuto] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LS_TRANG_DAU);
    } catch {
      return null;
    }
  });
  const homeDecidedFor = useRef('');
  useEffect(() => {
    if (store.loading || albumViewer.role === 'guest') return;
    if (homeDecidedFor.current === albumViewer.role) return;
    homeDecidedFor.current = albumViewer.role;
    setHomeOpen(moTrangDauKhiVao(homeAuto, albumViewer.role));
  }, [store.loading, albumViewer.role, homeAuto]);
  const setHomeAutoSaved = (on: boolean) => {
    const v = on ? '1' : '0';
    setHomeAuto(v);
    try {
      localStorage.setItem(LS_TRANG_DAU, v);
    } catch {
      /* ignore storage errors */
    }
  };
  const showHome = homeOpen && activeTab === 'ORG_CHART' && store.members.length > 0;
  const [kinshipModalOpen, setKinshipModalOpen] = useState(false);
  const [kinshipInitialMember, setKinshipInitialMember] = useState<Member | null>(null);
  // Kiểm tra trước khi cưới: người điền sẵn ô thứ nhất (đang xem hoặc của tài khoản).
  const [honNhanOpen, setHonNhanOpen] = useState(false);
  const [honNhanMember, setHonNhanMember] = useState<Member | null>(null);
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
    /** Điền sẵn ô nguồn (vd: "Theo tin buồn đăng trên trang ngày …"). */
    source?: string;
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
        printModalOpen ||
        bookRootId !== null ||
        systemStatusOpen ||
        cacCuTab !== null ||
        phieuSoatOpen ||
        soHuongOpen ||
        albumStart !== null;
      if (formOpen) return;
      if (loginModalOpen) setLoginModalOpen(false);
      else if (pwaModalOpen) setPwaModalOpen(false);
      else if (kinshipModalOpen) setKinshipModalOpen(false);
      else if (honNhanOpen) setHonNhanOpen(false);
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
    albumStart,
    approvalModalOpen,
    backupModalOpen,
    changeHistoryModalOpen,
    confirmationListOpen,
    directEditState.open,
    honNhanOpen,
    kinshipModalOpen,
    loginModalOpen,
    lunarModalOpen,
    printModalOpen,
    proposalState.open,
    pwaModalOpen,
    searchDropdownOpen,
    selectedMemberId,
    statsModalOpen,
    systemStatusOpen,
    cacCuTab,
    phieuSoatOpen,
    soHuongOpen,
    bookRootId,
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
      if (filterNeedsCheck && !warningMemberIds.has(m.id) && !noteNeedsReview(m)) {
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
    setHomeOpen(false);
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
  // Điện thoại: danh sách giỗ xổ xuống + panel "Cách xem" xổ xuống.
  const [gioListOpen, setGioListOpen] = useState(false);
  const [displayGuideOpen, setDisplayGuideOpen] = useState(false);
  // Các thao tác mở/thu cây do OrgChartCanvas đăng ký (một nguồn trạng thái).
  const [treeActions, setTreeActions] = useState<TreeControlActions | null>(null);
  const registerTreeControls = React.useCallback((actions: TreeControlActions | null) => {
    setTreeActions(actions);
  }, []);


  // Nút Lọc đứng ngay cạnh ô tìm: tìm theo tên hay lọc theo đời, còn sống,
  // học vị… đều là tìm người, kết quả tô sáng trên cây. Chỉ có ở tab Sơ đồ
  // (thanh lọc chỉ hiện ở đó).
  const filterOn = isAnyFilterActive || showFilterBar;
  const filterCount = isAnyFilterActive ? filteredMembers.length : 0;
  const filterTitle = 'Lọc theo đời, còn sống hay đã mất, học vị, cần kiểm tra lại';
  const renderFilterButton = (variant: 'header' | 'mobile') =>
    variant === 'header' ? (
      <ToolButton
        icon={Filter}
        // Chỗ tìm người hẹp (laptop, hàng trên vừa khít): chỉ còn biểu tượng
        // phễu + số người đang lọc; rộng từ 16rem thì hiện chữ "Lọc".
        label={<span className="@max-[16rem]:sr-only">Lọc</span>}
        active={filterOn}
        ariaPressed={showFilterBar}
        badge={filterCount}
        badgeTone="info"
        onClick={() => setShowFilterBar((v) => !v)}
        title={filterTitle}
      />
    ) : (
      <button
        type="button"
        onClick={() => setShowFilterBar((v) => !v)}
        aria-pressed={showFilterBar}
        title={filterTitle}
        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 pointer-coarse:min-h-10 rounded-lg border text-xs font-bold cursor-pointer ${
          filterOn ? 'bg-amber-400 border-amber-500 text-amber-950' : 'bg-white border-amber-300 text-red-900'
        }`}
      >
        <Filter className="w-3.5 h-3.5" aria-hidden="true" />
        Lọc
        <CountBadge count={filterCount} tone="info" />
      </button>
    );

  // Ô tìm kiếm dùng chung: màn rộng nằm trong header, điện thoại nằm ngoài
  // header bên phải nút "Cách xem" — một trạng thái duy nhất.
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
  const confirmedCount = useMemo(
    () => store.members.filter((m) => m.xac_nhan === 'da_xac_nhan').length,
    [store.members],
  );
  // Nút "Quản trị ▾": chỉ những việc tài khoản này được làm. Số đỏ = việc chờ.
  const adminMenuItems: MenuItem[] = [];
  if (store.canReviewRequests) {
    adminMenuItems.push({
      key: 'duyet',
      icon: Bell,
      label: 'Duyệt đề xuất',
      hint: store.role === 'admin' ? 'Đề xuất sửa, thêm người đang chờ duyệt' : 'Đề xuất sửa, thêm người trong chi của bạn',
      badge: pendingReviewCount,
      onSelect: () => setApprovalModalOpen(true),
    });
  }
  if (album.available && (store.role === 'admin' || store.isTruongChi) && !store.isSharedAccount) {
    adminMenuItems.push({
      key: 'duyet-anh',
      icon: Images,
      label: 'Duyệt ảnh sự kiện',
      hint: store.role === 'admin' ? 'Ảnh thành viên gửi vào album họ' : 'Ảnh người trong chi của bạn gửi',
      badge: albumReviewCount,
      onSelect: () => setAlbumStart({ kind: 'review' }),
    });
  }
  if (news.available && (store.role === 'admin' || store.isTruongChi) && !store.isSharedAccount) {
    adminMenuItems.push({
      key: 'duyet-tin',
      icon: Megaphone,
      label: 'Duyệt tin họ',
      hint: store.role === 'admin' ? 'Tin hiếu hỷ thành viên gửi' : 'Tin hiếu hỷ về người trong chi của bạn',
      badge: newsReviewCount,
      onSelect: openTinHo,
    });
  }
  if (store.canManageAccounts) {
    adminMenuItems.push({
      key: 'tai-khoan',
      icon: UserCog,
      label: 'Tài khoản',
      hint: 'Duyệt người xin vào, giao trưởng chi, khóa tài khoản',
      badge: store.pendingAccountCount,
      onSelect: () => {
        void store.fetchAccounts();
        setAccountsModalOpen(true);
      },
    });
  }
  if (store.role === 'admin') {
    adminMenuItems.push(
      {
        key: 'lich-su',
        icon: History,
        label: 'Lịch sử thay đổi',
        hint: 'Ai sửa gì, lúc nào',
        onSelect: () => setChangeHistoryModalOpen(true),
      },
      {
        key: 'sao-luu',
        icon: Database,
        label: 'Sao lưu và nhập dữ liệu',
        hint: 'Tệp CSV, JSON',
        onSelect: () => setBackupModalOpen(true),
      },
    );
    if (store.isSupabaseConfigured) {
      adminMenuItems.push({
        key: 'he-thong',
        icon: ShieldCheck,
        label: 'Tình trạng hệ thống',
        hint: 'Số Admin, sao lưu tự động, kho ảnh, in Sổ bàn giao',
        badge: systemIssueCount,
        onSelect: () => setSystemStatusOpen(true),
      });
    }
  }
  const adminPendingCount = adminMenuItems.reduce((sum, it) => sum + (it.badge ?? 0), 0);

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
      {/* Thanh đầu trang. Hàng 1 luôn hiện, đi từ trái sang phải:
          tên họ → tab Sơ đồ / Sửa (Admin) → cách xem cây (Mở hết, Thu gọn,
          Tùy chọn, Ký hiệu) → tìm người (ô tìm + Lọc) → Xác nhận, việc đang
          chờ → Trang đầu, Công cụ, Chữ to. Hàng 2 (bấm "Công cụ"): việc xếp
          theo nhóm, hay dùng trước (Thờ cúng → Tra cứu → Dòng họ → Tổng hợp),
          rồi Quản trị ▾, Cài app, vai trò. Quy ước màu ở components/HeaderMenu.tsx. */}
      <header className="sticky top-0 bg-gradient-to-r from-red-950 via-red-900 to-red-950 text-amber-50 border-b-2 border-amber-500/60 px-3 sm:px-5 py-2 shadow-md shrink-0 z-30">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          {/* Tên họ + trạng thái kết nối */}
          {/* min-w: luôn chừa chỗ cho tên họ (nút nào không vừa thì xuống dòng);
              máy tính bảng chừa rộng hơn để tên không bị ép thành "GIA PHẢ…". */}
          <div className="flex items-center gap-2.5 min-w-[8.5rem] sm:min-w-[15rem] flex-1 lg:flex-none">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-400/15 border border-amber-300/60 flex items-center justify-center font-serif font-extrabold text-amber-300 text-base sm:text-lg shrink-0 shadow-inner">
              {(store.settings.ten_ho?.trim() || 'G').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {/* Dưới 1024px tên dài xuống 2 dòng thay vì bị cắt thành "GIA…".
                    leading-normal: dòng thấp hơn thì line-clamp cắt mất dấu
                    chồng trên chữ hoa ("NGUYỄN" thành "NGUYÊN"). */}
                <h1 className="font-extrabold text-xs min-[400px]:text-sm sm:text-base min-[1700px]:text-lg leading-normal tracking-tight text-amber-100 text-balance line-clamp-2 lg:line-clamp-1">
                  {SITE_TITLE}
                </h1>
                {/* Màn vừa: chỉ chấm + biểu tượng (rê chuột xem); màn rất rộng: kèm chữ. */}
                <span
                  className={`hidden md:inline-flex items-center gap-1 px-1.5 min-[1700px]:px-2 py-0.5 rounded-full text-[10px] font-bold border ${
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
                    <Wifi className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-amber-300" aria-hidden="true" />
                  )}
                  <span className="sr-only min-[1700px]:not-sr-only">
                    {store.realtimeStatus === 'connected'
                      ? 'Đang đồng bộ'
                      : store.realtimeStatus === 'local'
                        ? 'Bản chạy thử'
                        : 'Mất kết nối'}
                  </span>
                </span>
              </div>
              {!headerCollapsed && (
                // w-0 min-w-full: dòng số liệu không làm khối tên rộng thêm
                // (kẻo hàng trên rớt dòng); thiếu chỗ thì cắt "…", rê chuột xem đủ.
                <p
                  className="w-0 min-w-full text-[11px] text-amber-200/80 cat-ngang"
                  title={`Tổng ${store.members.length} người • ${generationsList.length} đời • Còn sống ${summaryCounts.alive} • Đã mất ${summaryCounts.deceased} • Liệt sỹ ${summaryCounts.martyrs}`}
                >
                  Tổng {store.members.length} người • {generationsList.length} đời • Còn sống{' '}
                  {summaryCounts.alive} • Đã mất {summaryCounts.deceased} • Liệt sỹ{' '}
                  {summaryCounts.martyrs}
                </p>
              )}
            </div>
          </div>

          {/* Tab đổi cả màn hình (chỉ Admin): đặt ngay cạnh tên họ, trên mọi nút khác.
              Điện thoại: xuống dòng riêng. */}
          {store.role === 'admin' && (
            <div
              role="tablist"
              aria-label="Màn hình làm việc"
              className="order-last sm:order-none flex items-center gap-1 p-0.5 rounded-xl bg-black/25 border border-white/10 text-xs"
            >
              {(
                [
                  { tab: 'ORG_CHART', icon: FolderTree, short: 'Sơ đồ', long: 'Sơ đồ gia phả', badge: 0 },
                  { tab: 'ADMIN_EDITOR', icon: Wrench, short: 'Sửa & Nối', long: 'Sửa & Nối nhánh', badge: warnings.length },
                ] as const
              ).map(({ tab, icon: TabIcon, short, long, badge }) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => {
                    setActiveTab(tab);
                    setHomeOpen(false);
                  }}
                  className={`px-2.5 py-1 pointer-coarse:min-h-9 rounded-lg font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    activeTab === tab
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-amber-100 hover:bg-white/15'
                  }`}
                  title={tab === 'ADMIN_EDITOR' && badge > 0 ? `${badge} cảnh báo dữ liệu cần xem` : undefined}
                >
                  <TabIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  {/* Tên dài chỉ khi màn thật rộng, kẻo hàng trên rớt dòng. */}
                  <span className="min-[1700px]:hidden">{short}</span>
                  <span className="hidden min-[1700px]:inline">{long}</span>
                  <CountBadge count={badge} />
                </button>
              ))}
            </div>
          )}

          {/* Màn rộng: cách xem cây (Mở hết / Thu gọn / Tùy chọn) + Ký hiệu, từ
              1536px có chữ "Cây" để không lẫn với nút Công cụ (ẩn/hiện hàng
              công cụ); màn nhỏ hơn đã có khung và chú thích khi rê chuột.
              Điện thoại: nằm trong nút "Cách xem" phía dưới. */}
          {activeTab === 'ORG_CHART' && (
            <div
              role="group"
              aria-label="Cách xem cây"
              className="hidden lg:flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-xl bg-black/25 border border-amber-300/25"
            >
              <span aria-hidden="true" className="hidden 2xl:inline text-[10px] font-bold uppercase tracking-wide text-amber-200/75">
                Cây
              </span>
              <TreeDisplayControls actions={treeActions} variant="header" />
            </div>
          )}

          {/* Từ 640px, phần còn lại của hàng 1 là một khối (tìm người, Xác
              nhận, Trang đầu, Công cụ, Chữ to). Không đủ chỗ thì cả khối xuống
              hàng hai (từ 1024px trải hết bề ngang, ô tìm dài ra; máy tính bảng
              dồn sang phải), thay vì vài nút lẻ rớt xuống một mình. Điện thoại:
              display: contents nên các nút vẫn xếp như cũ. */}
          <div className="contents sm:flex sm:items-center sm:gap-2 sm:shrink-0 sm:ml-auto lg:ml-0 lg:shrink lg:flex-1">
            {/* Tìm người: ô tìm + Lọc. min-w-48: ô tìm hẹp hơn thì cả khối
                xuống hàng hai (kể cả khi có thêm nút Quản trị báo việc chờ).
                Điện thoại: nằm ngoài header, cạnh nút "Cách xem". */}
            <div className="@container hidden lg:flex flex-1 min-w-48 items-center gap-1.5">
              {renderSearchBox('header', 'relative flex-1 min-w-0 max-w-md')}
              {activeTab === 'ORG_CHART' && renderFilterButton('header')}
            </div>

            {/* Điện thoại: xuống hàng dưới, cạnh tab Sơ đồ / Sửa. */}
            <div className="order-last sm:order-none ml-auto flex flex-wrap lg:flex-nowrap items-center justify-end gap-1.5">
              {/* Lệnh 016: "Xác nhận X / tổng" luôn hiện. Laptop (dưới 1700px):
                  chỉ còn biểu tượng + số (chữ vẫn đọc được bằng trình đọc màn hình). */}
              <ToolButton
                icon={ShieldCheck}
                iconClass="text-emerald-300"
                label={
                  <>
                    <span className="lg:max-[1699px]:sr-only">Xác nhận </span>
                    {confirmedCount}/{store.members.length}
                  </>
                }
                onClick={() => setConfirmationListOpen(true)}
                title={`Đã xác nhận ${confirmedCount}/${store.members.length} người — bấm xem danh sách đã / chưa xác nhận`}
              />
              {/* Đang thu gọn công cụ mà có việc chờ (đề xuất, người xin vào):
                  hiện nút Quản trị ngay để người duyệt mở trang là thấy. */}
              {headerCollapsed && adminPendingCount > 0 && (
                <DropdownMenu
                  icon={Settings}
                  label="Quản trị"
                  labelClassName="lg:max-[1699px]:sr-only"
                  items={adminMenuItems}
                  title={`Quản trị: có ${adminPendingCount} việc đang chờ bạn xem`}
                />
              )}
            </div>

            {/* flex-wrap: điện thoại 320px bật Chữ to thì "Chữ to" xuống dòng thay
                vì bị đẩy ra ngoài màn; từ 1024px cả khối xuống hàng nên giữ một dòng. */}
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5">
              {/* Trang đầu đơn giản: ô to cho các cụ (components/TrangDau.tsx). */}
              {store.members.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('ORG_CHART');
                    setHomeOpen((v) => !v);
                  }}
                  aria-pressed={homeOpen}
                  className={headerButtonClass(homeOpen ? 'active' : 'tool')}
                  title={homeOpen ? 'Đóng trang đầu, xem cây gia phả' : 'Trang đầu: ô to cho việc hay dùng (tìm người, lịch giỗ, văn khấn…)'}
                >
                  <Home className="w-4 h-4" aria-hidden="true" />
                  <span>Trang đầu</span>
                </button>
              )}
              {/* Công cụ chỉ ẩn/hiện hàng dưới, không phải trạng thái đang chọn
                  nên giữ màu nút thường (mũi tên cho biết đang mở hay đóng). */}
              <button
                type="button"
                onClick={toggleHeaderCollapsed}
                aria-expanded={!headerCollapsed}
                className={headerButtonClass('tool')}
                title={
                  headerCollapsed
                    ? 'Mở các công cụ: lịch giỗ, văn khấn, xưng hô, thống kê, in ấn…'
                    : 'Ẩn hàng công cụ để xem cây rộng hơn'
                }
              >
                <span>Công cụ</span>
                {headerCollapsed ? (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              {/* Chữ to: luôn hiện, kể cả khi thu gọn công cụ */}
              <button
                type="button"
                onClick={() => setChuTo((v) => !v)}
                aria-pressed={chuTo}
                className={headerButtonClass(chuTo ? 'active' : 'tool')}
                title={chuTo ? 'Đang bật chữ to — bấm để trở về cỡ chữ thường' : 'Phóng to chữ cho dễ đọc'}
              >
                <span aria-hidden="true" className="font-serif leading-none">
                  A<span className="text-[0.7em]">A</span>
                </span>
                <span>Chữ to</span>
              </button>
            </div>
          </div>
        </div>

        {/* Hàng công cụ, chia nhóm theo việc; nhóm hay dùng đứng trước (cùng
            thứ tự với Trang đầu): Thờ cúng → Tra cứu → Dòng họ → Tổng hợp.
            Lọc không nằm ở đây mà đứng cạnh ô tìm (cùng là tìm người).
            Điện thoại: chọn xong một việc thì hàng công cụ tự gấp lại, kẻo nó
            chiếm gần hết màn hình và còn mở lại ở lần vào sau. Bỏ qua nút mở
            menu xổ xuống (Quản trị ▾) vì menu nằm ngay trong hàng này. */}
        {!headerCollapsed && (
          <nav
            aria-label="Công cụ"
            className="mt-2 pt-2 border-t border-white/15 flex flex-wrap items-center gap-x-1.5 gap-y-2.5"
            onClick={(e) => {
              const btn = (e.target as HTMLElement).closest('button');
              if (!btn || btn.getAttribute('aria-haspopup') === 'menu') return;
              if (window.matchMedia('(max-width: 767px)').matches) saveHeaderCollapsed(true);
            }}
          >
            <ToolGroup label="Thờ cúng" divider={false}>
              <ToolButton
                icon={Calendar}
                label="Lịch giỗ"
                onClick={() => {
                  setLunarTab('gio');
                  setLunarModalOpen(true);
                }}
                title="Lịch giỗ theo âm lịch và các ngày cúng trong năm"
              />
              <ToolButton
                icon={BookOpen}
                label="Văn khấn"
                onClick={() => setVanKhanRequest({})}
                title="Văn khấn tự điền ngày âm lịch, tên cụ"
              />
              {/* Mộ phần: danh sách đi tảo mộ (bảng member_graves) */}
              {store.isSupabaseConfigured && (
                <ToolButton
                  icon={MapPin}
                  label="Mộ phần"
                  onClick={() => setGraveListOpen(true)}
                  title="Mộ phần: nơi an táng, bản đồ, danh sách đi tảo mộ"
                />
              )}
            </ToolGroup>

            <ToolGroup label="Tra cứu">
              <ToolButton
                icon={Users}
                label="Xưng hô"
                onClick={() => {
                  setKinshipInitialMember(selectedMember);
                  setKinshipModalOpen(true);
                }}
                title="Tra cách xưng hô giữa hai người trong họ"
              />
              <ToolButton
                icon={Heart}
                label="Trước khi cưới"
                onClick={() => {
                  setHonNhanMember(
                    selectedMember ?? (store.myMemberId ? store.members.find((m) => m.id === store.myMemberId) ?? null : null),
                  );
                  setHonNhanOpen(true);
                }}
                title="Kiểm tra hai người có họ gần không (luật cấm trong ba đời, lệ họ), kể cả người ngoài gia phả"
              />
            </ToolGroup>

            <ToolGroup label="Dòng họ">
              {/* Tin hiếu hỷ (bảng family_news): ai đã duyệt cũng đọc; Thành viên gửi chờ duyệt */}
              {store.isSupabaseConfigured && (
                <ToolButton
                  icon={Megaphone}
                  label="Tin họ"
                  badge={newsUnseenCount + newsReviewCount}
                  onClick={openTinHo}
                  title="Tin hiếu hỷ của họ: tin buồn, đám cưới, thêm cháu, đỗ đạt"
                />
              )}
              {/* Phiếu soát (bảng clan_questions, clan_answers): cả họ góp ý chỗ phả ghi mâu thuẫn */}
              <ToolButton
                icon={ClipboardList}
                label="Phiếu soát"
                badge={gopYMoi}
                onClick={openPhieuSoat}
                title="Những chỗ phả ghi mâu thuẫn hoặc còn thiếu, cần cả họ góp ý"
              />
              {/* Sự kiện & Album (bảng family_events, event_photos) */}
              {store.isSupabaseConfigured && (
                <ToolButton
                  icon={Images}
                  label="Sự kiện & Album"
                  badge={albumReviewCount}
                  onClick={() => setAlbumStart({ kind: 'list' })}
                  title="Ảnh các sự kiện của họ (giỗ Tổ, họp họ, Tết…) và tư liệu dòng họ"
                />
              )}
              <ToolButton
                icon={HeartHandshake}
                label="Mừng thọ"
                onClick={() => setCacCuTab('mung_tho')}
                title="Các cụ cao tuổi: danh sách mừng thọ theo năm, ghi lời các cụ trước khi quá muộn"
              />
              {/* Lịch sử dòng họ và Tộc ước (bảng family_history, clan_rules): Admin viết, mọi người đọc */}
              <ToolButton
                icon={ScrollText}
                label="Lịch sử, tộc ước"
                onClick={() => setHistoryOpen(true)}
                title="Lịch sử dòng họ (nguồn gốc, quê gốc, nhà thờ họ) và Tộc ước (lệ họ từng điều)"
              />
              {/* Sổ thắp hương (bảng gift_lists): Admin nhập, mọi người xem; không dính sổ quỹ */}
              <ToolButton
                icon={Flame}
                label="Sổ thắp hương"
                onClick={() => setSoHuongOpen(true)}
                title="Danh sách thắp hương, mừng, công đức các dịp của họ (khánh thành nhà thờ…)"
              />
              {/* Sổ quỹ họ (migration 101): ai đã được duyệt cũng xem; Admin, trưởng chi ghi thu */}
              {store.isSupabaseConfigured && (
                <ToolButton
                  icon={Wallet}
                  label="Quỹ họ"
                  onClick={() => setQuyHoOpen(true)}
                  title="Quỹ họ — thu đóng góp giỗ họ theo từng chi"
                />
              )}
            </ToolGroup>

            <ToolGroup label="Tổng hợp">
              <ToolButton
                icon={BarChart3}
                label="Thống kê"
                onClick={() => setStatsModalOpen(true)}
                title="Thống kê dòng họ và Bảng vàng khuyến học"
              />
              <ToolButton
                icon={Printer}
                label="In ấn"
                onClick={() => setPrintModalOpen(true)}
                title="In gia phả: xuất ảnh, lịch sử các bản in, tra cứu phạm húy"
              />
            </ToolGroup>

            {/* Thành viên: gửi đề xuất bổ sung / sửa thông tin */}
            {store.role === 'member' && (
              <ToolGroup label="Đóng góp">
                <ToolButton
                  icon={Send}
                  label="Đề xuất"
                  primary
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
                />
              </ToolGroup>
            )}

            {/* Quản trị + tài khoản của tôi: dồn về bên phải. */}
            {/* Điện thoại: hàng riêng dưới cùng, ngăn bằng vạch ngang. */}
            <div
              role="group"
              aria-label="Tài khoản"
              className="w-full md:w-auto md:ml-auto flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-white/10 md:pt-0 md:border-t-0 md:pl-2 md:border-l md:border-white/15"
            >
              <DropdownMenu
                icon={Settings}
                label="Quản trị"
                items={adminMenuItems}
                title={store.role === 'admin' ? 'Duyệt, tài khoản, lịch sử thay đổi, sao lưu' : 'Duyệt đề xuất và tài khoản trong chi của bạn'}
              />
              {/* Cài app ra màn hình chính (PWA) */}
              <ToolButton
                icon={Smartphone}
                label="Cài app"
                onClick={() => setPwaModalOpen(true)}
                title="Cài app ra màn hình chính của điện thoại hoặc máy tính"
              />
              {/* Vai trò đang đăng nhập: chấm màu cho biết đang ở quyền nào.
                  Bấm mở hộp đăng nhập (không phải menu xổ) nên không có mũi tên. */}
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                aria-haspopup="dialog"
                className={headerButtonClass('tool')}
                title="Đăng nhập, đổi vai trò hoặc đăng xuất"
              >
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full ${
                    store.role === 'admin'
                      ? 'bg-emerald-400'
                      : store.role === 'member'
                        ? 'bg-sky-300'
                        : 'bg-stone-400'
                  }`}
                />
                <KeyRound className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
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
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Vùng <main>: mọi thứ dưới phần đầu (thanh lọc, nhắc giỗ, cây hoặc thẻ
          Sửa & Nối nhánh) để trình đọc màn hình nhảy thẳng tới nội dung chính.
          Bảng chi tiết và các hộp thoại nằm ngoài (chúng tự có vai trò dialog). */}
      <main className="flex-1 min-h-0 flex flex-col">
      {store.role === 'admin' && store.isSupabaseConfigured && <AdminSystemBanner />}

      {/* Gia phả trên máy chủ chưa có ai: Admin đang xem bộ dữ liệu MẪU (họ
          Mẫu, 44 người) mà thành viên, tài khoản dùng chung thì thấy cây trống.
          Báo ngay trên màn chính (trước đây chỉ báo trong hộp Sao lưu nên dễ
          tưởng đã có dữ liệu thật). Không cho ẩn; tự mất khi có người đầu
          tiên lên máy chủ (nhập CSV, thêm người). */}
      {store.role === 'admin' && store.isSupabaseConfigured && store.supabaseNeedsSeed && (
        <div
          role="alert"
          className="shrink-0 bg-amber-100 border-b-2 border-amber-500 text-amber-950 px-3 sm:px-5 py-2 text-sm sm:text-base flex flex-wrap items-center gap-x-3 gap-y-2 z-20"
        >
          <Database className="w-5 h-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="flex-1 min-w-[16rem] leading-snug">
            <strong>Đang xem dữ liệu MẪU.</strong> Gia phả trên máy chủ chưa có ai: thành viên và tài
            khoản dùng chung đang thấy cây trống. Nhập tệp CSV gia phả thật để mọi người cùng xem.
            <span className="text-amber-800"> (Chỉ Admin thấy dòng này.)</span>
          </p>
          <button
            type="button"
            onClick={() => setBackupModalOpen(true)}
            className="shrink-0 min-h-10 px-3.5 py-1.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold cursor-pointer"
          >
            Nhập dữ liệu thật
          </button>
        </div>
      )}

      {/* Điện thoại (<lg): chú giải màu + Mở hết/Thu gọn/Tùy chọn gom
          vào nút xổ xuống "Cách xem" phía trên cây — cây rộng tối đa; bên
          phải là tìm người (ô tìm + Lọc) như trên máy tính.
          z-[25] (trên dải nhắc giỗ z-20 ngay bên dưới): cùng z-20 thì dải giỗ
          vẽ sau đè lên nửa trên khung xổ xuống, che mất các nút chọn đời. */}
      <div className={`lg:hidden relative px-3 py-1.5 bg-amber-50 border-b border-amber-200 shrink-0 z-[25] ${showHome ? 'hidden' : ''}`}>
        <div className="flex items-center gap-2">
          {activeTab === 'ORG_CHART' && (
            <button
              type="button"
              onClick={() => setDisplayGuideOpen((v) => !v)}
              aria-expanded={displayGuideOpen}
              title="Cách xem cây: mở hết, thu gọn, tùy chọn đời; màu ô và ký hiệu"
              className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 pointer-coarse:min-h-10 rounded-lg bg-white border border-amber-300 text-xs font-bold text-red-900 cursor-pointer"
            >
              Cách xem
              {displayGuideOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {renderSearchBox('mobile', 'relative flex-1 min-w-0')}
          {activeTab === 'ORG_CHART' && renderFilterButton('mobile')}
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

      {/* Thanh lọc (nút Lọc cạnh ô tìm). Đặt sau thanh tìm của điện thoại để
          mở ra ngay dưới nút Lọc; máy tính không có thanh đó nên vẫn nằm
          ngay dưới đầu trang. */}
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

      {/* Nhắc giỗ sắp tới (30 ngày) — hiện sau đăng nhập, bấm tên để tới thẻ.
          Điện thoại: hàng gọn xổ xuống thành danh sách; màn rộng: chip ngang. */}
      {upcomingGio.length > 0 && !gioBannerDismissed && !showHome && (
        <div className="px-3 sm:px-4 py-2 sm:py-1.5 bg-amber-100 border-b border-amber-300 shrink-0 z-20">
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
          {/* Màn rộng: một dải mỏng — giỗ gần nhất, vạch ngăn, rồi các giỗ sắp
              tới và ngày cúng nối tiếp (chip xuống hàng, không cuộn ngang/cắt chữ). */}
          <div className="hidden sm:flex items-center gap-2 text-xs min-w-0">
            <div className="flex flex-1 min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <GioCountdown
                item={upcomingGio[0]}
                onVanKhan={() => setVanKhanRequest({ memberId: upcomingGio[0].member.id })}
                onView={() => jumpAndFocusMember(upcomingGio[0].member, true)}
              />
              {/* basis-64: còn dưới 256px bên cạnh thì cả cụm xuống hàng dưới. */}
              <div
                className={`flex flex-1 basis-64 min-w-0 flex-wrap items-center gap-1.5 py-0.5 ${
                  upcomingGio.length > 1 || nextNgayCung || store.gioSelectedIds.length > 0
                    ? 'pl-3 border-l border-amber-300'
                    : ''
                }`}
              >
                {upcomingGio.length > 1 && (
                  <span className="font-bold text-amber-950 flex items-center gap-1 shrink-0">
                    <Bell className="w-3.5 h-3.5" /> Sắp tới{store.gioSelectedIds.length > 0 ? ' (đã chọn)' : ''}:
                  </span>
                )}
                {upcomingGio.length === 1 && store.gioSelectedIds.length > 0 && (
                  <span className="text-amber-900">(Giỗ bạn đã chọn nhắc)</span>
                )}
                {/* Gọn một hàng: dưới 1536px hiện 1 giỗ kế tiếp, màn rất rộng hiện 2;
                    còn lại gom vào nút "+N giỗ nữa" (dịp Tết có thể hơn chục giỗ
                    trong 30 ngày, trải hết ra thì dải cao gấp mấy lần). */}
                {upcomingGio.slice(1).map((item, i) => (
                  <button
                    key={item.member.id}
                    type="button"
                    onClick={() => jumpAndFocusMember(item.member, true)}
                    className={`max-w-full px-2 py-0.5 lg:text-[11px] rounded-lg bg-white border border-amber-300 hover:bg-amber-50 font-semibold text-amber-950 text-left cursor-pointer ${
                      gioListOpen || i === 0 ? '' : i === 1 ? 'hidden 2xl:inline-block' : 'hidden'
                    }`}
                    title={`Giỗ ${item.lunarText} Âm lịch (${item.solarDate.getDate()}/${item.solarDate.getMonth() + 1}/${item.solarDate.getFullYear()} Dương lịch)`}
                  >
                    {item.member.ho_ten} • Giỗ {item.lunarText} ÂL (
                    {item.solarDate.getDate()}/{item.solarDate.getMonth() + 1} DL) •{' '}
                    {daysLeftLabel(item.daysLeft)}
                  </button>
                ))}
                {upcomingGio.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setGioListOpen((v) => !v)}
                    aria-expanded={gioListOpen}
                    className={`px-2 py-0.5 lg:text-[11px] rounded-lg bg-amber-200/70 hover:bg-amber-200 font-bold text-amber-950 inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer ${
                      upcomingGio.length === 3 && !gioListOpen ? '2xl:hidden' : ''
                    }`}
                    title={gioListOpen ? 'Thu lại cho gọn' : `Xem cả ${upcomingGio.length - 1} giỗ sắp tới`}
                  >
                    {gioListOpen ? (
                      <>
                        Thu lại <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <span className="2xl:hidden">+{upcomingGio.length - 2} giỗ nữa</span>
                        <span className="hidden 2xl:inline">+{upcomingGio.length - 3} giỗ nữa</span>
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
                {nextNgayCung && (
                  <button
                    type="button"
                    onClick={() => {
                      setLunarTab('ngay-cung');
                      setLunarModalOpen(true);
                    }}
                    className="max-w-full px-2 py-0.5 lg:text-[11px] rounded-lg bg-amber-50 border border-dashed border-amber-500 hover:bg-white font-semibold text-amber-950 text-left cursor-pointer"
                    title="Xem các ngày cúng trong năm và văn khấn"
                  >
                    <Calendar className="w-3 h-3 inline -mt-0.5 mr-1" />
                    {nextNgayCung.name} • {daysLeftLabel(nextNgayCung.daysLeft)}
                  </button>
                )}
              </div>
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
      {/* relative: trang đầu (TrangDau) phủ đúng vùng này, cây vẫn giữ chỗ đang xem. */}
      <div className="flex-1 min-h-0 relative flex flex-col">
      {showHome && (
        <TrangDau
          members={store.members}
          today={new Date()}
          tenHo={store.settings.ten_ho?.trim() || ''}
          upcomingGio={upcomingGio}
          tinHoBadge={newsUnseenCount + newsReviewCount}
          online={store.isSupabaseConfigured}
          cauCanGopY={cauCanGopY}
          phieuSoatBadge={gopYMoi}
          onPhieuSoat={openPhieuSoat}
          autoOpen={moTrangDauKhiVao(homeAuto, albumViewer.role)}
          onAutoOpenChange={setHomeAutoSaved}
          onOpenTree={() => setHomeOpen(false)}
          onSelectMember={(m) => jumpAndFocusMember(m, true)}
          onLichGio={() => {
            setLunarTab('gio');
            setLunarModalOpen(true);
          }}
          onTinHo={openTinHo}
          onVanKhan={() => setVanKhanRequest({})}
          onMoPhan={() => setGraveListOpen(true)}
          onXungHo={() => {
            setKinshipInitialMember(
              store.myMemberId ? store.members.find((m) => m.id === store.myMemberId) ?? null : null,
            );
            setKinshipModalOpen(true);
          }}
          onMoreTools={() => {
            setHomeOpen(false);
            saveHeaderCollapsed(false);
          }}
        />
      )}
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
                  ? 'Bấm "Quản trị" → "Sao lưu và nhập dữ liệu" ở phía trên để nhập tệp CSV có sẵn, hoặc mở thẻ "Sửa & Nối" để thêm người đầu tiên.'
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
      </div>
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
        incenseSource={store.isSupabaseConfigured ? 'may_chu' : 'may_nay'}
        onSaveGrave={graves.save}
        onAddGravePhotos={graves.photosAvailable ? graves.addPhotos : undefined}
        onRemoveGravePhoto={graves.photosAvailable ? graves.removePhoto : undefined}
        eventPhotoCount={
          selectedMember && album.available ? photosOfMember(album.photos, selectedMember.id).length : 0
        }
        onOpenEventPhotos={(m) => setAlbumStart({ kind: 'member', memberId: m.id })}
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

      <DanhSachHuongModal
        open={soHuongOpen}
        canEdit={store.role === 'admin'}
        tenHo={store.settings.ten_ho?.trim() || ''}
        onClose={() => setSoHuongOpen(false)}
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
        onOpenBook={(rootId) => {
          setPrintModalOpen(false);
          setBookRootId(rootId ?? '');
        }}
      />

      {bookRootId !== null && (
        <SachGiaPhaView
          members={store.members}
          settings={store.settings}
          graves={graves.graves}
          siteTitle={SITE_TITLE}
          defaultRootId={bookRootId || undefined}
          onClose={() => setBookRootId(null)}
        />
      )}

      <EventAlbumModal
        open={albumStart !== null}
        start={albumStart ?? { kind: 'list' }}
        album={album}
        viewer={albumViewer}
        members={store.members}
        onOpenMember={(member) => {
          setAlbumStart(null);
          jumpAndFocusMember(member, true);
        }}
        showToast={store.showToast}
        onClose={() => setAlbumStart(null)}
        tenHo={store.settings.ten_ho?.trim() || ''}
      />

      <PhieuSoatModal
        open={phieuSoatOpen}
        phieu={phieuSoat}
        members={store.members}
        isAdmin={store.role === 'admin'}
        isShared={store.isSharedAccount}
        uid={albumViewer.uid}
        tenTaiKhoan={store.isSharedAccount ? '' : (store.account?.ho_ten?.trim() ?? '')}
        onOpenMember={(member) => {
          setPhieuSoatOpen(false);
          jumpAndFocusMember(member, true);
        }}
        showToast={store.showToast}
        onClose={() => setPhieuSoatOpen(false)}
      />

      <TinHoModal
        open={tinHoOpen}
        news={news}
        viewer={albumViewer}
        members={store.members}
        tenHo={store.settings.ten_ho?.trim() || ''}
        seenBefore={newsSeenAtOpen}
        canEditMember={store.canEditMember}
        onOpenMember={(member) => {
          setTinHoOpen(false);
          jumpAndFocusMember(member, true);
        }}
        onRecordDeath={
          store.canReviewRequests
            ? (member, ngayMat, ngayGioAm, source) => {
                setTinHoOpen(false);
                setDirectEditState({
                  open: true,
                  member: {
                    ...member,
                    trang_thai: 'da_mat',
                    ngay_mat: member.ngay_mat.trim() || ngayMat,
                    ngay_gio_am: member.ngay_gio_am.trim() || ngayGioAm,
                  },
                  isNew: false,
                  source,
                });
              }
            : undefined
        }
        showToast={store.showToast}
        onClose={() => setTinHoOpen(false)}
      />

      <CacCuModal
        open={cacCuTab !== null}
        initialTab={cacCuTab ?? 'mung_tho'}
        onClose={() => setCacCuTab(null)}
        members={store.members}
        stories={store.stories}
        media={store.media}
        storiesAvailable={store.storiesAvailable}
        tenHo={store.settings.ten_ho?.trim() || ''}
        branchIds={store.branchIds}
        canRecord={(store.role === 'admin' || store.isTruongChi) && !store.isSharedAccount && store.storiesAvailable}
        isTruongChi={store.isTruongChi}
        onCreateEvent={
          album.available && (store.role === 'admin' || store.isTruongChi) && !store.isSharedAccount
            ? (preset) => {
                setCacCuTab(null);
                setAlbumStart({ kind: 'new', preset });
              }
            : null
        }
        onOpenMember={(id) => {
          const m = store.members.find((x) => x.id === id);
          if (m) jumpAndFocusMember(m, true);
        }}
        showToast={store.showToast}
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

      <HonNhanModal
        open={honNhanOpen}
        members={store.members}
        initialMember={honNhanMember}
        leHoDoi={store.settings.le_ho_doi ?? 0}
        onSaveLeHo={store.role === 'admin' ? store.saveLeHo : undefined}
        onOpenMember={(member) => {
          setHonNhanOpen(false);
          jumpAndFocusMember(member, true);
        }}
        onClose={() => setHonNhanOpen(false)}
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
            initialSource={directEditState.source}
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

      {store.role === 'admin' && store.isSupabaseConfigured && (
        <SystemStatusModal
          open={systemStatusOpen}
          onClose={() => setSystemStatusOpen(false)}
          appVersion={SCHEMA_VERSION}
          siteTitle={SITE_TITLE}
          tenHo={store.settings.ten_ho?.trim() || ''}
          onOpenAccounts={() => {
            setSystemStatusOpen(false);
            void store.fetchAccounts();
            setAccountsModalOpen(true);
          }}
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
