import { db } from '../database/db';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
import { AuditService } from './audit.service';

export interface TimetableEntryInput {
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  period_number: number;
  subject_id: string;
  teacher_id: string;
  room: string;
}

export class TimetableService {
  /**
   * Get currently active published timetable
   */
  static getActiveTimetable(classId = 'class-ece-c') {
    const version = db.prepare(`
      SELECT * FROM timetable_versions
      WHERE class_id = ? AND status = 'PUBLISHED'
      ORDER BY version_number DESC LIMIT 1
    `).get(classId) as any;

    if (!version) return { version: null, entries: [] };

    const entries = db.prepare(`
      SELECT te.*, s.name as subject_name, s.code as subject_code,
             t.teacher_id as teacher_code, u.name as teacher_name,
             p.name as period_name, p.start_time, p.end_time, p.is_break, p.is_lunch
      FROM timetable_entries te
      LEFT JOIN subjects s ON te.subject_id = s.id
      LEFT JOIN teachers t ON te.teacher_id = t.id
      LEFT JOIN users u ON t.user_id = u.id
      LEFT JOIN period_definitions p ON te.period_number = p.period_number
      WHERE te.timetable_version_id = ?
      ORDER BY te.day, te.period_number ASC
    `).all(version.id);

    return { version, entries };
  }

  /**
   * Get draft timetable if one exists
   */
  static getDraftTimetable(classId = 'class-ece-c') {
    const version = db.prepare(`
      SELECT * FROM timetable_versions
      WHERE class_id = ? AND status = 'DRAFT'
      ORDER BY version_number DESC LIMIT 1
    `).get(classId) as any;

    if (!version) return { draft: null, entries: [] };

    const entries = db.prepare(`
      SELECT te.*, s.name as subject_name, s.code as subject_code,
             t.teacher_id as teacher_code, u.name as teacher_name,
             p.name as period_name, p.start_time, p.end_time
      FROM timetable_entries te
      LEFT JOIN subjects s ON te.subject_id = s.id
      LEFT JOIN teachers t ON te.teacher_id = t.id
      LEFT JOIN users u ON t.user_id = u.id
      LEFT JOIN period_definitions p ON te.period_number = p.period_number
      WHERE te.timetable_version_id = ?
      ORDER BY te.day, te.period_number ASC
    `).all(version.id);

    return { draft: version, entries };
  }

