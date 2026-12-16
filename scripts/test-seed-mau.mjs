// Test seed họ Mẫu: 44 người, 9 đời (vừa khổ in 120×240 cả hai lựa chọn),
// R1–R8 sạch, đủ ca đặc biệt 005, xưng hô đời 9 gọi tổ đời 1.
// Chạy: node --experimental-strip-types scripts/test-seed-mau.mjs
import fs from 'node:fs';
import path from 'node:path';
import { checkDataRules } from '../src/utils/dataRules.mjs';
import { calculateVietnameseKinship } from '../src/utils/kinship.ts';

const csvPath = path.resolve(process.cwd(), 'data/gia-pha-mau.csv');
const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
const rows = [];
{
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i], next = raw[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
}
const headers = rows[0];
const members = rows.slice(1).filter((r) => r.some((c) => c !== '')).map((cells) => {
  const o = {};
  headers.forEach((h, i) => (o[h] = (cells[i] ?? '').trim()));
  o.doi = Number(o.doi);
  o.thu_tu = Number(o.thu_tu);
  o.chua_xac_minh = o.chua_xac_minh === '1';
  o.version = 1;
  return o;
});

let failures = 0;
const check = (cond, label) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
  if (!cond) failures++;
};

check(members.length >= 40 && members.length <= 48, `seed 40–48 người (${members.length})`);
const maxDoi = Math.max(...members.map((m) => m.doi));
check(maxDoi === 9, `seed đúng 9 đời (max ${maxDoi})`);
const notes = members.map((m) => m.ghi_chu).join(' | ');
for (const kw of ['Con nuôi', 'Con nối theo mẹ', 'nhiều vợ', 'LIỆT SỸ', 'Chưa rõ còn sống', 'ngoài họ', 'Nhánh đứt']) {
  check(notes.includes(kw), `seed có ca: ${kw}`);
}
const { counts, stats } = checkDataRules(members, {
  nowYear: 2026,
  stats: {
    total: members.length,
    alive: members.filter((m) => m.trang_thai === 'con_song').length,
    dead: members.filter((m) => m.trang_thai === 'da_mat').length,
  },
});
console.log('Counts:', counts, 'Stats:', stats);
check(Object.values(counts).every((n) => n === 0), 'R1–R8 đều 0 trên seed mẫu');

const byId = new Map(members.map((m) => [m.id, m]));
const gen9 = byId.get('D9_001');
const root = byId.get('D1_001');
const kin = calculateVietnameseKinship(gen9, root, members);
console.log('Đời 9 gọi Cụ Tổ đời 1:', kin);
check(Boolean(kin) && String(kin.call ?? kin.aCallsB ?? '').includes('Tổ đời 1'),
  'xưng hô 9 đời: đời 9 gọi tổ đời 1 là "Tổ đời 1"');

if (failures) {
  console.error(`❌ ${failures} test FAIL`);
  process.exit(1);
}
console.log('✅ Test seed họ Mẫu PASS');
