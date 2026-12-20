import { useId, useMemo, useState } from 'react';
import { ClipboardList, Copy, Minus, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useEventPrep, type RsvpInput, type TaskInput } from '../lib/chuanBi';
import type { Member } from '../types/genealogy';
import {
  MAM_CHOICES,
  assignmentText,
  canAssignTasks,
  canManageRsvp,
  canRecordForOthers,
  canRsvp,
  inviteText,
  missingTemplateTasks,
  myRsvp,
  rsvpCountError,
  rsvpTotals,
  soMam,
  sortTasks,
  type EventRsvp,
  type EventTask,
} from '../utils/chuanBi';
import { loaiLabel, type AlbumViewer, type FamilyEvent } from '../utils/suKien';
import { PeoplePicker } from './EventPhotoViewer';

interface Props {
  event: FamilyEvent;
  viewer: AlbumViewer;
  members: Member[];
  membersById: Map<string, Member>;
  tenHo: string;
  onSetMealSize: (eventId: string, n: number) => Promise<void>;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const BTN = 'min-h-11 px-3 py-2 rounded-xl text-base font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60';
const BTN_LINE = `${BTN} border border-stone-300 bg-white hover:bg-stone-50 text-stone-900`;
const BTN_MAIN = `${BTN} bg-emerald-700 hover:bg-emerald-800 text-white`;
const INPUT = 'mt-1 w-full px-3 py-2 min-h-11 rounded-xl border border-stone-300 bg-white text-base';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt('Máy không cho chép tự động. Chép đoạn dưới đây:', text);
    return false;
  }
}

/** Ô số có nút trừ, cộng to (dễ bấm trên điện thoại). */
function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const id = useId();
  const set = (n: number) => onChange(Math.max(0, Math.min(500, Number.isFinite(n) ? Math.round(n) : 0)));
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-bold text-stone-800">
        {label}
      </label>
      <div className="mt-1 flex items-center gap-1">
        <button type="button" aria-label={`Bớt ${label.toLowerCase()}`} onClick={() => set(value - 1)} className="w-11 h-11 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 flex items-center justify-center cursor-pointer">
          <Minus className="w-5 h-5" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={500}
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          className="w-16 h-11 text-center rounded-xl border border-stone-300 bg-white text-lg font-bold"
        />
        <button type="button" aria-label={`Thêm ${label.toLowerCase()}`} onClick={() => set(value + 1)} className="w-11 h-11 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 flex items-center justify-center cursor-pointer">
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

type RsvpEdit = { id: string | null; self: boolean; input: RsvpInput };

/**
 * Phần "Chuẩn bị" trong trang một sự kiện sắp tới: nhà nào báo về bao nhiêu
 * người, tính số mâm, phân công việc, chép lời mời và bảng phân công.
 */
