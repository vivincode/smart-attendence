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
}
