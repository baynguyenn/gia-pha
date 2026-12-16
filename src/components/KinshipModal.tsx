import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Users, X } from 'lucide-react';
import { Member } from '../types/genealogy';
import { calculateVietnameseKinship } from '../utils/genealogyRules';

interface KinshipModalProps {
  open: boolean;
  members: Member[];
  initialMemberA?: Member | null;
  onClose: () => void;
}

export const KinshipModal: React.FC<KinshipModalProps> = ({
  open,
  members,
  initialMemberA,
  onClose,
}) => {
  const [idA, setIdA] = useState<string>('');
  const [idB, setIdB] = useState<string>('');
  const [filterA, setFilterA] = useState('');
  const [filterB, setFilterB] = useState('');

  // Mở hộp: xoá ô lọc cũ, đặt A theo thẻ đang xem. Chỉ chạy khi mở hộp hoặc đổi người mở,
  // không chạy lại mỗi lần dữ liệu cập nhật (trước đây A bị nhảy về người cũ).
  useEffect(() => {
    if (!open) return;
    setFilterA('');
    setFilterB('');
    if (initialMemberA) setIdA(initialMemberA.id);
  }, [open, initialMemberA]);

  // Chưa có ai được chọn (dữ liệu vừa tải xong) thì chọn mặc định.
  useEffect(() => {
    if (!open || members.length === 0) return;
    if (!idA) setIdA(members[0].id);
    if (!idB && members.length > 1) setIdB(members[Math.min(10, members.length - 1)].id);
  }, [open, members, idA, idB]);

  const sortedMembers = useMemo(
    () => [...members].sort((a, b) => a.doi - b.doi || a.ho_ten.localeCompare(b.ho_ten, 'vi')),
    [members]
  );

  const optionsA = useMemo(() => {
    const q = filterA.trim().toLocaleLowerCase('vi-VN');
    if (!q) return sortedMembers;
    return sortedMembers.filter(
      (m) =>
        m.ho_ten.toLocaleLowerCase('vi-VN').includes(q) ||
        m.id.toLocaleLowerCase('vi-VN').includes(q) ||
        m.nam_sinh.includes(q)
    );
  }, [filterA, sortedMembers]);

  const optionsB = useMemo(() => {
    const q = filterB.trim().toLocaleLowerCase('vi-VN');
    if (!q) return sortedMembers;
    return sortedMembers.filter(
      (m) =>
        m.ho_ten.toLocaleLowerCase('vi-VN').includes(q) ||
        m.id.toLocaleLowerCase('vi-VN').includes(q) ||
        m.nam_sinh.includes(q)
    );
  }, [filterB, sortedMembers]);

  // Gõ lọc làm người đang chọn biến khỏi danh sách: ô chọn hiện người đầu danh sách,
  // nên phải đặt luôn người đó làm A/B, kết quả mới khớp với tên đang hiện.
  useEffect(() => {
    if (optionsA.length > 0 && !optionsA.some((m) => m.id === idA)) setIdA(optionsA[0].id);
  }, [optionsA, idA]);
  useEffect(() => {
    if (optionsB.length > 0 && !optionsB.some((m) => m.id === idB)) setIdB(optionsB[0].id);
  }, [optionsB, idB]);

  const memberA = useMemo(() => members.find((m) => m.id === idA) ?? null, [idA, members]);
  const memberB = useMemo(() => members.find((m) => m.id === idB) ?? null, [idB, members]);

  const result = useMemo(() => {
    if (!memberA || !memberB) return null;
    return calculateVietnameseKinship(memberA, memberB, members);
  }, [memberA, memberB, members]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6 backdrop-blur-[1px]">
      <div className="bg-[#fdfaf3] w-full max-w-2xl rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 bg-gradient-to-r from-red-900 to-amber-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-base sm:text-lg font-bold">Tra cứu cách xưng hô</h2>
              <p className="text-xs text-amber-100/85">
                Chọn hai người để xem họ gọi nhau là gì (tính theo đời, thứ bậc anh em, bên nội hay bên ngoại)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Person A */}
            <div className="bg-white p-3 rounded-xl border border-stone-200 space-y-2">
              <div className="text-xs font-bold text-red-900">Người thứ nhất (A)</div>
              <input
                type="text"
                value={filterA}
                onChange={(e) => setFilterA(e.target.value)}
                placeholder="Gõ tên hoặc năm sinh để lọc…"
                className="w-full px-2.5 py-1 text-xs border border-stone-300 rounded-lg"
              />
              <select
                value={idA}
                onChange={(e) => setIdA(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-stone-50 font-semibold"
              >
                {optionsA.map((m) => (
                  <option key={m.id} value={m.id}>
                    [Đời {m.doi}] {m.ho_ten} {m.nam_sinh ? `(${m.nam_sinh})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Person B */}
            <div className="bg-white p-3 rounded-xl border border-stone-200 space-y-2">
              <div className="text-xs font-bold text-sky-900">Người thứ hai (B)</div>
              <input
                type="text"
                value={filterB}
                onChange={(e) => setFilterB(e.target.value)}
                placeholder="Gõ tên hoặc năm sinh để lọc…"
                className="w-full px-2.5 py-1 text-xs border border-stone-300 rounded-lg"
              />
              <select
                value={idB}
                onChange={(e) => setIdB(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-stone-50 font-semibold"
              >
                {optionsB.map((m) => (
                  <option key={m.id} value={m.id}>
                    [Đời {m.doi}] {m.ho_ten} {m.nam_sinh ? `(${m.nam_sinh})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                const tmp = idA;
                setIdA(idB);
                setIdB(tmp);
                const tmpFilter = filterA;
                setFilterA(filterB);
                setFilterB(tmpFilter);
              }}
              className="px-3 py-1 rounded-full bg-stone-200 hover:bg-stone-300 text-xs font-semibold text-stone-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Đổi chiều A ↔ B
            </button>
          </div>

          {(optionsA.length === 0 || optionsB.length === 0) && (
            <div className="text-xs text-red-800 bg-red-50 rounded-lg p-2.5 border border-red-200">
              Không tìm thấy ai khớp ô lọc {optionsA.length === 0 ? 'A' : 'B'}. Hãy sửa hoặc xóa chữ trong ô lọc.
            </div>
          )}

          {memberA && memberB && result && optionsA.length > 0 && optionsB.length > 0 && (
            <div className="bg-gradient-to-br from-amber-50 to-red-50/50 rounded-xl border border-amber-300 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white rounded-lg p-3 border border-amber-200 shadow-2xs">
                  <div className="text-[11px] text-stone-500">
                    <strong>{memberA.ho_ten}</strong> (Đời {memberA.doi}) gọi{' '}
                    <strong>{memberB.ho_ten}</strong> là:
                  </div>
                  <div className="text-xl font-extrabold text-red-800 mt-1">{result.aCallsB}</div>
                </div>

                <div className="bg-white rounded-lg p-3 border border-amber-200 shadow-2xs">
                  <div className="text-[11px] text-stone-500">
                    <strong>{memberB.ho_ten}</strong> (Đời {memberB.doi}) gọi{' '}
                    <strong>{memberA.ho_ten}</strong> là:
                  </div>
                  <div className="text-xl font-extrabold text-sky-800 mt-1">{result.bCallsA}</div>
                </div>
              </div>

              <div className="text-xs text-stone-700 bg-white/80 rounded-lg p-2.5 border border-amber-200/70">
                <strong>Căn cứ phả hệ:</strong> {result.explanation}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
