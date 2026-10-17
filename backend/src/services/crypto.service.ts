import crypto from 'crypto';
import { db } from '../database/db';
import { AuditService } from './audit.service';
const logAudit = (data: any) => AuditService.log(data);

export interface RegisterDeviceInput {
  studentRegisterNo: string;
  deviceInstallationId: string;
  publicKey: string;
  keyAlgorithm?: string;
  keyCurve?: string;
  securityLevel?: string;
  appVersion?: string;
  deviceLabel?: string;
  deviceModel?: string;
  deviceManufacturer?: string;
  androidVersion?: string;
  ipAddress?: string;
}

export interface CreateChallengeInput {
  studentRegisterNo: string;
  deviceBindingId: string;
  period: number;
  session: 'FIRST' | 'SECOND' | 'BOTH' | string;
  ipAddress?: string;
}

export interface VerifyChallengeInput {
  challengeId: string;
  studentRegisterNo: string;
  deviceBindingId: string;
  period: number;
  session: string;
  timestamp: number | string;
  signature: string;
  ipAddress?: string;
}

export const CHALLENGE_TTL_MS = 45 * 1000; // 45 seconds single-use TTL

/**
 * Normalizes a Base64 SPKI or PEM public key string into PEM format for Node.js crypto.createPublicKey
 */
export function normalizePublicKeyToPem(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.includes('BEGIN PUBLIC KEY')) {
    return trimmed;
  }
  const cleanBase64 = trimmed.replace(/\s+/g, '');
  const wrapped = cleanBase64.match(/.{1,64}/g)?.join('\n') || cleanBase64;
  return `-----BEGIN PUBLIC KEY-----\n${wrapped}\n-----END PUBLIC KEY-----`;
}

/**
 * Computes a short SHA-256 hex fingerprint of the public key for audit/inspection
 */
export function getPublicKeyFingerprint(rawKey: string): string {
  try {
    const cleanBase64 = rawKey
      .replace(/-----BEGIN PUBLIC KEY-----/g, '')
      .replace(/-----END PUBLIC KEY-----/g, '')
      .replace(/\s+/g, '');
    const der = Buffer.from(cleanBase64, 'base64');
    return crypto.createHash('sha256').update(der).digest('hex').slice(0, 32);
  } catch {
    return crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 32);
  }
}

/**
 * Reconstructs the deterministic canonical payload signed by Android Keystore:
 * SMART_ATTENDANCE_V1|<challengeId>|<studentRegisterNo>|<deviceBindingId>|<period>|<session>|<timestamp>
 */
export function buildCanonicalAttendancePayload(
  challengeIdOrObj:
    | string
    | {
        challengeId: string;
        studentRegisterNo: string;
        deviceBindingId: string;
        period: number | string;
        session: string;
        timestamp: number | string;
      },
  studentRegisterNo?: string,
  deviceBindingId?: string,
  period?: number | string,
  session?: string,
  timestamp?: number | string
): string {
  if (typeof challengeIdOrObj === 'object' && challengeIdOrObj !== null) {
    return `SMART_ATTENDANCE_V1|${challengeIdOrObj.challengeId}|${String(challengeIdOrObj.studentRegisterNo).trim().toUpperCase()}|${challengeIdOrObj.deviceBindingId}|${challengeIdOrObj.period}|${String(challengeIdOrObj.session).trim().toUpperCase()}|${challengeIdOrObj.timestamp}`;
  }
  return `SMART_ATTENDANCE_V1|${challengeIdOrObj}|${String(studentRegisterNo || '').trim().toUpperCase()}|${deviceBindingId}|${period}|${String(session || '').trim().toUpperCase()}|${timestamp}`;
}

/**
 * Verifies an ECDSA (SHA256withECDSA) or RSA (SHA256withRSA) signature over the canonical payload
 */
