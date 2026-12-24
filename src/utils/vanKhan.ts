// Văn khấn tự điền (17/12/2026): các bài khấn mẫu viết gọn theo lối cổ
// truyền, tự điền ngày âm lịch, năm can chi, tên cụ, người khấn. Lời văn do
// ứng dụng tự soạn, không chép từ sách hay ứng dụng nào; mỗi nhà, mỗi làng
// có lệ riêng nên giao diện luôn cho sửa chữ trước khi đọc hoặc in.
//
// Cú pháp mẫu:
//   {ten_o}  chỗ điền (xem VanKhanValues). Trống thì in "……" để viết tay.
//   §A|B     dòng có hai cách: A khi bật câu niệm Phật, B khi tắt (B trống
//            thì bỏ cả dòng).
import type { Member } from '../types/genealogy';
import { solarToLunar } from './lunar';

export type VanKhanId =
  | 'gio-thuong'
  | 'tien-thuong'
  | 'gio-dau'
  | 'gio-het'
  | 'ram-mung-mot'
  | 'le-tiet'
  | 'ong-tao'
  | 'tat-nien'
  | 'giao-thua'
  | 'mung-mot-tet'
  | 'hoa-vang'
  | 'tao-mo'
  | 'gio-to-ho';

export type VanKhanGroup = 'Ngày giỗ' | 'Rằm, mùng Một, lễ tiết' | 'Tết Nguyên đán' | 'Mộ phần, dòng họ';

/** Ô người dùng điền (ngày, năm can chi do máy tự tính). */
export type VanKhanField = 'tin_chu' | 'dia_chi' | 'ho' | 'xung_ho' | 'ten' | 'huy' | 'dip' | 'noi_mo' | 'noi_le';

export type VanKhanValues = Partial<Record<VanKhanField, string>>;

export interface VanKhanTemplate {
  id: VanKhanId;
  title: string;
  group: VanKhanGroup;
  /** Dùng khi nào (một dòng ngắn). */
  when: string;
  /** Bài khấn cho một người đã mất (cần chọn người). */
  forMember: boolean;
  body: string;
}

export const DOTS = '……';

const NIEM_PHAT = '§Nam mô A Di Đà Phật! (3 lần)|';
const LAY_TROI_PHAT = '§Con lạy chín phương Trời, mười phương Chư Phật.|Con kính lạy Trời đất bốn phương.';
const LAY_THAN_LINH = [
  LAY_TROI_PHAT,
  'Con kính lạy Hoàng thiên Hậu thổ, chư vị Tôn thần.',
  'Con kính lạy ngài Bản cảnh Thành hoàng, ngài Bản xứ Thổ địa, ngài Bản gia Táo quân cùng các vị Thần linh cai quản nơi này.',
].join('\n');
const MO_DAU_GIA_TIEN = [NIEM_PHAT, '', LAY_THAN_LINH, 'Con kính lạy liệt vị Tổ tiên nội ngoại họ {ho}.'].join('\n');
const KET = ['', 'Tín chủ con lễ bạc lòng thành, cúi xin chứng giám.', '', NIEM_PHAT].join('\n');