  /**
   * Save or update draft timetable
   */
  static saveDraft(classId: string, entries: TimetableEntryInput[], userId: string, notes?: string) {
    const activeVersion = db.prepare(`
      SELECT MAX(version_number) as max_v FROM timetable_versions WHERE class_id = ?
    `).get(classId) as any;

    const nextVersionNum = (activeVersion?.max_v || 0) + 1;

    // Check if an existing DRAFT exists
    let draft = db.prepare(`
      SELECT id FROM timetable_versions WHERE class_id = ? AND status = 'DRAFT'
    `).get(classId) as any;

    const draftId = draft ? draft.id : `tv-draft-${uuidv4()}`;

    const tx = db.transaction(() => {
      if (!draft) {
        db.prepare(`
          INSERT INTO timetable_versions (id, class_id, version_number, status, created_by, notes)
          VALUES (?, ?, ?, 'DRAFT', ?, ?)
        `).run(draftId, classId, nextVersionNum, userId, notes || 'Draft Timetable Modification');
      } else {
        db.prepare(`
          UPDATE timetable_versions SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
        `).run(notes || 'Updated Draft Timetable', draftId);
        // Clear previous draft entries
        db.prepare('DELETE FROM timetable_entries WHERE timetable_version_id = ?').run(draftId);
      }

      const insertEntry = db.prepare(`
        INSERT INTO timetable_entries (id, timetable_version_id, day, period_number, subject_id, teacher_id, class_id, room)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const entry of entries) {
        insertEntry.run(
          `te-draft-${uuidv4()}`,
          draftId,
          entry.day,
          entry.period_number,
          entry.subject_id,
          entry.teacher_id,
          classId,
          entry.room
        );
      }

      AuditService.log({
        userId,
        role: 'TUTOR',
        action: 'TIMETABLE_DRAFT_SAVED',
        description: `Tutor saved draft timetable version ${nextVersionNum} for class ${classId}`
      });
    });

    tx();
    return this.getDraftTimetable(classId);
  }

  /**
   * Publish timetable. Archives previous active version and activates the new one.
   * HISTORICAL GUARANTEE: Existing attendance records reference their original timetable_version_id!
   */
  static publishTimetable(classId: string, userId: string) {
    const draft = db.prepare(`
      SELECT * FROM timetable_versions WHERE class_id = ? AND status = 'DRAFT'
    `).get(classId) as any;

    if (!draft) {
      throw new Error('No draft timetable found to publish.');
    }

    const tx = db.transaction(() => {
      // 1. Archive current published versions
      db.prepare(`
        UPDATE timetable_versions
        SET status = 'ARCHIVED'
        WHERE class_id = ? AND status = 'PUBLISHED'
      `).run(classId);

      // 2. Publish draft version
      db.prepare(`
        UPDATE timetable_versions
        SET status = 'PUBLISHED', published_at = datetime('now')
        WHERE id = ?
      `).run(draft.id);

      AuditService.log({
        userId,
        role: 'TUTOR',
        action: 'TIMETABLE_PUBLISHED',
        description: `Timetable Version ${draft.version_number} published for class ${classId}. Historical records retained unchanged.`
      });
    });

    tx();
    return this.getActiveTimetable(classId);
  }

  /**
   * Restore an old timetable by creating a NEW version (never mutates historical versions!)
   */
  static restoreVersion(classId: string, sourceVersionId: string, userId: string) {
    const sourceVersion = db.prepare(`
      SELECT * FROM timetable_versions WHERE id = ?
    `).get(sourceVersionId) as any;

    if (!sourceVersion) {
      throw new Error('Source timetable version not found.');
    }

    const sourceEntries = db.prepare(`
      SELECT * FROM timetable_entries WHERE timetable_version_id = ?
    `).all(sourceVersionId) as any[];

    const maxVersionRow = db.prepare(`
      SELECT MAX(version_number) as max_v FROM timetable_versions WHERE class_id = ?
    `).get(classId) as any;

    const newVersionNum = (maxVersionRow?.max_v || 0) + 1;
    const newVersionId = `tv-v${newVersionNum}-${uuidv4().substring(0, 8)}`;

    const tx = db.transaction(() => {
      // Archive current published
      db.prepare(`
        UPDATE timetable_versions SET status = 'ARCHIVED' WHERE class_id = ? AND status = 'PUBLISHED'
      `).run(classId);

      // Create NEW published version copying entries from source
      db.prepare(`
        INSERT INTO timetable_versions (id, class_id, version_number, status, created_by, published_at, notes)
        VALUES (?, ?, ?, 'PUBLISHED', ?, datetime('now'), ?)
      `).run(
        newVersionId,
        classId,
        newVersionNum,
        userId,
        `Restored from Version ${sourceVersion.version_number} on ${new Date().toLocaleDateString()}`
      );

      const insertEntry = db.prepare(`
        INSERT INTO timetable_entries (id, timetable_version_id, day, period_number, subject_id, teacher_id, class_id, room)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const entry of sourceEntries) {
        insertEntry.run(
          `te-${uuidv4()}`,
          newVersionId,
          entry.day,
          entry.period_number,
          entry.subject_id,
          entry.teacher_id,
          classId,
          entry.room
        );
      }

      AuditService.log({
        userId,
        role: 'TUTOR',
        action: 'TIMETABLE_RESTORED',
        description: `Tutor created new Timetable Version ${newVersionNum} restored from Version ${sourceVersion.version_number}`
      });
    });

    tx();
    return this.getActiveTimetable(classId);
  }

  /**
   * Version history
   */
  static getVersionHistory(classId = 'class-ece-c') {
    return db.prepare(`
      SELECT tv.*, u.name as created_by_name,
             (SELECT COUNT(*) FROM timetable_entries WHERE timetable_version_id = tv.id) as total_periods
      FROM timetable_versions tv
      LEFT JOIN users u ON tv.created_by = u.id
      WHERE tv.class_id = ?
      ORDER BY tv.version_number DESC
    `).all(classId);
  }

