import type { Role } from '@shared/constants';
import type { ListQuery, Paged } from '@shared/types';
import { getDb } from '../db';

/** Identity of whoever triggered the call - used for `created_by` and auditing. */
export interface Actor {
  id: number;
  username: string;
  role: Role;
}

export const SYSTEM_ACTOR: Actor = { id: 0, username: 'system', role: 'ADMIN' };

/** Escapes `%` and `_` so a user searching for "50%" does not match everything. */
export function likeTerm(term: string): string {
  return `%${term.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export interface QueryPlan {
  where: string[];
  params: Record<string, unknown>;
}

export function newPlan(): QueryPlan {
  return { where: [], params: {} };
}

export function addFilter(plan: QueryPlan, clause: string, params: Record<string, unknown>): void {
  plan.where.push(clause);
  Object.assign(plan.params, params);
}

export function whereClause(plan: QueryPlan): string {
  return plan.where.length ? `WHERE ${plan.where.join(' AND ')}` : '';
}

/**
 * Applies sorting and paging to a prepared statement body.
 * `page_size <= 0` returns every row, which is what report exports need.
 */
export function runPaged<T>(
  selectSql: string,
  countSql: string,
  plan: QueryPlan,
  query: ListQuery,
  sortable: Record<string, string>,
  defaultSort: string
): Paged<T> {
  const db = getDb();
  const sortColumn = (query.sort_by && sortable[query.sort_by]) || defaultSort;
  const sortDir = query.sort_dir === 'desc' ? 'DESC' : 'ASC';
  const pageSize = query.page_size ?? 0;
  const page = Math.max(1, query.page ?? 1);

  const totalRow = db.prepare(countSql).get<{ c: number }>(plan.params);
  const total = totalRow?.c ?? 0;

  let sql = `${selectSql} ORDER BY ${sortColumn} ${sortDir}`;
  const params: Record<string, unknown> = { ...plan.params };
  if (pageSize > 0) {
    sql += ' LIMIT :__limit OFFSET :__offset';
    params.__limit = pageSize;
    params.__offset = (page - 1) * pageSize;
  }

  const rows = db.prepare(sql).all<T>(params);
  return { rows, total, page, page_size: pageSize };
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sum(values: number[]): number {
  return values.reduce((acc, value) => acc + value, 0);
}