export const VAN_KHAN_TEMPLATES: readonly VanKhanTemplate[] = [
  {
    id: 'gio-thuong',
    title: 'Văn khấn ngày giỗ',
    group: 'Ngày giỗ',
    when: 'Giỗ hằng năm (cát kỵ), từ năm thứ ba trở đi',
    forMember: true,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}.',
      'Nhằm ngày giỗ của {xung_ho} {ten}{huy}.',
      '',
      'Tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu trong nhà thành tâm sắm sửa hương hoa, lễ vật, trà quả, thắp nén tâm hương dâng lên trước án.',
      '',
      'Con cháu thành kính mời {xung_ho} {ten} về chứng giám lòng thành, thụ hưởng lễ vật. Công ơn của {xung_ho}, con cháu đời đời ghi nhớ.',
      'Cúi xin {xung_ho} phù hộ độ trì cho con cháu được mạnh khỏe, bình an, trên thuận dưới hòa, làm ăn tấn tới, học hành tiến bộ.',
      '',
      'Con cũng kính mời liệt vị Tổ tiên nội ngoại và các vị hương linh trong họ cùng về hâm hưởng.',
      KET,
    ].join('\n'),
  },
  {
    id: 'tien-thuong',
    title: 'Văn khấn lễ Tiên thường',
    group: 'Ngày giỗ',
    when: 'Chiều hôm trước ngày giỗ, cáo giỗ và mời cụ về',
    forMember: true,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}.',
      'Ngày mai là ngày giỗ của {xung_ho} {ten}{huy}.',
      '',
      'Nhân lễ Tiên thường, tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu trong nhà thành tâm sắm sửa hương hoa, lễ vật, kính cáo cùng các vị Thần linh và liệt vị Tổ tiên.',
      '',
      'Con cháu kính mời {xung_ho} {ten} cùng liệt vị Tổ tiên nội ngoại về chứng giám, thụ hưởng lễ vật; ngày mai con cháu xin làm lễ chính giỗ.',
      'Cúi xin phù hộ cho con cháu được bình an, mạnh khỏe, gia đạo hưng long.',
      KET,
    ].join('\n'),
  },
  {
    id: 'gio-dau',
    title: 'Văn khấn giỗ đầu (Tiểu tường)',
    group: 'Ngày giỗ',
    when: 'Giỗ tròn một năm sau ngày mất',
    forMember: true,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}, nhằm ngày giỗ đầu (lễ Tiểu tường) của {xung_ho} {ten}{huy}.',
      '',
      'Thấm thoắt đã tròn một năm {xung_ho} khuất bóng, con cháu nhớ thương khôn xiết.',
      'Tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu trong nhà thành tâm sắm sửa hương hoa, lễ vật, trà quả, thắp nén tâm hương dâng lên trước linh vị.',
      '',
      'Con cháu kính mời hương linh {xung_ho} {ten} về chứng giám lòng thành, thụ hưởng lễ vật.',
      '§Cúi xin hương linh {xung_ho} sớm được siêu thoát, an nghỉ nơi cõi vĩnh hằng, phù hộ cho con cháu bình an, mạnh khỏe, trên thuận dưới hòa.|Cúi xin hương linh {xung_ho} được an nghỉ nơi cõi vĩnh hằng, phù hộ cho con cháu bình an, mạnh khỏe, trên thuận dưới hòa.',
      '',
      'Con cũng kính mời liệt vị Tổ tiên nội ngoại họ {ho} cùng về hâm hưởng, dìu dắt hương linh {xung_ho}.',
      KET,
    ].join('\n'),
  },
  {
    id: 'gio-het',
    title: 'Văn khấn giỗ hết (Đại tường)',
    group: 'Ngày giỗ',
    when: 'Giỗ tròn hai năm sau ngày mất',
    forMember: true,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}, nhằm ngày giỗ hết (lễ Đại tường) của {xung_ho} {ten}{huy}.',
      '',
      'Thời gian thấm thoắt, {xung_ho} khuất bóng đã tròn hai năm. Nay tới kỳ giỗ hết, con cháu thành tâm làm lễ, tưởng nhớ công ơn.',
      'Tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu trong nhà sắm sửa hương hoa, lễ vật, trà quả, thắp nén tâm hương dâng lên trước linh vị.',
      '',
      'Con cháu kính mời hương linh {xung_ho} {ten} về chứng giám lòng thành, thụ hưởng lễ vật.',
      'Theo nếp nhà, từ nay con cháu xin rước hương linh {xung_ho} về ngự cùng liệt vị Tổ tiên nơi bàn thờ chung của gia đình.',
      'Cúi xin {xung_ho} cùng liệt vị Tổ tiên phù hộ cho con cháu được bình an, mạnh khỏe, gia đạo hưng long.',
      KET,
    ].join('\n'),
  },
  {
    id: 'ram-mung-mot',
    title: 'Văn khấn Rằm, mùng Một',
    group: 'Rằm, mùng Một, lễ tiết',
    when: 'Ngày Rằm (15) và mùng Một hằng tháng âm lịch',
    forMember: false,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}.',
      'Nhân ngày {dip}, tín chủ con là {tin_chu}, ngụ tại {dia_chi}, thành tâm sắm sửa hương hoa, trà quả, thắp nén tâm hương dâng lên trước án.',
      '',
      'Kính mời các vị Thần linh về chứng giám, phù hộ cho gia đình chúng con.',
      'Kính mời liệt vị Tổ tiên nội ngoại về hâm hưởng lễ vật.',
      'Cúi xin phù hộ cho cả nhà chúng con được bình an, mạnh khỏe, mọi việc hanh thông, gia đạo hưng long.',
      KET,
    ].join('\n'),
  },
  {
    id: 'le-tiet',
    title: 'Văn khấn gia tiên ngày lễ tiết',
    group: 'Rằm, mùng Một, lễ tiết',
    when: 'Rằm tháng Giêng, Hàn thực, Đoan Ngọ, Vu Lan, Trung thu, Hạ nguyên…',
    forMember: false,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}.',
      'Nhân tiết {dip}, tín chủ con là {tin_chu}, ngụ tại {dia_chi}, theo nếp nhà thành tâm sắm sửa hương hoa, lễ vật, trà quả, dâng lên trước án.',
      '',
      'Kính mời các vị Thần linh về chứng giám.',
      'Kính mời liệt vị Tổ tiên nội ngoại họ {ho} về thụ hưởng lễ vật, vui cùng con cháu.',
      'Cúi xin phù hộ cho cả nhà chúng con được bình an, mạnh khỏe, làm ăn tấn tới, mọi sự như ý.',
      KET,
    ].join('\n'),
  },
  {
    id: 'ong-tao',
    title: 'Văn khấn tiễn ông Công ông Táo',
    group: 'Tết Nguyên đán',
    when: 'Ngày 23 tháng Chạp, trước giờ Ngọ',
    forMember: false,
    body: [
      NIEM_PHAT,
      '',
      'Con kính lạy ngài Đông trù Tư mệnh Táo phủ Thần quân.',
      '',
      'Hôm nay là {ngay}, ngày Táo quân về trời chầu Ngọc hoàng Thượng đế.',
      'Tín chủ con là {tin_chu}, ngụ tại {dia_chi}, thành tâm sắm sửa hương hoa, lễ vật, mũ áo, cá chép, kính dâng trước án để tiễn ngài lên đường.',
      '',
      'Một năm qua ngài trông coi bếp lửa, giữ gìn nếp nhà cho gia đình chúng con. Trong năm có điều gì sơ suất, lỗi lầm, cúi xin ngài lượng thứ và tâu trình những điều tốt đẹp lên Thượng đế.',
      'Cúi xin ngài phù hộ cho gia đình chúng con năm mới bình an, mạnh khỏe, làm ăn thuận lợi, mọi sự như ý.',
      KET,
    ].join('\n'),
  },
  {
    id: 'tat-nien',
    title: 'Văn khấn tất niên',
    group: 'Tết Nguyên đán',
    when: 'Chiều 30 (hoặc 29) tháng Chạp, mời Tổ tiên về ăn Tết',
    forMember: false,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}, ngày cuối năm {nam_cu}.',
      'Năm cũ sắp qua, năm mới sắp đến. Tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu trong nhà sắm sửa hương hoa, mâm cơm tất niên, dâng lên trước án.',
      '',
      'Kính mời các vị Thần linh về chứng giám.',
      'Kính mời liệt vị Tổ tiên nội ngoại họ {ho} về ăn Tết, sum vầy cùng con cháu.',
      'Cúi xin phù hộ cho con cháu năm mới {nam_moi} được bình an, mạnh khỏe, vạn sự hanh thông.',
      KET,
    ].join('\n'),
  },
  {
    id: 'giao-thua',
    title: 'Văn khấn Giao thừa (ngoài trời)',
    group: 'Tết Nguyên đán',
    when: 'Đêm 30 Tết, đúng giờ Giao thừa, đặt lễ ngoài sân',
    forMember: false,
    body: [
      NIEM_PHAT,
      '',
      LAY_TROI_PHAT,
      'Con kính lạy Hoàng thiên Hậu thổ, chư vị Tôn thần.',
      'Con kính lạy ngài Hành khiển, ngài Phán quan cai quản năm {nam_cu}.',
      'Con kính lạy ngài Hành khiển, ngài Phán quan cai quản năm {nam_moi}.',
      'Con kính lạy ngài Bản cảnh Thành hoàng, ngài Bản xứ Thổ địa, ngài Bản gia Táo quân cùng các vị Thần linh.',
      '',
      'Giờ phút Giao thừa, năm {nam_cu} đã hết, năm {nam_moi} đã sang.',
      'Tín chủ con là {tin_chu}, ngụ tại {dia_chi}, thành tâm sắm sửa hương hoa, lễ vật, đặt án giữa trời, kính tiễn các ngài cai quản năm cũ, nghênh đón các ngài cai quản năm mới.',
      '',
      'Cúi xin các ngài phù hộ cho gia đình chúng con năm mới an khang thịnh vượng, mạnh khỏe bình an, mọi việc hanh thông.',
      KET,
    ].join('\n'),
  },
  {
    id: 'mung-mot-tet',
    title: 'Văn khấn gia tiên ngày Tết',
    group: 'Tết Nguyên đán',
    when: 'Sáng mùng Một (và các ngày Tết)',
    forMember: false,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}, những ngày đầu xuân năm {nam}.',
      'Nhân tiết Nguyên đán, tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu trong nhà thành tâm sắm sửa hương hoa, mâm cỗ ngày Tết, dâng lên trước án.',
      '',
      'Kính mời các vị Thần linh về chứng giám.',
      'Kính mời liệt vị Tổ tiên nội ngoại họ {ho} về vui xuân, thụ hưởng lễ vật cùng con cháu.',
      'Cúi xin phù hộ cho cả nhà năm mới an khang, mạnh khỏe, làm ăn tấn tới, con cháu học hành tiến bộ, mọi sự như ý.',
      KET,
    ].join('\n'),
  },
  {
    id: 'hoa-vang',
    title: 'Văn khấn lễ hóa vàng (tiễn Tổ tiên)',
    group: 'Tết Nguyên đán',
    when: 'Mùng 3 hoặc mùng 4 Tết, tùy nếp nhà',
    forMember: false,
    body: [
      MO_DAU_GIA_TIEN,
      '',
      'Hôm nay là {ngay}.',
      'Lễ Tết đã xong, tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu sắm sửa hương hoa, lễ vật, làm lễ hóa vàng, kính tiễn liệt vị Tổ tiên nội ngoại họ {ho} trở về.',
      '',
      'Con cháu đội ơn Tổ tiên đã về vui xuân cùng gia đình.',
      'Cúi xin Tổ tiên phù hộ cho con cháu năm {nam} được bình an, mạnh khỏe, làm ăn thuận lợi.',
      'Kính tiễn các vị Thần linh, cúi xin chứng giám.',
      KET,
    ].join('\n'),
  },
  {
    id: 'tao-mo',
    title: 'Văn khấn tảo mộ (tại mộ)',
    group: 'Mộ phần, dòng họ',
    when: 'Tiết Thanh minh, ngày giỗ hoặc dịp cuối năm thăm mộ',
    forMember: true,
    body: [
      NIEM_PHAT,
      '',
      'Con kính lạy Hoàng thiên Hậu thổ, chư vị Tôn thần.',
      'Con kính lạy ngài Sơn thần, ngài Thổ địa cùng các vị Thần linh cai quản khu mộ này.',
      'Con kính lạy hương linh {xung_ho} {ten}{huy}, phần mộ tại {noi_mo}.',
      '',
      'Hôm nay là {ngay}, nhân tiết {dip}, tín chủ con là {tin_chu}, ngụ tại {dia_chi}, cùng con cháu ra thăm mộ, sửa sang, quét dọn phần mộ, thắp nén tâm hương, dâng lễ vật.',
      '',
      'Cúi xin các vị Thần linh chứng giám, cho phần mộ được yên ổn, hương linh được an nghỉ.',
      'Cúi xin hương linh {xung_ho} chứng giám lòng thành, phù hộ cho con cháu bình an, mạnh khỏe, mọi việc hanh thông.',
      'Con cũng kính mời các vị hương linh quanh khu mộ cùng về thụ hưởng.',
      KET,
    ].join('\n'),
  },
  {
    id: 'gio-to-ho',
    title: 'Văn khấn giỗ Tổ dòng họ',
    group: 'Mộ phần, dòng họ',
    when: 'Ngày giỗ cụ Thủy tổ, làm lễ tại nhà thờ họ',
    forMember: true,
    body: [
      NIEM_PHAT,
      '',
      LAY_THAN_LINH,
      'Con kính lạy cụ Thủy tổ họ {ho} là {xung_ho} {ten}{huy}, cùng liệt vị Tiên tổ, Tiên linh các đời, các chi trong họ.',
      '',
      'Hôm nay là {ngay}, nhằm ngày giỗ Tổ họ {ho}.',
      'Con là {tin_chu}, thay mặt con cháu toàn họ, cùng con cháu các chi, các nhánh tề tựu tại {noi_le}, thành tâm sắm sửa hương hoa, lễ vật, dâng lên trước án.',
      '',
      'Nhờ công đức Tổ tiên gây dựng, con cháu ngày nay được sum vầy, nối dõi tông đường. Con cháu xin giữ gìn gia phong, sống hiếu thảo, thuận hòa, góp phần làm rạng danh dòng họ.',
      'Cúi xin Tổ tiên chứng giám lòng thành, phù hộ cho con cháu trong họ được bình an, mạnh khỏe, học hành đỗ đạt, làm ăn tấn tới, ngày càng đông vui.',
      KET,
    ].join('\n'),
  },
];

