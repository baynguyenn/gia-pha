// Kiểm tra dữ liệu tự động R1–R10 (mục 3 cải tiến 12/12/2026; R10 con nuôi,
// thừa tự, con riêng thêm 20/12/2026).
// Module dùng chung cho app (import qua dataRules.d.ts), script
// scripts/validate-csv.mjs và bước kiểm tra trước khi xuất/in.
// Thuần logic, không phụ thuộc React/Supabase: nhận mảng member dạng
// object 24 cột (doi/thu_tu có thể là số hoặc chuỗi số, chua_xac_minh
// boolean hoặc '1'/'').
//
// Mức: 'block' = lỗi nặng, khóa nút Lưu (Admin bỏ qua có lý do);
//      'warn'  = cảnh báo cần xác nhận.
// R4 còn "chặn xuất bản cuối" ở tầng luồng xác nhận (mục 4), ở đây là warn.
// R8 không sinh issue theo người: dùng computeDataStats +
// checkStatsConsistency để đối chiếu số liệu đầu trang/ảnh in với members.

export const DATA_RULES = [
  { code: 'R1', level: 'block', short: 'Trùng mã', label: 'Không trùng id' },
  { code: 'R2', level: 'block', short: 'Nối sai người', label: 'Bố/chồng/mẹ đã nối tới người có thật, đúng vai trò' },
  { code: 'R3', level: 'block', short: 'Lệch đời', label: 'Đời con = đời bố/mẹ + 1; đời vợ = đời chồng' },
  { code: 'R4', level: 'warn', short: 'Con chưa gán mẹ', label: 'Bố có từ 2 vợ thì con phải gán mẹ (chặn xuất bản cuối)' },
  { code: 'R5a', level: 'block', short: 'Đời 1–3 ghi còn sống', label: 'Đời 1–3 không được ghi còn sống' },
  { code: 'R5b', level: 'warn', short: 'Còn sống cần xác nhận', label: 'Đời 4 còn sống, hoặc còn sống quá 100 tuổi — cần xác nhận' },
  { code: 'R6', level: 'warn', short: 'Năm sinh, năm mất vô lý', label: 'Năm mất ≥ năm sinh; con sinh khi bố ≥ 15 tuổi, không quá 1 năm sau khi bố mất' },
  { code: 'R7', level: 'block', short: 'Vòng lặp bố – con', label: 'Không vòng lặp bố–con' },
  { code: 'R8', level: 'block', short: 'Số liệu bản in', label: 'Số liệu đầu trang/ảnh in khớp dữ liệu tại lúc in' },
  { code: 'R9', level: 'warn', short: 'Ghi chú "vợ của…"', label: 'Ghi chú "vợ của …" khớp tên chồng' },
  { code: 'R10', level: 'block', short: 'Con nuôi, thừa tự, vợ kế', label: 'Con nuôi, thừa tự, con riêng ghi đúng: có bố nuôi dưỡng; bố đẻ có thật, khác bố nuôi. Vợ kế, vợ lẽ chỉ ghi cho vợ / con dâu' },
];

const LOAI_CON_HOP_LE = ['', 'nuoi', 'thua_tu', 'rieng'];
const LOAI_VO_HOP_LE = ['', 'ke', 'le'];

const RULE_LEVEL = Object.fromEntries(DATA_RULES.map((r) => [r.code, r.level]));

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

