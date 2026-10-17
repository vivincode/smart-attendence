import crypto from 'crypto';
import request from 'supertest';
import { app } from '../src/index';
import { db } from '../src/database/db';
import { runSeed } from '../src/database/seed';
import { buildCanonicalAttendancePayload } from '../src/services/crypto.service';

function generateTestEcKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1' // secp256r1
  });
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const publicKeyBase64 = Buffer.from(spkiDer).toString('base64');
  return { publicKey, privateKey, publicKeyBase64 };
}

function signCanonicalPayload(privateKey: crypto.KeyObject, canonicalPayload: string): string {
  const signer = crypto.createSign('SHA256');
  signer.update(canonicalPayload, 'utf8');
  signer.end();
  return signer.sign(privateKey).toString('base64');
}

describe('Anti-Proxy Attendance & Cryptographic Device Binding (10 Security Scenarios)', () => {
  let adminToken: string;
  let studentAToken: string;
  let studentBToken: string;
  let studentCToken: string;

  const studentAKey = generateTestEcKeyPair();
  const studentBKey = generateTestEcKeyPair();
  const studentANewKey = generateTestEcKeyPair();

  let studentADeviceBindingId: string;
  let studentBDeviceBindingId: string;

  beforeAll(async () => {
    runSeed();

    // Ensure Period 2 session is ACTIVE for testing
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ADMIN001', password: 'Demo@123' });
    adminToken = adminRes.body.token;

    await request(app)
      .post('/api/attendance/manual/activate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classId: 'class-ece-c',
        periodNumber: 2,
        durationMinutes: 15,
        sessionWindow: 'FIRST',
        reason: 'Cryptographic verification test window'
      });
  });

  describe('1. Legitimate Student Flow (EC P-256 Keystore Binding + Single-Use Challenge Signature)', () => {
    it('should login Student A (25EC050), report NOT_REGISTERED, register EC P-256 public key, sign challenge, and mark attendance', async () => {
      // Step 1: Login Student A with Register Number + Password
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          registerNumber: '25EC050',
          password: 'Demo@123',
          deviceInstallationId: 'ANDROID-INST-STUDENT-A'
        });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.user.deviceBindingStatus).toBe('NOT_REGISTERED');
      studentAToken = loginRes.body.token;

      // Step 2: Check /api/device/status
      const statusRes = await request(app)
        .get('/api/device/status?studentRegisterNo=25EC050&deviceInstallationId=ANDROID-INST-STUDENT-A')
        .set('Authorization', `Bearer ${studentAToken}`);

      expect(statusRes.status).toBe(200);
      expect(statusRes.body.status).toBe('NOT_REGISTERED');

      // Step 3: Register Student A's device public key
      const regRes = await request(app)
        .post('/api/device/register')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceInstallationId: 'ANDROID-INST-STUDENT-A',
          publicKey: studentAKey.publicKeyBase64,
          keyAlgorithm: 'SHA256withECDSA',
          deviceModel: 'Google Pixel 8',
          androidVersion: 'Android 14 (API 34)',
          appVersion: '2.0.0',
          keySecurityLevel: 'STRONGBOX'
        });

      expect(regRes.status).toBe(200);
      expect(regRes.body.success).toBe(true);
      expect(regRes.body.status).toBe('ACTIVE');
      expect(regRes.body.deviceBindingId).toMatch(/^dbind-/);
      studentADeviceBindingId = regRes.body.deviceBindingId;

      // Step 4: Request single-use attendance challenge
      const challengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'FIRST'
        });

      expect(challengeRes.status).toBe(200);
      expect(challengeRes.body.success).toBe(true);
      expect(challengeRes.body.challengeId).toMatch(/^chl-/);
      expect(challengeRes.body.nonce).toBeDefined();

      // Step 5: Sign canonical payload using Student A's private key
      const timestamp = new Date().toISOString();
      const canonicalPayload = buildCanonicalAttendancePayload({
        challengeId: challengeRes.body.challengeId,
        studentRegisterNo: '25EC050',
        deviceBindingId: studentADeviceBindingId,
        period: 2,
        session: 'FIRST',
        timestamp
      });
      const signature = signCanonicalPayload(studentAKey.privateKey, canonicalPayload);

      // Step 6: Verify cryptographic signature and mark attendance
      const verifyRes = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          challengeId: challengeRes.body.challengeId,
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'FIRST',
          timestamp,
          signature
        });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.success).toBe(true);
      expect(verifyRes.body.cryptographicVerification.verified).toBe(true);
      expect(verifyRes.body.cryptographicVerification.verificationMethod).toBe('CRYPTO_BIOMETRIC');
      expect(verifyRes.body.data.firstSession).toBe('VERIFIED');
    });
  });

  describe('2. Proxy Attendance Attempt (Account Sharing on Friend Phone)', () => {
    it('should block Student B from registering or marking attendance for Student A when logging into Student A account on Student B phone', async () => {
      // Student B logs in using Student A's shared credentials on Student B's phone
      const proxyLoginRes = await request(app)
        .post('/api/auth/login')
        .send({
          registerNumber: '25EC050',
          password: 'Demo@123',
          deviceInstallationId: 'ANDROID-INST-STUDENT-B'
        });

      expect(proxyLoginRes.status).toBe(200);
      expect(proxyLoginRes.body.user.deviceBindingStatus).toBe('ACTIVE');
      expect(proxyLoginRes.body.user.isCurrentDeviceBound).toBe(false);

      // Student B tries to register Student B's phone for Student A -> REJECTED
      const proxyRegRes = await request(app)
        .post('/api/device/register')
        .set('Authorization', `Bearer ${proxyLoginRes.body.token}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceInstallationId: 'ANDROID-INST-STUDENT-B',
          publicKey: studentBKey.publicKeyBase64,
          keyAlgorithm: 'SHA256withECDSA',
          deviceModel: 'Samsung Galaxy S23',
          androidVersion: 'Android 14',
          appVersion: '2.0.0',
          keySecurityLevel: 'TEE'
        });

      expect(proxyRegRes.status).toBe(403);
      expect(proxyRegRes.body.errorCode).toBe('DEVICE_ALREADY_BOUND');

      // Activate SECOND session window so session window is open for testing challenge rejection
      await request(app)
        .post('/api/attendance/manual/activate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          classId: 'class-ece-c',
          periodNumber: 2,
          durationMinutes: 15,
          sessionWindow: 'SECOND',
          reason: 'Second session test'
        });

      // Student B tries to request challenge with a fake/unregistered deviceBindingId -> REJECTED
      const fakeChallengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${proxyLoginRes.body.token}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: 'dbind-fake-student-b',
          period: 2,
          session: 'SECOND'
        });

      expect(fakeChallengeRes.status).toBe(403);
      expect(fakeChallengeRes.body.errorCode).toBe('DEVICE_MISMATCH');
    });
  });

  describe('3. Student B Signing With Student B Key for Student A & Cross-Student Physical Device Protection', () => {
    it('should reject Student B signing Student A challenge with Student B private key and block one physical device from binding two students', async () => {
      // Login Student B (25EC051) and register Student B's own phone
      const loginB = await request(app)
        .post('/api/auth/login')
        .send({
          registerNumber: '25EC051',
          password: 'Demo@123',
          deviceInstallationId: 'ANDROID-INST-STUDENT-B'
        });
      studentBToken = loginB.body.token;

      const regB = await request(app)
        .post('/api/device/register')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          studentRegisterNo: '25EC051',
          deviceInstallationId: 'ANDROID-INST-STUDENT-B',
          publicKey: studentBKey.publicKeyBase64,
          keyAlgorithm: 'SHA256withECDSA',
          deviceModel: 'Samsung Galaxy S23',
          androidVersion: 'Android 14',
          appVersion: '2.0.0',
          keySecurityLevel: 'TEE'
        });
      expect(regB.status).toBe(200);
      studentBDeviceBindingId = regB.body.deviceBindingId;

      // Student C (25EC052) tries to bind the SAME physical device (ANDROID-INST-STUDENT-B) -> REJECTED
      const loginC = await request(app)
        .post('/api/auth/login')
        .send({ registerNumber: '25EC052', password: 'Demo@123' });
      studentCToken = loginC.body.token;

      const crossBindRes = await request(app)
        .post('/api/device/register')
        .set('Authorization', `Bearer ${studentCToken}`)
        .send({
          studentRegisterNo: '25EC052',
          deviceInstallationId: 'ANDROID-INST-STUDENT-B',
          publicKey: generateTestEcKeyPair().publicKeyBase64,
          keyAlgorithm: 'SHA256withECDSA'
        });
      expect(crossBindRes.status).toBe(403);
      expect(crossBindRes.body.errorCode).toBe('DEVICE_BOUND_TO_ANOTHER_STUDENT');

      // Request challenge for Student A (even knowing Student A's deviceBindingId)
      const challengeA = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND'
        });
      expect(challengeA.status).toBe(200);

      // Student B signs canonical payload using Student B's private key instead of Student A's private key
      const timestamp = new Date().toISOString();
      const canonicalPayload = buildCanonicalAttendancePayload({
        challengeId: challengeA.body.challengeId,
        studentRegisterNo: '25EC050',
        deviceBindingId: studentADeviceBindingId,
        period: 2,
        session: 'SECOND',
        timestamp
      });
      const forgedSignature = signCanonicalPayload(studentBKey.privateKey, canonicalPayload);

      const verifyForged = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          challengeId: challengeA.body.challengeId,
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND',
          timestamp,
          signature: forgedSignature
        });

      expect(verifyForged.status).toBe(403);
      expect(verifyForged.body.errorCode).toBe('SIGNATURE_INVALID');
    });
  });

  describe('4. Replay Attack Prevention', () => {
    it('should reject re-submitting a previously used challenge and signature', async () => {
      // Student B requests a valid challenge for SECOND session
      const challengeB = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          studentRegisterNo: '25EC051',
          deviceBindingId: studentBDeviceBindingId,
          period: 2,
          session: 'SECOND'
        });
      expect(challengeB.status).toBe(200);

      const timestamp = new Date().toISOString();
      const canonicalPayload = buildCanonicalAttendancePayload({
        challengeId: challengeB.body.challengeId,
        studentRegisterNo: '25EC051',
        deviceBindingId: studentBDeviceBindingId,
        period: 2,
        session: 'SECOND',
        timestamp
      });
      const validSignature = signCanonicalPayload(studentBKey.privateKey, canonicalPayload);

      // First submission -> SUCCEEDS
      const firstSubmit = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          challengeId: challengeB.body.challengeId,
          studentRegisterNo: '25EC051',
          deviceBindingId: studentBDeviceBindingId,
          period: 2,
          session: 'SECOND',
          timestamp,
          signature: validSignature
        });
      expect(firstSubmit.status).toBe(200);

      // Replay exact same payload a second time -> REJECTED with CHALLENGE_ALREADY_USED
      const replaySubmit = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          challengeId: challengeB.body.challengeId,
          studentRegisterNo: '25EC051',
          deviceBindingId: studentBDeviceBindingId,
          period: 2,
          session: 'SECOND',
          timestamp,
          signature: validSignature
        });
      expect(replaySubmit.status).toBe(403);
      expect(replaySubmit.body.errorCode).toBe('CHALLENGE_ALREADY_USED');
    });
  });

  describe('5. Expired Challenge Rejection', () => {
    it('should reject a validly signed challenge after its 45-second TTL expires', async () => {
      const challengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND'
        });
      expect(challengeRes.status).toBe(200);

      // Simulate expiry in DB (backdate expires_at by 10 seconds)
      const pastIso = new Date(Date.now() - 10_000).toISOString();
      db.prepare(`UPDATE attendance_challenges SET expires_at = ? WHERE challenge_id = ?`).run(
        pastIso,
        challengeRes.body.challengeId
      );

      const timestamp = new Date().toISOString();
      const canonicalPayload = buildCanonicalAttendancePayload({
        challengeId: challengeRes.body.challengeId,
        studentRegisterNo: '25EC050',
        deviceBindingId: studentADeviceBindingId,
        period: 2,
        session: 'SECOND',
        timestamp
      });
      const signature = signCanonicalPayload(studentAKey.privateKey, canonicalPayload);

      const verifyRes = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          challengeId: challengeRes.body.challengeId,
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND',
          timestamp,
          signature
        });

      expect(verifyRes.status).toBe(403);
      expect(verifyRes.body.errorCode).toBe('CHALLENGE_EXPIRED');
    });
  });

  describe('6. Tampered Payload Detection', () => {
    it('should reject a signed request if period, session, studentRegisterNo, or timestamp is modified after signing', async () => {
      const challengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND'
        });
      expect(challengeRes.status).toBe(200);

      const timestamp = new Date().toISOString();
      const canonicalPayload = buildCanonicalAttendancePayload({
        challengeId: challengeRes.body.challengeId,
        studentRegisterNo: '25EC050',
        deviceBindingId: studentADeviceBindingId,
        period: 2,
        session: 'SECOND',
        timestamp
      });
      const signature = signCanonicalPayload(studentAKey.privateKey, canonicalPayload);

      // Tamper with timestamp in request body -> signature verification over reconstructed payload fails
      const tamperedTimestamp = new Date(Date.now() + 5000).toISOString();
      const tamperedRes = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          challengeId: challengeRes.body.challengeId,
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND',
          timestamp: tamperedTimestamp,
          signature
        });

      expect(tamperedRes.status).toBe(403);
      expect(tamperedRes.body.errorCode).toBe('SIGNATURE_INVALID');
    });
  });

  describe('7. Unregistered Device Rejection', () => {
    it('should reject challenge issuance for a student (25EC052) who has not registered a device', async () => {
      const challengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentCToken}`)
        .send({
          studentRegisterNo: '25EC052',
          deviceBindingId: 'dbind-unregistered',
          period: 2,
          session: 'SECOND'
        });

      expect(challengeRes.status).toBe(403);
      expect(challengeRes.body.errorCode).toBe('DEVICE_NOT_REGISTERED');
    });
  });

  describe('8. Revoked Device & Re-Registration After Admin Revocation', () => {
    it('should immediately block Student A old device after Admin revocation and allow Student A to register a new device key pair', async () => {
      // Admin revokes Student A's device via /api/device/revoke
      const revokeRes = await request(app)
        .post('/api/device/revoke')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          studentRegisterNo: '25EC050',
          reason: 'Student changed phone'
        });

      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.success).toBe(true);
      expect(revokeRes.body.status).toBe('REVOKED');

      // Old device tries to request a challenge -> REJECTED with DEVICE_REVOKED
      const oldChallengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND'
        });

      expect(oldChallengeRes.status).toBe(403);
      expect(oldChallengeRes.body.errorCode).toBe('DEVICE_REVOKED');

      // Student A registers replacement phone with a brand new EC P-256 key pair -> SUCCEEDS
      const newRegRes = await request(app)
        .post('/api/device/register')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceInstallationId: 'ANDROID-INST-STUDENT-A-NEW',
          publicKey: studentANewKey.publicKeyBase64,
          keyAlgorithm: 'SHA256withECDSA',
          deviceModel: 'Google Pixel 9',
          androidVersion: 'Android 15',
          appVersion: '2.0.0',
          keySecurityLevel: 'STRONGBOX'
        });

      expect(newRegRes.status).toBe(200);
      expect(newRegRes.body.status).toBe('ACTIVE');
      studentADeviceBindingId = newRegRes.body.deviceBindingId;

      // Student A can now request challenge & sign with new private key for SECOND session
      const newChallenge = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND'
        });
      expect(newChallenge.status).toBe(200);

      const timestamp = new Date().toISOString();
      const canonicalPayload = buildCanonicalAttendancePayload({
        challengeId: newChallenge.body.challengeId,
        studentRegisterNo: '25EC050',
        deviceBindingId: studentADeviceBindingId,
        period: 2,
        session: 'SECOND',
        timestamp
      });
      const signature = signCanonicalPayload(studentANewKey.privateKey, canonicalPayload);

      const verifyNew = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          challengeId: newChallenge.body.challengeId,
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND',
          timestamp,
          signature
        });

      expect(verifyNew.status).toBe(200);
      expect(verifyNew.body.data.finalStatus).toBe('PRESENT');
    });
  });

  describe('9. Biometric / Key Invalidated Re-Registration Blocked Until Admin Revocation', () => {
    it('should block overwriting an ACTIVE device public key if biometric enrollment changes until Admin revokes the binding', async () => {
      const rotatedKey = generateTestEcKeyPair();

      // Same physical device tries to overwrite its public key while status is still ACTIVE -> REJECTED
      const overwriteAttempt = await request(app)
        .post('/api/device/register')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceInstallationId: 'ANDROID-INST-STUDENT-A-NEW',
          publicKey: rotatedKey.publicKeyBase64,
          keyAlgorithm: 'SHA256withECDSA',
          deviceModel: 'Google Pixel 9',
          androidVersion: 'Android 15',
          appVersion: '2.0.0',
          keySecurityLevel: 'STRONGBOX'
        });

      expect(overwriteAttempt.status).toBe(403);
      expect(overwriteAttempt.body.errorCode).toBe('DEVICE_ALREADY_BOUND');
    });
  });

  describe('10. Session Closed & Boolean-Only Biometric Bypass Rejection', () => {
    it('should reject boolean biometricVerified=true without cryptographic signature and reject challenges when session is closed', async () => {
      // Attempt boolean bypass on POST /api/attendance
      const booleanBypassRes = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          period: 2,
          biometricVerified: true,
          authenticationMethod: 'BIOMETRIC'
        });

      expect(booleanBypassRes.status).toBe(403);
      expect(booleanBypassRes.body.errorCode).toBe('BOOLEAN_BIOMETRIC_REJECTED');

      // Attempt boolean bypass on POST /api/attendance/verify
      const verifyBypassRes = await request(app)
        .post('/api/attendance/verify')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({
          studentRegisterNo: '25EC051',
          period: 2,
          session: 'SECOND',
          biometricVerified: true
        });

      expect(verifyBypassRes.status).toBe(403);
      expect(verifyBypassRes.body.errorCode).toBe('BOOLEAN_BIOMETRIC_REJECTED');

      // Close Period 2 session
      const sessionRes = await request(app)
        .get('/api/attendance/session/current?classId=class-ece-c&period=2')
        .set('Authorization', `Bearer ${adminToken}`);
      const sessionId = sessionRes.body.data.session.id;

      await request(app)
        .post('/api/attendance/close')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ sessionId });

      // Requesting a challenge when session is CLOSED must fail
      const closedChallengeRes = await request(app)
        .post('/api/attendance/challenge')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({
          studentRegisterNo: '25EC050',
          deviceBindingId: studentADeviceBindingId,
          period: 2,
          session: 'SECOND'
        });

      expect(closedChallengeRes.status).toBe(400);
      expect(closedChallengeRes.body.errorCode).toBe('SESSION_CLOSED');
    });
  });
});
