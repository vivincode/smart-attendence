# Smart Attendance — Anti-Proxy & Cryptographic Device Binding Security Design

## 1. Proxy Attendance Problem Statement

In traditional mobile attendance systems, authentication relies solely on **knowledge factors** (`Register Number` + `Password`) combined with a client-side boolean flag (`biometricVerified = true`). This creates a critical **Proxy Attendance Vulnerability**:

1. **Account Sharing Attack**: Student A (who is absent from the classroom) shares their `Register Number` and `Password` with Student B (who is physically inside the classroom connected to the ESP32 Wi-Fi gateway).
2. **Local Biometric Spoofing**: Student B logs into Student A's account on Student B's phone. When the app triggers `BiometricPrompt`, Android verifies **the phone owner's** (Student B's) fingerprint. Because traditional implementations only check whether `BiometricPrompt.AuthenticationCallback.onAuthenticationSucceeded()` fired—or send a plaintext `biometricVerified = true` boolean to the server—Student B's fingerprint is mistakenly accepted as proof of Student A's presence.
3. **Multi-Account Cycling**: Student B logs out of Student B's account, logs into Student A's account on the same physical device, and marks attendance for multiple absent classmates in a single period.

### Security Objective
Guarantee that:
- **One Student Account $\leftrightarrow$ One Active Physical Device**
- **One Physical Device / Hardware Keystore Key $\leftrightarrow$ One Student Account**
- **Every Attendance Submission Requires a Hardware-Backed Cryptographic Signature** over a server-issued, short-lived, single-use challenge unlocked exclusively by the registered device's `BiometricPrompt.CryptoObject`.

---

## 2. Threat Model

| Threat / Attack Vector | Attacker Capability | Mitigation in Smart Attendance |
| :--- | :--- | :--- |
| **T1: Credential Sharing (Student A $\rightarrow$ Student B)** | Student B has Student A's valid `Register Number` and `Password` and is inside the classroom. | Student A's account is cryptographically bound to Student A's phone's `AndroidKeyStore` public key (`deviceBindingId`). Student B's phone lacks Student A's private key and is rejected (`DEVICE_MISMATCH` / `DEVICE_ALREADY_BOUND_TO_ANOTHER_STUDENT`). |
| **T2: Multi-Account Proxy on Single Phone** | Student B logs out of `25EC002` and logs into `25EC001` on Student B's phone to register or mark attendance. | `POST /api/device/register` enforces uniqueness on both `deviceInstallationId` and `publicKey`. A phone already bound to `25EC002` is blocked with `409 DEVICE_ALREADY_BOUND_TO_ANOTHER_STUDENT`. |
| **T3: Boolean Bypass (`biometricVerified = true`)** | Attacker intercepts or crafts an HTTP `POST /api/attendance/verify` request with `{"biometricVerified": true}` without a valid signature. | Backend and ESP32 **never trust boolean flags**. Any request missing `challengeId`, `deviceBindingId`, `signature`, or `timestamp` is rejected with `403 CRYPTO_SIGNATURE_REQUIRED`. |
| **T4: Replay Attack** | Attacker captures a valid signed attendance payload from Period 1 / Session 1 and replays it later. | Every challenge (`challengeId` + `nonce`) has a **45-second TTL** and is marked `USED` immediately upon verification. Replaying a used `challengeId` fails with `403 CHALLENGE_ALREADY_USED`. |
| **T5: Payload Tampering** | Attacker obtains a valid challenge for `FIRST` session or `25EC001` and modifies `period`, `session`, or `studentRegisterNo` in transit. | The ECDSA/RSA signature covers the canonical string `SMART_ATTENDANCE_V1|<challengeId>|<studentRegisterNo>|<deviceBindingId>|<period>|<session>|<timestamp>`. Modifying any parameter invalidates the signature (`403 CHALLENGE_PARAMETER_MISMATCH` / `INVALID_CRYPTOGRAPHIC_SIGNATURE`). |
| **T6: Biometric Enrollment Tampering** | Student A adds Student B's fingerprint to Student A's phone settings. | Keystore keys are generated with `.setInvalidatedByBiometricEnrollment(true)`. Adding a new fingerprint permanently invalidates the hardware key (`KeyPermanentlyInvalidatedException`), requiring Admin revocation and re-registration. |

