import fs from 'node:fs';
import path from 'node:path';
import { DATA_RULES, checkDataRules } from '../src/utils/dataRules.mjs';

// Nhận đường dẫn file CSV làm tham số; mặc định file bundle trong app.
//   node scripts/validate-csv.mjs [đường dẫn CSV]
const CSV_PATH = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : path.resolve(process.cwd(), 'data/gia-pha-mau.csv');
const EXPECTED_HEADERS = [
  'id', 'ho_ten', 'vai_tro', 'gioi_tinh', 'doi', 'id_bo', 'id_chong', 'thu_tu',
  'trang_thai', 'nam_sinh', 'ngay_mat', 'ngay_gio_am', 'thong_tin_chong',
  'nghe_nghiep', 'noi_cong_tac', 'hoc_vi', 'hoc_ham', 'giai_thuong',
  'so_dien_thoai', 'dia_chi', 'ghi_chu', 'chua_xac_minh', 'id_me'
];

// Dò dấu phân cách từ dòng tiêu đề (giống src/utils/csv.ts).
function detectDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        if (counts[','] + counts[';'] + counts['\t'] > 0) break;
        continue;
      }
      if (ch in counts) counts[ch]++;
    }
  }
  const best = [',', ';', '\t'].reduce((a, d) => (counts[d] > counts[a] ? d : a), ',');
  return counts[best] > 0 ? best : null;
}

// Trả { rows, lines, unclosedQuoteLine }; lines[i] là số dòng trong tệp nơi hàng i bắt đầu.
function parseCSV(text, delimiter) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [], lines = [];
  let row = [], cell = '', inQuotes = false, line = 1, rowStart = 1, quoteLine = 0;
  const endRow = () => {
    row.push(cell.trim()); cell = '';
    if (row.some(c => c !== '')) { rows.push(row); lines.push(rowStart); }
    row = [];
  };
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i], next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else { if (ch === '\n') line++; cell += ch; }
    } else {
      if (ch === '"') { inQuotes = true; quoteLine = line; }
      else if (ch === delimiter) { row.push(cell.trim()); cell = ''; }
      else if (ch === '\r' && next === '\n') { endRow(); i++; line++; rowStart = line; }
      else if (ch === '\n' || ch === '\r') { endRow(); line++; rowStart = line; }
      else cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) endRow();
  return { rows, lines, unclosedQuoteLine: inQuotes ? quoteLine : null };
}

function fatal(msg) {
  console.error(`❌ ${msg}`);
  process.exit(1);
}

