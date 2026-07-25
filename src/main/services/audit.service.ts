import type { AuditLog, ListQuery, Paged } from '@shared/types';
import { getDb } from '../db';
import { addFilter, likeTerm, newPlan, runPaged, whereClause, type Actor } from './common';

/**
 * Audit trail. Every state-changing IPC call funnels through `record()`, which
 * is deliberately failure-tolerant: an audit problem must never abort the
 * business transaction that produced it.
 */
export const auditService = {
  record(
    actor: Actor | null,
    action: string,
    entity?: string | null,
    entityId?: string | number | null,
    details?: unknown
  ): void {
    try {
      getDb()
        .prepare(
          `INSERT INTO audit_logs (user_id, username, action, entity, entity_id, details)
           VALUES (:user_id, :username, :action, :entity, :entity_id, :details)`
        )
        .run({
          user_id: actor && actor.id > 0 ? actor.id : null,
          username: actor?.username ?? 'system',
          action,
          entity: entity ?? null,
          entity_id: entityId === undefined || entityId === null ? null : String(entityId),
          details: details === undefined ? null : typeof details === 'string' ? details : JSON.stringify(details)
        });
    } catch {
      /* auditing is best-effort by design */
    }
  },

  list(query: ListQuery = {}): Paged<AuditLog> {
    const plan = newPlan();
    if (query.search) {
      addFilter(
        plan,
        `(username LIKE :search ESCAPE '\\' OR action LIKE :search ESCAPE '\\'
          OR entity LIKE :search ESCAPE '\\' OR details LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }
    if (query.from_date) addFilter(plan, 'date(created_at) >= :from_date', { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 'date(created_at) <= :to_date', { to_date: query.to_date });

    const where = whereClause(plan);
    return runPaged<AuditLog>(
      `SELECT * FROM audit_logs ${where}`,
      `SELECT COUNT(*) AS c FROM audit_logs ${where}`,
      plan,
      { ...query, page_size: query.page_size ?? 500, sort_dir: query.sort_dir ?? 'desc' },
      { created_at: 'created_at', username: 'username', action: 'action', entity: 'entity' },
      'created_at'
    );
  },

  purgeOlderThan(days: number): number {
    const result = getDb()
      .prepare(`DELETE FROM audit_logs WHERE created_at < datetime('now','localtime', :cutoff)`)
      .run({ cutoff: `-${Math.max(1, Math.trunc(days))} days` });
    return result.changes;
  }
};