export function verifyCryptographicSignature(
  publicKeyRaw: string,
  canonicalPayload: string,
  signatureBase64: string
): boolean {
  try {
    if (!publicKeyRaw || !canonicalPayload || !signatureBase64) {
      return false;
    }
    const pem = normalizePublicKeyToPem(publicKeyRaw);
    const pubKeyObj = crypto.createPublicKey(pem);
    const dataBuf = Buffer.from(canonicalPayload, 'utf8');
    const sigBuf = Buffer.from(signatureBase64.trim(), 'base64');

    if (sigBuf.length === 0) {
      return false;
    }

    // 1. Standard ASN.1 DER verification (Android Signature.getInstance("SHA256withECDSA") default)
    const verifiedDer = crypto.verify('sha256', dataBuf, pubKeyObj, sigBuf);
    if (verifiedDer) {
      return true;
    }

    // 2. Fallback for IEEE-P1363 raw 64-byte (r||s) ECDSA signatures if used
    if (pubKeyObj.asymmetricKeyType === 'ec' && sigBuf.length === 64) {
      const verifiedP1363 = crypto.verify(
        'sha256',
        dataBuf,
        { key: pubKeyObj, dsaEncoding: 'ieee-p1363' },
        sigBuf
      );
      if (verifiedP1363) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

export class DeviceBindingService {
  /**
   * Resolves a student record by student_id / registerNumber (case-insensitive)
   */
  static findStudent(registerNo: string): any | null {
    const normalized = (registerNo || '').trim().toUpperCase();
    if (!normalized) return null;

    let student = db.prepare(`
      SELECT s.*, u.name, u.username, u.is_active, c.name as class_name
      FROM students s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE UPPER(s.student_id) = ? OR UPPER(u.username) = ? OR s.id = ?
    `).get(normalized, normalized, registerNo.trim()) as any;

    // Support 715526106119..715526106177 register numbers mapped to serial 1..59 if queried
    if (!student && /^7155261061\d{2}$/.test(normalized)) {
      const num = parseInt(normalized.slice(-3), 10);
      const roll = num - 118; // 119 -> 1
      if (roll >= 1 && roll <= 59) {
        const aliasCode = `25EC${String(roll).padStart(3, '0')}`;
        student = db.prepare(`
          SELECT s.*, u.name, u.username, u.is_active, c.name as class_name
          FROM students s
          JOIN users u ON u.id = s.user_id
          LEFT JOIN classes c ON c.id = s.class_id
          WHERE UPPER(s.student_id) = ? OR UPPER(u.username) = ?
        `).get(aliasCode, aliasCode) as any;
      }
    } else if (!student && /^25EC\d{3}$/i.test(normalized)) {
      const roll = parseInt(normalized.slice(4), 10);
      if (roll >= 1 && roll <= 59) {
        const regNo = `715526106${(118 + roll).toString().padStart(3, '0')}`;
        student = db.prepare(`
          SELECT s.*, u.name, u.username, u.is_active, c.name as class_name
          FROM students s
          JOIN users u ON u.id = s.user_id
          LEFT JOIN classes c ON c.id = s.class_id
          WHERE UPPER(s.student_id) = ? OR UPPER(u.username) = ?
        `).get(regNo, regNo) as any;
      }
    }

    return student || null;
  }

  /**
   * Checks whether two student identifier strings (register number or alias) refer to the same student
   */
  static isSameStudent(idA?: string, idB?: string): boolean {
    if (!idA || !idB) return false;
    const cleanA = idA.trim().toUpperCase();
    const cleanB = idB.trim().toUpperCase();
    if (cleanA === cleanB) return true;

    const stuA = this.findStudent(cleanA);
    const stuB = this.findStudent(cleanB);
    if (stuA && stuB && stuA.id === stuB.id) {
      return true;
    }
    return false;
  }

  /**
   * Returns current device binding status for a student account
   */
  static getDeviceStatus(
    studentRegisterNo: string,
    deviceInstallationId?: string,
    deviceBindingId?: string
  ) {
    const student = this.findStudent(studentRegisterNo);
    if (!student) {
      throw { status: 404, errorCode: 'STUDENT_NOT_FOUND', message: 'Student account not found.' };
    }

    const canonicalRegNo = student.student_id.toUpperCase();

    const activeBinding = db.prepare(`
      SELECT * FROM device_bindings
      WHERE UPPER(student_register_no) = ? AND status = 'ACTIVE'
      ORDER BY registered_at DESC
      LIMIT 1
    `).get(canonicalRegNo) as any;

    if (activeBinding) {
      const matchesInstallation =
        (deviceBindingId && activeBinding.id === deviceBindingId) ||
        (deviceInstallationId && activeBinding.device_installation_id === deviceInstallationId);

      if (matchesInstallation) {
        db.prepare(`UPDATE device_bindings SET last_seen_at = ? WHERE id = ?`).run(
          new Date().toISOString(),
          activeBinding.id
        );
      }

      return {
        studentRegisterNo: canonicalRegNo,
        studentName: student.name,
        status: 'ACTIVE' as const,
        isCurrentDeviceBound: Boolean(matchesInstallation),
        deviceBindingId: activeBinding.id,
        deviceInstallationId: activeBinding.device_installation_id,
        keyAlgorithm: activeBinding.key_algorithm,
        keyCurve: activeBinding.key_curve,
        securityLevel: activeBinding.key_security_level,
        deviceModel: activeBinding.device_model,
        deviceManufacturer: activeBinding.device_manufacturer,
        androidVersion: activeBinding.android_version,
        appVersion: activeBinding.app_version,
        registeredAt: activeBinding.registered_at,
        lastSeenAt: activeBinding.last_seen_at,
        publicKeyFingerprint: getPublicKeyFingerprint(activeBinding.public_key)
      };
    }

    const latestRevoked = db.prepare(`
      SELECT * FROM device_bindings
      WHERE UPPER(student_register_no) = ? AND status = 'REVOKED'
      ORDER BY revoked_at DESC, registered_at DESC
      LIMIT 1
    `).get(canonicalRegNo) as any;

    if (latestRevoked) {
      return {
        studentRegisterNo: canonicalRegNo,
        studentName: student.name,
        status: 'REVOKED' as const,
        isCurrentDeviceBound: false,
        deviceBindingId: null,
        revokedAt: latestRevoked.revoked_at,
        revokeReason: latestRevoked.revoke_reason,
        canRegisterNewDevice: true
      };
    }

    return {
      studentRegisterNo: canonicalRegNo,
      studentName: student.name,
      status: 'NOT_REGISTERED' as const,
      isCurrentDeviceBound: false,
      deviceBindingId: null,
      canRegisterNewDevice: true
    };
  }

  /**
   * Registers a cryptographic public key (Android Keystore EC P-256 / RSA) for a student's device.
   * Enforces:
   * 1. One Student = One Active Device (rejects if another device is already ACTIVE).
   * 2. One Physical Device/Public Key = One Student Account (prevents Student B from registering Student B's phone for Student A).
   */
  static registerDevice(input: RegisterDeviceInput) {
    const student = this.findStudent(input.studentRegisterNo);
    if (!student) {
      throw { status: 404, errorCode: 'STUDENT_NOT_FOUND', message: 'Student account not found.' };
    }
    if (student.is_active === 0) {
      throw { status: 403, errorCode: 'ACCOUNT_DISABLED', message: 'Student account is disabled.' };
    }

    const canonicalRegNo = student.student_id.toUpperCase();
    const installationId = (input.deviceInstallationId || '').trim();
    const rawPubKey = (input.publicKey || '').trim();

    if (!installationId || !rawPubKey) {
      throw {
        status: 400,
        errorCode: 'INVALID_REGISTRATION_PAYLOAD',
        message: 'deviceInstallationId and publicKey are required for cryptographic device binding.'
      };
    }

    // Validate that publicKey is a well-formed SPKI public key
    try {
      const pem = normalizePublicKeyToPem(rawPubKey);
      crypto.createPublicKey(pem);
    } catch {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Invalid public key format during device registration for ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 400,
        errorCode: 'INVALID_PUBLIC_KEY',
        message: 'Invalid cryptographic public key format (expected SPKI Base64 or PEM).'
      };
    }

    // Check if this student already has an ACTIVE device binding
    const existingActive = db.prepare(`
      SELECT * FROM device_bindings
      WHERE UPPER(student_register_no) = ? AND status = 'ACTIVE'
    `).get(canonicalRegNo) as any;

    if (existingActive) {
      // If same installation & same public key, return idempotently
      if (
        existingActive.device_installation_id === installationId &&
        existingActive.public_key.trim() === rawPubKey
      ) {
        const nowIso = new Date().toISOString();
        db.prepare(`UPDATE device_bindings SET last_seen_at = ? WHERE id = ?`).run(nowIso, existingActive.id);
        return {
          deviceBindingId: existingActive.id,
          studentRegisterNo: canonicalRegNo,
          status: 'ACTIVE',
          registeredAt: existingActive.registered_at,
          securityLevel: existingActive.key_security_level,
          message: 'Device is already registered and active for attendance.'
        };
      }

      // Otherwise reject! Even if it's the same installation with a rotated key (e.g. KeyPermanentlyInvalidatedException)
      // or a friend's phone, re-registration requires Admin revocation first.
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Rejected duplicate/proxy device registration for ${canonicalRegNo} from installation ${installationId}`,
        targetId: canonicalRegNo,
        previousValue: existingActive.id,
        newValue: installationId,
        ipAddress: input.ipAddress
      });

      throw {
        status: 403,
        errorCode: 'DEVICE_ALREADY_BOUND',
        message: 'Your account is already registered to another device. Please contact Admin to revoke the previous device before registering a new one.'
      };
    }

    // Check if this physical device installation or public key is already ACTIVE for a DIFFERENT student!
    const otherStudentBinding = db.prepare(`
      SELECT * FROM device_bindings
      WHERE status = 'ACTIVE'
        AND UPPER(student_register_no) != ?
        AND (device_installation_id = ? OR public_key = ?)
      LIMIT 1
    `).get(canonicalRegNo, installationId, rawPubKey) as any;

    if (otherStudentBinding) {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Anti-proxy block: Device ${installationId} (bound to ${otherStudentBinding.student_register_no}) attempted to register for ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        previousValue: otherStudentBinding.student_register_no,
        newValue: canonicalRegNo,
        ipAddress: input.ipAddress
      });

      throw {
        status: 403,
        errorCode: 'DEVICE_BOUND_TO_ANOTHER_STUDENT',
        message: 'This phone is already registered to another student account. One device cannot be used for multiple students.'
      };
    }

    // Check if there was a previous REVOKED binding to distinguish first registration vs re-registration
    const hadPreviousRevoked = db.prepare(`
      SELECT id FROM device_bindings
      WHERE UPPER(student_register_no) = ? AND status = 'REVOKED'
      LIMIT 1
    `).get(canonicalRegNo) as any;

    const bindingId = `dbind-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const keyAlgorithm = input.keyAlgorithm || 'EC';
    const keyCurve = input.keyCurve || 'secp256r1';
    const securityLevel = input.securityLevel || 'TEE';
    const deviceModel = input.deviceModel || input.deviceLabel || 'Android Device';
    const deviceManufacturer = input.deviceManufacturer || 'Android';
    const androidVersion = input.androidVersion || '14';
    const appVersion = input.appVersion || '2.0.0';

    db.prepare(`
      INSERT INTO device_bindings (
        id, student_register_no, device_installation_id, public_key,
        key_algorithm, key_curve, key_security_level,
        device_model, device_manufacturer, android_version, app_version,
        status, registered_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `).run(
      bindingId,
      canonicalRegNo,
      installationId,
      rawPubKey,
      keyAlgorithm,
      keyCurve,
      securityLevel,
      deviceModel,
      deviceManufacturer,
      androidVersion,
      appVersion,
      nowIso,
      nowIso
    );

    // Sync students.bound_device_id with the active cryptographic binding ID
    db.prepare(`UPDATE students SET bound_device_id = ? WHERE id = ?`).run(bindingId, student.id);

    const auditAction = hadPreviousRevoked ? 'DEVICE_RE_REGISTRATION' : 'DEVICE_REGISTERED';
    logAudit({
      userId: student.user_id,
      role: 'STUDENT',
      action: auditAction,
      description: `${auditAction} for student ${canonicalRegNo} (${deviceModel}, ${keyAlgorithm}/${keyCurve}, ${securityLevel})`,
      targetId: canonicalRegNo,
      previousValue: hadPreviousRevoked ? 'REVOKED' : 'NOT_REGISTERED',
      newValue: bindingId,
      ipAddress: input.ipAddress,
      deviceInfo: `${deviceManufacturer} ${deviceModel} (Android ${androidVersion})`
    });

    return {
      deviceBindingId: bindingId,
      studentRegisterNo: canonicalRegNo,
      studentName: student.name,
      status: 'ACTIVE',
      keyAlgorithm,
      keyCurve,
      securityLevel,
      deviceModel,
      appVersion,
      registeredAt: nowIso,
      lastSeenAt: nowIso,
      publicKeyFingerprint: getPublicKeyFingerprint(rawPubKey),
      message: 'Device registered successfully for attendance.'
    };
  }

  /**
   * Admin revokes a student's active device binding
   */
  static revokeDevice(
    studentRegisterNo: string,
    revokedBy: string = 'ADMIN001',
    reason: string = 'Admin revoked device binding',
    ipAddress?: string
  ) {
    const student = this.findStudent(studentRegisterNo);
    if (!student) {
      throw { status: 404, errorCode: 'STUDENT_NOT_FOUND', message: 'Student account not found.' };
    }

    const canonicalRegNo = student.student_id.toUpperCase();
    const nowIso = new Date().toISOString();

    const activeBindings = db.prepare(`
      SELECT * FROM device_bindings
      WHERE UPPER(student_register_no) = ? AND status = 'ACTIVE'
    `).all(canonicalRegNo) as any[];

    db.prepare(`
      UPDATE device_bindings
      SET status = 'REVOKED',
          revoked_at = ?,
          revoked_by = ?,
          revoke_reason = ?
      WHERE UPPER(student_register_no) = ? AND status = 'ACTIVE'
    `).run(nowIso, revokedBy, reason, canonicalRegNo);

    // Expire any issued challenges for this student
    db.prepare(`
      UPDATE attendance_challenges
      SET status = 'REJECTED'
      WHERE UPPER(student_register_no) = ? AND status = 'ISSUED'
    `).run(canonicalRegNo);

    // Clear bound_device_id on students table
    db.prepare(`UPDATE students SET bound_device_id = NULL WHERE id = ?`).run(student.id);

    const prevId = activeBindings[0]?.id || student.bound_device_id || 'NONE';

    logAudit({
      userId: revokedBy,
      role: 'ADMIN',
      action: 'DEVICE_REVOKED',
      description: `Revoked cryptographic device binding for ${canonicalRegNo}`,
      targetId: canonicalRegNo,
      previousValue: prevId,
      newValue: 'REVOKED',
      reason,
      ipAddress
    });

    return {
      studentRegisterNo: canonicalRegNo,
      studentName: student.name,
      status: 'REVOKED',
      revokedBindingId: prevId,
      revokedAt: nowIso,
      revokedBy,
      reason,
      message: `Device binding revoked for ${canonicalRegNo}. Student can now register a new device.`
    };
  }

  /**
   * Lists all students in the class along with their cryptographic device binding status & metadata
   */
  static listDeviceBindings(classId: string = 'class-ece-c') {
    const students = db.prepare(`
      SELECT
        s.id,
        s.student_id as registerNumber,
        s.roll_number as serialNumber,
        s.bound_device_id as boundDeviceId,
        u.name as studentName,
        u.is_active as isActive,
        c.name as className
      FROM students s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE s.class_id = ?
      ORDER BY s.roll_number ASC
    `).all(classId) as any[];

    const allBindings = db.prepare(`
      SELECT * FROM device_bindings
      ORDER BY registered_at DESC
    `).all() as any[];

    return students.map((stu) => {
      const regUpper = stu.registerNumber.toUpperCase();
      const studentBindings = allBindings.filter(
        (b) => (b.student_register_no || '').toUpperCase() === regUpper
      );
      const active = studentBindings.find((b) => b.status === 'ACTIVE');
      const latest = active || studentBindings[0] || null;

      return {
        studentId: stu.id,
        registerNumber: stu.registerNumber,
        serialNumber: stu.serialNumber,
        studentName: stu.studentName,
        className: stu.className || 'ECE-C',
        accountStatus: stu.isActive === 0 ? 'DISABLED' : 'ACTIVE',
        deviceStatus: active ? 'ACTIVE' : latest ? latest.status : 'NOT_REGISTERED',
        deviceBindingId: latest?.id || null,
        deviceInstallationId: latest?.device_installation_id || null,
        keyAlgorithm: latest?.key_algorithm || null,
        keyCurve: latest?.key_curve || null,
        keySecurityLevel: latest?.key_security_level || null,
        deviceModel: latest?.device_model || null,
        deviceManufacturer: latest?.device_manufacturer || null,
        androidVersion: latest?.android_version || null,
        appVersion: latest?.app_version || null,
        registeredAt: latest?.registered_at || null,
        lastSeenAt: latest?.last_seen_at || null,
        revokedAt: latest?.revoked_at || null,
        revokedBy: latest?.revoked_by || null,
        revokeReason: latest?.revoke_reason || null,
        publicKeyFingerprint: latest?.public_key ? getPublicKeyFingerprint(latest.public_key) : null
      };
    });
  }
}

export class ChallengeService {
  /**
   * Issues a short-lived (45s), single-use cryptographic attendance challenge
   * bound to studentRegisterNo, deviceBindingId, period, and session.
   */
  static createChallenge(input: CreateChallengeInput) {
    const student = DeviceBindingService.findStudent(input.studentRegisterNo);
    if (!student) {
      throw { status: 404, errorCode: 'STUDENT_NOT_FOUND', message: 'Student account not found.' };
    }
    if (student.is_active === 0) {
      throw { status: 403, errorCode: 'ACCOUNT_DISABLED', message: 'Student account is disabled.' };
    }

    const canonicalRegNo = student.student_id.toUpperCase();
    const bindingId = (input.deviceBindingId || '').trim();

    if (!bindingId) {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Challenge requested without deviceBindingId for ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'DEVICE_NOT_REGISTERED',
        message: 'This device is not registered for attendance. Please register your device first.'
      };
    }

    const binding = db.prepare(`
      SELECT * FROM device_bindings
      WHERE id = ? AND UPPER(student_register_no) = ?
    `).get(bindingId, canonicalRegNo) as any;

    if (!binding) {
      // Check if student has another active binding
      const otherActive = db.prepare(`
        SELECT id FROM device_bindings
        WHERE UPPER(student_register_no) = ? AND status = 'ACTIVE'
      `).get(canonicalRegNo) as any;

      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Challenge rejected for ${canonicalRegNo}: unrecognized deviceBindingId ${bindingId}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });

      if (otherActive) {
        throw {
          status: 403,
          errorCode: 'DEVICE_MISMATCH',
          message: 'Your account is bound to another registered device. Attendance cannot be marked from this phone.'
        };
      }

      throw {
        status: 403,
        errorCode: 'DEVICE_NOT_REGISTERED',
        message: 'This device is not registered for attendance. Please register your device first.'
      };
    }

    if (binding.status === 'REVOKED') {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Challenge rejected for ${canonicalRegNo}: deviceBindingId ${bindingId} is REVOKED`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'DEVICE_REVOKED',
        message: 'This device registration was revoked by an administrator. Please re-register your device.'
      };
    }

    if (binding.status !== 'ACTIVE') {
      throw {
        status: 403,
        errorCode: 'DEVICE_NOT_ACTIVE',
        message: 'Device binding is not active.'
      };
    }

    const period = Number(input.period);
    if (!period || period < 1 || period > 99) {
      throw { status: 400, errorCode: 'INVALID_PERIOD', message: 'Valid period number is required.' };
    }

    const sessionType = (input.session || 'FIRST').trim().toUpperCase();
    const challengeId = `chl-${crypto.randomUUID()}`;
    const nonce = crypto.randomBytes(16).toString('hex');
    const issuedAt = Date.now();
    const expiresAt = issuedAt + CHALLENGE_TTL_MS;

    db.prepare(`
      INSERT INTO attendance_challenges (
        challenge_id, nonce, student_register_no, device_binding_id,
        period, session_type, issued_at, expires_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED')
    `).run(
      challengeId,
      nonce,
      canonicalRegNo,
      bindingId,
      period,
      sessionType,
      issuedAt,
      expiresAt
    );

    db.prepare(`UPDATE device_bindings SET last_seen_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      bindingId
    );

    logAudit({
      userId: student.user_id,
      role: 'STUDENT',
      action: 'CHALLENGE_CREATED',
      description: `Issued single-use attendance challenge ${challengeId} for ${canonicalRegNo} (P${period}, ${sessionType})`,
      targetId: canonicalRegNo,
      newValue: challengeId,
      ipAddress: input.ipAddress
    });

    return {
      challengeId,
      nonce,
      studentRegisterNo: canonicalRegNo,
      deviceBindingId: bindingId,
      period,
      session: sessionType,
      issuedAt,
      expiresAt,
      timestamp: issuedAt
    };
  }

  /**
   * Verifies a challenge + signature for attendance submission.
   * Marks the challenge USED immediately upon valid signature to prevent replay attacks.
   */
  static verifyChallengeAndConsume(input: VerifyChallengeInput) {
    const student = DeviceBindingService.findStudent(input.studentRegisterNo);
    if (!student) {
      throw { status: 404, errorCode: 'STUDENT_NOT_FOUND', message: 'Student account not found.' };
    }

    const canonicalRegNo = student.student_id.toUpperCase();
    const challengeId = (input.challengeId || '').trim();
    const deviceBindingId = (input.deviceBindingId || '').trim();
    const signature = (input.signature || '').trim();
    const period = Number(input.period);
    const sessionType = (input.session || '').trim().toUpperCase();
    const timestamp = input.timestamp;

    if (!challengeId || !deviceBindingId || !signature || timestamp === undefined || timestamp === null) {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'ATTENDANCE_REJECTED',
        description: `Missing cryptographic challenge or signature for ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'CHALLENGE_SIGNATURE_REQUIRED',
        message: 'Cryptographic device challenge and hardware biometric signature are required to mark attendance.'
      };
    }

    // 1. Verify active device binding for this student
    const binding = db.prepare(`
      SELECT * FROM device_bindings
      WHERE id = ? AND UPPER(student_register_no) = ?
    `).get(deviceBindingId, canonicalRegNo) as any;

    if (!binding) {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Attendance rejected for ${canonicalRegNo}: deviceBindingId ${deviceBindingId} does not belong to student`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'DEVICE_MISMATCH',
        message: 'This device is not registered to your student account.'
      };
    }

    if (binding.status === 'REVOKED') {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'DEVICE_AUTH_FAILED',
        description: `Attendance rejected for ${canonicalRegNo}: deviceBindingId ${deviceBindingId} is REVOKED`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'DEVICE_REVOKED',
        message: 'Your device registration was revoked by an administrator. Please re-register your device.'
      };
    }

    if (binding.status !== 'ACTIVE') {
      throw {
        status: 403,
        errorCode: 'DEVICE_NOT_ACTIVE',
        message: 'Device binding is not active.'
      };
    }

    // 2. Lookup Challenge
    const challenge = db.prepare(`
      SELECT * FROM attendance_challenges
      WHERE challenge_id = ?
    `).get(challengeId) as any;

    if (!challenge) {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'ATTENDANCE_REJECTED',
        description: `Invalid challenge_id ${challengeId} submitted by ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'INVALID_CHALLENGE',
        message: 'Invalid or unknown attendance challenge.'
      };
    }

    // 3. Check replay (already USED)
    if (challenge.status === 'USED') {
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'CHALLENGE_REPLAY_BLOCKED',
        description: `Replay attack blocked: challenge ${challengeId} was already USED (${canonicalRegNo})`,
        targetId: canonicalRegNo,
        previousValue: 'USED',
        newValue: 'REJECTED',
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'CHALLENGE_ALREADY_USED',
        message: 'This attendance challenge has already been used (replay blocked).'
      };
    }

    // 4. Check expiry
    const nowMs = Date.now();
    const expiresAtMs = isNaN(Number(challenge.expires_at))
      ? new Date(challenge.expires_at).getTime()
      : Number(challenge.expires_at);
    if (challenge.status === 'EXPIRED' || nowMs > expiresAtMs) {
      db.prepare(`UPDATE attendance_challenges SET status = 'EXPIRED' WHERE challenge_id = ?`).run(challengeId);
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'CHALLENGE_EXPIRED',
        description: `Expired challenge ${challengeId} rejected for ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'CHALLENGE_EXPIRED',
        message: 'Attendance challenge expired. Please try verifying again.'
      };
    }

    // 5. Verify challenge parameters match student, deviceBindingId, period, session
    if (
      challenge.student_register_no.toUpperCase() !== canonicalRegNo ||
      challenge.device_binding_id !== deviceBindingId ||
      Number(challenge.period) !== period ||
      challenge.session_type.toUpperCase() !== sessionType
    ) {
      db.prepare(`UPDATE attendance_challenges SET status = 'REJECTED' WHERE challenge_id = ?`).run(challengeId);
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'SIGNATURE_FAILED',
        description: `Challenge parameter tampering detected on ${challengeId} for ${canonicalRegNo}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'SIGNATURE_INVALID',
        message: 'Challenge parameters do not match the signed attendance request.'
      };
    }

    // 6. Reconstruct canonical payload and verify signature with student's bound public key
    // Try both the exact input.studentRegisterNo and canonicalRegNo in case an alias was passed
    const candidatePayloads = [
      buildCanonicalAttendancePayload(challengeId, input.studentRegisterNo, deviceBindingId, period, sessionType, timestamp),
      buildCanonicalAttendancePayload(challengeId, canonicalRegNo, deviceBindingId, period, sessionType, timestamp)
    ];

    const isSigValid = candidatePayloads.some((payload) =>
      verifyCryptographicSignature(binding.public_key, payload, signature)
    );

    if (!isSigValid) {
      db.prepare(`UPDATE attendance_challenges SET status = 'REJECTED' WHERE challenge_id = ?`).run(challengeId);
      logAudit({
        userId: student.user_id,
        role: 'STUDENT',
        action: 'SIGNATURE_FAILED',
        description: `Cryptographic signature verification failed for ${canonicalRegNo} on challenge ${challengeId}`,
        targetId: canonicalRegNo,
        ipAddress: input.ipAddress
      });
      throw {
        status: 403,
        errorCode: 'SIGNATURE_INVALID',
        message: 'Cryptographic signature verification failed. Attendance can only be signed by your registered device key.'
      };
    }

    // 7. Mark challenge USED immediately (atomic single-use consumption)
    db.prepare(`
      UPDATE attendance_challenges
      SET status = 'USED', used_at = ?
      WHERE challenge_id = ?
    `).run(nowMs, challengeId);

    db.prepare(`
      UPDATE device_bindings
      SET last_seen_at = ?
      WHERE id = ?
    `).run(new Date().toISOString(), deviceBindingId);

    return {
      verified: true,
      challengeId,
      deviceBindingId,
      studentRegisterNo: canonicalRegNo,
      student
    };
  }
}
