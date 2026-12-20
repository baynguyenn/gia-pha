import type { Member } from '../types/genealogy';

export type DataRuleCode = 'R1' | 'R2' | 'R3' | 'R4' | 'R5a' | 'R5b' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10';
export type DataRuleLevel = 'block' | 'warn';

export interface DataRuleDef {
  code: DataRuleCode;
  level: DataRuleLevel;
  /** Tên ngắn, dễ hiểu để hiện trên nút (thay cho mã R1…R10). */
  short: string;
  label: string;
}

export interface DataRuleIssue {
  rule: DataRuleCode;
  level: DataRuleLevel;
  memberId: string;
  memberName: string;
  message: string;
  suggestion?: string;
}

export interface DataStats {
  total: number;
  alive: number;
  dead: number;
  martyrs: number;
  generations: number;
}

export interface DataRulesResult {
  issues: DataRuleIssue[];
  counts: Record<DataRuleCode, number>;
  stats: DataStats;
}

export const DATA_RULES: DataRuleDef[];
export function extractYear(val: unknown): number | null;
/** Liệt sỹ: ô giai_thuong hoặc ghi_chu có "liệt sỹ" / "liệt sĩ" (không phân biệt hoa thường). */
export function isMartyr(member: Pick<Member, 'giai_thuong' | 'ghi_chu'>): boolean;
export function computeDataStats(members: Member[]): DataStats;
export function checkStatsConsistency(
  members: Member[],
  stats: { total?: number; alive?: number; dead?: number },
  scopeMembers?: Member[],
): DataRuleIssue[];
export function checkDataRules(
  members: Member[],
  opts?: {
    nowYear?: number;
    stats?: { total?: number; alive?: number; dead?: number };
    scopeMembers?: Member[];
  },
): DataRulesResult;
export function blockingIssues(issues: DataRuleIssue[]): DataRuleIssue[];
export function newBlockingIssues(
  beforeMembers: Member[],
  afterMembers: Member[],
  opts?: { nowYear?: number },
): DataRuleIssue[];
export function bypassNoteFor(issue: DataRuleIssue, reason: string): string;
export function neutralizeBypassMarker(text: string | null | undefined): string;
