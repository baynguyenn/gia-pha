/**
 * Chuẩn bị một sự kiện trên Supabase: đọc thẳng bảng event_rsvp,
 * event_tasks (RLS: ai đã duyệt cũng đọc), ghi qua các hàm mục 5.14.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { prepErrorMessage, toEventRsvp, toEventTask, type EventRsvp, type EventTask } from '../utils/chuanBi';

export interface RsvpInput {
  ten: string;
  member_id: string;
  nguoi_lon: number;
  tre_em: number;
  ghi_chu: string;
}

export interface TaskInput {
  viec: string;
  phu_trach: string;
  ghi_chu: string;
  xong: boolean;
}

export interface EventPrepState {
  /** false: máy chủ chưa có bảng chuẩn bị (chưa chạy SQL mới). */
  available: boolean;
  loading: boolean;
  rsvps: EventRsvp[];
  tasks: EventTask[];
  /** Tự báo nhà mình; 0 người lớn và 0 trẻ em là báo không về. */
  rsvpSelf: (input: Omit<RsvpInput, 'member_id'>) => Promise<void>;
  /** Ghi hộ (id null) hoặc sửa một dòng. */
  saveRsvp: (id: string | null, input: RsvpInput) => Promise<void>;
  deleteRsvp: (id: string) => Promise<void>;
  saveTask: (id: string | null, input: TaskInput) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
}

const fail = (message: string | undefined): Error => new Error(prepErrorMessage(message ?? ''));

export function useEventPrep(eventId: string, enabled: boolean): EventPrepState {
  const [rsvps, setRsvps] = useState<EventRsvp[]>([]);
  const [tasks, setTasks] = useState<EventTask[]>([]);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!enabled || !supabase || !eventId) {
      setAvailable(false);
      return;
    }
    setLoading(true);
    const db = supabase;
    void Promise.all([
      db.from('event_rsvp').select('*').eq('event_id', eventId).order('luc', { ascending: true }),
      db.from('event_tasks').select('*').eq('event_id', eventId).order('thu_tu', { ascending: true }),
    ])
      .then(([r, t]) => {
        if (!alive) return;
        if (r.error || t.error) {
          setAvailable(false);
          return;
        }
        setRsvps(((r.data ?? []) as Record<string, unknown>[]).map(toEventRsvp));
        setTasks(((t.data ?? []) as Record<string, unknown>[]).map(toEventTask));
        setAvailable(true);
      })
      .catch(() => {
        if (alive) setAvailable(false);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [eventId, enabled]);

  const putRsvp = (row: EventRsvp) =>
    setRsvps((prev) => (prev.some((x) => x.id === row.id) ? prev.map((x) => (x.id === row.id ? row : x)) : [...prev, row]));

  const rsvpSelf = useCallback(
    async (input: Omit<RsvpInput, 'member_id'>) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('rsvp_family_event', {
        p_event_id: eventId,
        p_ten: input.ten,
        p_nguoi_lon: input.nguoi_lon,
        p_tre_em: input.tre_em,
        p_ghi_chu: input.ghi_chu,
      });
      if (error) throw fail(error.message);
      if (data) {
        putRsvp(toEventRsvp(data as Record<string, unknown>));
      } else {
        // Báo không về: database đã xóa dòng của mình. Tải lại cho chắc.
        const { data: list } = await supabase
          .from('event_rsvp')
          .select('*')
          .eq('event_id', eventId)
          .order('luc', { ascending: true });
        if (list) setRsvps((list as Record<string, unknown>[]).map(toEventRsvp));
      }
    },
    [eventId],
  );

  const saveRsvp = useCallback(
    async (id: string | null, input: RsvpInput) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('save_event_rsvp', {
        p_id: id,
        p_event_id: eventId,
        p_ten: input.ten,
        p_member_id: input.member_id,
        p_nguoi_lon: input.nguoi_lon,
        p_tre_em: input.tre_em,
        p_ghi_chu: input.ghi_chu,
      });
      if (error || !data) throw fail(error?.message);
      putRsvp(toEventRsvp(data as Record<string, unknown>));
    },
    [eventId],
  );

  const deleteRsvp = useCallback(async (id: string) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { error } = await supabase.rpc('delete_event_rsvp', { p_id: id });
    if (error) throw fail(error.message);
    setRsvps((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveTask = useCallback(
    async (id: string | null, input: TaskInput) => {
      if (!supabase) throw new Error('Chưa nối máy chủ.');
      const { data, error } = await supabase.rpc('save_event_task', {
        p_id: id,
        p_event_id: eventId,
        p_viec: input.viec,
        p_phu_trach: input.phu_trach,
        p_ghi_chu: input.ghi_chu,
        p_xong: input.xong,
      });
      if (error || !data) throw fail(error?.message);
      const row = toEventTask(data as Record<string, unknown>);
      setTasks((prev) => (prev.some((x) => x.id === row.id) ? prev.map((x) => (x.id === row.id ? row : x)) : [...prev, row]));
    },
    [eventId],
  );

  const deleteTask = useCallback(async (id: string) => {
    if (!supabase) throw new Error('Chưa nối máy chủ.');
    const { error } = await supabase.rpc('delete_event_task', { p_id: id });
    if (error) throw fail(error.message);
    setTasks((prev) => prev.filter((x) => x.id !== id));
  }, []);

  return { available, loading, rsvps, tasks, rsvpSelf, saveRsvp, deleteRsvp, saveTask, deleteTask };
}
