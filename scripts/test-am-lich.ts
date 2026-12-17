/**
 * Test quy đổi âm lịch Việt Nam (src/utils/lunar.ts và bản sao api/_lunar.ts).
 *
 * Chạy: node scripts/run-tests.mjs am-lich
 * (hoặc: npx esbuild scripts/test-am-lich.ts --bundle --platform=node
 *  --format=esm --outfile=/tmp/test-am-lich.mjs && node /tmp/test-am-lich.mjs,
 *  chạy từ thư mục gốc của repo)
 *
 * Ba lớp đối chiếu, độc lập với nhau:
 *  A. Bảng ngày đã biết: Tết 2020–2035, tháng nhuận, vài ngày lễ quen thuộc,
 *     và ba ngày từng sai vì lỗi dấu trong getNewMoonDay.
 *  B. Lịch dựng lại từ thiên văn (KHÔNG dùng công thức của lunar.ts): ngày
 *     sóc theo chuỗi đầy đủ của Meeus, "Astronomical Algorithms" ch. 49, kinh
 *     độ mặt trời biểu kiến theo ch. 25, quy tắc tháng 11 chứa Đông chí và
 *     tháng nhuận là tháng đầu tiên không có trung khí, múi giờ +7. So từng
 *     ngày 2000–2050.
 *  C. Tự nhất quán: dương → âm → dương và tính liên tục của ngày âm, 1900–2100.
 * Cuối cùng kiểm hai bản lunar.ts / _lunar.ts giống nhau từng byte sau phần
 * chú thích đầu file, để hai bản không thể lệch nhau lần nữa.
 */