/** Năm 4 chữ số đầu tiên trong chuỗi (nam_sinh/ngay_mat có thể là d/m/yyyy). */
export function extractYear(val) {
  const m = String(val ?? '').match(/\b(1[6-9]\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

const MARTYR_RE = /LIỆT\s+S[ỸĨ]/gu;
// Chữ đứng ngay trước "liệt sỹ" cho biết đang nói về NGƯỜI THÂN là liệt sỹ
// ("con liệt sỹ", "vợ liệt sĩ", "bố là liệt sỹ", "thân nhân liệt sỹ"…).
const MARTYR_KIN_BEFORE =
  /(?:^|[^\p{L}])(?:CON|VỢ|CHỒNG|MẸ|BỐ|CHA|ANH|CHỊ|EM|CHÁU|THÂN NHÂN|GIA ĐÌNH|THỜ CÚNG|THỜ)\s+(?:CỦA\s+|LÀ\s+)?$/u;

// Cùng quy tắc cho chữ gõ không dấu.
const MARTYR_ASCII_RE = /(^|[^\p{L}\p{N}])LIET\s+S[YI](?![\p{L}\p{N}])/gu;
const MARTYR_ASCII_KIN_BEFORE =
  /(?:^|[^A-Z])(?:CON|VO|CHONG|ME|BO|CHA|ANH|CHI|EM|CHAU|THAN NHAN|GIA DINH|THO CUNG|THO)\s+(?:CUA\s+|LA\s+)?$/;

function foldMarks(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Đ/g, 'D');
}

/**
 * Liệt sỹ: ô Giải thưởng / Danh hiệu hoặc Ghi chú có chữ "liệt sỹ" hay
 * "liệt sĩ" (hai cách viết đều gặp, không phân biệt hoa thường, có dấu hay
 * không dấu, chấp nhận chữ gõ dạng tổ hợp dấu và nhiều dấu cách). Ghi chú kiểu "con liệt sỹ",
 * "vợ liệt sĩ" là nói về người thân nên KHÔNG tính. Đây là quy tắc duy
 * nhất cho thống kê, bộ lọc, đầu trang và bản in (qua utils/danhHieu).
 */
export function isMartyr(member) {
  const text = `${member?.giai_thuong ?? ''} ; ${member?.ghi_chu ?? ''}`
    .normalize('NFC')
    .toLocaleUpperCase('vi-VN');
  for (const hit of text.matchAll(MARTYR_RE)) {
    const before = text.slice(Math.max(0, hit.index - 24), hit.index);
    if (!MARTYR_KIN_BEFORE.test(before)) return true;
  }
  // Gõ không dấu: "liet sy", "liet si" (đứng riêng thành chữ, không khớp
  // "bại liet sinh"). Chữ chỉ người thân đứng trước so trên chữ đã bỏ dấu.
  for (const hit of text.matchAll(MARTYR_ASCII_RE)) {
    const start = hit.index + hit[1].length;
    const before = foldMarks(text.slice(Math.max(0, start - 24), start));
    if (!MARTYR_ASCII_KIN_BEFORE.test(before)) return true;
  }
  return false;
}

/** Thống kê R8 tính thẳng từ members. */
export function computeDataStats(members) {
  const total = members.length;
  const alive = members.filter((m) => m.trang_thai === 'con_song').length;
  const dead = members.filter((m) => m.trang_thai === 'da_mat').length;
  const martyrs = members.filter(isMartyr).length;
  const generations = total ? Math.max(...members.map((m) => num(m.doi) || 0)) : 0;
  return { total, alive, dead, martyrs, generations };
}

/**
 * R8: đối chiếu số liệu sắp in/hiện với members hiện tại.
 * Trả mảng issue (rỗng = khớp). stats: {total, alive, dead} của phạm vi in
 * kèm scopeMembers nếu in theo phạm vi; mặc định toàn bộ members.
 */
export function checkStatsConsistency(members, stats, scopeMembers) {
  const expected = computeDataStats(scopeMembers ?? members);
  const issues = [];
  const pairs = [
    ['total', 'Tổng người'],
    ['alive', 'Còn sống'],
    ['dead', 'Đã mất'],
  ];
  for (const [key, label] of pairs) {
    if (stats && stats[key] !== undefined && Number(stats[key]) !== expected[key]) {
      issues.push({
        rule: 'R8',
        level: 'block',
        memberId: '',
        memberName: '',
        message: `Số liệu ${label} sắp in (${stats[key]}) lệch với dữ liệu hiện tại (${expected[key]}).`,
      });
    }
  }
  return issues;
}

/**
 * Gợi ý mẹ cho R4 theo năm sinh — CHỈ để hỏi, không tự điền.
 * Chọn vợ của bố có tuổi khi sinh con hợp lý nhất (15–50), gần 25 nhất.
 */
function suggestMother(child, wives) {
  const childYear = extractYear(child.nam_sinh);
  if (!childYear) return null;
  let best = null;
  for (const w of wives) {
    const wy = extractYear(w.nam_sinh);
    if (!wy) continue;
    const age = childYear - wy;
    if (age < 15 || age > 50) continue;
    const score = Math.abs(age - 25);
    if (!best || score < best.score) best = { wife: w, age, score };
  }
  return best;
}

/**
 * Chạy R1–R7 (+ R8 nếu truyền stats) trên danh sách members.
 * opts: { nowYear?: number, stats?: {total,alive,dead}, scopeMembers?: [] }
 * Trả { issues, counts: {R1: n, ...}, stats }.
 */
export function checkDataRules(members, opts = {}) {
  const nowYear = opts.nowYear ?? new Date().getFullYear();
  const issues = [];
  const push = (rule, member, message, extra = {}) =>
    issues.push({
      rule,
      level: RULE_LEVEL[rule],
      memberId: member?.id ?? '',
      memberName: member?.ho_ten ?? '',
      message,
      ...extra,
    });

  // R1: trùng id (mỗi lần xuất hiện thừa tính 1).
  const byId = new Map();
  for (const m of members) {
    if (!m.id) {
      push('R1', m, 'Thiếu id.');
    } else if (byId.has(m.id)) {
      push('R1', m, `Trùng id "${m.id}" với ${byId.get(m.id).ho_ten}.`);
    } else {
      byId.set(m.id, m);
    }
  }

  // Vợ theo chồng (cho R4 + gợi ý mẹ).
  const wivesByHusband = new Map();
  for (const m of members) {
    if (m.vai_tro === 'vo_dau' && m.id_chong) {
      const arr = wivesByHusband.get(m.id_chong) ?? [];
      arr.push(m);
      wivesByHusband.set(m.id_chong, arr);
    }
  }
  for (const arr of wivesByHusband.values()) {
    arr.sort((a, b) => (num(a.thu_tu) || 0) - (num(b.thu_tu) || 0));
  }

  for (const m of members) {
    const doi = num(m.doi);

    // --- R2 + R3: quan hệ bố/chồng/mẹ ---
    if (m.vai_tro === 'vo_dau') {
      if (!m.id_chong) {
        push('R2', m, 'Vợ/con dâu chưa nối chồng.');
      } else {
        const husband = byId.get(m.id_chong);
        if (!husband) push('R2', m, 'Chồng đã nối không còn trong danh sách (có thể đã bị xóa).');
        else if (husband.vai_tro !== 'xuat_dinh')
          push('R2', m, `Chồng ${husband.ho_ten} (${husband.id}) không phải Suất đinh.`);
        else if (num(husband.doi) !== doi)
          push('R3', m, `Đời vợ (${doi}) lệch đời chồng ${husband.ho_ten} (${num(husband.doi)}).`);
        // R9: ghi chú "vợ của X" phải khớp tên chồng theo id_chong
        // (so không phân biệt hoa/thường; đuôi năm sinh chồng được giữ).
        if (husband) {
          const note = String(m.ghi_chu ?? '').normalize('NFC');
          const seg = note.match(/vợ của\s+([^;.\n,]+)/i)?.[1]?.trim();
          if (seg) {
            const segUp = seg.toLocaleUpperCase('vi-VN');
            const husUp = String(husband.ho_ten ?? '').normalize('NFC').trim().toLocaleUpperCase('vi-VN');
            if (husUp && segUp !== husUp && !segUp.startsWith(husUp + ' ') && !segUp.startsWith(husUp + '(')) {
              push('R9', m, `Ghi chú ghi "vợ của ${seg}" nhưng chồng đã nối là ${husband.ho_ten} — ghi chú lệch tên chồng.`);
            }
          }
        }
      }
    } else if (doi > 1) {
      if (!m.id_bo) {
        push('R2', m, `Đời ${doi} chưa nối bố/mẹ.`);
      } else {
        const father = byId.get(m.id_bo);
        if (!father) push('R2', m, 'Bố đã nối không còn trong danh sách (có thể đã bị xóa).');
        else if (father.vai_tro === 'vo_dau')
          push('R2', m, `Bố đã nối ${father.ho_ten} (${father.id}) là Vợ / Con dâu nên không làm bố được.`);
        // father con_gai = nối theo mẹ (ngoại lệ nối theo mẹ): hợp lệ, không báo.
        else if (num(father.doi) !== doi - 1)
          push(
            'R3',
            m,
            `Đời con (${doi}) ≠ đời ${father.vai_tro === 'con_gai' ? 'mẹ' : 'bố'} ${father.ho_ten} + 1 (chuẩn Đời ${num(father.doi) + 1}).`,
          );
      }
    }

    if (m.id_me) {
      const mother = byId.get(m.id_me);
      if (!mother) push('R2', m, 'Mẹ đã nối không còn trong danh sách (có thể đã bị xóa).');
      else if (mother.id === m.id) push('R2', m, 'Mẹ đang nối về chính mình.');
      else if (mother.vai_tro === 'vo_dau') {
        if (num(mother.doi) !== doi - 1)
          push('R3', m, `Đời con (${doi}) ≠ đời mẹ ${mother.ho_ten} + 1 (chuẩn Đời ${num(mother.doi) + 1}).`);
        else if (!m.id_bo || mother.id_chong !== m.id_bo)
          // Mẹ không phải vợ của bố: cảnh báo mức R2 nhưng không chặn lưu
          // (giữ đúng chuẩn cũ: chỉ cảnh báo để kiểm tra lại gán mẹ).
          issues.push({
            rule: 'R2',
            level: 'warn',
            memberId: m.id,
            memberName: m.ho_ten,
            message: `Mẹ ${mother.ho_ten} không phải vợ của bố — kiểm tra lại gán mẹ.`,
          });
      } else if (mother.vai_tro === 'con_gai' && m.id_bo === mother.id) {
        if (num(mother.doi) !== doi - 1)
          push('R3', m, `Đời con (${doi}) ≠ đời mẹ ${mother.ho_ten} + 1 (chuẩn Đời ${num(mother.doi) + 1}).`);
      } else {
        push('R2', m, `Mẹ đã nối ${mother.ho_ten} (${mother.id}) phải là Vợ / Con dâu, hoặc là Con gái trong họ khi con nối theo mẹ.`);
      }
    }

    // --- R10: vợ kế, vợ lẽ (loai_vo) chỉ cho vợ / con dâu ---
    const loaiVo = String(m.loai_vo ?? '');
    if (!LOAI_VO_HOP_LE.includes(loaiVo)) push('R10', m, `Loại vợ "${loaiVo}" không hợp lệ.`);
    else if (loaiVo && m.vai_tro !== 'vo_dau') push('R10', m, 'Chỉ vợ / con dâu mới ghi vợ kế, vợ lẽ.');

    // --- R10: con nuôi, thừa tự, con riêng + bố đẻ (id_bo_de) ---
    const loaiCon = String(m.loai_con ?? '');
    const boDeId = String(m.id_bo_de ?? '');
    if (!LOAI_CON_HOP_LE.includes(loaiCon)) {
      push('R10', m, `Loại con "${loaiCon}" không hợp lệ.`);
    } else if (loaiCon && m.vai_tro === 'vo_dau') {
      push('R10', m, 'Vợ / con dâu không ghi loại con (con nuôi, thừa tự, con riêng).');
    } else if (loaiCon && !m.id_bo) {
      push('R10', m, 'Con nuôi, thừa tự, con riêng phải nối bố (mẹ) nuôi dưỡng.');
    }
    if (boDeId) {
      const boDe = byId.get(boDeId);
      if (loaiCon !== 'nuoi' && loaiCon !== 'thua_tu')
        push('R10', m, 'Chỉ con nuôi, con thừa tự mới ghi bố đẻ.');
      else if (boDeId === m.id) push('R2', m, 'Bố đẻ đang nối về chính mình.');
      else if (boDeId === m.id_bo) push('R10', m, 'Bố đẻ trùng bố nuôi: là con đẻ thì bỏ ghi con nuôi / thừa tự.');
      else if (!boDe) push('R2', m, 'Bố đẻ đã nối không còn trong danh sách (có thể đã bị xóa).');
      else if (boDe.vai_tro === 'vo_dau')
        push('R2', m, `Bố đẻ đã nối ${boDe.ho_ten} (${boDe.id}) là Vợ / Con dâu nên không làm bố đẻ được.`);
      else {
        // Bố đẻ là con cháu của chính người này: vòng lặp.
        const seen = new Set([boDe.id]);
        let cur = boDe.id_bo ? byId.get(boDe.id_bo) : undefined;
        let guard = 0;
        while (cur && guard++ < members.length + 1 && !seen.has(cur.id)) {
          if (cur.id === m.id) {
            push('R7', m, `Vòng lặp: bố đẻ ${boDe.ho_ten} lại là con cháu của ${m.ho_ten}.`);
            break;
          }
          seen.add(cur.id);
          cur = cur.id_bo ? byId.get(cur.id_bo) : undefined;
        }
      }
    } else if (loaiCon === 'thua_tu') {
      issues.push({
        rule: 'R10',
        level: 'warn',
        memberId: m.id,
        memberName: m.ho_ten,
        message: 'Con thừa tự chưa ghi bố đẻ: nếu bố đẻ có trên cây thì nên ghi để tính đúng máu mủ khi xét cưới hỏi.',
      });
    }

    // --- R4: bố ≥2 vợ, con chưa có mẹ ---
    if (m.vai_tro !== 'vo_dau' && m.id_bo && !m.id_me) {
      const father = byId.get(m.id_bo);
      const wives = father?.vai_tro === 'xuat_dinh' ? wivesByHusband.get(m.id_bo) ?? [] : [];
      if (wives.length >= 2) {
        const sug = suggestMother(m, wives);
        push(
          'R4',
          m,
          `Bố ${father.ho_ten} có ${wives.length} vợ, con chưa gán mẹ.`,
          sug
            ? {
                suggestion: `Gợi ý để hỏi (chưa chắc): ${sug.wife.ho_ten} (sinh ${sug.wife.nam_sinh}, khoảng ${sug.age} tuổi khi sinh con) — cần người trong họ xác nhận, không tự điền.`,
              }
            : { suggestion: 'Chưa đủ năm sinh để gợi ý mẹ — hỏi người trong họ.' },
        );
      }
    }

    // --- R5: còn sống theo đời/tuổi ---
    if (m.trang_thai === 'con_song') {
      if (doi >= 1 && doi <= 3) {
        push('R5a', m, `Đời ${doi} không được ghi còn sống.`);
      } else {
        const by = extractYear(m.nam_sinh);
        const age = by ? nowYear - by : null;
        if (doi === 4 || (age !== null && age > 100)) {
          push(
            'R5b',
            m,
            doi === 4
              ? `Đời 4 đang ghi còn sống${by ? ` (sinh ${by}, khoảng ${age} tuổi)` : ' (chưa có năm sinh)'} — cần cả họ xác nhận.`
              : `Còn sống khoảng ${age} tuổi (sinh ${by}) — cần xác nhận.`,
          );
        }
      }
    }

    // --- R6: năm sinh/mất + tuổi bố ---
    const birthYear = extractYear(m.nam_sinh);
    const deathYear = extractYear(m.ngay_mat);
    if (birthYear && deathYear && deathYear < birthYear) {
      push('R6', m, `Năm mất (${deathYear}) nhỏ hơn năm sinh (${birthYear}).`);
    }
    // Tuổi bố khi sinh con: tính theo bố đẻ (con nuôi, thừa tự: id_bo_de;
    // con riêng của vợ: bố đẻ ngoài họ, không xét).
    const bioFatherId =
      loaiCon === '' ? m.id_bo : loaiCon === 'nuoi' || loaiCon === 'thua_tu' ? boDeId : '';
    if (m.vai_tro !== 'vo_dau' && bioFatherId && birthYear) {
      const father = byId.get(bioFatherId);
      if (father && father.vai_tro === 'xuat_dinh') {
        const fy = extractYear(father.nam_sinh);
        if (fy && birthYear - fy < 15) {
          push('R6', m, `Con sinh khi bố ${father.ho_ten} mới ${birthYear - fy} tuổi (bố sinh ${fy}, con sinh ${birthYear}).`);
        }
        const fd = extractYear(father.ngay_mat);
        if (fd && birthYear > fd + 1) {
          push('R6', m, `Con sinh năm ${birthYear}, quá 1 năm sau khi bố ${father.ho_ten} mất (${fd}).`);
        }
      }
    }

    // --- R7: vòng lặp bố–con ---
    if (m.id_bo) {
      const seen = new Set([m.id]);
      let cur = byId.get(m.id_bo);
      let guard = 0;
      while (cur && guard++ < members.length + 1) {
        if (seen.has(cur.id)) {
          push('R7', m, `Vòng lặp bố–con qua ${cur.ho_ten} (${cur.id}).`);
          break;
        }
        seen.add(cur.id);
        cur = cur.id_bo ? byId.get(cur.id_bo) : undefined;
      }
    }
  }

  // R8 khi caller truyền số liệu sắp in/hiện.
  if (opts.stats) {
    issues.push(...checkStatsConsistency(members, opts.stats, opts.scopeMembers));
  }

  const counts = {};
  for (const r of DATA_RULES) counts[r.code] = 0;
  for (const i of issues) counts[i.rule] = (counts[i.rule] ?? 0) + 1;

  return { issues, counts, stats: computeDataStats(members) };
}

/** Issue mức Chặn. */
export function blockingIssues(issues) {
  return issues.filter((i) => i.level === 'block');
}

/**
 * Lỗi Chặn MỚI phát sinh khi chuyển từ before -> after (so theo
 * rule+memberId+message): lỗi có sẵn từ trước không khóa lần lưu này.
 */
export function newBlockingIssues(beforeMembers, afterMembers, opts = {}) {
  const key = (i) => `${i.rule}|${i.memberId}|${i.message}`;
  const before = new Set(blockingIssues(checkDataRules(beforeMembers, opts).issues).map(key));
  return blockingIssues(checkDataRules(afterMembers, opts).issues).filter(
    (i) => !before.has(key(i)),
  );
}

/**
 * Tiền tố ghi vào last_change_note khi Admin bỏ qua lỗi Chặn có lý do.
 * Máy chủ (save_members) nhận diện tiền tố "[Bỏ qua R3" để cho qua đúng
 * quy tắc đó; nhật ký lưu nguyên văn để truy vết.
 */
export function bypassNoteFor(issue, reason) {
  return `[Bỏ qua ${issue.rule} ${issue.memberId}: ${String(reason).trim()}]`;
}

/**
 * Chữ do người gửi đề xuất tự gõ (họ tên, ghi chú) được chép vào
 * last_change_note khi duyệt. Đổi "[Bỏ qua" thành "(Bỏ qua" để chữ đó không
 * thành lệnh bỏ qua quy tắc của Admin (máy chủ cũng làm vậy khi nhận đề xuất).
 */
export function neutralizeBypassMarker(text) {
  return String(text ?? '').split('[Bỏ qua').join('(Bỏ qua');
}
