import { useId, useState } from 'react';
import { Flame, Trash2 } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { useThapHuong, type NguonThapHuong } from '../lib/thapHuong';
import { LOI_TOI_DA, cauSoNen, chuanLoi } from '../utils/thapHuong';

interface Props {
  member: Member;
  /** 'may_chu': Supabase; 'may_nay': bản chạy thử, lưu trong trình duyệt. */
  nguon: NguonThapHuong;
  /** Tài khoản dùng chung: chỉ xem, không thắp. */
  isSharedAccount?: boolean;
  isAdmin?: boolean;
  showToast?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

/** Bát hương ba nén; đã thắp thì đầu nén đỏ, có khói bay. */
function BatHuong({ chay }: { chay: boolean }) {
  const nen = [22, 28, 34];
  return (
    <svg viewBox="0 0 56 64" className="w-14 h-16 shrink-0" aria-hidden="true">
      {chay &&
        nen.map((x, i) => (
          <path
            key={`k${x}`}
            className="khoi-huong"
            style={{ animationDelay: `${i * 0.9}s` }}
            d={`M${x} 14 q -3 -4 0 -8 q 3 -4 0 -8`}
            fill="none"
            stroke="#a8a29e"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        ))}
      {nen.map((x, i) => (
        <g key={x} transform={`rotate(${(i - 1) * 6} ${x} 44)`}>
          <line x1={x} y1="16" x2={x} y2="44" stroke="#92400e" strokeWidth="1.6" strokeLinecap="round" />
          <circle
            cx={x}
            cy="15.5"
            r="1.8"
            fill={chay ? '#dc2626' : '#78716c'}
            className={chay ? 'dau-huong' : undefined}
            style={chay ? { animationDelay: `${i * 0.6}s` } : undefined}
          />
        </g>
      ))}
      <path d="M8 40 h40 l-4 16 a4 4 0 0 1 -4 3 h-24 a4 4 0 0 1 -4 -3 z" fill="#b45309" />
      <rect x="6" y="38" width="44" height="4" rx="2" fill="#d97706" />
      <path d="M22 49 h12" stroke="#fcd34d" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ngay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN');
}

/**
 * Mục "Thắp hương tưởng niệm" trong hồ sơ người đã khuất: mỗi người một nén
 * mỗi ngày, kèm lời tưởng nhớ ngắn; xem số nén và lời của con cháu.
 */
export function ThapHuongSection({ member, nguon, isSharedAccount = false, isAdmin = false, showToast }: Props) {
  const th = useThapHuong(member.id, nguon);
  const [loi, setLoi] = useState('');
  const [suaLoi, setSuaLoi] = useState(false);
  const [dangGui, setDangGui] = useState(false);
  const [baoLoi, setBaoLoi] = useState('');
  const ids = { tieuDe: useId(), loi: useId(), dem: useId() };

  if (member.trang_thai !== 'da_mat') return null;
  if (th.chuaCo) {
    return isAdmin ? (
      <p className="text-sm text-stone-500">
        Máy chủ chưa có phần Thắp hương tưởng niệm. Chạy lại supabase/schema.sql trên Supabase để bật.
      </p>
    ) : null;
  }
  const d = th.data;
  // Chưa tải xong, hoặc tài khoản chưa được duyệt (máy chủ trả null): ẩn.
  if (!d && !th.error) return null;

  const gui = async () => {
    setBaoLoi('');
    setDangGui(true);
    try {
      await th.thap(chuanLoi(loi));
      const daThapTruoc = d?.da_thap;
      setLoi('');
      setSuaLoi(false);
      showToast?.(daThapTruoc ? 'Đã lưu lời tưởng nhớ.' : `Đã thắp một nén hương tưởng nhớ ${member.ho_ten}.`, 'success');
    } catch (e) {
      setBaoLoi((e as Error).message);
    } finally {
      setDangGui(false);
    }
  };

  const xoa = async (id: string, boi: string) => {
    if (!window.confirm(`Xóa lời tưởng nhớ của ${boi}? Nén hương vẫn được tính.`)) return;
    setBaoLoi('');
    try {
      await th.xoaLoi(id);
    } catch (e) {
      setBaoLoi((e as Error).message);
    }
  };

  const conLai = LOI_TOI_DA - loi.length;
  const oViet = (
    <div className="space-y-1">
      <label htmlFor={ids.loi} className="block text-sm font-semibold text-stone-800">
        Lời tưởng nhớ <span className="font-normal text-stone-500">(không bắt buộc)</span>
      </label>
      <textarea
        id={ids.loi}
        value={loi}
        maxLength={LOI_TOI_DA}
        rows={2}
        onChange={(e) => setLoi(e.target.value)}
        aria-describedby={ids.dem}
        placeholder="Ví dụ: Con cháu nhớ ơn ông, nguyện sống hiếu thuận."
        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
      />
      <p id={ids.dem} className={`text-xs ${conLai < 20 ? 'text-amber-700' : 'text-stone-500'}`}>
        Còn {conLai} chữ
      </p>
    </div>
  );

  return (
    <section aria-labelledby={ids.tieuDe}>
      <h3 id={ids.tieuDe} className="flex items-center gap-1.5 font-bold text-stone-900 mb-2">
        <Flame className="w-4 h-4" aria-hidden="true" /> Thắp hương tưởng niệm
      </h3>
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-3">
        <div className="flex items-center gap-3">
          <BatHuong chay={Boolean(d?.da_thap)} />
          <div className="min-w-0">
            <p className="font-bold text-amber-950" aria-live="polite">
              {d ? cauSoNen(d) : 'Chưa xem được số nén hương'}
            </p>
            {d?.da_thap ? (
              <p className="text-sm text-stone-700">
                Bạn đã thắp một nén hương hôm nay{nguon === 'may_nay' ? ' (lưu trên máy này)' : ''}. Mai có thể thắp tiếp.
              </p>
            ) : (
              <p className="text-sm text-stone-700">
                Mỗi người thắp một nén mỗi ngày, có thể kèm vài lời tưởng nhớ.
              </p>
            )}
          </div>
        </div>

        {th.error && <p className="text-sm text-red-700">{th.error}</p>}

        {d && isSharedAccount && (
          <p className="text-sm text-stone-600">Tài khoản dùng chung chỉ xem được. Đăng nhập tài khoản riêng để thắp hương.</p>
        )}

        {d && !isSharedAccount && !d.da_thap && (
          <div className="space-y-2">
            {oViet}
            <button
              type="button"
              onClick={gui}
              disabled={dangGui}
              className="w-full min-h-11 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white font-bold cursor-pointer"
            >
              {dangGui ? 'Đang thắp…' : 'Thắp một nén hương'}
            </button>
          </div>
        )}

        {d && !isSharedAccount && d.da_thap && (
          <div className="space-y-2">
            {d.loi_cua_toi && !suaLoi && (
              <p className="text-sm text-stone-800">
                Lời của bạn hôm nay: <q className="italic">{d.loi_cua_toi}</q>
              </p>
            )}
            {suaLoi ? (
              <>
                {oViet}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={gui}
                    disabled={dangGui || !chuanLoi(loi)}
                    className="min-h-11 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white font-bold cursor-pointer"
                  >
                    {dangGui ? 'Đang lưu…' : 'Lưu lời'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSuaLoi(false)}
                    className="min-h-11 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-semibold cursor-pointer"
                  >
                    Thôi
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setLoi(d.loi_cua_toi);
                  setSuaLoi(true);
                }}
                className="min-h-11 px-3 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 text-amber-950 font-semibold cursor-pointer"
              >
                {d.loi_cua_toi ? 'Sửa lời tưởng nhớ' : 'Viết lời tưởng nhớ'}
              </button>
            )}
          </div>
        )}

        {baoLoi && (
          <p role="alert" className="text-sm text-red-700">
            {baoLoi}
          </p>
        )}

        {d && d.loi.length > 0 && (
          <div>
            <p className="text-sm font-semibold text-stone-800 mb-1">Lời con cháu tưởng nhớ</p>
            <ul className="space-y-2">
              {d.loi.map((l) => (
                <li key={l.id} className="rounded-lg bg-white border border-amber-100 px-3 py-2 flex gap-2 items-start">
                  <div className="min-w-0 flex-1">
                    <p className="text-stone-900 break-words">{l.loi}</p>
                    <p className="text-xs text-stone-500">
                      {l.boi}
                      {ngay(l.luc) ? ` · ${ngay(l.luc)}` : ''}
                    </p>
                  </div>
                  {l.xoa_duoc && (
                    <button
                      type="button"
                      onClick={() => xoa(l.id, l.boi)}
                      aria-label={`Xóa lời tưởng nhớ của ${l.boi}`}
                      title="Xóa lời (nén hương vẫn tính)"
                      className="shrink-0 w-11 h-11 -m-2 flex items-center justify-center rounded-lg text-stone-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