export function EventPrepSection({ event, viewer, members, membersById, tenHo, onSetMealSize, showToast }: Props) {
  const prep = useEventPrep(event.id, true);
  const [edit, setEdit] = useState<RsvpEdit | null>(null);
  const [taskEdit, setTaskEdit] = useState<{ id: string | null; input: TaskInput } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ids = { ten: useId(), ghi: useId(), viec: useId(), phuTrach: useId(), taskGhi: useId(), mam: useId() };

  const totals = useMemo(() => rsvpTotals(prep.rsvps), [prep.rsvps]);
  const tasks = useMemo(() => sortTasks(prep.tasks), [prep.tasks]);
  const mine = myRsvp(prep.rsvps, viewer.uid);
  const mam = soMam(totals.lon, totals.tre, event.nguoi_moi_mam);
  const others = prep.rsvps.filter((r) => r !== mine);
  const canAssign = canAssignTasks(viewer);
  const canProxy = canRecordForOthers(viewer);
  const templates = missingTemplateTasks(prep.tasks);

  if (!prep.available) {
    return prep.loading ? <p className="text-base text-stone-500">Đang tải phần chuẩn bị…</p> : null;
  }

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      if (ok) showToast(ok, 'success');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const startSelf = () =>
    setEdit({
      id: mine?.id ?? null,
      self: true,
      input: {
        ten: mine?.ten ?? '',
        member_id: '',
        nguoi_lon: mine?.nguoi_lon ?? 1,
        tre_em: mine?.tre_em ?? 0,
        ghi_chu: mine?.ghi_chu ?? '',
      },
    });

  const startRow = (r: EventRsvp | null) =>
    setEdit({
      id: r?.id ?? null,
      self: false,
      input: r
        ? { ten: r.ten, member_id: r.member_id, nguoi_lon: r.nguoi_lon, tre_em: r.tre_em, ghi_chu: r.ghi_chu }
        : { ten: '', member_id: '', nguoi_lon: 1, tre_em: 0, ghi_chu: '' },
    });

  const submitRsvp = () => {
    if (!edit) return;
    const { input } = edit;
    const msg = rsvpCountError(input.nguoi_lon, input.tre_em, false);
    if (msg) return setError(msg);
    if (!edit.self && !input.ten.trim()) return setError('Hãy ghi tên nhà (vd: Nhà ông Hai).');
    void run(
      async () => {
        if (edit.self) await prep.rsvpSelf(input);
        else await prep.saveRsvp(edit.id, input);
        setEdit(null);
      },
      edit.self ? 'Đã báo số người nhà bạn.' : 'Đã ghi.',
    );
  };

  const cancelSelf = () => {
    if (!window.confirm('Báo nhà bạn không về được nữa?')) return;
    void run(async () => {
      await prep.rsvpSelf({ ten: '', nguoi_lon: 0, tre_em: 0, ghi_chu: '' });
      setEdit(null);
    }, 'Đã báo không về.');
  };

  const removeRow = (r: EventRsvp) => {
    if (!window.confirm(`Xóa dòng "${r.ten}"?`)) return;
    void run(() => prep.deleteRsvp(r.id), 'Đã xóa.');
  };

  const submitTask = () => {
    if (!taskEdit) return;
    if (!taskEdit.input.viec.trim()) return setError('Hãy ghi tên việc.');
    void run(async () => {
      await prep.saveTask(taskEdit.id, taskEdit.input);
      setTaskEdit(null);
    });
  };

  const toggleTask = (t: EventTask) =>
    void run(() => prep.saveTask(t.id, { viec: t.viec, phu_trach: t.phu_trach, ghi_chu: t.ghi_chu, xong: !t.xong }));

  const removeTask = (t: EventTask) => {
    if (!window.confirm(`Xóa việc "${t.viec}"?`)) return;
    void run(() => prep.deleteTask(t.id));
  };

  const addTemplates = () =>
    void run(async () => {
      for (const viec of templates) await prep.saveTask(null, { viec, phu_trach: '', ghi_chu: '', xong: false });
    }, `Đã thêm ${templates.length} việc mẫu. Bấm Sửa từng việc để ghi người phụ trách.`);

  const rsvpForm = edit && (
    <div className="rounded-xl border border-stone-300 bg-white p-3 space-y-3">
      <p className="font-bold text-stone-900">
        {edit.self ? 'Nhà bạn về dự' : edit.id ? 'Sửa dòng báo số người' : 'Ghi hộ một nhà'}
      </p>
      <div>
        <label htmlFor={ids.ten} className="block text-sm font-bold text-stone-800">
          Tên nhà {edit.self ? '(để trống thì ghi tên bạn)' : ''}
        </label>
        <input
          id={ids.ten}
          value={edit.input.ten}
          maxLength={120}
          placeholder="Ví dụ: Nhà ông Hai (chi Ba)"
          onChange={(e) => setEdit({ ...edit, input: { ...edit.input, ten: e.target.value } })}
          className={INPUT}
        />
      </div>
      {!edit.self && (
        <PeoplePicker
          members={members}
          membersById={membersById}
          value={edit.input.member_id ? [edit.input.member_id] : []}
          onChange={(list) => setEdit({ ...edit, input: { ...edit.input, member_id: list[list.length - 1] ?? '' } })}
          label="Chủ nhà trên cây (không bắt buộc)"
        />
      )}
      <div className="flex flex-wrap gap-4">
        <Stepper label="Người lớn" value={edit.input.nguoi_lon} onChange={(n) => setEdit({ ...edit, input: { ...edit.input, nguoi_lon: n } })} />
        <Stepper label="Trẻ em" value={edit.input.tre_em} onChange={(n) => setEdit({ ...edit, input: { ...edit.input, tre_em: n } })} />
      </div>
      <div>
        <label htmlFor={ids.ghi} className="block text-sm font-bold text-stone-800">
          Ghi chú (không bắt buộc)
        </label>
        <input
          id={ids.ghi}
          value={edit.input.ghi_chu}
          maxLength={300}
          placeholder="Ví dụ: về từ tối hôm trước, có 1 người ăn chay"
          onChange={(e) => setEdit({ ...edit, input: { ...edit.input, ghi_chu: e.target.value } })}
          className={INPUT}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={submitRsvp} disabled={busy} className={BTN_MAIN}>
          {busy ? 'Đang lưu…' : edit.self ? 'Báo về dự' : 'Lưu'}
        </button>
        <button type="button" onClick={() => setEdit(null)} disabled={busy} className={BTN_LINE}>
          Hủy
        </button>
      </div>
    </div>
  );

  return (
    <section className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-3 space-y-3" aria-label="Chuẩn bị sự kiện">
      <h3 className="font-extrabold text-stone-900 text-base inline-flex items-center gap-1.5">
        <Users className="w-5 h-5 text-emerald-800" /> Chuẩn bị {loaiLabel(event.loai)}
      </h3>

      <div className="rounded-xl bg-white border border-emerald-200 p-3 space-y-1">
        {totals.nha > 0 ? (
          <p className="text-base text-stone-900">
            Đã báo về: <b>{totals.nha} nhà</b>, <b>{totals.lon} người lớn</b>
            {totals.tre > 0 && (
              <>
                , <b>{totals.tre} trẻ em</b>
              </>
            )}
            . Dự kiến <b className="text-emerald-800 text-lg">{mam} mâm</b>.
          </p>
        ) : (
          <p className="text-base text-stone-700">Chưa nhà nào báo số người.</p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
          {canAssign ? (
            <>
              <label htmlFor={ids.mam}>Mỗi mâm</label>
              <select
                id={ids.mam}
                value={event.nguoi_moi_mam}
                disabled={busy}
                onChange={(e) => void run(() => onSetMealSize(event.id, Number(e.target.value)))}
                className="min-h-11 px-2 rounded-xl border border-stone-300 bg-white text-base text-stone-900"
              >
                {[...new Set([...MAM_CHOICES, event.nguoi_moi_mam])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n} người
                    </option>
                  ))}
              </select>
            </>
          ) : (
            <span>Mỗi mâm {event.nguoi_moi_mam} người.</span>
          )}
          <span>Trẻ em tính nửa suất. Nên làm thêm 1–2 mâm dự phòng.</span>
        </div>
      </div>

      {canRsvp(viewer) && !(edit?.self) && (
        <div className="flex flex-wrap items-center gap-2">
          {mine ? (
            <>
              <p className="text-base text-stone-900 w-full">
                Nhà bạn đã báo: <b>{mine.nguoi_lon} người lớn</b>
                {mine.tre_em > 0 ? `, ${mine.tre_em} trẻ em` : ''}.
              </p>
              <button type="button" onClick={startSelf} className={BTN_LINE}>
                <Pencil className="w-4 h-4" /> Sửa số người
              </button>
              <button type="button" onClick={cancelSelf} disabled={busy} className={`${BTN} border border-rose-300 bg-white hover:bg-rose-50 text-rose-800`}>
                Không về được nữa
              </button>
            </>
          ) : (
            <button type="button" onClick={startSelf} className={BTN_MAIN}>
              <Plus className="w-4 h-4" /> Báo nhà tôi về dự
            </button>
          )}
          {canProxy && !edit && (
            <button type="button" onClick={() => startRow(null)} className={BTN_LINE}>
              <Plus className="w-4 h-4" /> Ghi hộ một nhà
            </button>
          )}
        </div>
      )}
      {viewer.isShared && <p className="text-sm text-stone-600">Tài khoản dùng chung không báo số người được. Nhờ trưởng chi ghi hộ.</p>}

      {rsvpForm}

      {others.length + (mine ? 1 : 0) > 0 && (
        <details className="rounded-xl bg-white border border-stone-200">
          <summary className="min-h-11 px-3 py-2 cursor-pointer font-bold text-stone-900">Danh sách nhà đã báo ({prep.rsvps.length})</summary>
          <ul className="divide-y divide-stone-100">
            {prep.rsvps.map((r) => (
              <li key={r.id} className="px-3 py-2 flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-stone-900">
                    {r.ten} <span className="font-semibold text-stone-600">• {r.nguoi_lon} lớn{r.tre_em ? `, ${r.tre_em} trẻ` : ''}</span>
                  </p>
                  {r.ghi_chu && <p className="text-sm text-stone-600">{r.ghi_chu}</p>}
                  {r.user_id === null && r.ghi_boi && <p className="text-sm text-stone-500">Ghi hộ: {r.ghi_boi}</p>}
                </div>
                {canManageRsvp(r, viewer) && r !== mine && (
                  <span className="flex gap-1">
                    <button type="button" aria-label={`Sửa ${r.ten}`} onClick={() => startRow(r)} className="w-11 h-11 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 flex items-center justify-center cursor-pointer">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" aria-label={`Xóa ${r.ten}`} onClick={() => removeRow(r)} className="w-11 h-11 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 flex items-center justify-center cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="space-y-2">
        <h4 className="font-extrabold text-stone-900 inline-flex items-center gap-1.5">
          <ClipboardList className="w-5 h-5 text-emerald-800" /> Phân công việc ({tasks.filter((t) => t.xong).length}/{tasks.length} xong)
        </h4>
        {tasks.length === 0 && <p className="text-base text-stone-600">Chưa phân công việc nào.</p>}
        <ul className="space-y-1.5">
          {tasks.map((t) =>
            taskEdit?.id === t.id ? null : (
              <li key={t.id} className="rounded-xl bg-white border border-stone-200 px-3 py-2 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={t.xong}
                  disabled={!canAssign || busy}
                  onChange={() => toggleTask(t)}
                  aria-label={`Đã xong: ${t.viec}`}
                  className="mt-1 w-6 h-6 accent-emerald-700 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className={`font-bold text-base ${t.xong ? 'text-stone-500 line-through' : 'text-stone-900'}`}>{t.viec}</p>
                  <p className="text-sm text-stone-700">{t.phu_trach ? `Phụ trách: ${t.phu_trach}` : 'Chưa có người phụ trách'}</p>
                  {t.ghi_chu && <p className="text-sm text-stone-600">{t.ghi_chu}</p>}
                </div>
                {canAssign && (
                  <span className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Sửa việc ${t.viec}`}
                      onClick={() => setTaskEdit({ id: t.id, input: { viec: t.viec, phu_trach: t.phu_trach, ghi_chu: t.ghi_chu, xong: t.xong } })}
                      className="w-11 h-11 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" aria-label={`Xóa việc ${t.viec}`} onClick={() => removeTask(t)} className="w-11 h-11 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 flex items-center justify-center cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
        {taskEdit && (
          <div className="rounded-xl border border-stone-300 bg-white p-3 space-y-3">
            <p className="font-bold text-stone-900">{taskEdit.id ? 'Sửa việc' : 'Thêm việc'}</p>
            <div>
              <label htmlFor={ids.viec} className="block text-sm font-bold text-stone-800">Việc</label>
              <input id={ids.viec} value={taskEdit.input.viec} maxLength={200} onChange={(e) => setTaskEdit({ ...taskEdit, input: { ...taskEdit.input, viec: e.target.value } })} className={INPUT} />
            </div>
            <div>
              <label htmlFor={ids.phuTrach} className="block text-sm font-bold text-stone-800">Người phụ trách</label>
              <input id={ids.phuTrach} value={taskEdit.input.phu_trach} maxLength={200} placeholder="Ví dụ: Chi Hai (anh Bình, 09xx…)" onChange={(e) => setTaskEdit({ ...taskEdit, input: { ...taskEdit.input, phu_trach: e.target.value } })} className={INPUT} />
            </div>
            <div>
              <label htmlFor={ids.taskGhi} className="block text-sm font-bold text-stone-800">Ghi chú</label>
              <input id={ids.taskGhi} value={taskEdit.input.ghi_chu} maxLength={500} onChange={(e) => setTaskEdit({ ...taskEdit, input: { ...taskEdit.input, ghi_chu: e.target.value } })} className={INPUT} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={submitTask} disabled={busy} className={BTN_MAIN}>
                {busy ? 'Đang lưu…' : 'Lưu việc'}
              </button>
              <button type="button" onClick={() => setTaskEdit(null)} disabled={busy} className={BTN_LINE}>
                Hủy
              </button>
            </div>
          </div>
        )}
        {canAssign && !taskEdit && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setTaskEdit({ id: null, input: { viec: '', phu_trach: '', ghi_chu: '', xong: false } })} className={BTN_LINE}>
              <Plus className="w-4 h-4" /> Thêm việc
            </button>
            {templates.length > 0 && tasks.length < 100 - templates.length && (
              <button type="button" onClick={addTemplates} disabled={busy} className={BTN_LINE}>
                <ClipboardList className="w-4 h-4" /> Thêm {templates.length} việc mẫu
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-base text-red-800 font-semibold">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2 pt-1 border-t border-emerald-200">
        {canProxy && (
          <button
            type="button"
            onClick={async () => {
              if (await copyText(inviteText(event, tenHo))) showToast('Đã chép lời mời. Dán vào nhóm Zalo của họ.', 'success');
            }}
            className={`${BTN} border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950`}
          >
            <Copy className="w-4 h-4" /> Chép lời mời báo số người
          </button>
        )}
        {(tasks.length > 0 || totals.nha > 0) && (
          <button
            type="button"
            onClick={async () => {
              if (await copyText(assignmentText(event, tasks, totals))) showToast('Đã chép bảng phân công.', 'success');
            }}
            className={`${BTN} border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950`}
          >
            <Copy className="w-4 h-4" /> Chép bảng phân công
          </button>
        )}
      </div>
    </section>
  );
}
