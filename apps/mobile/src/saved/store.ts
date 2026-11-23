import type { CloudRecord } from './cloud';
export type State = {records: Record<string, CloudRecord>; pending: Record<string, {record: CloudRecord; base: string | null}>};
export const emptyState = (): State => ({records:{}, pending:{}});
export function enqueue(state: State, record: CloudRecord): State {
  return {records:{...state.records, [record.id]:record}, pending:{...state.pending, [record.id]:{
    record, base:state.pending[record.id] ? state.pending[record.id].base : state.records[record.id]?.version ?? null,
  }}};
}
export function mergeRemote(state: State, remote: CloudRecord[]): State {
  const records = {...state.records};
  for (const record of remote) if (!state.pending[record.id]) records[record.id] = record;
  return {...state, records};
}
export function acknowledge(state: State, record: CloudRecord): State {
  const pending = {...state.pending};
  if (pending[record.id]?.record.version === record.version) delete pending[record.id];
  return {...state, pending};
}
export function validRecord(value: unknown): value is CloudRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as CloudRecord;
  return typeof r.id === 'string' && /^[\w-]{1,100}$/.test(r.id) && typeof r.version === 'string' && r.version.length <= 100 && typeof r.deleted === 'boolean' && typeof r.payload === 'string' && r.payload.length < 350000;
}