  /**
   * Compute OLD vs NEW diff between published timetable and draft (or two versions)
   */
  static getDiff(classId = 'class-ece-c', oldVersionId?: string, newVersionId?: string) {
    const published = oldVersionId
      ? { version: db.prepare('SELECT * FROM timetable_versions WHERE id = ?').get(oldVersionId) as any, entries: db.prepare(`
          SELECT te.*, s.name as subject_name, s.code as subject_code, u.name as teacher_name
          FROM timetable_entries te
          LEFT JOIN subjects s ON te.subject_id = s.id
          LEFT JOIN teachers t ON te.teacher_id = t.id
          LEFT JOIN users u ON t.user_id = u.id
          WHERE te.timetable_version_id = ?
        `).all(oldVersionId) as any[] }
      : this.getActiveTimetable(classId);

    const draft = newVersionId
      ? { draft: db.prepare('SELECT * FROM timetable_versions WHERE id = ?').get(newVersionId) as any, entries: db.prepare(`
          SELECT te.*, s.name as subject_name, s.code as subject_code, u.name as teacher_name
          FROM timetable_entries te
          LEFT JOIN subjects s ON te.subject_id = s.id
          LEFT JOIN teachers t ON te.teacher_id = t.id
          LEFT JOIN users u ON t.user_id = u.id
          WHERE te.timetable_version_id = ?
        `).all(newVersionId) as any[] }
      : this.getDraftTimetable(classId);

    const oldMap = new Map<string, any>();
    for (const e of (published.entries || []) as any[]) {
      oldMap.set(`${e.day}:${e.period_number}`, e);
    }

    const newMap = new Map<string, any>();
    for (const e of (draft.entries || []) as any[]) {
      newMap.set(`${e.day}:${e.period_number}`, e);
    }

    const allKeys = new Set<string>([...oldMap.keys(), ...newMap.keys()]);
    const changes: any[] = [];

    for (const key of allKeys) {
      const oldE = oldMap.get(key);
      const newE = newMap.get(key);
      const [day, pStr] = key.split(':');
      const periodNumber = Number(pStr);

      if (oldE && newE) {
        const isModified =
          oldE.subject_id !== newE.subject_id ||
          oldE.teacher_id !== newE.teacher_id ||
          oldE.room !== newE.room;
        if (isModified) {
          changes.push({
            day,
            periodNumber,
            changeType: 'MODIFIED',
            oldSubject: `${oldE.subject_code || ''} ${oldE.subject_name || ''}`.trim(),
            newSubject: `${newE.subject_code || ''} ${newE.subject_name || ''}`.trim(),
            oldTeacher: oldE.teacher_name || oldE.teacher_id,
            newTeacher: newE.teacher_name || newE.teacher_id,
            oldRoom: oldE.room,
            newRoom: newE.room
          });
        }
      } else if (!oldE && newE) {
        changes.push({
          day,
          periodNumber,
          changeType: 'ADDED',
          oldSubject: '—',
          newSubject: `${newE.subject_code || ''} ${newE.subject_name || ''}`.trim(),
          oldTeacher: '—',
          newTeacher: newE.teacher_name || newE.teacher_id,
          oldRoom: '—',
          newRoom: newE.room
        });
      } else if (oldE && !newE && (draft.entries || []).length > 0) {
        changes.push({
          day,
          periodNumber,
          changeType: 'REMOVED',
          oldSubject: `${oldE.subject_code || ''} ${oldE.subject_name || ''}`.trim(),
          newSubject: '—',
          oldTeacher: oldE.teacher_name || oldE.teacher_id,
          newTeacher: '—',
          oldRoom: oldE.room,
          newRoom: '—'
        });
      }
    }

    return {
      oldVersion: published.version?.version_number || 1,
      newVersion: draft.draft?.version_number || (published.version?.version_number || 1) + 1,
      hasDraft: Boolean(draft.draft),
      changeCount: changes.length,
      changes
    };
  }