export const VAN_KHAN_GROUPS: readonly VanKhanGroup[] = [
  'Ngày giỗ',
  'Rằm, mùng Một, lễ tiết',
  'Tết Nguyên đán',
  'Mộ phần, dòng họ',
];

export function getVanKhan(id: VanKhanId): VanKhanTemplate {
  return VAN_KHAN_TEMPLATES.find((t) => t.id === id) ?? VAN_KHAN_TEMPLATES[0];
}

export const VAN_KHAN_FIELD_INFO: Record<VanKhanField, { label: string; placeholder: string }> = {
  tin_chu: { label: 'Người khấn (tín chủ)', placeholder: 'Ví dụ: Nguyễn Văn An' },
  dia_chi: { label: 'Nơi ở của người khấn', placeholder: 'Ví dụ: thôn Đông, xã An Phú, tỉnh Hưng Yên' },
  ho: { label: 'Dòng họ', placeholder: 'Ví dụ: Nguyễn' },
  xung_ho: { label: 'Xưng hô với người đã mất', placeholder: 'Ví dụ: cụ, Hiển khảo, Hiển tổ tỷ…' },
  ten: { label: 'Họ tên người đã mất', placeholder: 'Ví dụ: Nguyễn Văn Bình' },
  huy: { label: 'Tên húy (nếu có)', placeholder: 'Để trống nếu không có' },
  dip: { label: 'Dịp lễ', placeholder: 'Ví dụ: Rằm tháng Bảy' },
  noi_mo: { label: 'Phần mộ tại', placeholder: 'Ví dụ: nghĩa trang thôn Đông' },
  noi_le: { label: 'Nơi làm lễ', placeholder: 'Ví dụ: nhà thờ họ ở thôn Đông' },
};

