import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { DriverDocument, DriverDocumentRow, ExpiryAlert, ListQuery, Paged } from '@shared/types';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LABELS, EXPIRY_ALERT_DAYS, type DocumentType } from '@shared/constants';
import { getDb } from '../db';
import { Errors } from '../utils/errors';
import { documentsDir } from '../utils/paths';
import { today } from '../utils/dates';
import { optionalDate, optionalString, requireEnum, requireId } from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, runPaged, whereClause, type Actor } from './common';

/**
 * Driver document register with expiry tracking. Scans are copied into the
 * managed data folder so a backup of the data root really does contain
 * everything - an offline installation has nowhere else to fetch them from.
 */

const SELECT_ROW = `
  SELECT dd.*, d.name AS driver_name, d.driver_code, b.name AS branch_name,
         CASE WHEN dd.expiry_date IS NULL THEN NULL
              ELSE CAST(julianday(dd.expiry_date) - julianday(date('now','localtime')) AS INTEGER)
         END AS days_to_expiry
    FROM driver_documents dd
    JOIN drivers d ON d.id = dd.driver_id
    LEFT JOIN branches b ON b.id = d.branch_id`;

export const documentService = {
  list(query: ListQuery = {}): Paged<DriverDocumentRow> {
    const plan = newPlan();
    if (query.driver_id) addFilter(plan, 'dd.driver_id = :driver_id', { driver_id: query.driver_id });
    if (query.branch_id) addFilter(plan, 'd.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.category) addFilter(plan, 'dd.doc_type = :doc_type', { doc_type: query.category });
    if (query.status === 'EXPIRED') addFilter(plan, "dd.expiry_date IS NOT NULL AND dd.expiry_date < date('now','localtime')", {});
    if (query.status === 'EXPIRING') {
      addFilter(
        plan,
        `dd.expiry_date IS NOT NULL AND dd.expiry_date >= date('now','localtime')
         AND dd.expiry_date <= date('now','localtime', '+${EXPIRY_ALERT_DAYS} days')`,
        {}
      );
    }
    if (query.search) {
      addFilter(
        plan,
        `(d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\'
          OR dd.doc_number LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }

    const where = whereClause(plan);
    return runPaged<DriverDocumentRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM driver_documents dd JOIN drivers d ON d.id = dd.driver_id ${where}`,
      plan,
      query,
      { expiry_date: 'dd.expiry_date', driver_name: 'd.name', doc_type: 'dd.doc_type' },
      'dd.expiry_date'
    );
  },

  get(id: number): DriverDocumentRow {
    const row = getDb().prepare(`${SELECT_ROW} WHERE dd.id = ?`).get<DriverDocumentRow>([requireId(id, 'Document')]);
    if (!row) throw Errors.notFound('Document');
    return row;
  },

  create(actor: Actor, input: Partial<DriverDocument>): DriverDocumentRow {
    const driverId = requireId(input.driver_id, 'Driver');
    const docType = requireEnum<DocumentType>(input.doc_type, 'Document type', DOCUMENT_TYPES);
    const issue = optionalDate(input.issue_date, 'Issue date');
    const expiry = optionalDate(input.expiry_date, 'Expiry date');
    if (issue && expiry && expiry < issue) throw Errors.validation('Expiry date cannot be before the issue date.');

    const result = getDb()
      .prepare(
        `INSERT INTO driver_documents (driver_id, doc_type, doc_number, issue_date, expiry_date, file_path, remarks)
         VALUES (:driver_id, :doc_type, :doc_number, :issue_date, :expiry_date, :file_path, :remarks)`
      )
      .run({
        driver_id: driverId,
        doc_type: docType,
        doc_number: optionalString(input.doc_number, 'Document number', 60),
        issue_date: issue,
        expiry_date: expiry,
        file_path: optionalString(input.file_path, 'File', 500),
        remarks: optionalString(input.remarks, 'Remarks', 300)
      });

    // Keeping the licence on the driver master in sync avoids two sources of truth.
    if (docType === 'DRIVING_LICENCE') {
      getDb()
        .prepare(
          `UPDATE drivers SET licence_no = IFNULL(:no, licence_no), licence_expiry = IFNULL(:expiry, licence_expiry)
             WHERE id = :id`
        )
        .run({ no: optionalString(input.doc_number, 'Document number', 60), expiry, id: driverId });
    }

    auditService.record(actor, 'DOCUMENT_CREATE', 'driver_documents', result.lastInsertRowid, {
      driver_id: driverId,
      doc_type: docType
    });
    return documentService.get(result.lastInsertRowid);
  },

  update(actor: Actor, id: number, input: Partial<DriverDocument>): DriverDocumentRow {
    const existing = documentService.get(requireId(id, 'Document'));
    const docType = requireEnum<DocumentType>(input.doc_type ?? existing.doc_type, 'Document type', DOCUMENT_TYPES);
    const issue = optionalDate(input.issue_date, 'Issue date');
    const expiry = optionalDate(input.expiry_date, 'Expiry date');
    if (issue && expiry && expiry < issue) throw Errors.validation('Expiry date cannot be before the issue date.');

    getDb()
      .prepare(
        `UPDATE driver_documents SET doc_type = :doc_type, doc_number = :doc_number, issue_date = :issue_date,
           expiry_date = :expiry_date, file_path = :file_path, remarks = :remarks,
           updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({
        id,
        doc_type: docType,
        doc_number: optionalString(input.doc_number, 'Document number', 60),
        issue_date: issue,
        expiry_date: expiry,
        file_path: optionalString(input.file_path ?? existing.file_path, 'File', 500),
        remarks: optionalString(input.remarks, 'Remarks', 300)
      });

    if (docType === 'DRIVING_LICENCE') {
      getDb()
        .prepare('UPDATE drivers SET licence_no = IFNULL(:no, licence_no), licence_expiry = :expiry WHERE id = :id')
        .run({ no: optionalString(input.doc_number, 'Document number', 60), expiry, id: existing.driver_id });
    }

    auditService.record(actor, 'DOCUMENT_UPDATE', 'driver_documents', id);
    return documentService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const doc = documentService.get(requireId(id, 'Document'));
    getDb().prepare('DELETE FROM driver_documents WHERE id = ?').run([id]);
    auditService.record(actor, 'DOCUMENT_DELETE', 'driver_documents', id, { driver_id: doc.driver_id });
  },

  /** Copies a scan into the managed folder and links it to the document. */
  attachFile(actor: Actor, id: number, fileName: string, base64?: string, sourcePath?: string): string {
    const doc = documentService.get(id);
    const ext = extname(fileName) || '.pdf';
    const target = join(documentsDir(), `${doc.driver_code}-${doc.doc_type}-${id}${ext}`);
    if (base64) writeFileSync(target, Buffer.from(base64, 'base64'));
    else if (sourcePath && existsSync(sourcePath)) copyFileSync(sourcePath, target);
    else throw Errors.validation(`The file ${basename(fileName)} could not be read.`);

    getDb().prepare('UPDATE driver_documents SET file_path = :path WHERE id = :id').run({ path: target, id });
    auditService.record(actor, 'DOCUMENT_ATTACH', 'driver_documents', id);
    return target;
  },

  /**
   * Everything that expires soon or has already expired: driver documents,
   * licences on the driver master, and the four vehicle documents.
   */
  expiryAlerts(days = EXPIRY_ALERT_DAYS, branchId?: number | null): ExpiryAlert[] {
    const db = getDb();
    // SQLite rejects named parameters that the statement does not use, so the
    // branch value is only bound when its filter is actually present.
    const params: Record<string, unknown> = branchId ? { days, branch: branchId } : { days };
    const branchFilter = branchId ? 'AND d.branch_id = :branch' : '';
    const vehicleBranchFilter = branchId ? 'AND v.branch_id = :branch' : '';

    const documents = db
      .prepare(
        `SELECT dd.driver_id AS entity_id, d.name AS title, d.driver_code AS subtitle, dd.doc_type,
                dd.expiry_date,
                CAST(julianday(dd.expiry_date) - julianday(date('now','localtime')) AS INTEGER) AS days_to_expiry
           FROM driver_documents dd JOIN drivers d ON d.id = dd.driver_id
          WHERE dd.expiry_date IS NOT NULL AND d.status = 'ACTIVE'
            AND julianday(dd.expiry_date) - julianday(date('now','localtime')) <= :days ${branchFilter}
          ORDER BY dd.expiry_date`
      )
      .all<Omit<ExpiryAlert, 'kind'>>(params);

    const licences = db
      .prepare(
        `SELECT d.id AS entity_id, d.name AS title, d.driver_code AS subtitle,
                'DRIVING_LICENCE' AS doc_type, d.licence_expiry AS expiry_date,
                CAST(julianday(d.licence_expiry) - julianday(date('now','localtime')) AS INTEGER) AS days_to_expiry
           FROM drivers d
          WHERE d.licence_expiry IS NOT NULL AND d.status = 'ACTIVE'
            AND julianday(d.licence_expiry) - julianday(date('now','localtime')) <= :days ${branchFilter}
          ORDER BY d.licence_expiry`
      )
      .all<Omit<ExpiryAlert, 'kind'>>(params);

    const vehicleDocs: Omit<ExpiryAlert, 'kind'>[] = [];
    for (const [column, label] of [
      ['insurance_expiry', 'INSURANCE'],
      ['fitness_expiry', 'FITNESS'],
      ['permit_expiry', 'PERMIT'],
      ['puc_expiry', 'PUC']
    ] as const) {
      vehicleDocs.push(
        ...db
          .prepare(
            `SELECT v.id AS entity_id, v.vehicle_no AS title, IFNULL(v.model,'') AS subtitle,
                    '${label}' AS doc_type, v.${column} AS expiry_date,
                    CAST(julianday(v.${column}) - julianday(date('now','localtime')) AS INTEGER) AS days_to_expiry
               FROM vehicles v
              WHERE v.${column} IS NOT NULL AND v.status NOT IN ('SOLD')
                AND julianday(v.${column}) - julianday(date('now','localtime')) <= :days ${vehicleBranchFilter}`
          )
          .all<Omit<ExpiryAlert, 'kind'>>(params)
      );
    }

    const alerts: ExpiryAlert[] = [
      ...documents.map((row) => ({ ...row, kind: 'DRIVER_DOCUMENT' as const })),
      ...licences.map((row) => ({ ...row, kind: 'DRIVER_LICENCE' as const })),
      ...vehicleDocs.map((row) => ({ ...row, kind: 'VEHICLE' as const }))
    ];

    // Drop duplicates: a licence stored both on the master and as a document.
    const seen = new Set<string>();
    return alerts
      .filter((alert) => {
        const key = `${alert.kind === 'VEHICLE' ? 'V' : 'D'}-${alert.entity_id}-${alert.doc_type}-${alert.expiry_date}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.days_to_expiry - b.days_to_expiry);
  },

  /** Documents missing for active drivers - the compliance gap list. */
  missing(branchId?: number | null): { driver_id: number; driver_code: string; name: string; missing: string }[] {
    const filter = branchId ? 'AND d.branch_id = :branch' : '';
    const rows = getDb()
      .prepare(
        `SELECT d.id AS driver_id, d.driver_code, d.name,
                GROUP_CONCAT(dd.doc_type) AS present
           FROM drivers d LEFT JOIN driver_documents dd ON dd.driver_id = d.id
          WHERE d.status = 'ACTIVE' ${filter}
          GROUP BY d.id ORDER BY d.name`
      )
      .all<{ driver_id: number; driver_code: string; name: string; present: string | null }>(
        branchId ? { branch: branchId } : {}
      );

    const required: DocumentType[] = ['DRIVING_LICENCE', 'AADHAAR', 'PAN', 'MEDICAL', 'POLICE_VERIFICATION'];
    return rows
      .map((row) => {
        const present = new Set((row.present ?? '').split(',').filter(Boolean));
        const missing = required.filter((type) => !present.has(type)).map((type) => DOCUMENT_TYPE_LABELS[type]);
        return { driver_id: row.driver_id, driver_code: row.driver_code, name: row.name, missing: missing.join(', ') };
      })
      .filter((row) => row.missing !== '');
  },

  /** Convenience used by the dashboard cards. */
  countsExpiring(days = EXPIRY_ALERT_DAYS): { driver_documents: number; vehicle_documents: number } {
    const alerts = documentService.expiryAlerts(days);
    return {
      driver_documents: alerts.filter((a) => a.kind !== 'VEHICLE').length,
      vehicle_documents: alerts.filter((a) => a.kind === 'VEHICLE').length
    };
  },

  todayIso(): string {
    return today();
  }
};