function extractYear(val) {
  const m = String(val || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

let raw;
try {
  raw = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(CSV_PATH));
} catch (e) {
  if (e && e.code === 'ENOENT') fatal(`Không tìm thấy tệp ${CSV_PATH}.`);
  fatal('Tệp không phải mã UTF-8 nên chữ có dấu bị vỡ. Trong Excel chọn Lưu thành → "CSV UTF-8 (phân cách bằng dấu phẩy)" rồi kiểm lại.');
}
const delimiter = detectDelimiter(raw);
if (!delimiter) fatal('Không nhận ra dấu phân cách ở dòng tiêu đề (cần dấu phẩy, dấu chấm phẩy hoặc tab).');
const parsed = parseCSV(raw, delimiter);
if (parsed.unclosedQuoteLine !== null) {
  fatal(`Dòng ${parsed.unclosedQuoteLine}: có dấu ngoặc kép mở mà không đóng, phần còn lại của tệp bị gộp vào một ô.`);
}
const rows = parsed.rows;
if (rows.length === 0) fatal('Tệp CSV không có dòng nào.');
const headers = rows[0];
const errors = [];
const warnings = [];

// Chuẩn 27 cột: 23 cột cũ + ten_khac (tên khác) + loai_con, id_bo_de (con
// nuôi, thừa tự, con riêng) + loai_vo (vợ kế, vợ lẽ) ở cuối. Tệp cũ 23, 24
// hoặc 26 cột vẫn hợp lệ.
const FULL_HEADERS = [...EXPECTED_HEADERS, 'ten_khac', 'loai_con', 'id_bo_de', 'loai_vo'];
const headersMatch = (want) => headers.length === want.length && headers.every((h, i) => h === want[i]);
if (![23, 24, 26, 27].some((n) => headersMatch(FULL_HEADERS.slice(0, n)))) {
  errors.push(`Header CSV không khớp chuẩn 27 cột (tệp cũ 23, 24 hoặc 26 cột vẫn được).`);
}

const members = [];
rows.slice(1).forEach((r, idx) => {
  const line = parsed.lines[idx + 1];
  if (r.length !== headers.length) {
    errors.push(`Dòng ${line} có ${r.length} ô, cần ${headers.length} (có thể thiếu hoặc thừa dấu phân cách / ngoặc kép).`);
    return;
  }
  const obj = { _line: line };
  FULL_HEADERS.forEach((h, i) => obj[h] = (r[i] ?? '').trim());
  members.push(obj);
});

const byId = new Map();
for (const m of members) {
  if (!m.id) errors.push(`Dòng ${m._line}: Thiếu id.`);
  else if (byId.has(m.id)) errors.push(`Dòng ${m._line}: Trùng id "${m.id}".`);
  else byId.set(m.id, m);

  if (!m.ho_ten) errors.push(`Dòng ${m._line} (${m.id}): Thiếu ho_ten.`);
  const checkEnum = (col, allowed) => {
    if (m[col] !== '' && !allowed.includes(col === 'chua_xac_minh' ? m[col].toLowerCase() : m[col])) {
      errors.push(`Dòng ${m._line} (${m.id}): cột ${col} có giá trị "${m[col]}", chỉ nhận: ${allowed.join(', ')} (hoặc để trống).`);
    }
  };
  // Ba cột này app tự điền mặc định khi để trống (xuat_dinh / Nam / đời 1), nên
  // khi kiểm tệp chép từ phả giấy phải bắt điền rõ.
  for (const col of ['vai_tro', 'gioi_tinh', 'doi']) {
    if (m[col] === '') errors.push(`Dòng ${m._line} (${m.id}): thiếu ${col}.`);
  }
  checkEnum('vai_tro', ['xuat_dinh', 'vo_dau', 'con_gai']);
  checkEnum('gioi_tinh', ['Nam', 'Nu']);
  checkEnum('trang_thai', ['con_song', 'da_mat']);
  checkEnum('chua_xac_minh', ['0', '1', 'true', 'false']);
  for (const [col, max] of [['doi', 100], ['thu_tu', 1000]]) {
    if (m[col] !== '' && (!/^\d+$/.test(m[col]) || Number(m[col]) < 1 || Number(m[col]) > max)) {
      errors.push(`Dòng ${m._line} (${m.id}): cột ${col} có giá trị "${m[col]}", chỉ nhận số nguyên từ 1 đến ${max} (hoặc để trống).`);
    }
  }
}

const childOrderSet = new Set();
const wifeOrderSet = new Set();

for (const m of members) {
  const doi = Number(m.doi);
  if (m.vai_tro === 'vo_dau') {
    if (!m.id_chong || !byId.has(m.id_chong)) {
      errors.push(`Dòng ${m._line} (${m.id}): vo_dau thiếu hoặc sai id_chong "${m.id_chong}".`);
    } else {
      const h = byId.get(m.id_chong);
      if (h.vai_tro !== 'xuat_dinh') errors.push(`Dòng ${m._line} (${m.id}): id_chong "${m.id_chong}" không phải xuat_dinh.`);
      if (Number(h.doi) !== doi) errors.push(`Dòng ${m._line} (${m.id}): Lệch đời vợ (${doi}) - chồng (${h.doi}).`);
      const k = `${m.id_chong}::${m.thu_tu}`;
      if (wifeOrderSet.has(k)) errors.push(`Dòng ${m._line} (${m.id}): Trùng thu_tu vợ (${m.thu_tu}) của chồng ${m.id_chong}.`);
      wifeOrderSet.add(k);

      const yH = extractYear(h.nam_sinh), yW = extractYear(m.nam_sinh);
      if (yH && yW && Math.abs(yH - yW) > 35) {
        warnings.push(`Chênh tuổi vợ-chồng > 35: ${h.ho_ten} (${yH}) & ${m.ho_ten} (${yW}).`);
      }
    }
  } else if (doi > 1) {
    if (!m.id_bo || !byId.has(m.id_bo)) {
      errors.push(`Dòng ${m._line} (${m.id}): Đời ${doi} thiếu hoặc sai id_bo "${m.id_bo}".`);
    } else {
      const dad = byId.get(m.id_bo);
      if (dad.vai_tro === 'con_gai') {
        // Ngoại lệ phả đồ: con nối theo mẹ (con nối theo mẹ), ghi chú trong ghi_chu.
        warnings.push(`Nối theo mẹ (con_gai): ${m.ho_ten} (${m.id}) -> mẹ ${dad.ho_ten} (${dad.id}).`);
      } else if (dad.vai_tro !== 'xuat_dinh') errors.push(`Dòng ${m._line} (${m.id}): id_bo "${m.id_bo}" không phải xuat_dinh.`);
      if (Number(dad.doi) !== doi - 1) errors.push(`Dòng ${m._line} (${m.id}): Lệch đời con (${doi}) - bố (${dad.doi}).`);
      const k = `${m.id_bo}::${m.thu_tu}`;
      if (childOrderSet.has(k)) errors.push(`Dòng ${m._line} (${m.id}): Trùng thu_tu con (${m.thu_tu}) của bố ${m.id_bo}.`);
      childOrderSet.add(k);

      const yD = extractYear(dad.nam_sinh), yC = extractYear(m.nam_sinh);
      if (yD && yC && (yC - yD < 15 || yC - yD > 75)) {
        warnings.push(`Tuổi bố-con cần lưu ý (${yC - yD} tuổi): bố ${dad.ho_ten} (${yD}) → con ${m.ho_ten} (${yC}).`);
      }
    }
  }

  // Mẹ (id_me): nếu có phải là vợ (vo_dau) hoặc mẹ con_gai nối theo mẹ.
  // Mẹ không phải vợ của bố chỉ cảnh báo, không chặn build.
  if (m.id_me) {
    const mother = byId.get(m.id_me);
    if (!mother) {
      errors.push(`Dòng ${m._line} (${m.id}): id_me "${m.id_me}" không tồn tại trong danh sách.`);
    } else if (mother.id === m.id) {
      errors.push(`Dòng ${m._line} (${m.id}): id_me không được trỏ về chính mình.`);
    } else if (mother.vai_tro === 'vo_dau') {
      if (Number(mother.doi) !== doi - 1) {
        errors.push(`Dòng ${m._line} (${m.id}): Lệch đời con (${doi}) - mẹ ${mother.ho_ten} (${mother.doi}).`);
      }
      if (!m.id_bo || mother.id_chong !== m.id_bo) {
        warnings.push(`Mẹ không phải vợ của bố: con ${m.ho_ten} (${m.id}), mẹ ${mother.ho_ten} (${mother.id}), id_bo "${m.id_bo || '(trống)'}".`);
      }
    } else if (mother.vai_tro === 'con_gai' && m.id_bo === mother.id) {
      if (Number(mother.doi) !== doi - 1) {
        errors.push(`Dòng ${m._line} (${m.id}): Lệch đời con (${doi}) - mẹ ${mother.ho_ten} (${mother.doi}).`);
      }
    } else {
      errors.push(`Dòng ${m._line} (${m.id}): id_me "${m.id_me}" (${mother.ho_ten}) phải là vo_dau hoặc mẹ con_gai nối theo mẹ (id_bo trỏ về mẹ).`);
    }
    if (m.vai_tro === 'vo_dau') {
      warnings.push(`Vợ/con dâu có id_me (thường để trống): ${m.ho_ten} (${m.id}) -> ${m.id_me}.`);
    }
  }

  // Vợ kế, vợ lẽ (loai_vo): chỉ cho vợ / con dâu.
  if (m.loai_vo && !['ke', 'le'].includes(m.loai_vo)) {
    errors.push(`Dòng ${m._line} (${m.id}): loai_vo "${m.loai_vo}" không hợp lệ (để trống, ke, le).`);
  } else if (m.loai_vo && m.vai_tro !== 'vo_dau') {
    errors.push(`Dòng ${m._line} (${m.id}): loai_vo chỉ ghi cho vợ, con dâu.`);
  }

  // Con nuôi, thừa tự, con riêng (loai_con) và bố đẻ (id_bo_de).
  if (m.loai_con && !['nuoi', 'thua_tu', 'rieng'].includes(m.loai_con)) {
    errors.push(`Dòng ${m._line} (${m.id}): loai_con "${m.loai_con}" không hợp lệ (để trống, nuoi, thua_tu, rieng).`);
  } else if (m.loai_con && (m.vai_tro === 'vo_dau' || !m.id_bo)) {
    errors.push(`Dòng ${m._line} (${m.id}): loai_con chỉ ghi cho người con có bố trên cây (không ghi cho vợ, con dâu).`);
  }
  if (m.id_bo_de) {
    const de = byId.get(m.id_bo_de);
    if (!['nuoi', 'thua_tu'].includes(m.loai_con)) {
      errors.push(`Dòng ${m._line} (${m.id}): id_bo_de chỉ ghi cho con nuôi, con thừa tự.`);
    } else if (!de) {
      errors.push(`Dòng ${m._line} (${m.id}): id_bo_de "${m.id_bo_de}" không tồn tại trong danh sách.`);
    } else if (de.id === m.id || de.id === m.id_bo || de.vai_tro === 'vo_dau') {
      errors.push(`Dòng ${m._line} (${m.id}): id_bo_de phải là người khác bố trên cây và không phải vợ, con dâu.`);
    }
  }

  // Check birth <= death
  const yB = extractYear(m.nam_sinh), yM = extractYear(m.ngay_mat);
  if (yB && yM && yM < yB) {
    errors.push(`Dòng ${m._line} (${m.id}): Năm mất (${yM}) nhỏ hơn năm sinh (${yB}).`);
  }

  // Check cycle
  let cur = m, steps = 0;
  while (cur && cur.id_bo && steps < 20) {
    cur = byId.get(cur.id_bo);
    steps++;
    if (cur && cur.id === m.id) {
      errors.push(`Dòng ${m._line} (${m.id}): Phát hiện vòng lặp bố-con!`);
      break;
    }
  }
}

// Bảng quy tắc R1–R8 (module dùng chung src/utils/dataRules.mjs).
const ruleMembers = members.map((m) => ({
  ...m,
  doi: Number(m.doi),
  thu_tu: Number(m.thu_tu),
  chua_xac_minh: ['1', 'true'].includes(m.chua_xac_minh.toLowerCase()),
}));
const ruleResult = checkDataRules(ruleMembers, {
  stats: {
    total: ruleMembers.length,
    alive: ruleMembers.filter((m) => m.trang_thai === 'con_song').length,
    dead: ruleMembers.filter((m) => m.trang_thai === 'da_mat').length,
  },
});
console.log('📋 Kiểm tra tự động R1–R8:');
for (const rule of DATA_RULES) {
  const n = ruleResult.counts[rule.code] ?? 0;
  const mark = n === 0 ? '✅' : rule.level === 'block' ? '❌' : '⚠️ ';
  console.log(`   ${mark} ${rule.code} (${rule.level === 'block' ? 'Chặn' : 'Cảnh báo'}): ${n} — ${rule.label}`);
}
for (const issue of ruleResult.issues) {
  if (issue.level === 'block') {
    errors.push(`[${issue.rule}] ${issue.memberName} (${issue.memberId}): ${issue.message}`);
  }
}

console.log(`✅ Đã kiểm tra ${members.length} thành viên.`);
if (warnings.length) {
  console.log(`⚠️  Cảnh báo (${warnings.length}) [không chặn build]:`);
  warnings.forEach(w => console.log('   -', w));
}
if (errors.length) {
  console.error(`❌ Lỗi nghiêm trọng (${errors.length}) [chặn build]:`);
  errors.forEach(e => console.error('   -', e));
  process.exit(1);
}