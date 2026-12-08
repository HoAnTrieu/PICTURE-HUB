import type {
  ActivityEntry,
  Customer,
  CustomerDetail,
  CustomerPage,
  CustomerQuery,
  CustomerTier,
  Notification,
  Photo,
  PhotoPage,
  PhotoQuery,
  SubmissionPage,
  SubmissionQuery,
  SubmissionStatus,
  SubmissionSummary,
} from '../shared/types';
import type { Db } from './db';

const iso = () => new Date().toISOString();

function likeValue(value: string): string {
  return `%${value.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

function mapCustomer(r: Record<string, any>): Customer {
  const submissions = Number(r.submissionCount ?? 0);
  const manual = r.tier === 'vip';
  const tier: CustomerTier = manual ? 'vip' : submissions >= 2 ? 'returning' : 'new';
  return {
    id: Number(r.id),
    publicId: String(r.public_id),
    phone: String(r.phone ?? ''),
    name: String(r.name ?? ''),
    email: (r.email as string) ?? null,
    notes: (r.notes as string) ?? null,
    tier,
    submissionCount: submissions,
    photoCount: Number(r.photoCount ?? 0),
    firstVisitAt: (r.first_visit_at as string) ?? null,
    lastVisitAt: (r.last_visit_at as string) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapSubmission(r: Record<string, any>): SubmissionSummary {
  return {
    id: Number(r.id),
    code: String(r.code),
    customerId: r.customer_id == null ? null : Number(r.customer_id),
    customerName: (r.customer_name as string) ?? null,
    customerPhone: (r.customer_phone as string) ?? null,
    status: r.status as SubmissionStatus,
    note: (r.note as string) ?? null,
    photoCount: Number(r.photo_count ?? 0),
    totalBytes: Number(r.total_bytes ?? 0),
    duplicateCount: Number(r.duplicate_count ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    completedAt: (r.completed_at as string) ?? null,
    source: (r.source as SubmissionSummary['source']) ?? 'web',
    coverPhotoId: r.cover_photo_id == null ? null : Number(r.cover_photo_id),
  };
}

function mapPhoto(r: Record<string, any>): Photo {
  return {
    id: Number(r.id),
    submissionId: r.submission_id == null ? null : Number(r.submission_id),
    customerId: r.customer_id == null ? null : Number(r.customer_id),
    relPath: String(r.rel_path),
    fileName: String(r.file_name),
    ext: String(r.ext),
    mime: String(r.mime),
    size: Number(r.size),
    width: r.width == null ? null : Number(r.width),
    height: r.height == null ? null : Number(r.height),
    sha256: (r.sha256 as string) ?? null,
    status: r.status as Photo['status'],
    duplicateOfId: r.duplicate_of_id == null ? null : Number(r.duplicate_of_id),
    trashPath: (r.trash_path as string) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at ?? r.created_at ?? ''),
    submissionCode: (r.submission_code as string) ?? null,
    customerName: (r.customer_name as string) ?? null,
    customerPhone: (r.customer_phone as string) ?? null,
  };
}

const CUSTOMER_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM submissions s WHERE s.customer_id = c.id AND s.photo_count > 0) AS submissionCount,
    (SELECT COUNT(*) FROM photos p WHERE p.customer_id = c.id AND p.status = 'active') AS photoCount
  FROM customers c
`;

export class Repo {
  constructor(private readonly db: Db) {}

  /* ---------------- customers ---------------- */

  findCustomerByPhone(phone: string): Customer | null {
    const row = this.db.get<Record<string, any>>(
      `${CUSTOMER_SELECT} WHERE c.phone = ? AND c.deleted_at IS NULL AND c.merged_into_id IS NULL`,
      [phone],
    );
    return row ? mapCustomer(row) : null;
  }

  findOrCreateCustomer(input: { phone: string; phoneRaw?: string; name?: string; email?: string }): Customer {
    return this.db.transaction(() => {
      const existing = this.findCustomerByPhone(input.phone);
      if (existing) {
        const name = input.name?.trim();
        const email = input.email?.trim();
        if ((name && name !== existing.name) || (email && email !== existing.email)) {
          this.db.run('UPDATE customers SET name = ?, email = ?, updated_at = ? WHERE id = ?', [
            name || existing.name,
            email || existing.email,
            iso(),
            existing.id,
          ]);
        }
        return this.getCustomer(existing.id)!;
      }
      const publicId = this.db.nextCustomerCode();
      const t = iso();
      const res = this.db.run(
        `INSERT INTO customers(public_id, phone, phone_raw, name, email, tier, first_visit_at, last_visit_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'auto', ?, ?, ?, ?)`,
        [publicId, input.phone, input.phoneRaw ?? input.phone, input.name?.trim() || 'Khách', input.email?.trim() || null, t, t, t, t],
      );
      return this.getCustomer(res.lastInsertRowid)!;
    });
  }

  getCustomer(id: number): Customer | null {
    const row = this.db.get<Record<string, any>>(
      `${CUSTOMER_SELECT} WHERE c.id = ? AND c.deleted_at IS NULL AND c.merged_into_id IS NULL`,
      [id],
    );
    return row ? mapCustomer(row) : null;
  }

  getCustomerDetail(id: number): CustomerDetail | null {
    const base = this.getCustomer(id);
    if (!base) return null;
    return { ...base, submissions: this.listSubmissions({ customerId: id, limit: 200 }).items };
  }

  listCustomers(q: CustomerQuery): CustomerPage {
    const where: string[] = ['c.deleted_at IS NULL', 'c.merged_into_id IS NULL'];
    const params: unknown[] = [];
    if (q.search) {
      where.push(`(c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\' OR c.public_id LIKE ? ESCAPE '\\')`);
      const v = likeValue(q.search);
      params.push(v, v, v, v);
    }
    if (q.tier && q.tier !== 'all') {
      if (q.tier === 'vip') where.push(`c.tier = 'vip'`);
      else if (q.tier === 'returning')
        where.push(`c.tier != 'vip' AND (SELECT COUNT(*) FROM submissions s WHERE s.customer_id = c.id AND s.photo_count > 0) >= 2`);
      else
        where.push(`c.tier != 'vip' AND (SELECT COUNT(*) FROM submissions s WHERE s.customer_id = c.id AND s.photo_count > 0) < 2`);
    }
    const sort =
      q.sort === 'name'
        ? 'c.name COLLATE NOCASE ASC'
        : q.sort === 'photos'
          ? 'photoCount DESC'
          : 'c.last_visit_at DESC';
    const limit = Math.min(200, Math.max(1, q.limit ?? 50));
    const offset = Math.max(0, q.offset ?? 0);
    const total = this.db.scalar<number>(`SELECT COUNT(*) FROM customers c WHERE ${where.join(' AND ')}`, params);
    const rows = this.db.all<Record<string, any>>(
      `${CUSTOMER_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${sort} LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    return { items: rows.map(mapCustomer), total };
  }

  updateCustomer(id: number, patch: { name?: string; email?: string | null; notes?: string | null; tier?: 'auto' | 'vip' }) {
    const current = this.db.get<Record<string, any>>('SELECT * FROM customers WHERE id = ?', [id]);
    if (!current) throw new Error('Không tìm thấy khách hàng.');
    const name = patch.name !== undefined ? patch.name.trim().slice(0, 80) || String(current.name) : current.name;
    const email = patch.email !== undefined ? (patch.email?.trim().slice(0, 160) || null) : current.email;
    const notes = patch.notes !== undefined ? (patch.notes?.trim().slice(0, 2000) || null) : current.notes;
    const tier = patch.tier === 'vip' ? 'vip' : patch.tier === 'auto' ? 'auto' : current.tier;
    this.db.run('UPDATE customers SET name = ?, email = ?, notes = ?, tier = ?, updated_at = ? WHERE id = ?', [
      name,
      email,
      notes,
      tier,
      iso(),
      id,
    ]);
    return this.getCustomer(id);
  }

  mergeCustomers(sourceId: number, targetId: number): Customer {
    if (sourceId === targetId) throw new Error('Không thể hợp nhất một hồ sơ với chính nó.');
    return this.db.transaction(() => {
      const source = this.getCustomer(sourceId);
      const target = this.getCustomer(targetId);
      if (!source || !target) throw new Error('Không tìm thấy hồ sơ khách hàng.');
      this.db.run('UPDATE submissions SET customer_id = ?, updated_at = ? WHERE customer_id = ?', [targetId, iso(), sourceId]);
      this.db.run('UPDATE photos SET customer_id = ? WHERE customer_id = ?', [targetId, sourceId]);
      this.db.run(
        'UPDATE customers SET notes = ?, phone = NULL, merged_into_id = ?, deleted_at = ?, updated_at = ? WHERE id = ?',
        [
          [target.notes, source.notes].filter(Boolean).join('\n') || null,
          targetId,
          iso(),
          iso(),
          sourceId,
        ],
      );
      this.refreshCustomerVisits(targetId);
      this.db.log('customer.merge', `Hợp nhất hồ sơ ${source.publicId} vào ${target.publicId}`, { sourceId, targetId });
      return this.getCustomer(targetId)!;
    });
  }

  refreshCustomerVisits(customerId: number) {
    const agg = this.db.get<{ first: string | null; last: string | null }>(
      `SELECT MIN(created_at) AS first, MAX(created_at) AS last FROM submissions WHERE customer_id = ?`,
      [customerId],
    );
    this.db.run('UPDATE customers SET first_visit_at = ?, last_visit_at = ?, updated_at = ? WHERE id = ?', [
      agg?.first ?? null,
      agg?.last ?? null,
      iso(),
      customerId,
    ]);
  }

  exportCustomers(): Customer[] {
    return this.listCustomers({ limit: 100000, offset: 0, sort: 'recent' }).items;
  }

  /* ---------------- submissions ---------------- */

  createSubmission(input: {
    customerId: number | null;
    code?: string;
    uploadId?: string | null;
    receiptToken?: string | null;
    source?: 'web' | 'sync' | 'import';
    status?: SubmissionStatus;
    ip?: string | null;
    userAgent?: string | null;
    createdAt?: string;
  }): SubmissionSummary {
    const t = input.createdAt ?? iso();
    const code = input.code ?? this.db.nextSubmissionCode();
    const res = this.db.run(
      `INSERT INTO submissions(code, customer_id, upload_id, receipt_token, status, photo_count, source, ip, user_agent, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        input.customerId,
        input.uploadId ?? null,
        input.receiptToken ?? null,
        input.status ?? 'new',
        input.source ?? 'web',
        input.ip ?? null,
        input.userAgent ?? null,
        t,
        t,
        (input.status ?? 'new') === 'done' ? t : null,
      ],
    );
    return this.getSubmission(res.lastInsertRowid)!;
  }

  getSubmission(id: number): SubmissionSummary | null {
    const row = this.db.get<Record<string, any>>(
      `SELECT s.*, c.name AS customer_name, c.phone AS customer_phone,
        (SELECT p.id FROM photos p WHERE p.submission_id = s.id AND p.status != 'deleted' ORDER BY p.id LIMIT 1) AS cover_photo_id
       FROM submissions s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?`,
      [id],
    );
    return row ? mapSubmission(row) : null;
  }

  getSubmissionByUploadId(uploadId: string): SubmissionSummary | null {
    const row = this.db.get<{ id: number }>('SELECT id FROM submissions WHERE upload_id = ?', [uploadId]);
    return row ? this.getSubmission(row.id) : null;
  }

  getSubmissionByCode(code: string): SubmissionSummary | null {
    const row = this.db.get<{ id: number }>('SELECT id FROM submissions WHERE code = ?', [code]);
    return row ? this.getSubmission(row.id) : null;
  }

  listSubmissions(
    q: SubmissionQuery & { customerId?: number },
  ): SubmissionPage & { items: SubmissionSummary[] } {
    const where: string[] = ['s.photo_count > 0'];
    const params: unknown[] = [];
    if (q.customerId) {
      where.push('s.customer_id = ?');
      params.push(q.customerId);
    }
    if (q.search) {
      where.push(`(s.code LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR s.note LIKE ? ESCAPE '\\')`);
      const v = likeValue(q.search);
      params.push(v, v, v, v);
    }
    if (q.status && q.status !== 'all') {
      where.push('s.status = ?');
      params.push(q.status);
    }
    if (q.from) {
      where.push(`s.created_at >= ?`);
      params.push(q.from);
    }
    if (q.to) {
      where.push(`s.created_at <= ?`);
      params.push(q.to);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(200, Math.max(1, q.limit ?? 50));
    const offset = Math.max(0, q.offset ?? 0);
    const total = this.db.scalar<number>(
      `SELECT COUNT(*) FROM submissions s LEFT JOIN customers c ON c.id = s.customer_id ${whereSql}`,
      params,
    );
    const rows = this.db.all<Record<string, any>>(
      `SELECT s.*, c.name AS customer_name, c.phone AS customer_phone,
        (SELECT p.id FROM photos p WHERE p.submission_id = s.id AND p.status != 'deleted' ORDER BY p.id LIMIT 1) AS cover_photo_id
       FROM submissions s LEFT JOIN customers c ON c.id = s.customer_id
       ${whereSql} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const countRow = this.db.get<Record<string, number>>(
      `SELECT COUNT(*) AS all_count,
        SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count,
        SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) AS processing_count,
        SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count
       FROM submissions WHERE photo_count > 0`,
    );
    return {
      items: rows.map(mapSubmission),
      total,
      counts: {
        all: Number(countRow?.all_count ?? 0),
        new: Number(countRow?.new_count ?? 0),
        processing: Number(countRow?.processing_count ?? 0),
        done: Number(countRow?.done_count ?? 0),
      },
    };
  }

  setSubmissionStatus(id: number, status: SubmissionStatus) {
    if (!['new', 'processing', 'done'].includes(status)) throw new Error('Trạng thái không hợp lệ.');
    this.db.run('UPDATE submissions SET status = ?, updated_at = ?, completed_at = ? WHERE id = ?', [
      status,
      iso(),
      status === 'done' ? iso() : null,
      id,
    ]);
  }

  setSubmissionNote(id: number, note: string) {
    this.db.run('UPDATE submissions SET note = ?, updated_at = ? WHERE id = ?', [note.slice(0, 4000), iso(), id]);
  }

  assignSubmissionCustomer(submissionId: number, customerId: number): SubmissionSummary {
    return this.db.transaction(() => {
      const submission = this.getSubmission(submissionId);
      if (!submission) throw new Error('Không tìm thấy lượt gửi.');
      const customer = this.getCustomer(customerId);
      if (!customer) throw new Error('Không tìm thấy khách hàng.');
      this.db.run('UPDATE submissions SET customer_id = ?, updated_at = ? WHERE id = ?', [customerId, iso(), submissionId]);
      this.db.run('UPDATE photos SET customer_id = ?, updated_at = ? WHERE submission_id = ?', [customerId, iso(), submissionId]);
      this.refreshCustomerVisits(customerId);
      this.db.log('submission.assign', `Gán lượt gửi ${submission.code} cho ${customer.name}`, {
        submissionId,
        customerId,
      });
      return this.getSubmission(submissionId)!;
    });
  }

  refreshSubmissionCounters(id: number) {
    this.db.run(
      `UPDATE submissions SET
        photo_count = (SELECT COUNT(*) FROM photos WHERE submission_id = ? AND status != 'deleted'),
        total_bytes = (SELECT COALESCE(SUM(size),0) FROM photos WHERE submission_id = ? AND status != 'deleted'),
        duplicate_count = (SELECT COUNT(*) FROM photos WHERE submission_id = ? AND duplicate_of_id IS NOT NULL),
        updated_at = ?
       WHERE id = ?`,
      [id, id, id, iso(), id],
    );
  }

  /* ---------------- photos ---------------- */

  insertPhoto(input: {
    submissionId: number | null;
    customerId: number | null;
    relPath: string;
    fileName: string;
    ext: string;
    mime: string;
    size: number;
    width?: number | null;
    height?: number | null;
    sha256: string | null;
    status?: Photo['status'];
    createdAt?: string;
    mtimeMs?: number | null;
    duplicateOfId?: number | null;
  }): Photo {
    const t = input.createdAt ?? iso();
    const res = this.db.run(
      `INSERT INTO photos(submission_id, customer_id, rel_path, file_name, ext, mime, size, width, height, sha256, status, duplicate_of_id, created_at, updated_at, mtime_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.submissionId,
        input.customerId,
        input.relPath,
        input.fileName,
        input.ext,
        input.mime,
        input.size,
        input.width ?? null,
        input.height ?? null,
        input.sha256,
        input.status ?? 'active',
        input.duplicateOfId ?? null,
        t,
        t,
        input.mtimeMs ?? null,
      ],
    );
    return this.getPhoto(res.lastInsertRowid)!;
  }

  findDuplicate(sha256: string, excludeId?: number): number | null {
    if (!sha256) return null;
    const row = this.db.get<{ id: number }>(
      `SELECT id FROM photos WHERE sha256 = ? AND status IN ('active','missing') ${excludeId ? 'AND id != ?' : ''} ORDER BY id LIMIT 1`,
      excludeId ? [sha256, excludeId] : [sha256],
    );
    return row?.id ?? null;
  }

  getPhoto(id: number): Photo | null {
    const row = this.db.get<Record<string, any>>(
      `SELECT p.*, s.code AS submission_code, c.name AS customer_name, c.phone AS customer_phone
       FROM photos p LEFT JOIN submissions s ON s.id = p.submission_id LEFT JOIN customers c ON c.id = p.customer_id
       WHERE p.id = ?`,
      [id],
    );
    return row ? mapPhoto(row) : null;
  }

  getPhotoByRelPath(relPath: string): Photo | null {
    const row = this.db.get<{ id: number }>('SELECT id FROM photos WHERE rel_path = ?', [relPath]);
    return row ? this.getPhoto(row.id) : null;
  }

  listPhotos(q: PhotoQuery): PhotoPage {
    const where: string[] = [];
    const params: unknown[] = [];
    const status = q.status ?? 'active';
    if (status !== 'all') {
      where.push('p.status = ?');
      params.push(status);
    } else {
      where.push(`p.status != 'deleted'`);
    }
    if (q.search) {
      where.push(
        `(p.file_name LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR s.code LIKE ? ESCAPE '\\' OR p.rel_path LIKE ? ESCAPE '\\')`,
      );
      const v = likeValue(q.search);
      params.push(v, v, v, v, v);
    }
    if (q.from) {
      where.push('p.created_at >= ?');
      params.push(q.from);
    }
    if (q.to) {
      where.push('p.created_at <= ?');
      params.push(q.to);
    }
    if (q.customerId) {
      where.push('p.customer_id = ?');
      params.push(q.customerId);
    }
    if (q.submissionId) {
      where.push('p.submission_id = ?');
      params.push(q.submissionId);
    }
    if (q.format && q.format !== 'all') {
      where.push('p.ext = ?');
      params.push(q.format);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const baseFrom = `FROM photos p LEFT JOIN submissions s ON s.id = p.submission_id LEFT JOIN customers c ON c.id = p.customer_id`;
    const sortSql =
      q.sort === 'oldest'
        ? 'p.created_at ASC, p.id ASC'
        : q.sort === 'name'
          ? 'p.file_name COLLATE NOCASE ASC'
          : q.sort === 'size'
            ? 'p.size DESC'
            : 'p.created_at DESC, p.id DESC';
    const limit = Math.min(500, Math.max(1, q.limit ?? 100));
    const offset = Math.max(0, q.offset ?? 0);
    const total = this.db.scalar<number>(`SELECT COUNT(*) ${baseFrom} ${whereSql}`, params);
    const rows = this.db.all<Record<string, any>>(
      `SELECT p.*, s.code AS submission_code, c.name AS customer_name, c.phone AS customer_phone
       ${baseFrom} ${whereSql} ORDER BY ${sortSql} LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const fmtWhere = where.filter((w) => !w.startsWith('p.ext')).join(' AND ');
    const fmtParams = params.filter((_, i) => {
      // The format param was appended last among filters; remove by value equality fallback.
      return true;
    });
    const formats = this.db.all<{ ext: string; count: number }>(
      `SELECT p.ext, COUNT(*) AS count ${baseFrom} ${fmtWhere ? `WHERE ${fmtWhere}` : ''} GROUP BY p.ext ORDER BY count DESC`,
      q.format && q.format !== 'all' ? params.slice(0, -1) : fmtParams,
    );
    return {
      items: rows.map(mapPhoto),
      total,
      limit,
      offset,
      formats: formats.map((f) => ({ ext: f.ext, count: Number(f.count) })),
    };
  }

  setPhotoStatus(
    id: number,
    status: Photo['status'],
    extra?: { trashedAt?: string | null; missingAt?: string | null; trashPath?: string | null },
  ) {
    this.db.run('UPDATE photos SET status = ?, trashed_at = ?, missing_at = ?, trash_path = ?, updated_at = ? WHERE id = ?', [
      status,
      status === 'trashed' ? (extra?.trashedAt ?? iso()) : null,
      status === 'missing' ? (extra?.missingAt ?? iso()) : null,
      status === 'trashed' ? (extra?.trashPath ?? null) : null,
      iso(),
      id,
    ]);
  }

  restorePhotoPath(id: number, relPath: string, size: number, mtimeMs: number) {
    this.db.run(
      "UPDATE photos SET status = 'active', rel_path = ?, file_name = ?, size = ?, mtime_ms = ?, trash_path = NULL, trashed_at = NULL, updated_at = ? WHERE id = ?",
      [relPath, relPath.split('/').pop() ?? relPath, size, mtimeMs, iso(), id],
    );
  }

  updatePhotoPath(id: number, relPath: string, fileName: string, size: number, mtimeMs: number, sha256?: string | null) {
    this.db.run(
      'UPDATE photos SET rel_path = ?, file_name = ?, size = ?, mtime_ms = ?, sha256 = COALESCE(?, sha256), status = ?, missing_at = NULL, updated_at = ? WHERE id = ?',
      [relPath, fileName, size, mtimeMs, sha256 ?? null, 'active', iso(), id],
    );
  }

  activePhotos(): Photo[] {
    return this.db
      .all<Record<string, any>>('SELECT * FROM photos WHERE status IN (\'active\')')
      .map(mapPhoto);
  }

  trashedPhotos(limit = 200): Photo[] {
    return this.db
      .all<Record<string, any>>(
        `SELECT p.*, s.code AS submission_code, c.name AS customer_name, c.phone AS customer_phone
         FROM photos p LEFT JOIN submissions s ON s.id=p.submission_id LEFT JOIN customers c ON c.id=p.customer_id
         WHERE p.status = 'trashed' ORDER BY p.trashed_at DESC LIMIT ?`,
        [limit],
      )
      .map(mapPhoto);
  }

  /* ---------------- notifications & activity ---------------- */

  createNotification(input: {
    submissionId: number | null;
    title: string;
    body: string;
    photoCount: number;
  }): Notification {
    const t = iso();
    const res = this.db.run(
      'INSERT INTO notifications(submission_id, title, body, photo_count, created_at) VALUES (?, ?, ?, ?, ?)',
      [input.submissionId, input.title, input.body, input.photoCount, t],
    );
    return this.getNotification(res.lastInsertRowid)!;
  }

  getNotification(id: number): Notification | null {
    const row = this.db.get<Record<string, any>>(
      `SELECT n.*, c.name AS customer_name, c.phone AS customer_phone,
        (SELECT p.id FROM photos p WHERE p.submission_id = n.submission_id AND p.status != 'deleted' ORDER BY p.id LIMIT 1) AS cover_photo_id
       FROM notifications n
       LEFT JOIN submissions s ON s.id = n.submission_id
       LEFT JOIN customers c ON c.id = s.customer_id
       WHERE n.id = ?`,
      [id],
    );
    if (!row) return null;
    return {
      id: Number(row.id),
      submissionId: row.submission_id == null ? null : Number(row.submission_id),
      title: String(row.title),
      body: String(row.body),
      photoCount: Number(row.photo_count),
      createdAt: String(row.created_at),
      readAt: (row.read_at as string) ?? null,
      customerName: (row.customer_name as string) ?? null,
      customerPhone: (row.customer_phone as string) ?? null,
      coverPhotoId: row.cover_photo_id == null ? null : Number(row.cover_photo_id),
    };
  }

  listNotifications(limit = 100): Notification[] {
    return this.db
      .all<Record<string, any>>(
        `SELECT n.*, c.name AS customer_name, c.phone AS customer_phone,
          (SELECT p.id FROM photos p WHERE p.submission_id = n.submission_id AND p.status != 'deleted' ORDER BY p.id LIMIT 1) AS cover_photo_id
         FROM notifications n
         LEFT JOIN submissions s ON s.id = n.submission_id
         LEFT JOIN customers c ON c.id = s.customer_id
         WHERE n.photo_count > 0
         ORDER BY n.created_at DESC LIMIT ?`,
        [limit],
      )
      .map((row) => ({
        id: Number(row.id),
        submissionId: row.submission_id == null ? null : Number(row.submission_id),
        title: String(row.title),
        body: String(row.body),
        photoCount: Number(row.photo_count),
        createdAt: String(row.created_at),
        readAt: (row.read_at as string) ?? null,
        customerName: (row.customer_name as string) ?? null,
        customerPhone: (row.customer_phone as string) ?? null,
        coverPhotoId: row.cover_photo_id == null ? null : Number(row.cover_photo_id),
      }));
  }

  unreadNotifications(): number {
    return this.db.scalar<number>('SELECT COUNT(*) FROM notifications WHERE read_at IS NULL AND photo_count > 0');
  }

  markNotificationRead(id: number) {
    this.db.run('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ?', [iso(), id]);
  }

  markAllNotificationsRead() {
    this.db.run('UPDATE notifications SET read_at = COALESCE(read_at, ?)', [iso()]);
  }

  deleteNotification(id: number) {
    this.db.run('DELETE FROM notifications WHERE id = ?', [id]);
  }

  deleteReadNotifications(): number {
    const res = this.db.run('DELETE FROM notifications WHERE read_at IS NOT NULL');
    return Number(res.changes ?? 0);
  }

  deleteAllNotifications(): number {
    const res = this.db.run('DELETE FROM notifications');
    return Number(res.changes ?? 0);
  }

  recentActivity(limit = 20): ActivityEntry[] {
    return this.db
      .all<Record<string, any>>('SELECT * FROM activity_log ORDER BY created_at DESC, id DESC LIMIT ?', [limit])
      .map((r) => ({
        id: Number(r.id),
        type: String(r.type),
        message: String(r.message),
        meta: r.meta ? JSON.parse(String(r.meta)) : null,
        createdAt: String(r.created_at),
      }));
  }

  log(type: string, message: string, meta?: Record<string, unknown> | null) {
    this.db.log(type, message, meta);
  }

  /* ---------------- stats ---------------- */

  totals() {
    const photosTotal = this.db.scalar<number>("SELECT COUNT(*) FROM photos WHERE status != 'deleted'");
    const submissionsTotal = this.db.scalar<number>('SELECT COUNT(*) FROM submissions WHERE photo_count > 0');
    const customersTotal = this.db.scalar<number>('SELECT COUNT(*) FROM customers WHERE deleted_at IS NULL AND merged_into_id IS NULL');
    const pending = this.db.scalar<number>("SELECT COUNT(*) FROM submissions WHERE photo_count > 0 AND status IN ('new','processing')");
    const duplicates = this.db.scalar<number>('SELECT COUNT(*) FROM photos WHERE duplicate_of_id IS NOT NULL AND status != \'deleted\'');
    const photoBytes = this.db.scalar<number>("SELECT COALESCE(SUM(size),0) FROM photos WHERE status IN ('active','missing')");
    return { photosTotal, submissionsTotal, customersTotal, pending, duplicates, photoBytes };
  }

  todayCounts(): { photos: number; submissions: number } {
    const photos = this.db.scalar<number>(
      "SELECT COUNT(*) FROM photos WHERE status != 'deleted' AND date(created_at,'localtime') = date('now','localtime')",
    );
    const submissions = this.db.scalar<number>(
      "SELECT COUNT(*) FROM submissions WHERE photo_count > 0 AND date(created_at,'localtime') = date('now','localtime')",
    );
    return { photos, submissions };
  }

  series(fromIso: string, toIso: string): { date: string; photos: number; submissions: number }[] {
    const photos = this.db.all<{ d: string; c: number }>(
      `SELECT date(created_at,'localtime') AS d, COUNT(*) AS c FROM photos
       WHERE status != 'deleted' AND date(created_at,'localtime') BETWEEN date(?) AND date(?) GROUP BY d`,
      [fromIso, toIso],
    );
    const subs = this.db.all<{ d: string; c: number }>(
      `SELECT date(created_at,'localtime') AS d, COUNT(*) AS c FROM submissions
       WHERE date(created_at,'localtime') BETWEEN date(?) AND date(?) GROUP BY d`,
      [fromIso, toIso],
    );
    const map = new Map<string, { date: string; photos: number; submissions: number }>();
    for (const row of photos) map.set(row.d, { date: row.d, photos: Number(row.c), submissions: 0 });
    for (const row of subs) {
      const cur = map.get(row.d) ?? { date: row.d, photos: 0, submissions: 0 };
      cur.submissions = Number(row.c);
      map.set(row.d, cur);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  newCustomersBetween(fromIso: string, toIso: string): number {
    return this.db.scalar<number>(
      `SELECT COUNT(*) FROM customers WHERE deleted_at IS NULL AND created_at >= ? AND created_at <= ?`,
      [fromIso, toIso],
    );
  }

  returningCustomers(): number {
    return this.db.scalar<number>(
      `SELECT COUNT(*) FROM customers c WHERE c.deleted_at IS NULL AND c.merged_into_id IS NULL
       AND (SELECT COUNT(*) FROM submissions s WHERE s.customer_id = c.id AND s.photo_count > 0) >= 2`,
    );
  }

  topCustomers(limit = 5): { id: number; name: string; phone: string; photoCount: number }[] {
    return this.db.all<Record<string, any>>(
      `SELECT c.id, c.name, c.phone, COUNT(p.id) AS photoCount
       FROM customers c JOIN photos p ON p.customer_id = c.id AND p.status = 'active'
       WHERE c.deleted_at IS NULL GROUP BY c.id ORDER BY photoCount DESC LIMIT ?`,
      [limit],
    ).map((r) => ({ id: Number(r.id), name: String(r.name), phone: String(r.phone ?? ''), photoCount: Number(r.photoCount) }));
  }

  countPhotosForCustomer(customerId: number): number {
    return this.db.scalar<number>(
      "SELECT COUNT(*) FROM photos WHERE customer_id = ? AND status != 'deleted'",
      [customerId],
    );
  }

  pruneEmptySubmissions(days = 1): void {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString();
    this.db.transaction(() => {
      this.db.run(
        'DELETE FROM notifications WHERE submission_id IN (SELECT id FROM submissions WHERE photo_count = 0 AND created_at < ?)',
        [cutoff],
      );
      this.db.run('DELETE FROM submissions WHERE photo_count = 0 AND created_at < ?', [cutoff]);
    });
  }

  pruneHistory(): void {
    const activityCutoff = new Date(Date.now() - 365 * 86400000).toISOString();
    const syncCutoff = new Date(Date.now() - 90 * 86400000).toISOString();
    this.db.run('DELETE FROM activity_log WHERE created_at < ?', [activityCutoff]);
    this.db.run('DELETE FROM sync_log WHERE started_at < ?', [syncCutoff]);
    // Keep notification history for a year so the shop can look back, but
    // prevent it from growing without bound on long-running installs.
    this.db.run('DELETE FROM notifications WHERE created_at < ?', [activityCutoff]);
  }

  countByExt(): { ext: string; count: number }[] {
    return this.db
      .all<Record<string, any>>("SELECT ext, COUNT(*) c FROM photos WHERE status != 'deleted' GROUP BY ext ORDER BY c DESC")
      .map((r) => ({ ext: String(r.ext), count: Number(r.c) }));
  }
}