---

## 3. Cryptographic Device Binding Architecture

```mermaid
sequenceDiagram
    autonumber
    participant Student as Student Android App
    participant Keystore as Android Hardware Keystore (TEE/StrongBox)
    participant Server as Backend / ESP32 Gateway
    participant Admin as Admin Dashboard

    Student->>Server: POST /api/auth/login (regNo + password)
    Server-->>Student: 200 OK (JWT + deviceBindingStatus: NOT_REGISTERED)
    Student->>Student: Prompt: "Register this device for attendance?"
    Student->>Keystore: generateKeyPair(EC P-256, alias="smart_attendance_key_<REG_NO>")
    Note over Keystore: setUserAuthenticationRequired(true)<br/>setInvalidatedByBiometricEnrollment(true)
    Keystore-->>Student: PublicKey (SPKI Base64) [Private Key never leaves hardware]
    Student->>Server: POST /api/device/register (regNo, deviceInstallationId, publicKey, metadata)
    Server->>Server: Verify 1-Student-1-Device & 1-Device-1-Student
    Server-->>Student: 200 OK (deviceBindingId, status: ACTIVE)
```

### Binding Invariants
1. **Strict Separation of Login vs. Attendance**:
   - **Login** uses `Register Number` + `Password` (`POST /api/auth/login`). Biometrics are **never** used for login.
   - **Device Binding** occurs after login via `GET /api/device/status` and `POST /api/device/register`.
2. **Key Alias Scoping**:
   - Each student key pair is stored in `AndroidKeyStore` under `smart_attendance_key_<STUDENT_REGISTER_NO>`.
3. **Database Schema (`device_bindings`)**:
   - Stores `id` (`deviceBindingId`), `student_register_no`, `device_installation_id`, `public_key` (X.509 SPKI Base64), `key_algorithm` (`SHA256withECDSA`), `key_security_level` (`STRONGBOX` / `TRUSTED_ENVIRONMENT` / `SOFTWARE_KEYSTORE`), `device_model`, `android_version`, `app_version`, `status` (`ACTIVE` | `REVOKED`), `registered_at`, `last_seen_at`, `revoked_at`, `revoked_by`, and `revoke_reason`.

---

## 4. Android Keystore & BiometricPrompt CryptoObject Flow