/** Thứ tự ô trên form. */
const FIELD_ORDER: VanKhanField[] = ['dip', 'xung_ho', 'ten', 'huy', 'noi_mo', 'ho', 'tin_chu', 'dia_chi', 'noi_le'];

/** Các ô một bài khấn dùng tới, theo thứ tự hiện trên form. */
export function fieldsOf(template: VanKhanTemplate): VanKhanField[] {
  return FIELD_ORDER.filter((f) => template.body.includes(`{${f}}`));
}

// ---------------------------------------------------------------------------
// Ngày âm lịch, năm can chi
// ---------------------------------------------------------------------------
const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
const THANG_AM = ['', 'Giêng', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Mười Một', 'Chạp'];

/** Năm âm lịch → can chi, vd 2026 → "Bính Ngọ". */
export function canChiNam(lunarYear: number): string {
  return `${CAN[(((lunarYear + 6) % 10) + 10) % 10]} ${CHI[(((lunarYear + 8) % 12) + 12) % 12]}`;
}

/** Tên tháng âm: 1 → "Giêng", 12 → "Chạp". */
export function tenThangAm(month: number): string {
  return THANG_AM[month] ?? String(month);
}

/** Tên ngày âm: 1..10 → "mùng 5", 15 → "Rằm", khác → số. */
export function tenNgayAm(day: number): string {
  if (day === 15) return 'Rằm';
  if (day >= 1 && day <= 10) return `mùng ${day}`;
  return String(day);
}

/** Âm lịch của một ngày dương (giờ địa phương). */
export function lunarOf(date: Date) {
  return solarToLunar(date.getDate(), date.getMonth() + 1, date.getFullYear());
}

/**
 * Câu ngày cho bài khấn: "ngày Rằm tháng Bảy năm Bính Ngọ (tức ngày 27
 * tháng 8 năm 2026 dương lịch)".
 */
export function ngayKhanText(date: Date): string {
  const l = lunarOf(date);
  return (
    `ngày ${tenNgayAm(l.day)} tháng ${tenThangAm(l.month)}${l.leap ? ' nhuận' : ''} năm ${canChiNam(l.year)} ` +
    `(tức ngày ${date.getDate()} tháng ${date.getMonth() + 1} năm ${date.getFullYear()} dương lịch)`
  );
}

/** Dịp mặc định theo ngày âm: Rằm, mùng Một; ngày khác để trống. */
export function dipMacDinh(date: Date): string {
  const l = lunarOf(date);
  if (l.day === 15) return 'Rằm';
  if (l.day === 1) return 'mùng Một đầu tháng';
  return '';
}

// ---------------------------------------------------------------------------
// Điền bài khấn
// ---------------------------------------------------------------------------

/** Viết hoa chữ đầu mỗi từ: "MẪU VĂN RẰM" → "Mẫu Văn Rằm". */
export function titleCaseVi(text: string): string {
  return String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('vi')
    .split(' ')
    .map((w) => (w ? w.charAt(0).toLocaleUpperCase('vi') + w.slice(1) : w))
    .join(' ');
}

/** Lấy tên húy trong ô Tên khác ("húy Cả; thụy Phúc Hậu" → "Cả"). */
export function huyFromTenKhac(tenKhac: string): string {
  const m = /(?:^|[;,.\s])(?:tên\s+)?húy\s*(?:là|:)?\s*([^;,.()]+)/iu.exec(String(tenKhac ?? '').normalize('NFC'));
  return m ? m[1].trim() : '';
}

/** Cụ Tổ: người nam xuất đinh không có cha trong gia phả, đời nhỏ nhất. */
export function findFounder<T extends Pick<Member, 'id_bo' | 'vai_tro' | 'gioi_tinh' | 'doi'>>(members: T[]): T | null {
  const roots = members
    .filter((m) => !m.id_bo && m.vai_tro === 'xuat_dinh' && m.gioi_tinh === 'Nam')
    .sort((a, b) => a.doi - b.doi);
  return roots[0] ?? null;
}

/** Họ của dòng họ (một chữ) từ cài đặt "Tên họ" hoặc tên Cụ Tổ. */
export function hoDongHo(tenHo: string, founderName = ''): string {
  const first = (s: string) => String(s ?? '').trim().split(/\s+/)[0] ?? '';
  return titleCaseVi(first(tenHo) || first(founderName));
}

export interface FillOptions {
  /** Có câu niệm Phật (Nam mô A Di Đà Phật…). Mặc định có. */
  niemPhat?: boolean;
}

/** Điền bài khấn thành văn bản để đọc, chép, in. */
export function fillVanKhan(
  template: VanKhanTemplate,
  values: VanKhanValues,
  date: Date,
  options: FillOptions = {},
): string {
  const niemPhat = options.niemPhat !== false;
  const lunar = lunarOf(date);
  // Giao thừa / tất niên: tháng Chạp là năm cũ; sang tháng Giêng thì năm cũ là năm trước.
  const oldYear = lunar.month >= 7 ? lunar.year : lunar.year - 1;
  const computed: Record<string, string> = {
    ngay: ngayKhanText(date),
    nam: canChiNam(lunar.year),
    nam_cu: canChiNam(oldYear),
    nam_moi: canChiNam(oldYear + 1),
  };
  const lines = template.body.split('\n').flatMap((line) => {
    if (!line.startsWith('§')) return [line];
    const [on, off = ''] = line.slice(1).split('|');
    const chosen = niemPhat ? on : off;
    return chosen ? [chosen] : [];
  });
  const text = lines.join('\n').replace(/\{([a-z_]+)\}/g, (_, key: string) => {
    if (key in computed) return computed[key];
    const raw = String(values[key as VanKhanField] ?? '').trim().replace(/\s+/g, ' ');
    if (key === 'huy') return raw ? `, tên húy là ${raw}` : '';
    return raw || DOTS;
  });
  return text
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

// ---------------------------------------------------------------------------
// Gợi ý theo người đã mất
// ---------------------------------------------------------------------------

function yearOf(text: string): number | null {
  const m = /(\d{4})/.exec(String(text ?? ''));
  return m ? Number(m[1]) : null;
}

/**
 * Năm âm lịch của ngày mất. Ghi đủ ngày (d/m/yyyy hoặc yyyy-mm-dd) thì đổi
 * sang âm lịch: mất từ 1/1 dương đến trước Tết là năm âm trước. Chỉ ghi năm
 * thì dùng năm đó.
 */
function lunarDeathYear(text: string): number | null {
  const raw = String(text ?? '').trim();
  let d: number | undefined;
  let m: number | undefined;
  let y: number | undefined;
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  if (d && m && y && m <= 12 && d <= 31) {
    const date = new Date(y, m - 1, d);
    if (date.getDate() === d && date.getMonth() === m - 1) {
      const am = solarToLunar(d, m, y);
      if (am.year > 0) return am.year;
    }
  }
  return yearOf(raw);
}

/**
 * Gợi ý bài khấn theo năm mất: giỗ năm âm thứ nhất → giỗ đầu, thứ hai →
 * giỗ hết, còn lại → giỗ thường. Không rõ năm mất thì giỗ thường.
 */
export function goiYMauGio(member: Pick<Member, 'ngay_mat'>, gioDate: Date): VanKhanId {
  const deathYear = lunarDeathYear(member.ngay_mat);
  if (!deathYear) return 'gio-thuong';
  const diff = lunarOf(gioDate).year - deathYear;
  if (diff === 1) return 'gio-dau';
  if (diff === 2) return 'gio-het';
  return 'gio-thuong';
}

/** Xưng hô gợi ý (chip trên form), theo giới tính người đã mất. */
export function xungHoGoiY(gioiTinh: string): Array<{ value: string; label: string }> {
  const nu = gioiTinh === 'Nu';
  return nu
    ? [
        { value: 'cụ', label: 'cụ' },
        { value: 'Hiển tỷ', label: 'mẹ — Hiển tỷ' },
        { value: 'Hiển tổ tỷ', label: 'bà nội — Hiển tổ tỷ' },
        { value: 'Hiển ngoại tổ tỷ', label: 'bà ngoại — Hiển ngoại tổ tỷ' },
        { value: 'Hiển tằng tổ tỷ', label: 'cụ bà — Hiển tằng tổ tỷ' },
        { value: 'Hiển cao tổ tỷ', label: 'kỵ bà — Hiển cao tổ tỷ' },
      ]
    : [
        { value: 'cụ', label: 'cụ' },
        { value: 'Hiển khảo', label: 'cha — Hiển khảo' },
        { value: 'Hiển tổ khảo', label: 'ông nội — Hiển tổ khảo' },
        { value: 'Hiển ngoại tổ khảo', label: 'ông ngoại — Hiển ngoại tổ khảo' },
        { value: 'Hiển tằng tổ khảo', label: 'cụ ông — Hiển tằng tổ khảo' },
        { value: 'Hiển cao tổ khảo', label: 'kỵ ông — Hiển cao tổ khảo' },
      ];
}

/**
 * Xưng hô theo quan hệ trực hệ giữa người khấn (myId) và người đã mất:
 * cha/mẹ → Hiển khảo/Hiển tỷ, ông bà nội → Hiển tổ…, cụ → Hiển tằng tổ…,
 * kỵ → Hiển cao tổ…; ông bà ngoại (bố mẹ của mẹ) → Hiển ngoại tổ…. Còn lại
 * (bác chú, xa hơn kỵ, tổ tiên bên ngoại xa hơn ông bà) trả "cụ" cho chắc.
 *
 * Con của con gái trong họ được nối theo mẹ: `id_bo` của người đó là mã của
 * MẸ. Vì vậy đi ngược theo `id_bo` phải dừng khi gặp phụ nữ: phía trên là
 * bên ngoại, không dùng danh xưng bên nội.
 */
export function xungHoTheoQuanHe(
  members: ReadonlyArray<Pick<Member, 'id' | 'id_bo' | 'id_me' | 'gioi_tinh'>>,
  myId: string,
  targetId: string,
): string {
  if (!myId || !targetId || myId === targetId) return 'cụ';
  const byId = new Map(members.map((m) => [m.id, m]));
  const target = byId.get(targetId);
  const toi = byId.get(myId);
  if (!target || !toi) return 'cụ';
  const nu = target.gioi_tinh === 'Nu';
  const hau = nu ? 'tỷ' : 'khảo';
  const PREFIX = ['', 'Hiển', 'Hiển tổ', 'Hiển tằng tổ', 'Hiển cao tổ'];
  // Cha, mẹ của chính người khấn (mẹ có thể nằm ở id_bo khi nối theo mẹ).
  if (toi.id_bo === targetId || toi.id_me === targetId) return `Hiển ${hau}`;
  // Ông bà ngoại: bố mẹ của mẹ.
  const boLaNu = !!toi.id_bo && byId.get(toi.id_bo)?.gioi_tinh === 'Nu';
  for (const maMe of [toi.id_me, boLaNu ? toi.id_bo : '']) {
    const me = maMe ? byId.get(maMe) : undefined;
    if (me && (me.id_bo === targetId || me.id_me === targetId)) return `Hiển ngoại tổ ${hau}`;
  }
  // Bên nội: đi ngược theo cha; ở mỗi đời xét cả cha và mẹ của người đang xét.
  let cur = toi.id_bo ? byId.get(toi.id_bo) : undefined;
  for (let depth = 2; cur && cur.gioi_tinh !== 'Nu' && depth <= 4; depth += 1) {
    if (cur.id_bo === targetId || cur.id_me === targetId) return `${PREFIX[depth]} ${hau}`;
    cur = cur.id_bo ? byId.get(cur.id_bo) : undefined;
  }
  return 'cụ';
}

// ---------------------------------------------------------------------------
// Lưu trên máy: người khấn, nơi ở, cỡ chữ, câu niệm Phật
// ---------------------------------------------------------------------------
export const LS_VAN_KHAN_KEY = 'gia_pha_van_khan_v1';

export interface VanKhanPrefs {
  tin_chu: string;
  dia_chi: string;
  noi_le: string;
  niemPhat: boolean;
  fontSize: number;
}

export const VAN_KHAN_FONT_SIZES = [18, 20, 22, 26, 30, 34] as const;

const DEFAULT_PREFS: VanKhanPrefs = { tin_chu: '', dia_chi: '', noi_le: '', niemPhat: true, fontSize: 22 };

export function loadVanKhanPrefs(): VanKhanPrefs {
  try {
    const raw = localStorage.getItem(LS_VAN_KHAN_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const p = JSON.parse(raw) as Partial<VanKhanPrefs>;
    return {
      tin_chu: typeof p.tin_chu === 'string' ? p.tin_chu : '',
      dia_chi: typeof p.dia_chi === 'string' ? p.dia_chi : '',
      noi_le: typeof p.noi_le === 'string' ? p.noi_le : '',
      niemPhat: p.niemPhat !== false,
      fontSize: (VAN_KHAN_FONT_SIZES as readonly number[]).includes(Number(p.fontSize))
        ? Number(p.fontSize)
        : DEFAULT_PREFS.fontSize,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveVanKhanPrefs(prefs: VanKhanPrefs): void {
  try {
    localStorage.setItem(LS_VAN_KHAN_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
