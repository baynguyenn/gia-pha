/**
 * Phiên bản database mà bản code này cần (dạng năm tháng ngày).
 *
 * - SCHEMA_VERSION khớp hàm public.schema_version() trong supabase/schema.sql.
 * - QUY_SCHEMA_VERSION khớp public.quy_schema_version() trong
 *   supabase/migrations/101_quy_ho.sql.
 *
 * Sửa một trong hai tệp SQL thì tăng số ở tệp đó VÀ ở đây (test
 * scripts/test-mo-phan-va-phien-ban-db.mjs kiểm hai nơi khớp nhau). App so số
 * này với database để báo Admin khi chưa chạy SQL mới; scripts/trien-khai.mjs
 * đọc tệp này để không cho đưa code lên khi database còn cũ.
 */
export const SCHEMA_VERSION = 20261227;
export const QUY_SCHEMA_VERSION = 20261217;