import fs from 'node:fs';
import path from 'node:path';
import { lunarToSolar, solarToLunar, type LunarDate } from '../src/utils/lunar';
import * as apiLunar from '../api/_lunar';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`OK   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
const show = (v: unknown): string => JSON.stringify(v);
const lunarText = (l: LunarDate): string =>
  `${l.day}/${l.month}${l.leap ? ' nhuận' : ''}/${l.year}`;

// Số ngày Julian của một ngày dương lịch (Gregory) và ngược lại, tính qua
// Date.UTC để không dùng chung công thức với lunar.ts.
function jdnOf(d: number, m: number, y: number): number {
  return Math.round(Date.UTC(y, m - 1, d) / 86400000) + 2440588;
}
function dateOf(jdn: number): { d: number; m: number; y: number } {
  const dt = new Date((jdn - 2440588) * 86400000);
  return { d: dt.getUTCDate(), m: dt.getUTCMonth() + 1, y: dt.getUTCFullYear() };
}

// ---------------------------------------------------------------------------
console.log('A1) Ba ngày từng sai vì lỗi dấu trong getNewMoonDay');
// Sóc 12/8/2026 lúc 17:37 UTC = 00:37 ngày 13/8 giờ Việt Nam; sóc 21/3/2023
// lúc 17:23 UTC = 00:23 ngày 22/3: lệch vài chục phút là sai mùng 1.
const audit: Array<[number, number, number, LunarDate]> = [
  [12, 8, 2026, { day: 30, month: 6, year: 2026, leap: false }],
  [27, 8, 2026, { day: 15, month: 7, year: 2026, leap: false }],
  [22, 3, 2023, { day: 1, month: 2, year: 2023, leap: true }],
];
for (const [d, m, y, want] of audit) {
  const got = solarToLunar(d, m, y);
  check(`${d}/${m}/${y} dương = ${lunarText(want)} âm`, show(got) === show(want), `thấy ${lunarText(got)}`);
}

// ---------------------------------------------------------------------------
console.log('A2) Tết Nguyên đán (1/1 âm) 2020–2035');
const TET: Record<number, [number, number]> = {
  2020: [25, 1],
  2021: [12, 2],
  2022: [1, 2],
  2023: [22, 1],
  2024: [10, 2],
  2025: [29, 1],
  2026: [17, 2],
  2027: [6, 2],
  2028: [26, 1],
  2029: [13, 2],
  2030: [2, 2], // Việt Nam 2/2; lịch Trung Quốc (UTC+8) là 3/2
  2031: [23, 1],
  2032: [11, 2],
  2033: [31, 1],
  2034: [19, 2],
  2035: [8, 2],
};
for (const [yearText, [d, m]] of Object.entries(TET)) {
  const y = Number(yearText);
  const solar = lunarToSolar(1, 1, y);
  const back = solarToLunar(d, m, y);
  check(
    `Tết ${y} = ${d}/${m}/${y}`,
    solar !== null &&
      solar.day === d &&
      solar.month === m &&
      solar.year === y &&
      show(back) === show({ day: 1, month: 1, year: y, leap: false }),
    `âm→dương ${show(solar)}, dương→âm ${lunarText(back)}`,
  );
}

// ---------------------------------------------------------------------------
console.log('A3) Tháng nhuận 2020–2035');
const LEAP: Record<number, number> = { 2020: 4, 2023: 2, 2025: 6, 2028: 5, 2031: 3, 2033: 11 };
/** Các tháng nhuận của năm âm y, dò từng ngày từ Tết năm đó tới trước Tết năm sau. */
function leapMonthsOf(y: number): number[] {
  const a = lunarToSolar(1, 1, y);
  const b = lunarToSolar(1, 1, y + 1);
  if (!a || !b) return [-1];
  const found = new Set<number>();
  for (let n = jdnOf(a.day, a.month, a.year); n < jdnOf(b.day, b.month, b.year); n += 1) {
    const { d, m, y: yy } = dateOf(n);
    const l = solarToLunar(d, m, yy);
    if (l.leap) found.add(l.month);
  }
  return [...found];
}
for (let y = 2020; y <= 2035; y += 1) {
  const got = leapMonthsOf(y);
  const want = LEAP[y] ? [LEAP[y]] : [];
  check(
    `năm âm ${y}: ${LEAP[y] ? `nhuận tháng ${LEAP[y]}` : 'không nhuận'}`,
    show(got) === show(want),
    `thấy tháng nhuận ${show(got)}`,
  );
  for (let m = 1; m <= 12; m += 1) {
    const solar = lunarToSolar(1, m, y, true);
    if ((solar !== null) !== (LEAP[y] === m)) {
      check(`lunarToSolar(1, ${m}, ${y}, nhuận)`, false, `thấy ${show(solar)}`);
    }
  }
}
check(
  'tháng 11 nhuận 2033 bắt đầu 22/12/2033, tháng Chạp bắt đầu 20/1/2034',
  show(solarToLunar(22, 12, 2033)) === show({ day: 1, month: 11, year: 2033, leap: true }) &&
    show(solarToLunar(20, 1, 2034)) === show({ day: 1, month: 12, year: 2033, leap: false }),
  `${lunarText(solarToLunar(22, 12, 2033))}; ${lunarText(solarToLunar(20, 1, 2034))}`,
);

// ---------------------------------------------------------------------------
console.log('A4) Vài ngày lễ quen thuộc');
// [ngày âm, tháng âm, năm âm, ngày dương, tháng dương, năm dương]
const FESTIVALS: Array<[string, number, number, number, number, number, number]> = [
  ['Giỗ Tổ Hùng Vương 2024', 10, 3, 2024, 18, 4, 2024],
  ['Giỗ Tổ Hùng Vương 2025', 10, 3, 2025, 7, 4, 2025],
  ['Giỗ Tổ Hùng Vương 2026', 10, 3, 2026, 26, 4, 2026],
  ['Trung thu 2023', 15, 8, 2023, 29, 9, 2023],
  ['Trung thu 2024', 15, 8, 2024, 17, 9, 2024],
  ['Trung thu 2025', 15, 8, 2025, 6, 10, 2025],
  ['Trung thu 2026', 15, 8, 2026, 25, 9, 2026],
];
for (const [name, ld, lm, ly, d, m, y] of FESTIVALS) {
  const solar = lunarToSolar(ld, lm, ly);
  check(
    `${name}: ${ld}/${lm} âm = ${d}/${m}/${y}`,
    solar !== null && solar.day === d && solar.month === m && solar.year === y,
    `thấy ${show(solar)}`,
  );
}

// ---------------------------------------------------------------------------
console.log('B) Đối chiếu với lịch dựng từ thiên văn (Meeus), từng ngày 2000–2050');
const DEG = Math.PI / 180;
const sinD = (deg: number): number => Math.sin(deg * DEG);

/** Thời điểm sóc thứ k (k = 0: sóc 6/1/2000), tính bằng JDE (giờ lịch TT). Meeus ch. 49. */
function newMoonJde(k: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  const mean =
    2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;
  const periodic =
    -0.4072 * sinD(Mp) +
    0.17241 * E * sinD(M) +
    0.01608 * sinD(2 * Mp) +
    0.01039 * sinD(2 * F) +
    0.00739 * E * sinD(Mp - M) -
    0.00514 * E * sinD(Mp + M) +
    0.00208 * E * E * sinD(2 * M) -
    0.00111 * sinD(Mp - 2 * F) -
    0.00057 * sinD(Mp + 2 * F) +
    0.00056 * E * sinD(2 * Mp + M) -
    0.00042 * sinD(3 * Mp) +
    0.00042 * E * sinD(M + 2 * F) +
    0.00038 * E * sinD(M - 2 * F) -
    0.00024 * E * sinD(2 * Mp - M) -
    0.00017 * sinD(Om) -
    0.00007 * sinD(Mp + 2 * M) +
    0.00004 * sinD(2 * Mp - 2 * F) +
    0.00004 * sinD(3 * M) +
    0.00003 * sinD(Mp + M - 2 * F) +
    0.00003 * sinD(2 * Mp + 2 * F) -
    0.00003 * sinD(Mp + M + 2 * F) +
    0.00003 * sinD(Mp - M + 2 * F) -
    0.00002 * sinD(Mp - M - 2 * F) -
    0.00002 * sinD(3 * Mp + M) +
    0.00002 * sinD(4 * Mp);
  const planetary: Array<[number, number]> = [
    [299.77 + 0.107408 * k - 0.009173 * T2, 0.000325],
    [251.88 + 0.016321 * k, 0.000165],
    [251.83 + 26.651886 * k, 0.000164],
    [349.42 + 36.412478 * k, 0.000126],
    [84.66 + 18.206239 * k, 0.00011],
    [141.74 + 53.303771 * k, 0.000062],
    [207.14 + 2.453732 * k, 0.00006],
    [154.84 + 7.30686 * k, 0.000056],
    [34.52 + 27.261239 * k, 0.000047],
    [207.19 + 0.121824 * k, 0.000042],
    [291.34 + 1.844379 * k, 0.00004],
    [161.72 + 24.198154 * k, 0.000037],
    [239.56 + 25.513099 * k, 0.000035],
    [331.55 + 3.592518 * k, 0.000023],
  ];
  let extra = 0;
  for (const [arg, coef] of planetary) extra += coef * sinD(arg);
  return mean + periodic + extra;
}

/** ΔT = TT − UT (giây), đa thức của Espenak & Meeus cho 1986–2005 và 2005–2050. */
function deltaTSeconds(jd: number): number {
  const t = (jd - 2451545) / 365.25; // số năm tính từ 2000
  if (t < 5) {
    return (
      63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 +
      0.00002373599 * t ** 5
    );
  }
  return 62.92 + 0.32217 * t + 0.005589 * t * t;
}

/** Kinh độ mặt trời biểu kiến (độ, 0–360) tại thời điểm JD giờ UT. Meeus ch. 25, sai số ~0,01°. */
function sunLongitude(jdUt: number): number {
  const T = (jdUt + deltaTSeconds(jdUt) / 86400 - 2451545) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * sinD(M) +
    (0.019993 - 0.000101 * T) * sinD(2 * M) +
    0.000289 * sinD(3 * M);
  const lambda = L0 + C - 0.00569 - 0.00478 * sinD(125.04 - 1934.136 * T);
  return ((lambda % 360) + 360) % 360;
}

check(
  'công thức sóc khớp ví dụ 49.a của Meeus (k = −283 → JDE 2443192.65118)',
  Math.abs(newMoonJde(-283) - 2443192.65118) < 0.00001,
  `thấy ${newMoonJde(-283).toFixed(5)}`,
);

const TZ_DAYS = 7 / 24;
const REF_FROM = 2000;
const REF_TO = 2050;
// Ngày (giờ Việt Nam) của từng kỳ sóc, từ giữa 1999 tới đầu 2052.
const monthStarts: number[] = [];
let minNewMoonMarginMin = Infinity;
for (let k = -8; k <= 645; k += 1) {
  const jde = newMoonJde(k);
  const local = jde - deltaTSeconds(jde) / 86400 + 0.5 + TZ_DAYS;
  const start = Math.floor(local);
  monthStarts.push(start);
  const y = dateOf(start).y;
  if (y >= REF_FROM && y <= REF_TO) {
    const frac = local - start;
    minNewMoonMarginMin = Math.min(minNewMoonMarginMin, Math.min(frac, 1 - frac) * 1440);
  }
}
// Kinh độ mặt trời lúc 0 giờ (giờ Việt Nam) ngày mùng 1 của từng tháng.
const lonAtStart = monthStarts.map((s) => sunLongitude(s - 0.5 - TZ_DAYS));
const sector = lonAtStart.map((l) => Math.floor(l / 30));
/** Khoảng cách (độ) tới bội số 30° gần nhất = độ "sát ranh" của một trung khí. */
const termMargin = (lon: number): number => Math.min(lon % 30, 30 - (lon % 30));

// Tháng 11 là tháng chứa Đông chí (kinh độ 270°, đầu cung 9).
const month11: number[] = [];
for (let i = 0; i + 1 < monthStarts.length; i += 1) {
  if (sector[i] <= 8 && sector[i + 1] >= 9) month11.push(i);
}
const reference = new Map<number, LunarDate>();
let minSolsticeMargin = Infinity;
let minLeapTermMargin = Infinity;
for (let a = 0; a + 1 < month11.length; a += 1) {
  const i0 = month11[a];
  const count = month11[a + 1] - i0; // 12 tháng, hoặc 13 nếu có nhuận
  const baseYear = dateOf(monthStarts[i0]).y;
  minSolsticeMargin = Math.min(
    minSolsticeMargin,
    Math.abs(lonAtStart[i0] - 270),
    Math.abs(lonAtStart[i0 + 1] - 270),
  );
  let leapAt = -1;
  if (count === 13) {
    for (let j = 1; j <= 12 && leapAt < 0; j += 1) {
      if (sector[i0 + j] === sector[i0 + j + 1]) leapAt = j; // tháng đầu tiên không có trung khí
    }
    for (let j = 1; j <= 13; j += 1) {
      minLeapTermMargin = Math.min(minLeapTermMargin, termMargin(lonAtStart[i0 + j]));
    }
  }
  for (let j = 0; j < count; j += 1) {
    const jj = leapAt >= 0 && j >= leapAt ? j - 1 : j; // tháng nhuận mang số của tháng trước nó
    const month = ((10 + jj) % 12) + 1;
    const year = jj <= 1 ? baseYear : baseYear + 1;
    for (let n = monthStarts[i0 + j]; n < monthStarts[i0 + j + 1]; n += 1) {
      reference.set(n, { day: n - monthStarts[i0 + j] + 1, month, year, leap: j === leapAt });
    }
  }
}
// Độ tin cậy của chính bản đối chiếu: không có kỳ sóc hay trung khí quyết định
// nào nằm sát nửa đêm tới mức sai số công thức (sóc: dưới 1 phút; mặt trời:
// ~0,01° ≈ 15 phút) có thể đổi kết quả.
check(
  `không kỳ sóc nào trong ${REF_FROM}–${REF_TO} cách nửa đêm (giờ VN) dưới 2 phút`,
  minNewMoonMarginMin > 2,
  `sát nhất ${minNewMoonMarginMin.toFixed(2)} phút`,
);
check(
  'Đông chí không sát ranh tháng (cách > 0,03°) nên tháng 11 xác định chắc chắn',
  minSolsticeMargin > 0.03,
  `sát nhất ${minSolsticeMargin.toFixed(4)}°`,
);
check(
  'trong các năm nhuận, không trung khí nào sát ranh tháng (cách > 0,02°)',
  minLeapTermMargin > 0.02,
  `sát nhất ${minLeapTermMargin.toFixed(4)}°`,
);
console.log(
  `     (sóc sát nửa đêm nhất: ${minNewMoonMarginMin.toFixed(1)} phút; Đông chí: ${minSolsticeMargin.toFixed(3)}°; trung khí năm nhuận: ${minLeapTermMargin.toFixed(3)}°)`,
);

let compared = 0;
const mismatches: string[] = [];
for (let n = jdnOf(1, 1, REF_FROM); n <= jdnOf(31, 12, REF_TO); n += 1) {
  const { d, m, y } = dateOf(n);
  const want = reference.get(n);
  const got = solarToLunar(d, m, y);
  compared += 1;
  if (!want || show(got) !== show(want)) {
    mismatches.push(`${d}/${m}/${y}: lunar.ts ${lunarText(got)}, thiên văn ${want ? lunarText(want) : '?'}`);
  }
}
check(
  `solarToLunar khớp lịch thiên văn cả ${compared} ngày ${REF_FROM}–${REF_TO}`,
  mismatches.length === 0,
  `${mismatches.length} ngày lệch, vd ${mismatches.slice(0, 5).join(' | ')}`,
);
// Bảng Tết và tháng nhuận ở phần A cũng phải khớp bản thiên văn (hai nguồn độc lập).
const refTetOk = Object.entries(TET).every(([yearText, [d, m]]) => {
  const y = Number(yearText);
  return show(reference.get(jdnOf(d, m, y))) === show({ day: 1, month: 1, year: y, leap: false });
});
check('bảng Tết 2020–2035 khớp lịch thiên văn', refTetOk);
const refLeap: Record<number, number> = {};
for (const l of reference.values()) {
  if (l.leap && l.year >= 2020 && l.year <= 2035) refLeap[l.year] = l.month;
}
check('bảng tháng nhuận 2020–2035 khớp lịch thiên văn', show(refLeap) === show(LEAP), show(refLeap));

// ---------------------------------------------------------------------------
console.log('C) Tự nhất quán: dương → âm → dương, ngày âm liên tục, 1900–2100');
let scanned = 0;
let roundTripFails = 0;
let continuityFails = 0;
let firstFail = '';
let prev = solarToLunar(31, 12, 1899);
const monthLengths = new Set<number>();
for (let n = jdnOf(1, 1, 1900); n <= jdnOf(31, 12, 2100); n += 1) {
  const { d, m, y } = dateOf(n);
  const l = solarToLunar(d, m, y);
  scanned += 1;
  const sameMonth =
    l.day === prev.day + 1 && l.month === prev.month && l.year === prev.year && l.leap === prev.leap;
  const newMonth = l.day === 1 && (prev.day === 29 || prev.day === 30);
  if (newMonth) monthLengths.add(prev.day);
  if (!(sameMonth || newMonth) || l.day < 1 || l.day > 30 || l.month < 1 || l.month > 12) {
    continuityFails += 1;
    firstFail ||= `${d}/${m}/${y}: ${lunarText(prev)} → ${lunarText(l)}`;
  }
  const back = lunarToSolar(l.day, l.month, l.year, l.leap);
  if (!back || back.day !== d || back.month !== m || back.year !== y) {
    roundTripFails += 1;
    firstFail ||= `${d}/${m}/${y} → ${lunarText(l)} → ${show(back)}`;
  }
  prev = l;
}
check(`dương → âm → dương đúng cả ${scanned} ngày`, roundTripFails === 0, `${roundTripFails} lỗi, vd ${firstFail}`);
check(
  'ngày âm tăng dần từng ngày, tháng chỉ dài 29 hoặc 30 ngày',
  continuityFails === 0 && show([...monthLengths].sort()) === show([29, 30]),
  `${continuityFails} lỗi, vd ${firstFail}; độ dài tháng ${show([...monthLengths])}`,
);
// Thuật toán gốc ra "ngày 0 tháng 4" cho 7/5/2054 (sóc thật muộn hơn chu kỳ trung bình).
const d2054 = solarToLunar(7, 5, 2054);
check('7/5/2054 không còn ra "ngày 0"', d2054.day >= 29 && d2054.month === 3, lunarText(d2054));

console.log('C2) Ngày âm không tồn tại thì lunarToSolar trả null');
// Tháng Chạp năm Giáp Thìn (2024) thiếu: 29 tháng Chạp là 28/1/2025, không có 30.
check('29/12/2024 âm = 28/1/2025', show(lunarToSolar(29, 12, 2024)) === show({ day: 28, month: 1, year: 2025 }));
check('30/12/2024 âm không tồn tại (tháng thiếu)', lunarToSolar(30, 12, 2024) === null);
check('ngày 0 và ngày 31 âm không tồn tại', lunarToSolar(0, 5, 2026) === null && lunarToSolar(31, 5, 2026) === null);
check('tháng nhuận ở năm không nhuận → null', lunarToSolar(1, 4, 2026, true) === null);
check('sai tháng nhuận (2025 nhuận tháng 6, hỏi tháng 5) → null', lunarToSolar(1, 5, 2025, true) === null);
check(
  '1/6 nhuận 2025 = 25/7/2025',
  show(lunarToSolar(1, 6, 2025, true)) === show({ day: 25, month: 7, year: 2025 }),
  show(lunarToSolar(1, 6, 2025, true)),
);

// ---------------------------------------------------------------------------
console.log('D) Hai bản lunar.ts và api/_lunar.ts không được lệch nhau');
/** Bỏ phần chú thích đầu file (các dòng "//" liên tiếp ở đầu). */
function withoutHeader(file: string): string {
  const lines = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8').split('\n');
  let i = 0;
  while (i < lines.length && lines[i].startsWith('//')) i += 1;
  return lines.slice(i).join('\n');
}
const srcBody = withoutHeader('src/utils/lunar.ts');
const apiBody = withoutHeader('api/_lunar.ts');
check(
  'src/utils/lunar.ts và api/_lunar.ts giống nhau từng byte sau chú thích đầu file',
  srcBody === apiBody && srcBody.length > 1000,
  'sửa một bản thì phải chép y nguyên sang bản kia',
);
const sameOutput = audit.every(
  ([d, m, y]) => show(apiLunar.solarToLunar(d, m, y)) === show(solarToLunar(d, m, y)),
);
check('bản api/_lunar.ts cho cùng kết quả', sameOutput && show(apiLunar.lunarToSolar(1, 1, 2026)) === show(lunarToSolar(1, 1, 2026)));

console.log(`\nKết quả: ${passed} đạt, ${failed} hỏng`);
if (failed > 0) process.exit(1);