  /**
   * Import timetable from CSV text or JSON rows: Validate -> Save Draft -> Return Preview & Diff
   */
  static importTimetable(classId: string, payload: { csvText?: string; rows?: any[]; notes?: string }, userId: string) {
    const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    let rawRows: any[] = [];

    if (Array.isArray(payload.rows)) {
      rawRows = payload.rows;
    } else if (typeof payload.csvText === 'string' && payload.csvText.trim()) {
      const lines = payload.csvText.trim().split(/\r?\n/).filter(l => l.trim());
      if (lines.length < 2) {
        throw new Error('CSV must contain a header row and at least one data row.');
      }
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''));
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
        const rowObj: any = {};
        headers.forEach((h, idx) => {
          rowObj[h] = cols[idx] || '';
        });
        rawRows.push(rowObj);
      }
    } else {
      throw new Error('Provide either csvText or rows array for timetable import.');
    }

    const errors: string[] = [];
    const validatedEntries: TimetableEntryInput[] = [];

    for (let idx = 0; idx < rawRows.length; idx++) {
      const r = rawRows[idx];
      const dayRaw = String(r.day || r.dayofweek || '').trim();
      const matchedDay = validDays.find(d => d.toLowerCase() === dayRaw.toLowerCase());
      if (!matchedDay) {
        errors.push(`Row ${idx + 1}: Invalid day "${dayRaw}". Must be Monday..Friday.`);
        continue;
      }

      const periodNum = Number(r.period_number ?? r.period ?? r.periodnumber ?? 0);
      const periodDef = db.prepare('SELECT * FROM period_definitions WHERE period_number = ?').get(periodNum) as any;
      if (!periodDef || periodDef.is_break || periodDef.is_lunch) {
        errors.push(`Row ${idx + 1}: Invalid or break period number "${periodNum}".`);
        continue;
      }

      const subKey = String(r.subject_id || r.subject_code || r.subjectcode || r.subject || '').trim();
      let subject = db.prepare('SELECT * FROM subjects WHERE id = ? OR UPPER(code) = UPPER(?) OR UPPER(name) = UPPER(?)').get(subKey, subKey, subKey) as any;
      if (!subject && subKey) {
        // Auto-register subject if code is new
        const newSubId = `sub-${subKey.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
        db.prepare(`
          INSERT OR IGNORE INTO subjects (id, code, name, department, semester, credits)
          VALUES (?, ?, ?, 'ECE', 5, 4)
        `).run(newSubId, subKey.toUpperCase(), r.subject_name || subKey.toUpperCase());
        subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(newSubId) as any;
      }

      const teaKey = String(r.teacher_id || r.teacher_code || r.teachercode || r.teacher || 't-001').trim();
      let teacher = db.prepare(`
        SELECT t.* FROM teachers t
        JOIN users u ON t.user_id = u.id
        WHERE t.id = ? OR UPPER(t.teacher_id) = UPPER(?) OR UPPER(u.name) = UPPER(?)
      `).get(teaKey, teaKey, teaKey) as any;
      if (!teacher) {
        teacher = db.prepare('SELECT * FROM teachers ORDER BY id ASC LIMIT 1').get() as any;
      }

      const room = String(r.room || 'ECE-302').trim();

      if (subject && teacher) {
        validatedEntries.push({
          day: matchedDay as any,
          period_number: periodNum,
          subject_id: subject.id,
          teacher_id: teacher.id,
          room
        });
      } else {
        errors.push(`Row ${idx + 1}: Could not resolve subject (${subKey}) or teacher (${teaKey}).`);
      }
    }

    if (validatedEntries.length === 0) {
      throw new Error(`Timetable validation failed: ${errors.join('; ') || 'No valid rows found.'}`);
    }

    // Merge imported entries onto existing active entries so partial day imports preserve other days
    const currentActive = this.getActiveTimetable(classId);
    const mergedMap = new Map<string, TimetableEntryInput>();
    for (const e of (currentActive.entries || []) as any[]) {
      mergedMap.set(`${e.day}:${e.period_number}`, {
        day: e.day,
        period_number: e.period_number,
        subject_id: e.subject_id,
        teacher_id: e.teacher_id,
        room: e.room
      });
    }
    for (const ve of validatedEntries) {
      mergedMap.set(`${ve.day}:${ve.period_number}`, ve);
    }

    const finalEntries = Array.from(mergedMap.values());
    const draftResult = this.saveDraft(classId, finalEntries, userId, payload.notes || `Imported ${validatedEntries.length} timetable entries`);
    const diff = this.getDiff(classId);

    return {
      valid: true,
      importedCount: validatedEntries.length,
      totalDraftEntries: finalEntries.length,
      warnings: errors,
      draft: draftResult.draft,
      entries: draftResult.entries,
      diff
    };
  }
}
