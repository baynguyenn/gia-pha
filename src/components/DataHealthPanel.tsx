import React, { useMemo, useState } from 'react';
import { Activity, CheckCircle2 } from 'lucide-react';
import type { Member } from '../types/genealogy';
import {
  DATA_RULES,
  checkDataRules,
  type DataRuleCode,
} from '../utils/dataRules.mjs';
import { detectDataWarnings } from '../utils/genealogyRules';

/**
 * Mục thêm ngoài R1–R9: ngày giỗ âm lịch có ghi nhưng chưa nhắc giỗ được
 * (app chưa đọc được, hoặc người đó đang ghi là còn sống).
 */
const GIO_CODE = 'GIO';
const GIO_LABEL =
  'Ngày giỗ có ghi nhưng chưa nhắc giỗ được: app chưa đọc được (ghi lại dạng ngày/tháng, ví dụ 15/7) hoặc người đó đang ghi là còn sống';

interface PanelIssue {
  memberId: string;
  memberName: string;
  message: string;
  suggestion?: string;
}

/**
 * Bảng Sức khỏe dữ liệu (mục 3): đếm theo từng quy tắc R1–R9, bấm vào
 * một quy tắc ra danh sách người + nút mở thẻ. R4 hiện gợi ý mẹ theo năm
 * sinh chỉ để hỏi, không tự điền. Thêm mục "Ngày giỗ": các ô ngày giỗ có
 * chữ nhưng chưa đọc được (lấy từ detectDataWarnings) để Admin tìm và sửa.
 */
export const DataHealthPanel: React.FC<{
  members: Member[];
  onOpenMember: (member: Member) => void;
}> = ({ members, onOpenMember }) => {
  const [openRule, setOpenRule] = useState<DataRuleCode | typeof GIO_CODE | null>(null);
  const result = useMemo(() => checkDataRules(members), [members]);
  const gioIssues = useMemo<PanelIssue[]>(
    () =>
      detectDataWarnings(members)
        .filter((w) => w.category === 'gio_unparsed')
        .map((w) => ({ memberId: w.memberId, memberName: w.memberName, message: w.message })),
    [members],
  );
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const openIssues: PanelIssue[] =
    openRule === GIO_CODE
      ? gioIssues
      : openRule
        ? result.issues.filter((i) => i.rule === openRule)
        : [];
  const openDef = DATA_RULES.find((r) => r.code === openRule);
  const openShort = openRule === GIO_CODE ? 'Ngày giỗ' : openDef?.short;
  const openLabel = openRule === GIO_CODE ? GIO_LABEL : openDef ? `Quy tắc: ${openDef.label}` : '';
  const gioOpen = openRule === GIO_CODE;

  return (
    <div className="px-3 sm:px-5 py-2.5 bg-white border-b border-stone-200 text-xs shrink-0">
      <p className="font-bold text-stone-900 inline-flex items-center gap-1.5 mb-2">
        <Activity className="w-4 h-4 text-red-800" /> Kiểm tra dữ liệu
        <span className="font-normal text-stone-500">
          ({result.stats.total} người • còn sống {result.stats.alive} • đã mất {result.stats.dead})
        </span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {DATA_RULES.map((rule) => {
          const n = result.counts[rule.code] ?? 0;
          const isOpen = openRule === rule.code;
          const cls =
            n === 0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : rule.level === 'block'
                ? 'bg-red-50 border-red-300 text-red-900'
                : 'bg-amber-50 border-amber-300 text-amber-900';
          return (
            <button
              key={rule.code}
              type="button"
              title={rule.label}
              onClick={() => setOpenRule(isOpen ? null : rule.code)}
              className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer ${cls} ${isOpen ? 'ring-2 ring-red-800/40' : ''}`}
            >
              {n === 0 && <CheckCircle2 className="w-3.5 h-3.5" />}
              {rule.short}: {n}
              {n > 0 && (
                <span className="font-normal">
                  {rule.level === 'block' ? '(phải sửa)' : '(nên xem lại)'}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          title={GIO_LABEL}
          onClick={() => setOpenRule(gioOpen ? null : GIO_CODE)}
          className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer ${
            gioIssues.length === 0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          } ${gioOpen ? 'ring-2 ring-red-800/40' : ''}`}
        >
          {gioIssues.length === 0 && <CheckCircle2 className="w-3.5 h-3.5" />}
          Ngày giỗ: {gioIssues.length}
          {gioIssues.length > 0 && <span className="font-normal">(nên xem lại)</span>}
        </button>
      </div>
      {openRule && (
        <div className="mt-2 max-h-56 overflow-y-auto space-y-1.5">
          <p className="font-semibold text-stone-700">
            {openShort}: {openIssues.length} trường hợp
          </p>
          <p className="text-[11px] text-stone-500">{openLabel}</p>
          {openIssues.length === 0 ? (
            <p className="text-emerald-800 font-semibold">Không có trường hợp nào.</p>
          ) : (
            openIssues.map((issue, idx) => {
              const member = byId.get(issue.memberId);
              return (
                <div
                  key={`${issue.memberId}-${idx}`}
                  className="bg-[#fdfaf3] rounded-lg border border-stone-200 px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold cat-ngang">
                      {member ? `[Đời ${member.doi}] ` : ''}
                      {issue.memberName} ({issue.memberId})
                    </div>
                    <div className="text-[11px] text-stone-600">{issue.message}</div>
                    {issue.suggestion && (
                      <div className="text-[11px] text-amber-800">{issue.suggestion}</div>
                    )}
                  </div>
                  {member && (
                    <button
                      type="button"
                      onClick={() => onOpenMember(member)}
                      className="px-2 py-0.5 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold text-[11px] cursor-pointer shrink-0"
                    >
                      Mở để sửa
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