Implemented in [`KeystoreManager.kt`](file:///e:/ahack%20project/smart-attendance/android-app/app/src/main/java/com/smartattendance/app/security/KeystoreManager.kt) and [`BiometricPromptManager.kt`](file:///e:/ahack%20project/smart-attendance/android-app/app/src/main/java/com/smartattendance/app/biometric/BiometricPromptManager.kt):

1. **Key Generation (`KeyGenParameterSpec`)**:
   - Primary Algorithm: `KeyProperties.KEY_ALGORITHM_EC` (`secp256r1` / NIST P-256) with `KeyProperties.DIGEST_SHA256` (`SHA256withECDSA`).
   - Automatic Fallback: `KeyProperties.KEY_ALGORITHM_RSA` (2048-bit, `SHA256withRSA`) if EC is unavailable on legacy hardware.
   - Hardware Protection Flags:
     - `setUserAuthenticationRequired(true)`: The private key cannot sign any payload unless unlocked by a biometric authentication event.
     - `setInvalidatedByBiometricEnrollment(true)`: Enrolling a new fingerprint or removing lock screen security permanently invalidates the key.
     - `setIsStrongBoxBacked(true)` (attempted on API $\ge$ 28 with automatic fallback to TEE).
2. **CryptoObject Initialization**:
   - Before showing `BiometricPrompt`, `KeystoreManager.initSignature(studentRegisterNo)` initializes `Signature.getInstance("SHA256withECDSA")` with the Keystore `PrivateKey`.
   - If the key was invalidated by biometric enrollment changes, `KeyPermanentlyInvalidatedException` is caught immediately and surfaces:
     > `"Your biometric/device security configuration has changed. Please re-register this device."`
3. **Biometric Unlock & Signing**:
   - `BiometricPrompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(signature))` is invoked with `BIOMETRIC_STRONG`.
   - Only after the TEE/StrongBox verifies the user's biometric does Android unlock the `Signature` instance inside `onAuthenticationSucceeded(result)`.
   - The unlocked `result.cryptoObject.signature` signs the canonical challenge payload (`KeystoreManager.signCanonicalPayload(...)`).

---

## 5. Single-Use Challenge-Response Protocol

```mermaid
sequenceDiagram
    autonumber
    participant App as Student Android App
    participant Keystore as Android Keystore + BiometricPrompt
    participant Verifier as Backend / ESP32 Verifier

    App->>Verifier: POST /api/attendance/challenge<br/>{studentRegisterNo, deviceBindingId, period, session}
    Verifier->>Verifier: Verify Session ACTIVE + Device ACTIVE + No Duplicate
    Verifier-->>App: 200 OK {challengeId, nonce, issuedAt, expiresAt (45s TTL)}
    App->>Keystore: initSignature(privateKey) & BiometricPrompt.authenticate(CryptoObject)
    Keystore-->>App: Unlocked Signature instance
    App->>Keystore: Sign Canonical Payload:<br/>SMART_ATTENDANCE_V1|challengeId|regNo|deviceBindingId|period|session|timestamp
    Keystore-->>App: Base64 DER Signature
    App->>Verifier: POST /api/attendance/verify<br/>{studentRegisterNo, deviceBindingId, challengeId, period, session, timestamp, signature}
    Verifier->>Verifier: 1. Check Device ACTIVE & matches student<br/>2. Check Challenge unused & not expired<br/>3. Verify ECDSA/RSA signature with stored Public Key<br/>4. Mark Challenge USED & Record Attendance
    Verifier-->>App: 200 OK (status: PRESENT, method: BIOMETRIC_CRYPTO)
```

### Canonical Payload Specification
Both the Android signer and the Backend/ESP32 verifier construct the exact UTF-8 byte sequence:
```text
SMART_ATTENDANCE_V1|<challengeId>|<studentRegisterNo>|<deviceBindingId>|<period>|<session>|<timestamp>
```
Example:
```text
SMART_ATTENDANCE_V1|chl-9f81a2b4|25EC001|dev-25EC001-48291|2|FIRST|2026-09-30T09:02:11Z
```

---

## 6. Replay & Tampering Prevention

1. **Single-Use Nonce / Challenge ID**:
   - Stored in `attendance_challenges` (SQLite on Backend) and `ChallengeRecord[]` (RAM on ESP32).
   - Once a `challengeId` is verified, `used = 1` (`used_at = NOW()`) is committed atomically. Any subsequent submission with the same `challengeId` returns `403 CHALLENGE_ALREADY_USED`.
2. **Short Time-To-Live (45-Second Window)**:
   - Challenges expire 45 seconds after issuance (`expires_at`). Delayed submissions return `403 CHALLENGE_EXPIRED`.
3. **Strict Context Binding**:
   - The challenge record on the server stores `(student_register_no, device_binding_id, period, session)`.
   - During `/api/attendance/verify`, the server checks both that the request parameters match the stored challenge record AND that the cryptographic signature over the reconstructed canonical string is valid under the student's stored SPKI `public_key`.

---

## 7. Admin Device Revocation & Re-Registration Recovery Flow

Students legitimately change phones, factory-reset devices, or update their fingerprint enrollments. To prevent students from self-unbinding (which would re-open proxy abuse where Student A unbinds their phone before class, lets Student B bind for 5 minutes, and re-binds later):

1. **Students Cannot Self-Unbind**:
   - There is no student-facing endpoint to delete or replace an `ACTIVE` device binding.
2. **Admin-Controlled Revocation (`POST /api/device/revoke`)**:
   - Available in both the **Web Admin Dashboard** (`Students & Accounts` tab) and the **ESP32 Embedded Admin Portal** (`http://192.168.4.1/admin`).
   - Admin views the student's `Device Status`, `Registration Date`, `Last Seen`, `Device Model`, and `Key Security Level`, then clicks **Revoke Device** with an audit reason.
   - The binding status transitions from `ACTIVE` $\rightarrow$ `REVOKED`, `revoked_at` is recorded, all pending challenges for that student are invalidated, and an immutable `DEVICE_REVOKED` audit log entry is written.
3. **Clean Re-Registration**:
   - On the student's next login on their new (or re-enrolled) phone, `GET /api/device/status` returns `REVOKED` (or `NOT_REGISTERED`).
   - The app prompts `"Register this device for attendance?"`, generates a fresh hardware-backed key pair in `AndroidKeyStore`, and registers the new public key via `POST /api/device/register`.

---

## 8. ESP32 / Local Server Verification Flow

Both deployment modes enforce the exact same cryptographic protocol:

1. **Node.js / TypeScript Backend (`backend/src/services/crypto.service.ts`)**:
   - Uses Node's native `crypto.createPublicKey({ key: Buffer.from(publicKeySpkiB64, 'base64'), format: 'der', type: 'spki' })` and `crypto.verify('sha256', Buffer.from(canonicalPayload, 'utf8'), publicKey, Buffer.from(signatureB64, 'base64'))`.
2. **ESP32 Classroom Gateway Firmware (`esp32/smart_attendance_esp32/smart_attendance_esp32.ino`)**:
   - Uses hardware-accelerated **mbedTLS** (`mbedtls/pk.h`, `mbedtls/sha256.h`, `mbedtls/base64.h`) built into the ESP32 Arduino core:
     - Decodes the SPKI Base64 public key and DER Base64 signature using `mbedtls_base64_decode`.
     - Computes the SHA-256 digest of `SMART_ATTENDANCE_V1|...` using `mbedtls_sha256_*`.
     - Parses the public key via `mbedtls_pk_parse_public_key` and verifies the ECDSA/RSA signature via `mbedtls_pk_verify`.

---

## 9. Privacy Guarantees (Zero Biometric Data Storage or Transmission)

- **No Raw Biometrics Ever Leave the Sensor**: Fingerprint, face, or iris templates are processed strictly inside the Android device's isolated **Trusted Execution Environment (TEE)** or **StrongBox Secure Element**.
- **No Biometric Images or Templates on Server/ESP32**: Neither the Android app, the Node.js backend, nor the ESP32 gateway ever accesses, stores, or transmits biometric images, facial embeddings, or fingerprint templates.
- **Only Public Keys & Digital Signatures Transmitted**: The server and ESP32 store only standard X.509 SubjectPublicKeyInfo (SPKI) public keys and verify standard `SHA256withECDSA` / `SHA256withRSA` digital signatures.

---

## 10. Limitations & Future Improvements

1. **Hardware Key Attestation (Android Keystore Attestation Certificate Chain)**:
   - *Current*: `KeyInfo.securityLevel` (`STRONGBOX` / `TRUSTED_ENVIRONMENT`) is inspected on-device and reported during registration.
   - *Future Improvement*: Pass a server-generated attestation challenge to `KeyGenParameterSpec.Builder.setAttestationChallenge(...)` during `POST /api/device/register` and verify the X.509 certificate chain up to the Google Hardware Attestation Root CA on the backend to cryptographically block rooted/Frida-hooked emulators from registering software keys.
2. **Google Play Integrity API**:
   - For internet-connected deployments, combine device registration with a Play Integrity verdict (`MEETS_STRONG_INTEGRITY`).
3. **ESP32 NVS Public Key Persistence Across Power Cycles**:
   - In standalone ESP32 mode, student public keys can be persisted to an external SPIFFS/LittleFS partition so bindings survive ESP32 power cycles without requiring re-registration.
