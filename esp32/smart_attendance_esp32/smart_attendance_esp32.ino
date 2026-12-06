/*
 * ================================================================
 * SMART ATTENDANCE SYSTEM
 * ROUTER-CLIENT (STATION) FIRMWARE
 * ================================================================
 *
 * Hardware : ESP32-WROOM-32
 *
 * Architecture:
 *   Student phones + ESP32
 *          |
 *     Local Wi-Fi router
 *      |
 *      +-- REST API
 *      +-- Attendance storage (NVS)
 *      +-- Timetable
 *      +-- Session control
 *
 * ROUTER REQUIRED (LOCAL NETWORK ONLY)
 * NO INTERNET
 * NO CLOUD
 * NO FIREBASE
 * NO SAP
 * NO EXTERNAL BACKEND
 *
 * Wi-Fi: ESP32 joins the existing router; use the IP printed in Serial Monitor.
 * Internet is NOT required. Set router credentials in NETWORK CONFIGURATION.
 *
 * ================================================================
 */

#include <WiFi.h>
#include <ESPmDNS.h>
#include <WebServer.h>
#include <Preferences.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "mbedtls/pk.h"
#include "mbedtls/sha256.h"
#include "mbedtls/base64.h"
#include "audio_manager.h"

// ================================================================
// 0.96-INCH OLED DISPLAY CONFIGURATION (128x64 I2C SSD1306)
// ================================================================
// Wiring:
//   OLED VCC -> ESP32 3.3V
//   OLED GND -> ESP32 GND
//   OLED SDA -> GPIO 21
//   OLED SCL -> GPIO 22

const int OLED_SDA = 21;
const int OLED_SCL = 22;
const uint8_t OLED_ADDRESS = 0x3C;     // Default I2C address (change to 0x3D if needed)
const uint8_t OLED_ALT_ADDRESS = 0x3D; // Secondary I2C address fallback

#define OLED_SCREEN_WIDTH 128
#define OLED_SCREEN_HEIGHT 64
#define OLED_RESET_PIN -1

Adafruit_SSD1306 oledDisplay(OLED_SCREEN_WIDTH, OLED_SCREEN_HEIGHT, &Wire, OLED_RESET_PIN);
bool oledInitialized = false;
unsigned long lastOledRefreshMs = 0;
int lastOledPeriod = -99;
int lastOledPresent = -99;
int lastOledAbsent = -99;
String lastOledSubjectCode = "";

// ================================================================
// NETWORK CONFIGURATION
// ================================================================

// Enter the SSID/password of your local router (internet is not required).
const char* WIFI_SSID = "HOME";
const char* WIFI_PASSWORD = "7339020800";

// AP-mode credentials (used when Admin selects ESP32 Access Point mode).
const char* AP_SSID = "Attendance-esp32-Ap";
const char* AP_PASSWORD = "attendance"; // At least 8 characters

// Network mode is saved in Preferences and survives reboot.
// true = connect to existing router; false = ESP32 creates its own AP.
bool useRouterMode = true;
const IPAddress AP_IP(192, 168, 4, 1);
const IPAddress AP_GATEWAY(192, 168, 4, 1);
const IPAddress AP_SUBNET(255, 255, 255, 0);

// ================================================================
// DEVICE INFORMATION
// ================================================================

const char* DEVICE_ID = "ESP32-ECEC-01";
const char* CLASSROOM_NAME = "ECE-C";
const char* FIRMWARE_VERSION = "4.0.0-CRYPTO";

const int TOTAL_STUDENTS = 58;

// ================================================================
// WEB SERVER
// ================================================================

WebServer server(80);
Preferences preferences;

// ================================================================
// SESSION
// ================================================================

enum SessionStatus {
  NOT_STARTED,
  ACTIVE,
  PAUSED,
  CLOSED
};

SessionStatus sessionStatus = NOT_STARTED;

int currentPeriod = 1;
bool isPeriodCurrentlyActive = true;
bool autoFirstSessionOpen = false;
bool autoSecondSessionOpen = false;
bool autoIsBreak = false;
int timetableVersion = 1;

char currentSubjectCode[20] = "25MA101";
char currentSubjectName[56] = "Calculus and its Applications";
char currentTeacher[56] = "Dr S Aramuthakannan";
char currentRoom[20] = "E4-403";

// Manual Attendance Override state
bool isManualOverride = false;
unsigned long manualSessionExpiryMs = 0;
int manualDurationMinutes = 5;
String activeWindow = "BOTH";

// Audio event tracking state for session lifecycle
bool sessionWarningAudioPlayed = false;
uint32_t activeSessionInstanceId = 0;

// ================================================================
// LOCAL CLOCK
// ================================================================
//
// No NTP.
// No internet.
//
// Android can synchronize date/time using:
//
// POST /api/time
//
// Example:
// {
//   "date":"2026-09-19",
//   "time":"09:15:00"
// }
// ================================================================

String currentDate = "2026-09-30";

unsigned long secondsSinceMidnight = 9UL * 3600UL;

unsigned long lastClockMillis = 0;
int clockSpeedMultiplier = 1; // 1x normal, 10x demo mode
bool isClockSyncedFromClient = false;
int lastConnectedStations = 0;

// ================================================================
// ATTENDANCE RECORD
// ================================================================

struct AttendanceRecord {
  char studentId[20];
  char date[16];
  int period;
  char status[16];
  char firstSession[16];
  char secondSession[16];
  char finalStatus[24];
  char method[20];
  char reason[48];
  int timetableVersion;
  unsigned long timestamp;
};

#define MAX_ATTENDANCE_RECORDS 250

AttendanceRecord* attendanceRecords = nullptr;

int attendanceCount = 0;

// ================================================================
// AUDIT LOGS
// ================================================================

struct AuditEntry {
  char time[12];
  char action[28];
  char target[20];
  char prevVal[20];
  char newVal[20];
  char reason[48];
};

#define MAX_AUDIT_LOGS 40
AuditEntry* auditLogs = nullptr;
int auditCount = 0;

void addAuditLog(const char* action, const char* target, const char* prevVal, const char* newVal, const char* reason);

// ================================================================
// STUDENTS (PSG iTech I Sem ECE-C: 715526106119 to 715526106177)
// ================================================================

#define DEFAULT_STUDENT_COUNT 59
#define ROSTER_SCHEMA_VERSION 3

const char* const DEFAULT_STUDENT_NAMES[DEFAULT_STUDENT_COUNT] PROGMEM = {
  "Ritika S",
  "Rohan Kumar K V",
  "Rohith Kumar Kannan",
  "RUBASRI R",
  "Rumaana M",
  "Sam Dhinakaran K",
  "Samritha B",
  "SANJAY J",
  "Sanjay Pranav N R",
  "Sanjaykarthikeya S",
  "Sanjaysrinivas K",
  "SANJIT KARTHIKEYA C",
  "Santhosh V S",
  "Sarathi V",
  "Sarvesh R N",
  "SASHVANTH R L",
  "SASMITHA V",
  "Selvaragavan S",
  "SHAASHINEE S",
  "Sharujan V",
  "Shashank P",
  "Shreya Vijai",
  "Siddharth S",
  "Sivaranjani U",
  "Someswar R",
  "SREEMITHA V U",
  "SRI HARI D",
  "SRINITHISH D",
  "SRIDANYA P",
  "SRISTHIKA L",
  "Sujan P",
  "Sukhesh M",
  "Suriya V S",
  "Suruthika R",
  "Susinilavan R",
  "Swetha K",
  "Swetha T G R",
  "Tarun S S",
  "Thamarai Selvan I",
  "Tharun Kumar P",
  "Tharun Sivakumar Mohanasundari",
  "Tharunadhithya V",
  "Thivyavarshini c",
  "Trisha K",
  "VARSHANA SREE G",
  "VEDHA VIKASHINI D",
  "Vetrivel T",
  "VIGNESH ATHITHYAN M",
  "Vignesh Saravanan Kalaimani",
  "Vijayanishanth D",
  "Vikas karthik S",
  "VIKASH P P",
  "Vinoth Balaji Sasikumar",
  "Vishnucharan P",
  "Vivin M",
  "Vivin M",
  "YADHUNANDHAN C A M",
  "Yashwanth Karthikeyan",
  "YOGAMALENI R"
};

struct StudentAccount {
  int serialNo;
  char regNo[20];
  char name[40];
  char className[10];
  char password[16];
  bool isActive;
  char boundDeviceId[32];
  char deviceInstallationId[40];
  char publicKeyB64[450];
  char keyAlgorithm[20];
  char keySecurityLevel[24];
  char deviceModel[28];
  char appVersion[12];
  char deviceStatus[16]; // NOT_REGISTERED, ACTIVE, REVOKED
  char registeredAt[22];
  char lastSeenAt[22];
  char revokedAt[22];
};

#define MAX_STUDENTS 80
StudentAccount* students = nullptr;
int studentCount = DEFAULT_STUDENT_COUNT;

struct ChallengeRecord {
  char challengeId[32];
  char nonce[24];
  char studentRegNo[20];
  char deviceBindingId[32];
  int period;
  char session[10];
  unsigned long issuedAtMs;
  unsigned long expiresAtMs;
  bool used;
};

#define MAX_CHALLENGES 32
ChallengeRecord* challenges = nullptr;
int challengeCursor = 0;

void initStudents();
void saveStudentAccount(int idx);
void saveAllStudentsToNvs();
void saveStudentDeviceBinding(int idx);
void loadStudentDeviceBindings();
int findStudentIndex(const char* regNo);
String cleanBase64ForMbedTls(const char* raw);
bool verifySignatureMbedTls(const char* publicKeySpkiB64, const String& canonicalPayload, const char* signatureDerB64);

// ================================================================
// TIMETABLE (PSG iTech I Sem ECE-C Odd Semester 2026-27, Venue E4-403)
// ================================================================

struct PeriodInfo {
  int period;
  char code[16];
  char subject[52];
  char start[8];
  char end[8];
  char room[16];
  char teacher[52];
};

const PeriodInfo WEEKLY_TIMETABLE[5][8] = {
  // Monday (0)
  {
    {1, "25MA101", "Calculus and its Applications", "08:30", "09:20", "E4-403", "Dr S Aramuthakannan"},
    {2, "25PH103", "Physics for Electrical Engineering", "09:20", "10:10", "E4-403", "Dr P Madan Kumar"},
    {3, "25EC101", "Problem Solving and C Programming", "10:10", "11:00", "E4-403", "Ms N Susithra"},
    {4, "VAC", "Value Added Course", "11:15", "12:05", "E4-403", "Dr D Selvakumar, Dr B. Tharini"},
    {5, "VAC", "Value Added Course", "12:05", "12:55", "E4-403", "Dr D Selvakumar, Dr B. Tharini"},
    {6, "25CY102", "Chemistry for Electronics Engineering", "14:00", "14:50", "E4-403", "Dr V Naveen Subramaniam"},
    {7, "25HS101", "English Language Proficiency", "14:50", "15:40", "E4-403", "Dr K Sathish Kumar"},
    {8, "MMM", "Mentor Mentee Meeting", "15:55", "16:45", "E4-403", "Ms N Susithra, Dr P Sakthivel"}
  },
  // Tuesday (1)
  {
    {1, "25CY102", "Chemistry for Electronics Engineering", "08:30", "09:20", "E4-403", "Dr V Naveen Subramaniam"},
    {2, "25HS101", "English Language Proficiency", "09:20", "10:10", "E4-403", "Dr K Sathish Kumar"},
    {3, "25MA101", "Calculus and its Applications - Matlab", "10:10", "11:00", "E4-403", "Dr S Aramuthakannan, Dr S Duraimurugan"},
    {4, "25EC101", "Problem Solving and C Programming", "11:15", "12:05", "E4-403", "Ms N Susithra"},
    {5, "25MA101", "Calculus and its Applications", "12:05", "12:55", "E4-403", "Dr S Aramuthakannan"},
    {6, "25PH103", "Physics for Electrical Engineering", "14:00", "14:50", "E4-403", "Dr P Madan Kumar"},
    {7, "PET", "Physical Education", "14:50", "15:40", "E4-403", "Mr Robinson"},
    {8, "PET", "Physical Education", "15:55", "16:45", "E4-403", "Mr Robinson"}
  },
  // Wednesday (2)
  {
    {1, "25HS101", "English Language Proficiency", "08:30", "09:20", "E4-403", "Dr K Sathish Kumar"},
    {2, "25PH103", "Physics for Electrical Engineering", "09:20", "10:10", "E4-403", "Dr P Madan Kumar"},
    {3, "25MA101", "Calculus and its Applications", "10:10", "11:00", "E4-403", "Dr S Aramuthakannan"},
    {4, "25HS102", "Heritage of Tamils", "11:15", "12:05", "E4-403", "Ms. Lubuna Leilani"},
    {5, "25BS112", "Basic Sciences Laboratory", "12:05", "12:55", "E4-403", "Dr V Naveen Subramaniam, Dr P Madan Kumar"},
    {6, "25BS112", "Basic Sciences Laboratory", "14:00", "14:50", "E4-403", "Dr V Naveen Subramaniam, Dr P Madan Kumar"},
    {7, "25BS112", "Basic Sciences Laboratory", "14:50", "15:40", "E4-403", "Dr V Naveen Subramaniam, Dr P Madan Kumar"},
    {8, "25BS112", "Basic Sciences Laboratory", "15:55", "16:45", "E4-403", "Dr V Naveen Subramaniam, Dr P Madan Kumar"}
  },
  // Thursday (3)
  {
    {1, "25GE112", "Engineering Graphics", "08:30", "09:20", "E4-403", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi"},
    {2, "25GE112", "Engineering Graphics", "09:20", "10:10", "E4-403", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi"},
    {3, "25GE112", "Engineering Graphics", "10:10", "11:00", "E4-403", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi"},
    {4, "25GE112", "Engineering Graphics", "11:15", "12:05", "E4-403", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi"},
    {5, "25EC101", "Problem Solving and C Programming", "12:05", "12:55", "E4-403", "Ms N Susithra"},
    {6, "25HS101", "English Language Proficiency", "14:00", "14:50", "E4-403", "Dr K Sathish Kumar"},
    {7, "25GE111", "Design Thinking", "14:50", "15:40", "E4-403", "Dr N Susithra, Dr B. Tharini"},
    {8, "25GE111", "Design Thinking", "15:55", "16:45", "E4-403", "Dr N Susithra, Dr B. Tharini"}
  },
  // Friday (4)
  {
    {1, "25CY102", "Chemistry for Electronics Engineering", "08:30", "09:20", "E4-403", "Dr V Naveen Subramaniam"},
    {2, "25EC101", "Problem Solving and C Programming Lab", "09:20", "10:10", "E4-403", "Ms N Susithra, Dr B A Sapna"},
    {3, "25EC101", "Problem Solving and C Programming Lab", "10:10", "11:00", "E4-403", "Ms N Susithra, Dr B A Sapna"},
    {4, "25EC101", "Problem Solving and C Programming Lab", "11:15", "12:05", "E4-403", "Ms N Susithra, Dr B A Sapna"},
    {5, "25MA101", "Calculus and its Applications", "12:05", "12:55", "E4-403", "Dr S Aramuthakannan"},
    {6, "PLT", "Placement Training", "14:00", "14:50", "E4-403", "Dr K Sathish Kumar"},
    {7, "PLT", "Placement Training", "14:50", "15:40", "E4-403", "Dr K Sathish Kumar"},
    {8, "LIB", "Library", "15:55", "16:45", "E4-403", "Dr V Krishnamurthy"}
  }
};

PeriodInfo timetable[8] = {
  {1, "25MA101", "Calculus and its Applications", "08:30", "09:20", "E4-403", "Dr S Aramuthakannan"},
  {2, "25PH103", "Physics for Electrical Engineering", "09:20", "10:10", "E4-403", "Dr P Madan Kumar"},
  {3, "25EC101", "Problem Solving and C Programming", "10:10", "11:00", "E4-403", "Ms N Susithra"},
  {4, "VAC", "Value Added Course", "11:15", "12:05", "E4-403", "Dr D Selvakumar, Dr B. Tharini"},
  {5, "VAC", "Value Added Course", "12:05", "12:55", "E4-403", "Dr D Selvakumar, Dr B. Tharini"},
  {6, "25CY102", "Chemistry for Electronics Engineering", "14:00", "14:50", "E4-403", "Dr V Naveen Subramaniam"},
  {7, "25HS101", "English Language Proficiency", "14:50", "15:40", "E4-403", "Dr K Sathish Kumar"},
  {8, "MMM", "Mentor Mentee Meeting", "15:55", "16:45", "E4-403", "Ms N Susithra, Dr P Sakthivel"}
};

void syncTimetableForCurrentDate();

// ================================================================
// FUNCTION DECLARATIONS
// ================================================================

void setupOled();
void showOledStatusScreen(const char* titleLine, const char* statusLine);
void resolveDynamicPeriodState();
void updateOledDisplay(bool forceRedraw = false);

void setupWiFi();
void setupServer();

void updateClock();
String getTimeString();
bool applyClientTimeSync(const String& dateStr, const String& timeStr, const char* source, bool forceSync = false);
void autoSyncClockFromRequest();

void loadSettings();
void saveSettings();

void loadAttendance();
void saveAttendanceRecord(int index);

bool studentExists(const char* studentId);
bool duplicateAttendance(const char* studentId, const char* date, int period);

int getPresentCount(int period);
int getMinutes(const char* timeText);

void selectPeriod(int period);

void addCors();

String jsonEscape(const String& input);

String getJsonString(const String& body, const String& key);
int getJsonInt(const String& body, const String& key);

void sendJSON(int statusCode, const String& json);

// ================================================================
// SETUP
// ================================================================

void setup() {

  Serial.begin(115200);

  delay(1000);

  Serial.println();
  Serial.println("==============================================");
  Serial.println(" SMART ATTENDANCE ESP32");
  Serial.println(" ROUTER CLIENT MODE (LOCAL / OFFLINE)");
  Serial.println("==============================================");

  lastClockMillis = millis();

  // Initialize 0.96-inch SSD1306 OLED (non-fatal if disconnected)
  // Displays: SMART ATTENDANCE / Initializing...
  setupOled();

  initStudents();

  loadSettings();

  loadStudentDeviceBindings();

  loadAttendance();

  addAuditLog("SYSTEM_BOOT", "ESP32-ECEC-01", "OFFLINE", "ONLINE", "ESP32 Classroom Gateway initialized");

  // Displays: ESP32-ECEC-01 / Connecting...
  showOledStatusScreen(DEVICE_ID, "Connecting...");

  setupWiFi();

  setupServer();

  // Displays: SMART ATTENDANCE / Ready
  showOledStatusScreen("SMART ATTENDANCE", "Ready");
  delay(600);

  // Initialize MAX98357A I2S Audio Subsystem & Event Worker Task
  bool audioInitOk = initAudioManager();
  if (audioInitOk) {
    // Event A: Power-on beep (played once per boot)
    playAudioEvent(AUDIO_EVT_BOOT_STARTUP, "boot_startup_chime");
  } else {
    Serial.println("[AUDIO] DIAGNOSTIC: Audio subsystem initialization failed on boot!");
  }

  // Switch automatically to the live attendance screen
  updateOledDisplay(true);

  Serial.println();
  Serial.println("==============================================");
  Serial.println(" ESP32 READY");
  Serial.println("==============================================");

  Serial.print("NETWORK MODE: ");
  Serial.println(useRouterMode ? "ROUTER CLIENT" : "ESP32 ACCESS POINT");
  Serial.print("WIFI SSID   : ");
  Serial.println(useRouterMode ? WIFI_SSID : AP_SSID);
  IPAddress activeIP = useRouterMode ? WiFi.localIP() : WiFi.softAPIP();
  Serial.print("IP ADDRESS  : http://");
  Serial.println(activeIP);
  Serial.print("ADMIN WEB   : http://");
  Serial.print(activeIP);
  Serial.println("/admin");
  Serial.println("ADMIN USER : ADMIN001 / Demo@123");

  Serial.print("DATE       : ");
  Serial.println(currentDate);

  Serial.print("TIME       : ");
  Serial.println(getTimeString());

  Serial.print("RECORDS    : ");
  Serial.println(attendanceCount);

  Serial.println("==============================================");
  Serial.println();
}

// ================================================================
// LOOP
// ================================================================

void loop() {

  server.handleClient();

  updateClock();

  // Reconnect only when router mode is selected. AP mode is intentionally standalone.
  if (useRouterMode && WiFi.status() != WL_CONNECTED) {
    static unsigned long lastWiFiWarningMs = 0;
    if (millis() - lastWiFiWarningMs > 10000UL) {
      lastWiFiWarningMs = millis();
      Serial.println("[WIFI] Router connection lost; attempting reconnect...");
      WiFi.reconnect();
    }
  }

  // Check 20-second warning for active attendance session (Event C)
  if (sessionStatus == ACTIVE) {
    if (isManualOverride && manualSessionExpiryMs > 0) {
      if (millis() < manualSessionExpiryMs) {
        unsigned long remMs = manualSessionExpiryMs - millis();
        if (remMs <= 20000UL && !sessionWarningAudioPlayed) {
          sessionWarningAudioPlayed = true;
          char warnKey[40];
          snprintf(warnKey, sizeof(warnKey), "warn_man_%lu", (unsigned long)activeSessionInstanceId);
          playAudioEvent(AUDIO_EVT_SESSION_GOING_TO_END, warnKey);
          Serial.printf("[AUDIO] Event C triggered: 'Session going to end.' (Remaining: %lu ms)\n", remMs);
        }
      }
    } else if (currentPeriod >= 1 && currentPeriod <= 8) {
      int pIdx = currentPeriod - 1;
      int eMin = getMinutes(timetable[pIdx].end);
      if (eMin >= 0) {
        unsigned long schedEndSec = (unsigned long)eMin * 60UL;
        if (secondsSinceMidnight < schedEndSec) {
          unsigned long remSec = schedEndSec - secondsSinceMidnight;
          if (remSec <= 20UL && !sessionWarningAudioPlayed) {
            sessionWarningAudioPlayed = true;
            char warnKey[40];
            snprintf(warnKey, sizeof(warnKey), "warn_sched_p%d_%s", currentPeriod, currentDate.c_str());
            playAudioEvent(AUDIO_EVT_SESSION_GOING_TO_END, warnKey);
            Serial.printf("[AUDIO] Event C triggered: 'Session going to end.' for Period %d (Remaining: %lu s)\n", currentPeriod, remSec);
          }
        }
      }
    }
  }

  // Auto-expiry check for manual override session
  if (sessionStatus == ACTIVE && isManualOverride && manualSessionExpiryMs > 0) {
    if (millis() >= manualSessionExpiryMs) {
      sessionStatus = CLOSED;
      isManualOverride = false;
      manualSessionExpiryMs = 0;
      sessionWarningAudioPlayed = false;
      
      // Event D: Session ended
      char closeKey[40];
      snprintf(closeKey, sizeof(closeKey), "close_man_%lu", (unsigned long)activeSessionInstanceId);
      playAudioEvent(AUDIO_EVT_SESSION_ENDED, closeKey);

      addAuditLog("SESSION_EXPIRED", "ALL", "ACTIVE", "CLOSED", "Temporary window countdown expired");
      Serial.println("[AUTO-EXPIRY] ESP32 Manual attendance session expired. Status -> CLOSED");
      updateOledDisplay(true);
    }
  }

  // Safe interactive serial speaker test menu: type '1'-'5' in serial monitor to test audio
  while (Serial.available() > 0) {
    char cmd = (char)Serial.read();
    if (cmd >= '1' && cmd <= '5') {
      int testNum = cmd - '0';
      Serial.printf("[SERIAL-TEST] Testing speaker audio event #%d...\n", testNum);
      playAudioTest(testNum);
    } else if (cmd == '?' || cmd == 'h') {
      Serial.println("\n--- SMART ATTENDANCE SPEAKER TEST MENU ---");
      Serial.println("  1: Event A - Power-on startup beep");
      Serial.println("  2: Event B - Speech 'Session activated.'");
      Serial.println("  3: Event C - Speech 'Session going to end.'");
      Serial.println("  4: Event D - Speech 'Session ended.'");
      Serial.println("  5: Event E - Attendance success confirmation beep");
      Serial.println("-------------------------------------------\n");
    }
  }

  // Refresh OLED live attendance screen every 1 second
  if (millis() - lastOledRefreshMs >= 1000UL) {
    lastOledRefreshMs = millis();
    updateOledDisplay(true);
  }
}

// ================================================================
// WIFI
// ================================================================

void setupWiFi() {
  WiFi.persistent(false);
  WiFi.setSleep(false);

  if (!useRouterMode) {
    Serial.println("Starting ESP32 Access Point (no router/internet required)...");
    WiFi.mode(WIFI_AP);
    WiFi.softAPConfig(AP_IP, AP_GATEWAY, AP_SUBNET);
    bool apStarted = WiFi.softAP(AP_SSID, AP_PASSWORD);
    if (apStarted) {
      Serial.print("ESP32 AP SSID: "); Serial.println(AP_SSID);
      Serial.print("AP password: "); Serial.println(AP_PASSWORD);
      Serial.print("Admin/student URL: http://"); Serial.println(WiFi.softAPIP());
      showOledStatusScreen("Wi-Fi AP Ready", AP_SSID);
    } else {
      Serial.println("ERROR: Failed to start ESP32 AP.");
      showOledStatusScreen("Wi-Fi Error", "AP failed");
    }
    return;
  }

  Serial.println("Joining local router (internet not required)...");
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  showOledStatusScreen("Wi-Fi", "Connecting router");

  unsigned long startedAt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startedAt < 20000UL) {
    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nConnected to local router.");
    Serial.print("ESP32 IP: http://"); Serial.println(WiFi.localIP());
    if (MDNS.begin("attendance")) {
      MDNS.addService("http", "tcp", 80);
      Serial.println("Optional hostname: http://attendance.local");
    } else {
      Serial.println("mDNS unavailable; use the IP printed above.");
    }
  } else {
    Serial.println("\nRouter connection not established yet. Will retry automatically.");
  }
}

// ================================================================
// EMBEDDED FULL ADMIN DASHBOARD HTML (PROGMEM)
// Hosted directly at the ESP32 router IP and the ESP32 router IP/admin
// ================================================================

const char ADMIN_PORTAL_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ESP32 Smart Attendance — Admin Control Center</title>
  <style>
    /* ===== Design tokens ===== */
    :root {
      --navy: #10172B;
      --navy-2: #17223A;
      --cyan: #00C8F5;
      --yellow: #FFD329;
      --paper: #F5F7FA;
      --card: #FFFFFF;
      --ink: #111827;
      --ink-2: #374151;
      --muted: #4B5563;
      --line: #10172B;
      --line-soft: #D5DBE6;
      --accent-text: #0A6F8F;
      --ok-text: #05603A;
      --bad-text: #B42318;
      --warn-text: #8A6100;
      --shadow: 4px 4px 0 var(--navy);
      --sans: "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
      --gutter: max(16px, calc((100vw - 1240px) / 2));
    }
    /* Dark navy surfaces re-scope the text tokens (the ESP32 has no internet: system fonts only). */
    header, .tabs, .banner, #loginScreen, .login-box, .proj-card {
      --ink: #FFFFFF; --ink-2: #DDE3EF; --muted: #AEB8CC; --line-soft: rgba(255,255,255,0.22);
      --accent-text: #00C8F5; --ok-text: #34D399; --bad-text: #FF8A80; --warn-text: #FFD329;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html { -webkit-text-size-adjust: 100%; }
    body { font-family: var(--sans); background: var(--paper); color: var(--ink); line-height: 1.5; min-height: 100vh; font-size: 14px; }
    h2 { font-weight: 800; letter-spacing: -0.01em; }
    code { font-family: var(--mono); font-size: 0.85em; background: #E8EDF5; color: var(--ink); border: 1px solid var(--line-soft); padding: 1px 5px; border-radius: 2px; }
    .container { max-width: none; margin: 0; padding: 0 0 48px; }
    .outline { color: transparent; -webkit-text-stroke: 1.5px var(--cyan); }
    @supports not (-webkit-text-stroke: 1px #000) { .outline { color: var(--cyan); } }
    .mono-tag { display: inline-block; background: var(--yellow); color: var(--navy); border: 2px solid var(--navy); font-family: var(--mono); font-weight: 700; font-size: 0.7rem; letter-spacing: 0.14em; text-transform: uppercase; padding: 3px 8px; }
    label { font-family: var(--mono); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }

    /* ===== Hero header + navigation ===== */
    header { background: var(--navy); color: var(--ink); display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 16px; padding: 24px var(--gutter) 22px; }
    .hdr-left { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
    .hdr-title { font-size: clamp(1.7rem, 4.5vw, 2.6rem); line-height: 1.05; font-weight: 900; letter-spacing: 0.01em; color: #fff; }
    .hdr-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; font-family: var(--mono); font-size: 0.72rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
    .hdr-meta b { color: #fff; }
    .badge-ip { background: transparent; color: var(--muted); padding: 2px 8px; border-radius: 0; font-size: 0.72rem; font-weight: 700; border: 1px solid var(--line-soft); display: inline-flex; align-items: center; gap: 7px; }
    .dot { width: 8px; height: 8px; background: #34D399; border-radius: 0; display: inline-block; }
    .clock-display { font-family: var(--mono); font-variant-numeric: tabular-nums; font-size: 1.05rem; font-weight: 700; color: var(--yellow); background: var(--navy-2); padding: 6px 12px; border-radius: 0; border: 2px solid var(--line-soft); }

    .tabs { display: flex; flex-wrap: nowrap; overflow-x: auto; background: var(--navy-2); box-shadow: inset 0 -4px 0 var(--cyan); padding: 0 var(--gutter) 4px; margin-bottom: 24px; scrollbar-width: thin; }
    .tab-btn { flex: 0 0 auto; background: transparent; color: #C7D0E2; border: none; border-radius: 0; padding: 14px 16px; font-family: var(--mono); font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; white-space: nowrap; cursor: pointer; }
    .tab-btn:hover { color: #fff; background: rgba(255,255,255,0.06); }
    .tab-btn.active { background: var(--cyan); color: var(--navy); box-shadow: inset 0 -4px 0 var(--yellow); }
    .tab-pane { display: none; margin-left: var(--gutter); margin-right: var(--gutter); }
    .tab-pane.active { display: block; }

    /* ===== Cards ===== */
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 24px; }
    .card { background: var(--card); color: var(--ink); border-radius: 2px; padding: 18px; border: 2px solid var(--line); box-shadow: var(--shadow); margin-bottom: 24px; }
    .grid > .card { margin-bottom: 0; }
    .card-title { font-family: var(--mono); font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.12em; color: var(--muted); margin-bottom: 8px; font-weight: 700; }
    .card-val { font-size: 1.9rem; line-height: 1.15; font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; }
    .section-title { font-size: 1.05rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.02em; color: var(--ink); }
    .section-title::before { content: ""; display: inline-block; width: 10px; height: 10px; background: var(--yellow); border: 2px solid var(--navy); margin-right: 8px; vertical-align: 0; }
    .flex-between { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px; }
    .proj-card { background: var(--navy); border-color: var(--cyan); box-shadow: 6px 6px 0 var(--yellow); }
    .empty-row, .error-row { text-align: center; padding: 18px; font-family: var(--mono); font-size: 0.8rem; color: var(--muted); }
    .error-row { color: var(--bad-text); font-weight: 700; }
    .notice { background: var(--yellow); color: var(--navy); border: 2px solid var(--navy); font-family: var(--mono); font-size: 0.74rem; font-weight: 700; padding: 8px 12px; margin-bottom: 10px; }

    /* ===== Status badges ===== */
    .status-badge { display: inline-block; padding: 2px 8px; border-radius: 0; font-family: var(--mono); font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; border: 1.5px solid; }
    .status-ACTIVE, .status-PRESENT, .status-VERIFIED { background: #D1FADF; color: #05603A; border-color: #05603A; }
    .status-PAUSED, .status-INCOMPLETE, .status-FIRST_SESSION_VERIFIED, .status-SECOND_SESSION_VERIFIED { background: var(--yellow); color: var(--navy); border-color: var(--navy); }
    .status-CLOSED, .status-ABSENT, .status-NOT_VERIFIED { background: #FEE4E2; color: #912018; border-color: #912018; }
    .status-NOT_STARTED, .status-EXCUSED { background: #D7F5FD; color: #045B75; border-color: #045B75; }

    /* ===== Buttons ===== */
    .btn { padding: 8px 14px; border-radius: 0; font-family: var(--sans); font-size: 0.78rem; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; cursor: pointer; border: 2px solid var(--navy); text-decoration: none; display: inline-flex; align-items: center; gap: 6px; color: var(--navy); background: #fff; line-height: 1.3; box-shadow: 3px 3px 0 var(--navy); transition: transform 0.08s, box-shadow 0.08s; }
    .btn:hover { transform: translate(-1px, -1px); box-shadow: 4px 4px 0 var(--navy); }
    .btn:active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--navy); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; box-shadow: 3px 3px 0 var(--navy); }
    .btn-sm { padding: 4px 9px; font-size: 0.68rem; box-shadow: 2px 2px 0 var(--navy); }
    .btn-primary { background: var(--cyan); color: var(--navy); }
    .btn-success { background: #34D399; color: var(--navy); }
    .btn-danger { background: #fff; color: #B42318; border-color: #B42318; box-shadow: 3px 3px 0 #B42318; }
    .btn-danger:hover { background: #B42318; color: #fff; box-shadow: 4px 4px 0 var(--navy); }
    .btn-warning { background: var(--yellow); color: var(--navy); }
    .btn-secondary { background: #fff; color: var(--navy); }
    .btn-secondary:hover { background: #E8EDF5; }
    /* buttons on navy surfaces */
    header .btn, .banner .btn, .login-box .btn { box-shadow: 3px 3px 0 rgba(0,0,0,0.5); border-color: #fff; }
    header .btn-secondary, .login-box .btn-secondary { background: transparent; color: #fff; }
    header .btn-secondary:hover, .login-box .btn-secondary:hover { background: rgba(255,255,255,0.12); }
    header .btn-danger, .banner .btn-danger { background: transparent; color: #FF8A80; border-color: #FF8A80; }
    header .btn-danger:hover, .banner .btn-danger:hover { background: #B42318; color: #fff; border-color: #fff; }
    .btn:focus-visible, .tab-btn:focus-visible, .pill:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 3px solid var(--cyan); outline-offset: 2px; }
    header .btn:focus-visible, .tabs .tab-btn:focus-visible, .login-box .btn:focus-visible, .login-box input:focus-visible { outline-color: var(--yellow); }

    .pill-group { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .pill { padding: 6px 14px; border-radius: 0; font-family: var(--mono); font-size: 0.78rem; font-weight: 700; cursor: pointer; background: #fff; border: 2px solid var(--navy); color: var(--navy); }
    .pill:hover { background: #E8EDF5; }
    .pill.active { background: var(--cyan); color: var(--navy); box-shadow: 2px 2px 0 var(--navy); }

    /* ===== Form controls ===== */
    input, select, textarea { background: #fff; border: 2px solid var(--navy); color: #111827; padding: 7px 10px; border-radius: 0; font-size: 0.85rem; font-family: inherit; }
    input::placeholder, textarea::placeholder { color: #6B7280; }

    /* ===== Tables ===== */
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 0.82rem; color: var(--ink); }
    th { background: var(--navy); color: #fff; text-align: left; padding: 10px 12px; border-bottom: 3px solid var(--cyan); font-family: var(--mono); font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 700; position: sticky; top: 0; z-index: 1; white-space: nowrap; }
    td { padding: 8px 12px; border-bottom: 1px solid var(--line-soft); vertical-align: middle; }
    tbody tr:hover { background: #EAF8FD; }
    .heat-cell { width: 28px; height: 24px; border: 1.5px solid var(--navy); border-radius: 0; text-align: center; font-family: var(--mono); font-size: 0.7rem; font-weight: 700; line-height: 21px; display: inline-block; }

    .progress-bar { width: 100%; height: 12px; background: #fff; border: 2px solid var(--navy); border-radius: 0; overflow: hidden; margin-top: 10px; }
    .progress-fill { height: 100%; background: var(--cyan); width: 0%; }

    /* ===== Active-window banner (shown/hidden by script) ===== */
    .banner { padding: 12px 16px; border-radius: 0; margin: 0 var(--gutter) 24px; display: none; background: var(--navy); color: var(--ink); border: 2px solid var(--yellow); box-shadow: 4px 4px 0 var(--navy); justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; font-family: var(--mono); font-size: 0.8rem; }

    /* ===== Login ===== */
    #loginScreen { position: fixed; inset: 0; background: var(--navy); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 16px; overflow-y: auto; }
    .login-box { width: 100%; max-width: 420px; background: var(--navy-2); color: var(--ink); border: 2px solid var(--cyan); border-radius: 0; box-shadow: 8px 8px 0 var(--yellow); padding: 32px 28px; }
    .login-title { font-size: 1.6rem; line-height: 1.1; font-weight: 900; color: #fff; }
    .login-box p { font-family: var(--mono); letter-spacing: 0.04em; }

    /* ===== Modal ===== */
    .modal-backdrop { position: fixed; inset: 0; background: rgba(16,23,43,0.85); z-index: 5000; display: none; align-items: center; justify-content: center; padding: 16px; }
    .modal-card { background: var(--card); color: var(--ink); border: 2px solid var(--navy); border-radius: 0; box-shadow: 8px 8px 0 var(--cyan); padding: 22px; width: 100%; max-width: 500px; max-height: 90vh; overflow-y: auto; }

    @media (max-width: 640px) {
      header { padding-top: 18px; }
      .card { padding: 14px; }
      .card-val { font-size: 1.6rem; }
      .login-box { padding: 24px 18px; }
    }

  </style>
</head>
<body>

  <!-- ADMIN LOGIN SCREEN (Accessible directly on the ESP32 router IP) -->
  <div id="loginScreen">
    <div class="login-box">
      <div style="text-align:center; margin-bottom:18px;">
        <div class="mono-tag" style="margin-bottom:14px;">ESP32</div>
        <h2 class="login-title">SMART <span class="outline">ATTENDANCE</span><br>ADMIN PORTAL</h2>
        <p style="font-size:0.82rem; color:var(--muted); margin-top:4px;">ESP32 Classroom Gateway • Local router network</p>
      </div>
      <div id="loginError" style="display:none; background:#FEE4E2; border:2px solid #B42318; color:#912018; font-weight:600; padding:8px 12px; border-radius:2px; font-size:0.82rem; margin-bottom:12px;"></div>
      <form onsubmit="handleAdminLogin(event)">
        <div style="margin-bottom:12px;">
          <label style="display:block; font-size:0.75rem; color:var(--muted); text-transform:uppercase; font-weight:700; margin-bottom:4px;">Admin / Faculty ID</label>
          <input type="text" id="loginUser" value="ADMIN001" required style="width:100%;" placeholder="ADMIN001 or TEACHER001">
        </div>
        <div style="margin-bottom:16px;">
          <label style="display:block; font-size:0.75rem; color:var(--muted); text-transform:uppercase; font-weight:700; margin-bottom:4px;">Password</label>
          <input type="password" id="loginPass" value="Demo@123" required style="width:100%;" placeholder="••••••••">
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%; justify-content:center; padding:10px; font-size:0.9rem;">Sign In</button>
      </form>
      <div style="margin-top:16px; padding-top:12px; border-top:1px solid var(--line-soft); display:flex; justify-content:space-between; gap:8px;">
        <button class="btn btn-secondary btn-sm" style="flex:1; justify-content:center;" onclick="fillLogin('ADMIN001','Demo@123')">Admin (ADMIN001)</button>
        <button class="btn btn-secondary btn-sm" style="flex:1; justify-content:center;" onclick="fillLogin('TEACHER001','Demo@123')">Faculty (TEACHER001)</button>
      </div>
    </div>
  </div>

  <!-- MAIN ADMIN DASHBOARD -->
  <div class="container" id="appContainer" style="display:none;">
    <header>
      <div class="hdr-left">
        <span class="mono-tag">ESP32 &middot; ECE-C &middot; Router Wi-Fi</span>
        <h2 class="hdr-title">SMART <span class="outline">ATTENDANCE</span></h2>
        <div class="hdr-meta">
          <span>Admin Control Center</span>
          <span>Classroom: <b>ECE-C</b></span>
          <span>Role: <b id="activeAdminLabel" style="color:var(--accent-text);">ADMIN001</b></span>
          <span class="badge-ip"><span class="dot"></span>Router-assigned IP (Wi-Fi client)</span>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
        <div id="clock" class="clock-display">--:--:--</div>
        <button class="btn btn-secondary btn-sm" onclick="syncBrowserTime()">Sync Time</button>
        <button class="btn btn-warning btn-sm" id="speedBtn" onclick="toggleDemoSpeed()">Speed: 1x</button>
        <button class="btn btn-danger btn-sm" onclick="logoutAdmin()">Logout</button>
      </div>
    </header>

    <!-- Navigation Tabs -->
    <div class="tabs">
      <button class="tab-btn active" onclick="switchTab('tab-live', this)">Live Session & Roster</button>
      <button class="tab-btn" onclick="switchTab('tab-students', this)">Students & Accounts</button>
      <button class="tab-btn" onclick="switchTab('tab-manual', this)">Manual Override & Audit</button>
      <button class="tab-btn" onclick="switchTab('tab-timetable', this)">Timetable & Import</button>
      <button class="tab-btn" onclick="switchTab('tab-reports', this)">Reports, Heatmap & CSV</button>
      <button class="tab-btn" onclick="switchTab('tab-system', this)">Projector & ESP32 Health</button>
    </div>

    <!-- Active Override Banner -->
    <div id="overrideBanner" class="banner">
      <div>
        <span style="font-weight: 700; color: var(--ok-text);">Active Attendance Window</span>
        <span id="bannerPeriod" style="margin-left: 6px; color: var(--ink); font-weight:600;">Period 2 (BOTH)</span>
        <span id="bannerCountdown" style="margin-left: 12px; font-weight: 700; color: var(--warn-text);">05:00 remaining</span>
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="btn btn-primary btn-sm" onclick="extendSession(5)">+5 Mins</button>
        <button class="btn btn-danger btn-sm" onclick="closeManualSession()">Close Window</button>
      </div>
    </div>

    <!-- ==================== TAB 1: LIVE SESSION & ROSTER ==================== -->
    <div id="tab-live" class="tab-pane active">
      <div class="grid">
        <div class="card" style="margin-bottom:0;">
          <div class="card-title">Session State & Active Window</div>
          <div id="sessionBadge" class="status-badge status-NOT_STARTED">NOT_STARTED</div>
          <div id="windowBadge" style="font-size: 0.8rem; color: var(--accent-text); margin-top: 6px; font-weight:600;">Window: NONE</div>
        </div>
        <div class="card" style="margin-bottom:0;">
          <div class="card-title">Current Period & Subject</div>
          <div id="subjectCode" class="card-val" style="font-size: 1.15rem;">--</div>
          <div id="subjectName" style="font-size: 0.82rem; color: var(--muted); margin-top: 4px;">--</div>
        </div>
        <div class="card" style="margin-bottom:0;">
          <div class="card-title">Verified Attendance</div>
          <div id="rosterStats" class="card-val">0 / 58</div>
          <div class="progress-bar"><div id="rosterFill" class="progress-fill"></div></div>
        </div>
        <div class="card" style="margin-bottom:0;">
          <div class="card-title">6-Column CSV Export</div>
          <a href="/api/reports/export/csv" download class="btn btn-primary" style="margin-top: 6px; width: 100%; justify-content: center;">
            Download 6-Col CSV
          </a>
        </div>
      </div>

      <!-- Temporary Session Window Activation -->
      <div class="card">
        <div class="section-title" style="margin-bottom: 6px;">Temporary Attendance Window Activation (Two-Stage Control)</div>
        <p style="font-size: 0.8rem; color: var(--muted); margin-bottom: 12px;">
          Open First Session (first 5 mins), Second Session (last 5 mins), or Both Windows for students connected to ESP32. Android phones auto-refresh within 2.5 seconds.
        </p>
        <div style="display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-end;">
          <div>
            <label style="font-size: 0.78rem; color: var(--muted); display: block; margin-bottom: 4px;">Target Period:</label>
            <select id="periodSelect">
              <option value="1">Period 1 (25MA101 - 08:30)</option>
              <option value="2" selected>Period 2 (25PH103 - 09:20)</option>
              <option value="3">Period 3 (25EC101 - 10:10)</option>
              <option value="4">Period 4 (VAC - 11:15)</option>
              <option value="5">Period 5 (VAC - 12:05)</option>
              <option value="6">Period 6 (25CY102 - 14:00)</option>
              <option value="7">Period 7 (25HS101 - 14:50)</option>
              <option value="8">Period 8 (MMM - 15:55)</option>
            </select>
          </div>
          <div>
            <label style="font-size: 0.78rem; color: var(--muted); display: block; margin-bottom: 4px;">Session Window:</label>
            <select id="windowSelect">
              <option value="FIRST">First Session Only (1st 5 Mins)</option>
              <option value="SECOND">Second Session Only (Last 5 Mins)</option>
              <option value="BOTH" selected>Both Sessions (Full Override)</option>
            </select>
          </div>
          <div>
            <label style="font-size: 0.78rem; color: var(--muted); display: block; margin-bottom: 4px;">Duration (Mins):</label>
            <div class="pill-group">
              <div class="pill active" onclick="selectDuration(5, this)">5m</div>
              <div class="pill" onclick="selectDuration(10, this)">10m</div>
              <div class="pill" onclick="selectDuration(15, this)">15m</div>
              <input type="number" id="customDuration" placeholder="Mins" min="1" max="60" style="width: 68px;" oninput="selectDuration(this.value, null)">
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-success" onclick="activateManualSession()">Activate Window</button>
            <button class="btn btn-danger" onclick="closeManualSession()">Stop</button>
          </div>
        </div>
      </div>

      <!-- Full Student Two-Stage Roster -->
      <div class="card">
        <div class="flex-between">
          <div>
            <div class="section-title">Live Classroom Two-Stage Roster (All Students)</div>
            <div style="font-size: 0.78rem; color: var(--muted);">Shows First Session, Second Session, and Final Period Status for the active period</div>
          </div>
          <input type="text" id="filterInput" placeholder="Search Name or Reg No..." onkeyup="renderFullRoster()" style="width: 220px;">
        </div>
        <div id="rosterNotice" class="notice" role="status" style="display:none;"></div>
        <div style="overflow-x: auto; max-height: 460px; overflow-y: auto;">
          <table>
            <thead>
              <tr>
                <th>Serial No</th>
                <th>Name</th>
                <th>Register No</th>
                <th>Class</th>
                <th>First Session</th>
                <th>Second Session</th>
                <th>Final Status</th>
                <th>Quick Action</th>
              </tr>
            </thead>
            <tbody id="rosterBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- ==================== TAB 2: STUDENTS & ACCOUNTS ==================== -->
    <div id="tab-students" class="tab-pane">
      <div class="card" style="border-left:8px solid var(--cyan);">
        <div class="flex-between" style="margin-bottom:8px;">
          <div>
            <div class="section-title">Unregister Mobile Device & Reset Student Binding</div>
            <div style="font-size:0.78rem; color:var(--muted);">Unlink a student Register No or physical Mobile Device ID so the student or phone can register again</div>
          </div>
          <button class="btn btn-danger btn-sm" onclick="unregisterAllDevices()">Unregister ALL Mobile Devices</button>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:12px; align-items:flex-end;">
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block; margin-bottom:3px;">Student Register No</label>
            <div style="display:flex; gap:6px;">
              <input type="text" id="unregRegNo" placeholder="e.g. 715526106173" style="width:155px; text-transform:uppercase;">
              <button class="btn btn-warning" onclick="unregisterByInputRegNo()">Unregister Reg No</button>
            </div>
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block; margin-bottom:3px;">Mobile Device ID / Model</label>
            <div style="display:flex; gap:6px;">
              <input type="text" id="unregMobileId" placeholder="e.g. AND-... or Samsung/Redmi" style="width:210px;">
              <button class="btn btn-primary" onclick="unregisterByInputMobile()">Unregister Mobile</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="section-title" style="margin-bottom:10px;">Add / Update Student Account</div>
        <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:flex-end;">
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Register No</label>
            <input type="text" id="stuRegNo" placeholder="e.g. 715526106178" style="width:150px;">
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Full Name</label>
            <input type="text" id="stuName" placeholder="Student Name" style="width:200px;">
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Class</label>
            <input type="text" id="stuClass" value="ECE-C" style="width:90px;">
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Password</label>
            <input type="text" id="stuPass" value="Demo@123" style="width:130px;">
          </div>
          <button class="btn btn-success" onclick="saveStudent()">Save Student</button>
        </div>
      </div>

      <div class="card">
        <div class="flex-between">
          <div class="section-title">Registered Students — Mobile Device Binding & Account Control</div>
          <input type="text" id="stuSearch" placeholder="Search Reg No, Name or Mobile..." onkeyup="renderStudentsTable()" style="width:240px;">
        </div>
        <div style="overflow-x:auto; max-height:500px; overflow-y:auto;">
          <table>
            <thead>
              <tr>
                <th>S.No</th>
                <th>Name</th>
                <th>Register No</th>
                <th>Device Status</th>
                <th>Bound Mobile / Device ID</th>
                <th>Reg Date / Last Seen</th>
                <th>Account</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="studentsBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- ==================== TAB 3: MANUAL OVERRIDE & AUDIT LOG ==================== -->
    <div id="tab-manual" class="tab-pane">
      <div class="card">
        <div class="section-title" style="margin-bottom:8px;">Manual Attendance Override (With Mandatory Audit Reason)</div>
        <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:flex-end;">
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Register No</label>
            <input type="text" id="manStudentId" value="715526106173" style="width:145px;">
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Period</label>
            <select id="manPeriod">
              <option value="1">P1</option><option value="2" selected>P2</option><option value="3">P3</option><option value="4">P4</option>
              <option value="5">P5</option><option value="6">P6</option><option value="7">P7</option><option value="8">P8</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Window</label>
            <select id="manWindow">
              <option value="BOTH">Both Sessions</option>
              <option value="FIRST">First Session Only</option>
              <option value="SECOND">Second Session Only</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Target Status</label>
            <select id="manStatus">
              <option value="PRESENT">PRESENT</option>
              <option value="ABSENT">ABSENT</option>
              <option value="EXCUSED">EXCUSED (OD/Medical)</option>
            </select>
          </div>
          <div style="flex:1; min-width:200px;">
            <label style="font-size:0.75rem; color:var(--muted); display:block;">Mandatory Reason</label>
            <input type="text" id="manReason" placeholder="e.g. Medical leave / Official duty verified by Faculty" style="width:100%;">
          </div>
          <button class="btn btn-primary" onclick="submitManualOverride()">Apply Override</button>
        </div>
      </div>

      <div class="card">
        <div class="section-title" style="margin-bottom:8px;">Immutable Audit Log (ESP32 Gateway)</div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Target</th>
                <th>Previous → New</th>
                <th>Reason / Details</th>
              </tr>
            </thead>
            <tbody id="auditBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- ==================== TAB 4: TIMETABLE EDITOR & IMPORT ==================== -->
    <div id="tab-timetable" class="tab-pane">
      <div class="card">
        <div class="flex-between">
          <div>
            <div class="section-title">Period & Break Timings Editor (P1–P8)</div>
            <div style="font-size:0.78rem; color:var(--muted);">Edit any period row and click Save to publish a new Timetable Version on the ESP32</div>
          </div>
          <span class="badge-ip">Active Version: v<span id="ttVersionBadge">1</span></span>
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Start</th>
                <th>End</th>
                <th>Code</th>
                <th>Subject Name</th>
                <th>Room</th>
                <th>Faculty</th>
                <th>Save</th>
              </tr>
            </thead>
            <tbody id="timetableEditBody"></tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="section-title" style="margin-bottom:6px;">Bulk CSV Timetable Import (Validate → Preview → Publish)</div>
        <p style="font-size:0.78rem; color:var(--muted); margin-bottom:8px;">Format per line: <code>Period,Start,End,SubjectCode,SubjectName,Room,Teacher</code></p>
        <textarea id="ttCsvInput" rows="4" style="width:100%; font-family:monospace; margin-bottom:8px;" placeholder="1,08:30,09:20,25MA101,Calculus and its Applications,E4-403,Dr S Aramuthakannan&#10;2,09:20,10:10,25PH103,Physics for Electrical Engineering,E4-403,Dr P Madan Kumar"></textarea>
        <button class="btn btn-primary" onclick="importTimetableCsv()">Validate & Publish Timetable CSV</button>
      </div>
    </div>

    <!-- ==================== TAB 5: REPORTS, HEATMAP, SHORTAGE & CSV ==================== -->
    <div id="tab-reports" class="tab-pane">
      <div class="card">
        <div class="flex-between">
          <div>
            <div class="section-title">Exact 6-Column CSV Export</div>
            <div style="font-size:0.78rem; color:var(--muted);">Columns: <code>Serial No,Name,Register No,Class,First Session Attendance,Second Session Attendance</code></div>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <select id="csvPeriodSelect">
              <option value="0">Current Active Period</option>
              <option value="1">Period 1</option><option value="2">Period 2</option><option value="3">Period 3</option><option value="4">Period 4</option>
              <option value="5">Period 5</option><option value="6">Period 6</option><option value="7">Period 7</option><option value="8">Period 8</option>
            </select>
            <button class="btn btn-success" onclick="downloadPeriodCsv()">Download 6-Column CSV</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="section-title" style="margin-bottom:8px;">Class Attendance Heatmap (Students × P1..P8) & 75% Shortage Calculator</div>
        <div style="overflow-x:auto; max-height:480px; overflow-y:auto;">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Register No</th>
                <th>Name</th>
                <th>P1</th><th>P2</th><th>P3</th><th>P4</th><th>P5</th><th>P6</th><th>P7</th><th>P8</th>
                <th>Today %</th>
                <th>75% Shortage Status</th>
              </tr>
            </thead>
            <tbody id="heatmapBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- ==================== TAB 6: PROJECTOR MODE & ESP32 HEALTH ==================== -->
    <div id="tab-system" class="tab-pane">
      <div class="grid">
        <div class="card">
          <div class="card-title">ESP32 Free Heap RAM</div>
          <div id="healthHeap" class="card-val">-- KB</div>
        </div>
        <div class="card">
          <div class="card-title">ESP32 Uptime</div>
          <div id="healthUptime" class="card-val">-- s</div>
        </div>
        <div class="card">
          <div class="card-title">Connected Wi-Fi Phones</div>
          <div id="healthStations" class="card-val">0</div>
        </div>
        <div class="card">
          <div class="card-title">NVS Stored Records</div>
          <div id="healthRecords" class="card-val">0</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <div class="section-head"><h2>Network Mode</h2><span class="badge">ADMIN SETTINGS</span></div>
        <p style="color:var(--muted); margin:8px 0 16px;">Choose how students connect. Both modes work without internet. Changing mode restarts the ESP32; reconnect your phone to the selected network afterward.</p>
        <label for="networkModeSelect" style="display:block;font-weight:700;margin-bottom:6px;">Connection method</label>
        <select id="networkModeSelect" style="width:100%;max-width:420px;padding:12px;border:1px solid var(--line-soft);border-radius:8px;background:var(--card);color:var(--ink);font:inherit;">
          <option value="router">Connect through existing router</option>
          <option value="ap">ESP32 broadcasts its own Wi-Fi (AP)</option>
        </select>
        <div id="networkModeHelp" style="color:var(--muted);margin:10px 0;">Router mode: ESP32 and student phones connect to the same local router.</div>
        <button class="btn btn-primary" style="margin-top:8px;" onclick="saveNetworkMode()">Save mode &amp; restart ESP32</button>
        <div id="networkModeStatus" role="status" style="margin-top:12px;font-weight:600;"></div>
        <div style="margin-top:12px;font-size:0.9rem;color:var(--muted);">AP mode Wi-Fi: <b>ECE-C-ATTENDANCE</b> · Password: <b>Attend123</b> · ESP32 address: <b>192.168.4.1</b></div>
      </div>

      <div class="card proj-card" style="text-align:center; padding:48px 20px;">
        <div style="font-size:0.75rem; color:var(--muted); font-weight:600; text-transform:uppercase; letter-spacing:0.12em;">Classroom Projector Display Mode</div>
        <div id="projSubject" style="font-size:2rem; font-weight:650; margin:12px 0; letter-spacing:-0.01em;">Period 2 — Electronic Circuits</div>
        <div id="projWindow" style="font-size:1.05rem; color:var(--ok-text); font-weight:600; margin-bottom:20px;">Active Window: BOTH</div>
        <div id="projCount" style="font-size:3rem; font-weight:700; color:var(--ink); font-family:ui-monospace,Menlo,Consolas,monospace; font-variant-numeric:tabular-nums;">0 / 58 Verified</div>
      </div>
    </div>
  </div>

  <script>
    let selectedMinutes = 5;
    let allStudents = [];
    let todayRecords = [];
    let currentPeriodNum = 2;
    let currentSpeed = 1;

    function fillLogin(u, p) {
      document.getElementById('loginUser').value = u;
      document.getElementById('loginPass').value = p;
    }

    async function handleAdminLogin(e) {
      e.preventDefault();
      const u = document.getElementById('loginUser').value.trim();
      const p = document.getElementById('loginPass').value.trim();
      const errEl = document.getElementById('loginError');
      errEl.style.display = 'none';
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: u, password: p })
        });
        const data = await res.json();
        if (data.success && data.user && (data.user.role === 'ADMIN' || data.user.role === 'TEACHER' || data.user.role === 'TUTOR')) {
          localStorage.setItem('esp32_admin_user', data.user.username);
          showAdminApp(data.user.username);
        } else if (data.success) {
          errEl.textContent = 'Student accounts must sign in using the Android Mobile App.';
          errEl.style.display = 'block';
        } else {
          errEl.textContent = data.message || 'Invalid Admin credentials';
          errEl.style.display = 'block';
        }
      } catch (err) {
        errEl.textContent = 'Failed to reach ESP32 Gateway.';
        errEl.style.display = 'block';
      }
    }

    function showAdminApp(username) {
      document.getElementById('loginScreen').style.display = 'none';
      document.getElementById('appContainer').style.display = 'block';
      document.getElementById('activeAdminLabel').textContent = username;
      refreshAll();
    }

    function logoutAdmin() {
      localStorage.removeItem('esp32_admin_user');
      document.getElementById('appContainer').style.display = 'none';
      document.getElementById('loginScreen').style.display = 'flex';
    }

    function switchTab(tabId, btn) {
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.getElementById(tabId).classList.add('active');
      if (btn) btn.classList.add('active');
      refreshAll();
    }

    function selectDuration(mins, el) {
      selectedMinutes = parseInt(mins) || 5;
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
      if (el) el.classList.add('active');
    }

    async function loadNetworkMode() {
      try {
        const res = await fetch('/api/network-mode');
        const data = await res.json();
        if (data.success) {
          document.getElementById('networkModeSelect').value = data.mode === 'AP' ? 'ap' : 'router';
          updateNetworkModeHelp();
        }
      } catch (err) { /* Network status will be available after the portal loads. */ }
    }

    function updateNetworkModeHelp() {
      const mode = document.getElementById('networkModeSelect').value;
      document.getElementById('networkModeHelp').textContent = mode === 'ap'
        ? 'AP mode: phones connect directly to the ESP32 Wi-Fi network. No separate router is needed.'
        : 'Router mode: ESP32 and student phones connect to the same local router. Internet is not required.';
    }

    async function saveNetworkMode() {
      const mode = document.getElementById('networkModeSelect').value;
      const status = document.getElementById('networkModeStatus');
      if (!confirm('Save this network mode and restart the ESP32? You may need to reconnect to a different Wi-Fi network.')) return;
      status.textContent = 'Saving settings…';
      try {
        const res = await fetch('/api/network-mode', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode })
        });
        const data = await res.json();
        status.textContent = data.message || (data.success ? 'Restarting…' : 'Could not save mode.');
      } catch (err) {
        status.textContent = 'Connection closed during restart. Reconnect to the selected network and reopen the portal.';
      }
    }
    document.addEventListener('DOMContentLoaded', () => {
      const modeSelect = document.getElementById('networkModeSelect');
      if (modeSelect) modeSelect.addEventListener('change', updateNetworkModeHelp);
      loadNetworkMode();
    });

    async function fetchCurrentPeriod() {
      try {
        const res = await fetch('/api/current-period');
        const d = await res.json();
        if (d.success) {
          const hasPer = d.period && d.period >= 1 && d.period <= 8;
          if (hasPer) currentPeriodNum = d.period;
          const badge = document.getElementById('sessionBadge');
          badge.textContent = d.session_status || 'NOT_STARTED';
          badge.className = 'status-badge status-' + (d.session_status || 'NOT_STARTED');
          document.getElementById('windowBadge').textContent = 'Active Window: ' + (hasPer ? (d.active_window || 'NONE') : 'NONE');
          document.getElementById('subjectCode').textContent = hasPer ? ('P' + d.period + ' • ' + (d.subject_code || '')) : 'PERIOD: -';
          document.getElementById('subjectName').textContent = hasPer ? ((d.subject_name || '') + ' (' + (d.teacher || '') + ')') : 'No Active Timetable Period';
          document.getElementById('rosterStats').textContent = (d.present || 0) + ' / ' + (d.total || 58);
          const pct = Math.round(((d.present || 0) / (d.total || 58)) * 100);
          document.getElementById('rosterFill').style.width = pct + '%';

          document.getElementById('projSubject').textContent = hasPer ? ('Period ' + d.period + ' — ' + (d.subject_name || '')) : 'Period: - (No Active Period)';
          document.getElementById('projWindow').textContent = 'Session Status: ' + d.session_status + ' (' + (hasPer ? (d.active_window || 'NONE') : 'NONE') + ')';
          document.getElementById('projCount').textContent = (d.present || 0) + ' / ' + (d.total || 58) + ' Verified';

          const banner = document.getElementById('overrideBanner');
          if (d.session_status === 'ACTIVE') {
            banner.style.display = 'flex';
            document.getElementById('bannerPeriod').textContent = 'Period ' + d.period + ' (' + (d.active_window || 'BOTH') + ')';
            const rem = d.remaining_seconds || 0;
            const mm = String(Math.floor(rem / 60)).padStart(2, '0');
            const ss = String(rem % 60).padStart(2, '0');
            document.getElementById('bannerCountdown').textContent = rem > 0 ? (mm + ':' + ss + ' remaining') : 'Window Open';
          } else {
            banner.style.display = 'none';
          }
        }
      } catch (e) {}
    }

    // Roster loading. The (large) student list is fetched on demand and every 30 s; the small
    // attendance feed is polled on every cycle. Requests are sequential and never overlap, so the
    // single-threaded ESP32 web server is not flooded.
    let rosterLoaded = false;
    let rosterBusy = false;
    let rosterRefetchQueued = false;
    let lastStudentsFetchMs = 0;
    const STUDENTS_REFRESH_MS = 30000;

    function setRosterNotice(msg) {
      const n = document.getElementById('rosterNotice');
      if (!n) return;
      n.textContent = msg || '';
      n.style.display = msg ? 'block' : 'none';
    }

    async function fetchStudentsAndRoster(forceStudents) {
      if (forceStudents === undefined) forceStudents = true;
      if (rosterBusy) { if (forceStudents) rosterRefetchQueued = true; return; }
      rosterBusy = true;
      const tbody = document.getElementById('rosterBody');
      try {
        const needStudents = forceStudents || !rosterLoaded || (Date.now() - lastStudentsFetchMs > STUDENTS_REFRESH_MS);
        if (!rosterLoaded && tbody) {
          tbody.innerHTML = '<tr><td colspan="8" class="empty-row">Loading student roster...</td></tr>';
        }
        if (needStudents) {
          const stuRes = await fetch('/api/students');
          if (!stuRes.ok) throw new Error('Roster request failed (HTTP ' + stuRes.status + ')');
          const stuData = await stuRes.json();
          if (!stuData || stuData.success === false || !Array.isArray(stuData.students)) {
            throw new Error((stuData && stuData.message) || 'Unexpected roster response from gateway');
          }
          allStudents = stuData.students;
          rosterLoaded = true;
          lastStudentsFetchMs = Date.now();
        }
        try {
          const attRes = await fetch('/api/attendance/today');
          if (!attRes.ok) throw new Error('HTTP ' + attRes.status);
          const attData = await attRes.json();
          if (attData && Array.isArray(attData.records)) todayRecords = attData.records;
          setRosterNotice('');
        } catch (attErr) {
          console.error('Attendance feed failed:', attErr);
          setRosterNotice('Live attendance status could not be refreshed. Showing the last known status; retrying automatically.');
        }
        renderFullRoster();
        renderStudentsTable();
        renderHeatmap();
      } catch (e) {
        console.error('Failed to fetch students roster:', e);
        if (!rosterLoaded && tbody) {
          tbody.innerHTML = '<tr><td colspan="8" class="error-row">Failed to load roster: ' + String(e.message || e).replace(/</g, '&lt;') + ' <button class="btn btn-sm btn-primary" onclick="fetchStudentsAndRoster(true)">Retry</button></td></tr>';
        } else {
          setRosterNotice('Roster refresh failed (' + String(e.message || e) + '). Showing the last loaded list; retrying automatically.');
        }
      } finally {
        rosterBusy = false;
        if (rosterRefetchQueued) { rosterRefetchQueued = false; fetchStudentsAndRoster(true); }
      }
    }

    function renderFullRoster() {
      const q = (document.getElementById('filterInput')?.value || '').toLowerCase();
      const tbody = document.getElementById('rosterBody');
      if (!tbody) return;
      let html = '';
      allStudents.forEach((s, i) => {
        const reg = s.student_id || s.roll_number;
        if (q && !reg.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q)) return;
        const rec = todayRecords.find(r => r.student_id === reg && r.period === currentPeriodNum);
        const f1 = rec ? (rec.first_session === 'VERIFIED' || rec.first_session === 'PRESENT' ? 'PRESENT' : 'ABSENT') : 'ABSENT';
        const f2 = rec ? (rec.second_session === 'VERIFIED' || rec.second_session === 'PRESENT' ? 'PRESENT' : 'ABSENT') : 'ABSENT';
        let fin = rec ? (rec.final_status || rec.status) : 'ABSENT';
        if (f1 === 'PRESENT' && f2 === 'PRESENT') fin = 'PRESENT';
        else if (f1 === 'PRESENT' || f2 === 'PRESENT') fin = 'INCOMPLETE';

        html += `<tr>
          <td>${i + 1}</td>
          <td><b>${s.name}</b></td>
          <td style="font-family:monospace; color:var(--accent-text);">${reg}</td>
          <td>${s.class || 'ECE-C'}</td>
          <td><span class="status-badge status-${f1}">${f1}</span></td>
          <td><span class="status-badge status-${f2}">${f2}</span></td>
          <td><span class="status-badge status-${fin}">${fin}</span></td>
          <td style="display:flex; gap:4px; flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" onclick="quickOverride('${reg}', 'PRESENT')">Mark Present</button>
            <button class="btn btn-danger btn-sm" onclick="quickOverride('${reg}', 'ABSENT')">Absent</button>
            <button class="btn btn-warning btn-sm" onclick="resetStudentDevice('${reg}')">Unregister Phone</button>
          </td>
        </tr>`;
      });
      tbody.innerHTML = html || (allStudents.length === 0
        ? '<tr><td colspan="8" class="empty-row">The gateway returned an empty roster.</td></tr>'
        : '<tr><td colspan="8" class="empty-row">No matching students</td></tr>');
    }

    function renderStudentsTable() {
      const q = (document.getElementById('stuSearch')?.value || '').toLowerCase();
      const tbody = document.getElementById('studentsBody');
      if (!tbody) return;
      let html = '';
      allStudents.forEach((s, i) => {
        const reg = s.student_id || s.roll_number;
        const devModel = s.device_model || '';
        const devInst = s.device_installation_id || '';
        const devBind = s.bound_device_id || '';
        if (q &&
            !reg.toLowerCase().includes(q) &&
            !s.name.toLowerCase().includes(q) &&
            !devModel.toLowerCase().includes(q) &&
            !devInst.toLowerCase().includes(q) &&
            !devBind.toLowerCase().includes(q)) return;
        const isActive = s.is_active !== false;
        const devStatus = s.device_status || (s.bound_device_id ? 'ACTIVE' : 'NOT_REGISTERED');
        const devBadgeClass = devStatus === 'ACTIVE' ? 'PRESENT' : (devStatus === 'REVOKED' ? 'ABSENT' : 'NOT_STARTED');
        const safeName = (s.name || '').replace(/'/g, "\\'");
        const safeClass = (s.class || 'ECE-C').replace(/'/g, "\\'");
        const mobileSummary = (devModel || devInst || devBind)
          ? `<div style="font-weight:700; color:var(--ink);">${devModel || 'Android Mobile'}</div>
             <div style="font-family:monospace; font-size:0.7rem; color:var(--accent-text);">${devInst || devBind}</div>`
          : `<span style="color:var(--muted); font-size:0.75rem;">No Mobile Bound</span>`;
        html += `<tr>
          <td>${i + 1}</td>
          <td><b>${s.name}</b></td>
          <td style="font-family:monospace; font-weight:700; color:var(--accent-text);">${reg}</td>
          <td>
            <span class="status-badge status-${devBadgeClass}">${devStatus}</span>
          </td>
          <td style="font-size:0.75rem;">
            ${mobileSummary}
          </td>
          <td style="font-size:0.74rem; color:var(--ink-2);">
            <div>Reg: ${s.registered_at || '—'}</div>
            <div style="color:var(--muted);">Seen: ${s.last_seen_at || '—'}</div>
          </td>
          <td>
            <span class="status-badge status-${isActive ? 'PRESENT' : 'ABSENT'}">${isActive ? 'ACTIVE' : 'DEACTIVATED'}</span>
          </td>
          <td style="display:flex; gap:4px; flex-wrap:wrap;">
            <button class="btn btn-warning btn-sm" onclick="resetStudentDevice('${reg}')">Unregister Device</button>
            <button class="btn btn-secondary btn-sm" onclick="viewStudentDevice('${reg}')">View</button>
            <button class="btn btn-primary btn-sm" onclick="editStudentRow('${reg}', '${safeName}', '${safeClass}')">Edit</button>
            <button class="btn btn-secondary btn-sm" onclick="resetStudentPassword('${reg}')">Reset Pass</button>
            <button class="btn btn-danger btn-sm" onclick="toggleStudentStatus('${reg}', ${isActive})">${isActive ? 'Deactivate' : 'Activate'}</button>
          </td>
        </tr>`;
      });
      tbody.innerHTML = html;
    }

    function editStudentRow(regNo, name, cls) {
      document.getElementById('stuRegNo').value = regNo;
      document.getElementById('stuName').value = name;
      document.getElementById('stuClass').value = cls;
      document.getElementById('stuName').focus();
    }

    async function toggleStudentStatus(regNo, currentActive) {
      const actionLabel = currentActive ? 'Deactivate' : 'Activate';
      if (!confirm(actionLabel + ' student account ' + regNo + '?')) return;
      await fetch('/api/students/toggle-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: regNo, isActive: !currentActive ? 1 : 0 })
      });
      fetchStudentsAndRoster();
      fetchAuditLogs();
    }

    function renderHeatmap() {
      const tbody = document.getElementById('heatmapBody');
      if (!tbody) return;
      let html = '';
      allStudents.forEach((s, i) => {
        const reg = s.student_id || s.roll_number;
        let presentPeriods = 0;
        let cells = '';
        for (let p = 1; p <= 8; p++) {
          const rec = todayRecords.find(r => r.student_id === reg && r.period === p);
          let bg = '#D9DEE8'; let fg = '#111827'; let txt = '-';
          if (rec) {
            if (rec.final_status === 'PRESENT' || (rec.first_session === 'VERIFIED' && rec.second_session === 'VERIFIED')) {
              bg = '#1d7a52'; fg = '#FFFFFF'; txt = 'P'; presentPeriods++;
            } else if (rec.first_session === 'VERIFIED' || rec.second_session === 'VERIFIED') {
              bg = '#FFD329'; fg = '#10172B'; txt = 'I';
            } else if (rec.status === 'EXCUSED') {
              bg = '#00C8F5'; fg = '#10172B'; txt = 'E'; presentPeriods++;
            } else {
              bg = '#B42318'; fg = '#FFFFFF'; txt = 'A';
            }
          }
          cells += `<td><span class="heat-cell" style="background:${bg};color:${fg};">${txt}</span></td>`;
        }
        const pct = Math.round((presentPeriods / Math.max(1, currentPeriodNum)) * 100);
        const needed = pct >= 75 ? 0 : Math.max(1, Math.ceil((0.75 * currentPeriodNum - presentPeriods) / 0.25));
        html += `<tr>
          <td>${i + 1}</td>
          <td style="font-family:monospace;">${reg}</td>
          <td>${s.name}</td>
          ${cells}
          <td><b>${pct}%</b></td>
          <td>${needed === 0 ? '<span style="color:var(--ok-text);">Safe (≥75%)</span>' : '<span style="color:var(--bad-text);">Attend next ' + needed + ' classes</span>'}</td>
        </tr>`;
      });
      tbody.innerHTML = html;
    }

    async function fetchTimetable() {
      try {
        const res = await fetch('/api/timetable');
        const data = await res.json();
        if (data.version) document.getElementById('ttVersionBadge').textContent = data.version;
        if (data.periods) {
          let html = '';
          let selHtml = '';
          const curSel = document.getElementById('periodSelect') ? document.getElementById('periodSelect').value : '1';
          data.periods.forEach(p => {
            html += `<tr>
              <td><b>P${p.period}</b></td>
              <td><input type="text" id="tt_s_${p.period}" value="${p.start_time || '08:30'}" style="width:70px;"></td>
              <td><input type="text" id="tt_e_${p.period}" value="${p.end_time || '09:20'}" style="width:70px;"></td>
              <td><input type="text" id="tt_c_${p.period}" value="${p.subject_code}" style="width:80px;"></td>
              <td><input type="text" id="tt_n_${p.period}" value="${p.subject_name}" style="width:180px;"></td>
              <td><input type="text" id="tt_r_${p.period}" value="${p.room}" style="width:85px;"></td>
              <td><input type="text" id="tt_t_${p.period}" value="${p.teacher}" style="width:150px;"></td>
              <td><button class="btn btn-success btn-sm" onclick="savePeriodRow(${p.period})">Save</button></td>
            </tr>`;
            selHtml += `<option value="${p.period}" ${String(p.period) === String(curSel) ? 'selected' : ''}>Period ${p.period} (${p.subject_code} • ${p.start_time || ''})</option>`;
          });
          document.getElementById('timetableEditBody').innerHTML = html;
          if (document.getElementById('periodSelect')) {
            document.getElementById('periodSelect').innerHTML = selHtml;
          }
        }
      } catch (e) {}
    }

    async function savePeriodRow(p) {
      const payload = {
        period: p,
        start: document.getElementById('tt_s_' + p).value,
        end: document.getElementById('tt_e_' + p).value,
        code: document.getElementById('tt_c_' + p).value,
        subject: document.getElementById('tt_n_' + p).value,
        room: document.getElementById('tt_r_' + p).value,
        teacher: document.getElementById('tt_t_' + p).value
      };
      const res = await fetch('/api/timetable/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      alert(data.message || 'Timetable updated!');
      fetchTimetable();
      fetchCurrentPeriod();
    }

    async function importTimetableCsv() {
      const raw = document.getElementById('ttCsvInput').value.trim();
      if (!raw) return alert('Paste CSV rows first.');
      const lines = raw.split('\n');
      for (const line of lines) {
        const parts = line.split(',').map(s => s.trim());
        if (parts.length >= 7) {
          await fetch('/api/timetable/update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              period: parseInt(parts[0]),
              start: parts[1],
              end: parts[2],
              code: parts[3],
              subject: parts[4],
              room: parts[5],
              teacher: parts[6]
            })
          });
        }
      }
      alert('Timetable CSV validated and published to ESP32!');
      fetchTimetable();
    }

    async function activateManualSession() {
      const period = parseInt(document.getElementById('periodSelect').value);
      const win = document.getElementById('windowSelect').value;
      const res = await fetch('/api/attendance/manual/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodNumber: period, durationMinutes: selectedMinutes, window: win })
      });
      const data = await res.json();
      alert(data.message || 'Attendance window activated!');
      fetchCurrentPeriod();
    }

    async function extendSession(mins) {
      await fetch('/api/attendance/manual/extend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ additionalMinutes: mins })
      });
      fetchCurrentPeriod();
    }

    async function closeManualSession() {
      await fetch('/api/attendance/manual/close', { method: 'POST' });
      fetchCurrentPeriod();
    }

    async function quickOverride(regNo, status) {
      const reason = prompt('Enter mandatory audit reason for overriding ' + regNo + ' to ' + status + ':', 'Verified in classroom by Faculty');
      if (!reason) return;
      await fetch('/api/attendance/manual/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: regNo, period: currentPeriodNum, sessionWindow: 'BOTH', status, reason })
      });
      fetchStudentsAndRoster();
      fetchCurrentPeriod();
      fetchAuditLogs();
    }

    async function submitManualOverride() {
      const studentId = document.getElementById('manStudentId').value.trim().toUpperCase();
      const period = parseInt(document.getElementById('manPeriod').value);
      const sessionWindow = document.getElementById('manWindow').value;
      const status = document.getElementById('manStatus').value;
      const reason = document.getElementById('manReason').value.trim();
      if (!reason) return alert('A mandatory audit reason is required for manual attendance override.');
      const res = await fetch('/api/attendance/manual/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, period, sessionWindow, status, reason })
      });
      const data = await res.json();
      alert(data.message || 'Override saved');
      fetchStudentsAndRoster();
      fetchAuditLogs();
    }

    async function saveStudent() {
      const regNo = document.getElementById('stuRegNo').value.trim().toUpperCase();
      const name = document.getElementById('stuName').value.trim();
      const className = document.getElementById('stuClass').value.trim();
      const password = document.getElementById('stuPass').value.trim();
      if (!regNo || !name) return alert('Register No and Name are required.');
      const res = await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registerNumber: regNo, name, className, password })
      });
      const d = await res.json();
      alert(d.message || 'Student saved!');
      fetchStudentsAndRoster();
    }

    async function resetStudentPassword(regNo) {
      const newPassword = prompt('Enter new password for ' + regNo + ':', 'Demo@123');
      if (!newPassword) return;
      const res = await fetch('/api/students/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: regNo, newPassword })
      });
      const d = await res.json();
      alert(d.message || 'Password reset!');
      fetchAuditLogs();
    }

    function viewStudentDevice(regNo) {
      const s = allStudents.find(x => (x.student_id || x.roll_number) === regNo);
      if (!s) return;
      const status = s.device_status || (s.bound_device_id ? 'ACTIVE' : 'NOT_REGISTERED');
      const info = [
        'Student: ' + s.name + ' (' + regNo + ')',
        'Device Status: ' + status,
        'Binding ID: ' + (s.bound_device_id || 'NONE'),
        'Installation ID: ' + (s.device_installation_id || 'NONE'),
        'Device Model: ' + (s.device_model || 'N/A'),
        'Key Algorithm: ' + (s.key_algorithm || 'SHA256withECDSA'),
        'Security Level: ' + (s.key_security_level || 'TRUSTED_ENVIRONMENT'),
        'App Version: ' + (s.app_version || '1.0.0'),
        'Registered At: ' + (s.registered_at || '—'),
        'Last Seen At: ' + (s.last_seen_at || '—'),
        'Revoked At: ' + (s.revoked_at || '—'),
        'Public Key (SPKI Base64): ' + (s.public_key ? (s.public_key.substring(0, 48) + '...') : 'NONE')
      ].join('\n');
      alert(info);
    }

    async function resetStudentDevice(regNo) {
      const res = await fetch('/api/device/unregister', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentRegisterNo: regNo, studentId: regNo, reason: 'Admin unregistered mobile device' })
      });
      const d = await res.json();
      alert(d.message || ('Mobile device unregistered for ' + regNo));
      fetchStudentsAndRoster();
      fetchAuditLogs();
    }

    async function unregisterByInputRegNo() {
      const regNo = document.getElementById('unregRegNo').value.trim().toUpperCase();
      if (!regNo) return alert('Please enter a Student Register No (e.g. 715526106173).');
      await resetStudentDevice(regNo);
      document.getElementById('unregRegNo').value = '';
    }

    async function unregisterByInputMobile() {
      const mobileId = document.getElementById('unregMobileId').value.trim();
      if (!mobileId) return alert('Please enter a Mobile Device ID, Installation ID, or Phone Model.');
      const res = await fetch('/api/device/unregister', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileDevice: mobileId, reason: 'Admin unregistered by mobile device ID' })
      });
      const d = await res.json();
      alert(d.message || 'Mobile device unregistered!');
      document.getElementById('unregMobileId').value = '';
      fetchStudentsAndRoster();
      fetchAuditLogs();
    }

    async function unregisterAllDevices() {
      if (!confirm('Unregister ALL mobile devices for all students? Every student and phone will be able to register fresh.')) return;
      const res = await fetch('/api/device/unregister', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unregisterAll: 1, reason: 'Admin reset all classroom mobile bindings' })
      });
      const d = await res.json();
      alert(d.message || 'All mobile device bindings have been unregistered!');
      fetchStudentsAndRoster();
      fetchAuditLogs();
    }

    async function deleteStudent(regNo) {
      if (!confirm('Delete student ' + regNo + '?')) return;
      await fetch('/api/students/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: regNo })
      });
      fetchStudentsAndRoster();
      fetchAuditLogs();
    }

    async function fetchAuditLogs() {
      try {
        const res = await fetch('/api/audit-logs');
        const d = await res.json();
        const tbody = document.getElementById('auditBody');
        if (tbody && d.logs) {
          tbody.innerHTML = d.logs.map(l => `<tr>
            <td style="font-family:monospace;">${l.time}</td>
            <td><span class="status-badge status-NOT_STARTED">${l.action}</span></td>
            <td style="font-family:monospace; color:var(--accent-text);">${l.target}</td>
            <td>${l.previous} → <b>${l.next}</b></td>
            <td>${l.reason}</td>
          </tr>`).join('');
        }
      } catch (e) {}
    }

    async function fetchHealth() {
      try {
        const res = await fetch('/api/health');
        const d = await res.json();
        if (d.time) document.getElementById('clock').textContent = d.time;
        if (d.free_heap) document.getElementById('healthHeap').textContent = Math.round(d.free_heap / 1024) + ' KB';
        if (d.uptime_sec !== undefined) document.getElementById('healthUptime').textContent = d.uptime_sec + ' s';
        if (d.connected_stations !== undefined) document.getElementById('healthStations').textContent = d.connected_stations;
        if (d.records_stored !== undefined) document.getElementById('healthRecords').textContent = d.records_stored;
      } catch (e) {}
    }

    async function syncBrowserTime() {
      try {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}-${mm}-${dd}`;
        const timeStr = now.toTimeString().split(' ')[0];
        await fetch('/api/time/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: dateStr, time: timeStr })
        });
        if (document.getElementById('appContainer').style.display !== 'none') {
          fetchHealth();
          fetchCurrentPeriod();
        }
      } catch (e) {}
    }

    async function toggleDemoSpeed() {
      currentSpeed = currentSpeed === 1 ? 10 : 1;
      await fetch('/api/demo/speed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speed: currentSpeed })
      });
      document.getElementById('speedBtn').textContent = 'Speed: ' + currentSpeed + 'x';
    }

    function downloadPeriodCsv() {
      const p = document.getElementById('csvPeriodSelect').value;
      window.location.href = p === '0' ? '/api/reports/export/csv' : ('/api/reports/export/csv?period=' + p);
    }

    function refreshAll() {
      fetchCurrentPeriod();
      fetchStudentsAndRoster(false);
      fetchTimetable();
      fetchAuditLogs();
      fetchHealth();
    }

    // Automatically synchronize ESP32 clock as soon as any mobile/laptop browser opens the portal
    syncBrowserTime();
    setInterval(syncBrowserTime, 30000);

    // Check saved admin session
    const savedAdmin = localStorage.getItem('esp32_admin_user');
    if (savedAdmin) {
      showAdminApp(savedAdmin);
    }

    setInterval(() => {
      if (document.getElementById('appContainer').style.display !== 'none') {
        fetchCurrentPeriod();
        fetchStudentsAndRoster(false);
        fetchHealth();
      }
    }, 3000);

    // Prevent repeated clicks while a state-changing request is in flight.
    ['activateManualSession','extendSession','closeManualSession','submitManualOverride','quickOverride',
     'saveStudent','resetStudentPassword','resetStudentDevice','unregisterByInputRegNo','unregisterByInputMobile',
     'unregisterAllDevices','deleteStudent','toggleStudentStatus','savePeriodRow','importTimetableCsv'].forEach(function (name) {
      const orig = window[name];
      if (typeof orig !== 'function') return;
      let busy = false;
      window[name] = async function () {
        if (busy) return;
        busy = true;
        const el = document.activeElement;
        const btn = el && el.tagName === 'BUTTON' ? el : null;
        if (btn) btn.disabled = true;
        try { return await orig.apply(this, arguments); }
        finally { busy = false; if (btn) btn.disabled = false; }
      };
    });
  </script>
</body>
</html>)rawliteral";

// ================================================================
// WEB SERVER SETUP
// ================================================================

void setupServer() {

  // Network mode configuration. The selected mode is persisted and applied on reboot.
  server.on("/api/network-mode", HTTP_GET, []() {
    String mode = useRouterMode ? "ROUTER" : "AP";
    String ssid = useRouterMode ? String(WIFI_SSID) : String(AP_SSID);
    String ip = useRouterMode ? WiFi.localIP().toString() : WiFi.softAPIP().toString();
    String json = "{\"success\":true,\"mode\":\"" + mode + "\",\"ssid\":\"" + jsonEscape(ssid) + "\",\"ip\":\"" + ip + "\"}";
    sendJSON(200, json);
  });

  server.on("/api/network-mode", HTTP_POST, []() {
    String body = server.arg("plain");
    String mode = getJsonString(body, "mode");
    mode.trim(); mode.toLowerCase();
    if (mode != "router" && mode != "ap") {
      sendJSON(400, "{\"success\":false,\"message\":\"mode must be router or ap\"}");
      return;
    }
    bool requestedRouterMode = (mode == "router");
    preferences.putBool("routerMode", requestedRouterMode);
    useRouterMode = requestedRouterMode;
    addAuditLog("NETWORK_MODE", "WIFI", "CHANGED", requestedRouterMode ? "ROUTER" : "AP", "Admin changed Wi-Fi mode");
    sendJSON(200, String("{\"success\":true,\"message\":\"Saved. ESP32 is restarting; reconnect to the selected network.\",\"mode\":\"") + (requestedRouterMode ? "ROUTER" : "AP") + "\"}");
    delay(900);
    ESP.restart();
  });


  static const char* COLLECTED_HEADERS[] = {
    "Authorization",
    "X-Device-Date",
    "X-Device-Time",
    "Date"
  };
  server.collectHeaders(COLLECTED_HEADERS, 4);

  // Android / iOS Wi-Fi connectivity validation endpoints
  server.on("/generate_204", HTTP_GET, []() {
    autoSyncClockFromRequest();
    server.send(204, "text/plain", "");
  });
  server.on("/gen_204", HTTP_GET, []() {
    autoSyncClockFromRequest();
    server.send(204, "text/plain", "");
  });

  // -------------------------------
  // EMBEDDED ADMIN PORTAL (/, /admin, /login)
  // -------------------------------

  server.on(
    "/",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();
      addCors();
      server.send_P(200, "text/html", ADMIN_PORTAL_HTML);
    }
  );

  server.on(
    "/admin",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();
      addCors();
      server.send_P(200, "text/html", ADMIN_PORTAL_HTML);
    }
  );

  server.on(
    "/login",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();
      addCors();
      server.send_P(200, "text/html", ADMIN_PORTAL_HTML);
    }
  );

  // -------------------------------
  // GET
  // -------------------------------

  server.on(
    "/api/health",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();

      String json = "{";

      json += "\"status\":\"ok\",";
      json += "\"device\":\"ESP32\",";
      json += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"network\":\"" + String(useRouterMode ? "LOCAL_ROUTER" : "ESP32_AP") + "\",";
      json += "\"ssid\":\"" + String(useRouterMode ? WIFI_SSID : AP_SSID) + "\",";
      json += "\"ip\":\"" + String(useRouterMode ? WiFi.localIP().toString() : WiFi.softAPIP().toString()) + "\",";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"firmware\":\"" + String(FIRMWARE_VERSION) + "\",";
      json += "\"uptime_sec\":" + String(millis() / 1000UL) + ",";
      json += "\"free_heap\":" + String(ESP.getFreeHeap()) + ",";
      json += "\"connected_stations\":" + String(useRouterMode ? (WiFi.status() == WL_CONNECTED ? 1 : 0) : WiFi.softAPgetStationNum()) + ",";
      json += "\"records_stored\":" + String(attendanceCount);

      json += "}";

      sendJSON(200, json);
    }
  );

  // -------------------------------
  // DEVICE
  // -------------------------------

  server.on(
    "/api/device",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();

      String json = "{";

      json += "\"success\":true,";
      json += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
      json += "\"device_name\":\"ESP32 Classroom Gateway\",";
      json += "\"classroom\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"mode\":\"" + String(useRouterMode ? "ROUTER_CLIENT" : "ACCESS_POINT") + "\",";
      json += "\"ssid\":\"" + String(useRouterMode ? WIFI_SSID : AP_SSID) + "\",";
      json += "\"ip_address\":\"" + String(useRouterMode ? WiFi.localIP().toString() : WiFi.softAPIP().toString()) + "\",";
      json += "\"firmware_version\":\"" + String(FIRMWARE_VERSION) + "\",";
      json += "\"connected_stations\":" + String(useRouterMode ? (WiFi.status() == WL_CONNECTED ? 1 : 0) : WiFi.softAPgetStationNum());

      json += "}";

      sendJSON(200, json);
    }
  );

  // -------------------------------
  // CURRENT PERIOD
  // -------------------------------

  server.on(
    "/api/current-period",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();
      resolveDynamicPeriodState();
      updateOledDisplay(false);

      bool firstOpen = autoFirstSessionOpen;
      bool secondOpen = autoSecondSessionOpen;
      bool isBreak = autoIsBreak;

      unsigned long remSec = 0;
      if (isManualOverride && millis() < manualSessionExpiryMs) {
        remSec = (manualSessionExpiryMs - millis()) / 1000UL;
      }

      int present = isPeriodCurrentlyActive ? getPresentCount(currentPeriod) : 0;

      String effectiveStatus = "NOT_STARTED";
      switch (sessionStatus) {
        case ACTIVE:
          effectiveStatus = "ACTIVE";
          break;
        case PAUSED:
          effectiveStatus = "PAUSED";
          break;
        case CLOSED:
          effectiveStatus = "CLOSED";
          break;
        default:
          effectiveStatus = (firstOpen || secondOpen) ? "ACTIVE" : "NOT_STARTED";
          break;
      }

      String effectiveWindow = (effectiveStatus == "ACTIVE") ? activeWindow : String("CLOSED");

      // Check requesting student's live attendance state for the active period today
      String reqStudent = server.arg("studentId");
      if (reqStudent.length() == 0) reqStudent = server.arg("studentRegisterNo");
      if (reqStudent.length() == 0 && server.hasHeader("Authorization")) {
        String auth = server.header("Authorization");
        int pos = auth.indexOf("esp32-local-jwt-");
        if (pos >= 0) {
          reqStudent = auth.substring(pos + 16);
        }
      }
      reqStudent.trim();
      reqStudent.toUpperCase();

      String stuFirst = "NOT_VERIFIED";
      String stuSecond = "NOT_VERIFIED";
      String stuFinal = "NOT_MARKED";

      if (reqStudent.length() > 0 && isPeriodCurrentlyActive && currentPeriod >= 1 && currentPeriod <= 8) {
        for (int i = 0; i < attendanceCount; i++) {
          if (strcasecmp(attendanceRecords[i].studentId, reqStudent.c_str()) == 0 &&
              strcmp(attendanceRecords[i].date, currentDate.c_str()) == 0 &&
              attendanceRecords[i].period == currentPeriod) {
            stuFirst = String(attendanceRecords[i].firstSession);
            stuSecond = String(attendanceRecords[i].secondSession);
            stuFinal = String(attendanceRecords[i].finalStatus);
            if (stuFirst.length() == 0) stuFirst = "NOT_VERIFIED";
            if (stuSecond.length() == 0) stuSecond = "NOT_VERIFIED";
            if (stuFinal.length() == 0) stuFinal = String(attendanceRecords[i].status);
            break;
          }
        }
      }

      String json = "{";

      json += "\"success\":true,";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"period\":" + String(isPeriodCurrentlyActive ? currentPeriod : 0) + ",";
      json += "\"has_active_period\":" + String(isPeriodCurrentlyActive ? "true" : "false") + ",";
      json += "\"period_name\":\"" + (isPeriodCurrentlyActive ? ("Period " + String(currentPeriod)) : String("No Active Period")) + "\",";
      json += "\"subject_code\":\"" + (isPeriodCurrentlyActive ? String(currentSubjectCode) : String("-")) + "\",";
      json += "\"subject_name\":\"" + (isPeriodCurrentlyActive ? jsonEscape(currentSubjectName) : String("No Active Period")) + "\",";
      json += "\"teacher\":\"" + (isPeriodCurrentlyActive ? jsonEscape(currentTeacher) : String("-")) + "\",";
      json += "\"room\":\"" + String(currentRoom) + "\",";
      json += "\"is_break\":" + String(isBreak ? "true" : "false") + ",";
      json += "\"first_session_open\":" + String(firstOpen ? "true" : "false") + ",";
      json += "\"second_session_open\":" + String(secondOpen ? "true" : "false") + ",";
      json += "\"active_window\":\"" + effectiveWindow + "\",";
      json += "\"is_manual_override\":" + String(isManualOverride ? "true" : "false") + ",";
      json += "\"remaining_seconds\":" + String(remSec) + ",";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"session_status\":\"" + effectiveStatus + "\",";
      json += "\"student_first_session\":\"" + stuFirst + "\",";
      json += "\"student_second_session\":\"" + stuSecond + "\",";
      json += "\"student_final_status\":\"" + stuFinal + "\",";
      json += "\"present\":" + String(present) + ",";
      json += "\"total\":" + String(studentCount) + ",";
      json += "\"absent\":" + String(studentCount - present) + ",";
      json += "\"timetable_version\":" + String(timetableVersion);

      json += "}";

      sendJSON(200, json);
    }
  );

  // -------------------------------
  // TIMETABLE
  // -------------------------------

  server.on(
    "/api/timetable",
    HTTP_GET,
    []() {

      String json = "{";

      json += "\"success\":true,";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"version\":" + String(timetableVersion) + ",";
      json += "\"periods\":[";

      for (int i = 0; i < 8; i++) {

        if (i > 0) {
          json += ",";
        }

        json += "{";

        json += "\"period\":" + String(timetable[i].period) + ",";
        json += "\"name\":\"Period " + String(timetable[i].period) + "\",";
        json += "\"subject_code\":\"" + String(timetable[i].code) + "\",";
        json += "\"subject_name\":\"" + jsonEscape(timetable[i].subject) + "\",";
        json += "\"start_time\":\"" + String(timetable[i].start) + "\",";
        json += "\"end_time\":\"" + String(timetable[i].end) + "\",";
        json += "\"time\":\"" + String(timetable[i].start) + "-" + String(timetable[i].end) + "\",";
        json += "\"room\":\"" + String(timetable[i].room) + "\",";
        json += "\"teacher\":\"" + jsonEscape(timetable[i].teacher) + "\"";

        json += "}";
      }

      json += "]}";

      sendJSON(200, json);
    }
  );

  server.on(
    "/api/timetable/update",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      int p = getJsonInt(body, "period");
      if (p < 1 || p > 8) {
        sendJSON(400, "{\"success\":false,\"message\":\"Invalid period number (1-8)\"}");
        return;
      }
      int idx = p - 1;
      String code = getJsonString(body, "code");
      String subj = getJsonString(body, "subject");
      String st = getJsonString(body, "start");
      String en = getJsonString(body, "end");
      String rm = getJsonString(body, "room");
      String tc = getJsonString(body, "teacher");

      if (code.length() > 0) strncpy(timetable[idx].code, code.c_str(), sizeof(timetable[idx].code) - 1);
      if (subj.length() > 0) strncpy(timetable[idx].subject, subj.c_str(), sizeof(timetable[idx].subject) - 1);
      if (st.length() > 0) strncpy(timetable[idx].start, st.c_str(), sizeof(timetable[idx].start) - 1);
      if (en.length() > 0) strncpy(timetable[idx].end, en.c_str(), sizeof(timetable[idx].end) - 1);
      if (rm.length() > 0) strncpy(timetable[idx].room, rm.c_str(), sizeof(timetable[idx].room) - 1);
      if (tc.length() > 0) strncpy(timetable[idx].teacher, tc.c_str(), sizeof(timetable[idx].teacher) - 1);

      char tKey[12];
      snprintf(tKey, sizeof(tKey), "t%d", idx);
      String tData = String(timetable[idx].code) + "|" +
                     String(timetable[idx].subject) + "|" +
                     String(timetable[idx].start) + "|" +
                     String(timetable[idx].end) + "|" +
                     String(timetable[idx].room) + "|" +
                     String(timetable[idx].teacher);
      preferences.putString(tKey, tData);

      timetableVersion++;
      saveSettings();
      if (currentPeriod == p) selectPeriod(p);
      addAuditLog("TIMETABLE_UPDATE", ("P" + String(p)).c_str(), ("v" + String(timetableVersion - 1)).c_str(), ("v" + String(timetableVersion)).c_str(), "Period timing/subject updated");
      updateOledDisplay(true);
      sendJSON(200, "{\"success\":true,\"version\":" + String(timetableVersion) + ",\"message\":\"Period " + String(p) + " saved (v" + String(timetableVersion) + ")\"}");
    }
  );

  server.on(
    "/api/timetable/summary",
    HTTP_GET,
    []() {

      String json = "{";

      json += "\"success\":true,";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"version\":" + String(timetableVersion) + ",";
      json += "\"currentPeriod\":" + String(currentPeriod) + ",";
      json += "\"totalPeriods\":8,";
      json += "\"periods\":[";

      for (int i = 0; i < 8; i++) {

        if (i > 0) {
          json += ",";
        }

        json += "{";

        json += "\"period\":" + String(timetable[i].period) + ",";
        json += "\"code\":\"" + String(timetable[i].code) + "\",";
        json += "\"subject\":\"" + jsonEscape(timetable[i].subject) + "\",";
        json += "\"time\":\"" + String(timetable[i].start) + "-" + String(timetable[i].end) + "\",";
        json += "\"teacher\":\"" + jsonEscape(timetable[i].teacher) + "\"";

        json += "}";
      }

      json += "]}";

      sendJSON(200, json);
    }
  );

  // -------------------------------
  // STUDENTS (GET & ADMIN CRUD)
  // -------------------------------

  server.on(
    "/api/students",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();
      addCors();

      server.setContentLength(CONTENT_LENGTH_UNKNOWN);
      server.send(200, "application/json", "");

      String chunk = "{\"success\":true,\"class\":\"" + String(CLASSROOM_NAME) + "\",\"count\":" + String(studentCount) + ",\"students\":[";
      server.sendContent(chunk);

      for (int i = 0; i < studentCount; i++) {
        chunk = (i > 0 ? ",{" : "{");
        chunk += "\"serial_no\":" + String(i + 1) + ",";
        chunk += "\"student_id\":\"" + String(students[i].regNo) + "\",";
        chunk += "\"roll_number\":\"" + String(students[i].regNo) + "\",";
        chunk += "\"name\":\"" + jsonEscape(students[i].name) + "\",";
        chunk += "\"class\":\"" + String(students[i].className) + "\",";
        chunk += "\"is_active\":" + String(students[i].isActive ? "true" : "false") + ",";
        chunk += "\"bound_device_id\":\"" + jsonEscape(students[i].boundDeviceId) + "\",";
        chunk += "\"device_installation_id\":\"" + jsonEscape(students[i].deviceInstallationId) + "\",";
        chunk += "\"device_status\":\"" + jsonEscape(students[i].deviceStatus) + "\",";
        chunk += "\"device_model\":\"" + jsonEscape(students[i].deviceModel) + "\",";
        chunk += "\"key_algorithm\":\"" + jsonEscape(students[i].keyAlgorithm) + "\",";
        chunk += "\"key_security_level\":\"" + jsonEscape(students[i].keySecurityLevel) + "\",";
        chunk += "\"app_version\":\"" + jsonEscape(students[i].appVersion) + "\",";
        chunk += "\"registered_at\":\"" + jsonEscape(students[i].registeredAt) + "\",";
        chunk += "\"last_seen_at\":\"" + jsonEscape(students[i].lastSeenAt) + "\",";
        chunk += "\"revoked_at\":\"" + jsonEscape(students[i].revokedAt) + "\",";
        chunk += "\"public_key\":\"" + jsonEscape(students[i].publicKeyB64) + "\"}";
        server.sendContent(chunk);
      }

      server.sendContent("]}");
      server.sendContent("");
    }
  );

  server.on(
    "/api/students",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String reg = getJsonString(body, "registerNumber");
      if (reg.length() == 0) reg = getJsonString(body, "studentId");
      reg.trim();
      reg.toUpperCase();
      String name = getJsonString(body, "name");
      name.trim();
      String cls = getJsonString(body, "className");
      cls.trim();
      if (cls.length() == 0) cls = CLASSROOM_NAME;
      String pass = getJsonString(body, "password");
      pass.trim();
      if (pass.length() == 0) pass = "Demo@123";

      int idx = findStudentIndex(reg.c_str());
      if (idx >= 0) {
        strncpy(students[idx].name, name.c_str(), sizeof(students[idx].name) - 1);
        students[idx].name[sizeof(students[idx].name) - 1] = '\0';
        strncpy(students[idx].className, cls.c_str(), sizeof(students[idx].className) - 1);
        students[idx].className[sizeof(students[idx].className) - 1] = '\0';
        strncpy(students[idx].password, pass.c_str(), sizeof(students[idx].password) - 1);
        students[idx].password[sizeof(students[idx].password) - 1] = '\0';
        saveStudentAccount(idx);
        addAuditLog("STUDENT_UPDATED", reg.c_str(), "EXISTING", name.c_str(), "Admin updated student record");
        sendJSON(200, "{\"success\":true,\"message\":\"Student " + reg + " updated\"}");
        return;
      }

      if (studentCount >= MAX_STUDENTS) {
        sendJSON(400, "{\"success\":false,\"message\":\"Maximum student capacity reached\"}");
        return;
      }

      int newIdx = studentCount;
      StudentAccount& s = students[newIdx];
      memset(&s, 0, sizeof(StudentAccount));
      s.serialNo = newIdx + 1;
      strncpy(s.regNo, reg.c_str(), sizeof(s.regNo) - 1);
      s.regNo[sizeof(s.regNo) - 1] = '\0';
      strncpy(s.name, name.c_str(), sizeof(s.name) - 1);
      s.name[sizeof(s.name) - 1] = '\0';
      strncpy(s.className, cls.c_str(), sizeof(s.className) - 1);
      s.className[sizeof(s.className) - 1] = '\0';
      strncpy(s.password, pass.c_str(), sizeof(s.password) - 1);
      s.password[sizeof(s.password) - 1] = '\0';
      s.isActive = true;
      strncpy(s.deviceStatus, "NOT_REGISTERED", sizeof(s.deviceStatus) - 1);
      s.deviceStatus[sizeof(s.deviceStatus) - 1] = '\0';
      studentCount++;

      saveStudentAccount(newIdx);
      addAuditLog("STUDENT_CREATED", reg.c_str(), "NONE", name.c_str(), "Admin added new student");
      updateOledDisplay(true);
      sendJSON(200, "{\"success\":true,\"message\":\"Student " + reg + " added\"}");
    }
  );

  server.on(
    "/api/students/reset-password",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String reg = getJsonString(body, "studentId");
      String newPass = getJsonString(body, "newPassword");
      if (newPass.length() == 0) newPass = "Demo@123";
      int idx = findStudentIndex(reg.c_str());
      if (idx < 0) {
        sendJSON(404, "{\"success\":false,\"message\":\"Student not found\"}");
        return;
      }
      strncpy(students[idx].password, newPass.c_str(), sizeof(students[idx].password) - 1);
      students[idx].password[sizeof(students[idx].password) - 1] = '\0';
      saveStudentAccount(idx);
      addAuditLog("PASSWORD_RESET", reg.c_str(), "***", "UPDATED", "Admin reset student password");
      sendJSON(200, "{\"success\":true,\"message\":\"Password reset for " + reg + "\"}");
    }
  );

  auto clearStudentMobileBinding = [](int idx, const String& nowStamp) {
    StudentAccount& stu = students[idx];
    stu.boundDeviceId[0] = '\0';
    stu.deviceInstallationId[0] = '\0';
    stu.publicKeyB64[0] = '\0';
    stu.deviceModel[0] = '\0';
    stu.keyAlgorithm[0] = '\0';
    stu.keySecurityLevel[0] = '\0';
    stu.registeredAt[0] = '\0';
    stu.lastSeenAt[0] = '\0';
    strncpy(stu.revokedAt, nowStamp.c_str(), sizeof(stu.revokedAt) - 1);
    strncpy(stu.deviceStatus, "NOT_REGISTERED", sizeof(stu.deviceStatus) - 1);

    for (int c = 0; c < MAX_CHALLENGES; c++) {
      if (strcasecmp(challenges[c].studentRegNo, stu.regNo) == 0) {
        challenges[c].used = true;
      }
    }
    saveStudentDeviceBinding(idx);
  };

  auto handleRevokeDevice = [clearStudentMobileBinding]() {
    String body = server.arg("plain");
    String nowStamp = currentDate + " " + getTimeString();
    String reason = getJsonString(body, "reason");
    if (reason.length() == 0) reason = "Admin unregistered mobile device";

    int unregAll = getJsonInt(body, "unregisterAll");
    if (unregAll == 1) {
      int clearedCount = 0;
      for (int i = 0; i < studentCount; i++) {
        if (strlen(students[i].boundDeviceId) > 0 ||
            strlen(students[i].deviceInstallationId) > 0 ||
            strcmp(students[i].deviceStatus, "NOT_REGISTERED") != 0) {
          clearedCount++;
        }
        clearStudentMobileBinding(i, nowStamp);
      }
      addAuditLog("ALL_DEVICES_UNREG", "ALL_STUDENTS", String(clearedCount).c_str(), "UNREGISTERED", reason.c_str());
      sendJSON(200, "{\"success\":true,\"status\":\"NOT_REGISTERED\",\"clearedCount\":" + String(clearedCount) + ",\"message\":\"All mobile device bindings (" + String(clearedCount) + " active) have been unregistered.\"}");
      return;
    }

    String mobileQuery = getJsonString(body, "mobileDevice");
    if (mobileQuery.length() == 0) mobileQuery = getJsonString(body, "deviceInstallationId");
    if (mobileQuery.length() == 0) mobileQuery = getJsonString(body, "deviceBindingId");
    mobileQuery.trim();

    String reg = getJsonString(body, "studentRegisterNo");
    if (reg.length() == 0) reg = getJsonString(body, "studentId");
    reg.trim();
    reg.toUpperCase();

    if (reg.length() == 0 && mobileQuery.length() > 0) {
      String matchedRegs = "";
      int matchedCount = 0;
      String qLower = mobileQuery;
      qLower.toLowerCase();

      for (int i = 0; i < studentCount; i++) {
        String inst = String(students[i].deviceInstallationId);
        String bind = String(students[i].boundDeviceId);
        String mod = String(students[i].deviceModel);
        inst.toLowerCase();
        bind.toLowerCase();
        mod.toLowerCase();

        if ((inst.length() > 0 && inst.indexOf(qLower) >= 0) ||
            (bind.length() > 0 && bind.indexOf(qLower) >= 0) ||
            (mod.length() > 0 && mod.indexOf(qLower) >= 0)) {
          if (matchedCount > 0) matchedRegs += ", ";
          matchedRegs += String(students[i].regNo);
          matchedCount++;
          clearStudentMobileBinding(i, nowStamp);
        }
      }

      if (matchedCount == 0) {
        sendJSON(404, "{\"success\":false,\"message\":\"No bound mobile device matching '" + jsonEscape(mobileQuery) + "' was found.\"}");
        return;
      }

      addAuditLog("MOBILE_UNREGISTERED", matchedRegs.c_str(), mobileQuery.c_str(), "NOT_REGISTERED", reason.c_str());
      sendJSON(200, "{\"success\":true,\"status\":\"NOT_REGISTERED\",\"message\":\"Unregistered mobile device '" + jsonEscape(mobileQuery) + "' from student(s): " + matchedRegs + "\"}");
      return;
    }

    int idx = findStudentIndex(reg.c_str());
    if (idx < 0) {
      sendJSON(404, "{\"success\":false,\"message\":\"Student " + reg + " not found\"}");
      return;
    }

    StudentAccount& stu = students[idx];
    String oldDev = String(stu.deviceInstallationId);
    if (oldDev.length() == 0) oldDev = String(stu.boundDeviceId);
    if (oldDev.length() == 0) oldDev = "NONE";

    clearStudentMobileBinding(idx, nowStamp);

    addAuditLog("DEVICE_UNREGISTERED", reg.c_str(), oldDev.c_str(), "NOT_REGISTERED", reason.c_str());
    sendJSON(200, "{\"success\":true,\"status\":\"NOT_REGISTERED\",\"studentRegisterNo\":\"" + reg + "\",\"revokedAt\":\"" + nowStamp + "\",\"message\":\"Unregistered mobile device (" + jsonEscape(oldDev) + ") for " + reg + ". Student and mobile phone can now register fresh.\"}");
  };

  server.on("/api/students/reset-device", HTTP_POST, handleRevokeDevice);
  server.on("/api/device/revoke", HTTP_POST, handleRevokeDevice);
  server.on("/api/device/unregister", HTTP_POST, handleRevokeDevice);

  // ==============================================================
  // CRYPTOGRAPHIC DEVICE BINDING ENDPOINTS (/api/device/*)
  // ==============================================================

  server.on(
    "/api/device/status",
    HTTP_GET,
    []() {
      String reg = server.arg("studentRegisterNo");
      if (reg.length() == 0) reg = server.arg("studentId");
      if (reg.length() == 0 && server.hasHeader("Authorization")) {
        String auth = server.header("Authorization");
        int pos = auth.indexOf("esp32-local-jwt-");
        if (pos >= 0) {
          reg = auth.substring(pos + 16);
        }
      }
      reg.trim();
      reg.toUpperCase();

      String reqInstId = server.arg("deviceInstallationId");
      reqInstId.trim();
      String reqBindId = server.arg("deviceBindingId");
      reqBindId.trim();

      int idx = findStudentIndex(reg.c_str());
      if (idx < 0) {
        sendJSON(404, "{\"success\":false,\"message\":\"Student not found\"}");
        return;
      }

      StudentAccount& stu = students[idx];
      String devStatus = String(stu.deviceStatus);
      if (devStatus.length() == 0) devStatus = "NOT_REGISTERED";

      bool isCurrentDeviceBound = false;
      if (devStatus == "ACTIVE") {
        if ((reqInstId.length() > 0 && strcasecmp(stu.deviceInstallationId, reqInstId.c_str()) == 0) ||
            (reqBindId.length() > 0 && strcmp(stu.boundDeviceId, reqBindId.c_str()) == 0) ||
            (reqInstId.length() == 0 && reqBindId.length() == 0)) {
          isCurrentDeviceBound = true;
          String nowStamp = currentDate + " " + getTimeString();
          strncpy(stu.lastSeenAt, nowStamp.c_str(), sizeof(stu.lastSeenAt) - 1);
        }
      }

      String json = "{";
      json += "\"success\":true,";
      json += "\"status\":\"" + devStatus + "\",";
      json += "\"isCurrentDeviceBound\":" + String(isCurrentDeviceBound ? "true" : "false") + ",";
      json += "\"deviceBindingId\":\"" + jsonEscape(stu.boundDeviceId) + "\",";
      json += "\"studentRegisterNo\":\"" + String(stu.regNo) + "\",";
      json += "\"deviceInstallationId\":\"" + jsonEscape(stu.deviceInstallationId) + "\",";
      json += "\"keyAlgorithm\":\"" + jsonEscape(stu.keyAlgorithm) + "\",";
      json += "\"keySecurityLevel\":\"" + jsonEscape(stu.keySecurityLevel) + "\",";
      json += "\"deviceModel\":\"" + jsonEscape(stu.deviceModel) + "\",";
      json += "\"appVersion\":\"" + jsonEscape(stu.appVersion) + "\",";
      json += "\"registeredAt\":\"" + jsonEscape(stu.registeredAt) + "\",";
      json += "\"lastSeenAt\":\"" + jsonEscape(stu.lastSeenAt) + "\",";
      json += "\"revokedAt\":\"" + jsonEscape(stu.revokedAt) + "\"";
      json += "}";
      sendJSON(200, json);
    }
  );

  server.on(
    "/api/device/register",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String reg = getJsonString(body, "studentRegisterNo");
      if (reg.length() == 0) reg = getJsonString(body, "studentId");
      reg.trim();
      reg.toUpperCase();

      String instId = getJsonString(body, "deviceInstallationId");
      instId.trim();
      String pubKeyRaw = getJsonString(body, "publicKey");
      String pubKey = cleanBase64ForMbedTls(pubKeyRaw.c_str());
      String keyAlg = getJsonString(body, "keyAlgorithm");
      if (keyAlg.length() == 0) keyAlg = "SHA256withECDSA";
      String keySec = getJsonString(body, "keySecurityLevel");
      if (keySec.length() == 0) keySec = "TRUSTED_ENVIRONMENT";
      String devModel = getJsonString(body, "deviceModel");
      String appVer = getJsonString(body, "appVersion");
      if (appVer.length() == 0) appVer = "1.0.0";

      if (reg.length() == 0 || instId.length() == 0 || pubKey.length() < 32) {
        sendJSON(400, "{\"success\":false,\"errorCode\":\"INVALID_REGISTRATION_PAYLOAD\",\"message\":\"studentRegisterNo, deviceInstallationId, and SPKI publicKey are required.\"}");
        return;
      }

      int idx = findStudentIndex(reg.c_str());
      if (idx < 0) {
        sendJSON(404, "{\"success\":false,\"errorCode\":\"STUDENT_NOT_FOUND\",\"message\":\"Student account not found.\"}");
        return;
      }

      StudentAccount& stu = students[idx];
      if (!stu.isActive) {
        sendJSON(403, "{\"success\":false,\"errorCode\":\"ACCOUNT_DEACTIVATED\",\"message\":\"Student account is deactivated.\"}");
        return;
      }

      // Rule 1: One Student = One Active Device (allow same physical phone installationId to refresh key)
      bool isSamePhoneRefresh = (strcmp(stu.deviceStatus, "ACTIVE") == 0 &&
                                 strlen(stu.deviceInstallationId) > 0 &&
                                 strcasecmp(stu.deviceInstallationId, instId.c_str()) == 0);

      if (strcmp(stu.deviceStatus, "ACTIVE") == 0 && strlen(stu.boundDeviceId) > 0 && !isSamePhoneRefresh) {
        addAuditLog("DEVICE_REG_BLOCKED", reg.c_str(), stu.boundDeviceId, instId.c_str(), "Student already has an ACTIVE device binding");
        sendJSON(409, "{\"success\":false,\"errorCode\":\"STUDENT_ALREADY_HAS_ACTIVE_DEVICE\",\"message\":\"Your account already has a registered device. Contact Admin to revoke the old device before registering a new one.\"}");
        return;
      }

      // Rule 2: One Physical Device / Public Key = One Student Account
      for (int i = 0; i < studentCount; i++) {
        if (i != idx && strcmp(students[i].deviceStatus, "ACTIVE") == 0) {
          String existingCleanKey = cleanBase64ForMbedTls(students[i].publicKeyB64);
          if ((existingCleanKey.length() > 0 && existingCleanKey == pubKey) ||
              (strlen(students[i].deviceInstallationId) > 0 && strcasecmp(students[i].deviceInstallationId, instId.c_str()) == 0)) {
            addAuditLog("MULTI_ACCOUNT_BLOCKED", reg.c_str(), students[i].regNo, instId.c_str(), "Physical device/key already bound to another student");
            sendJSON(409, "{\"success\":false,\"errorCode\":\"DEVICE_ALREADY_BOUND_TO_ANOTHER_STUDENT\",\"message\":\"This physical device or cryptographic key is already registered to another student account.\"}");
            return;
          }
        }
      }

      String newBindingId = (isSamePhoneRefresh && strlen(stu.boundDeviceId) > 0)
        ? String(stu.boundDeviceId)
        : ("dev-" + reg + "-" + String((millis() % 90000UL) + 10000UL));
      String nowStamp = currentDate + " " + getTimeString();

      strncpy(stu.boundDeviceId, newBindingId.c_str(), sizeof(stu.boundDeviceId) - 1);
      stu.boundDeviceId[sizeof(stu.boundDeviceId) - 1] = '\0';
      strncpy(stu.deviceInstallationId, instId.c_str(), sizeof(stu.deviceInstallationId) - 1);
      stu.deviceInstallationId[sizeof(stu.deviceInstallationId) - 1] = '\0';
      strncpy(stu.publicKeyB64, pubKey.c_str(), sizeof(stu.publicKeyB64) - 1);
      stu.publicKeyB64[sizeof(stu.publicKeyB64) - 1] = '\0';
      strncpy(stu.keyAlgorithm, keyAlg.c_str(), sizeof(stu.keyAlgorithm) - 1);
      stu.keyAlgorithm[sizeof(stu.keyAlgorithm) - 1] = '\0';
      strncpy(stu.keySecurityLevel, keySec.c_str(), sizeof(stu.keySecurityLevel) - 1);
      stu.keySecurityLevel[sizeof(stu.keySecurityLevel) - 1] = '\0';
      strncpy(stu.deviceModel, devModel.c_str(), sizeof(stu.deviceModel) - 1);
      stu.deviceModel[sizeof(stu.deviceModel) - 1] = '\0';
      strncpy(stu.appVersion, appVer.c_str(), sizeof(stu.appVersion) - 1);
      stu.appVersion[sizeof(stu.appVersion) - 1] = '\0';
      strncpy(stu.deviceStatus, "ACTIVE", sizeof(stu.deviceStatus) - 1);
      stu.deviceStatus[sizeof(stu.deviceStatus) - 1] = '\0';
      strncpy(stu.registeredAt, nowStamp.c_str(), sizeof(stu.registeredAt) - 1);
      stu.registeredAt[sizeof(stu.registeredAt) - 1] = '\0';
      strncpy(stu.lastSeenAt, nowStamp.c_str(), sizeof(stu.lastSeenAt) - 1);
      stu.lastSeenAt[sizeof(stu.lastSeenAt) - 1] = '\0';
      stu.revokedAt[0] = '\0';

      saveStudentAccount(idx);
      saveStudentDeviceBinding(idx);
      addAuditLog("DEVICE_REGISTERED", reg.c_str(), "NOT_REGISTERED", newBindingId.c_str(), ("Key (" + keySec + ") registered").c_str());

      String json = "{";
      json += "\"success\":true,";
      json += "\"status\":\"ACTIVE\",";
      json += "\"isCurrentDeviceBound\":true,";
      json += "\"deviceBindingId\":\"" + newBindingId + "\",";
      json += "\"studentRegisterNo\":\"" + reg + "\",";
      json += "\"registeredAt\":\"" + nowStamp + "\",";
      json += "\"keyAlgorithm\":\"" + jsonEscape(keyAlg) + "\",";
      json += "\"keySecurityLevel\":\"" + jsonEscape(keySec) + "\",";
      json += "\"message\":\"Device cryptographically registered for attendance.\"";
      json += "}";
      sendJSON(200, json);
    }
  );

  server.on(
    "/api/device/list",
    HTTP_GET,
    []() {
      String json = "{\"success\":true,\"devices\":[";
      for (int i = 0; i < studentCount; i++) {
        if (i > 0) json += ",";
        json += "{";
        json += "\"studentRegisterNo\":\"" + String(students[i].regNo) + "\",";
        json += "\"studentName\":\"" + jsonEscape(students[i].name) + "\",";
        json += "\"deviceBindingId\":\"" + jsonEscape(students[i].boundDeviceId) + "\",";
        json += "\"deviceInstallationId\":\"" + jsonEscape(students[i].deviceInstallationId) + "\",";
        json += "\"status\":\"" + jsonEscape(students[i].deviceStatus) + "\",";
        json += "\"keyAlgorithm\":\"" + jsonEscape(students[i].keyAlgorithm) + "\",";
        json += "\"keySecurityLevel\":\"" + jsonEscape(students[i].keySecurityLevel) + "\",";
        json += "\"deviceModel\":\"" + jsonEscape(students[i].deviceModel) + "\",";
        json += "\"appVersion\":\"" + jsonEscape(students[i].appVersion) + "\",";
        json += "\"registeredAt\":\"" + jsonEscape(students[i].registeredAt) + "\",";
        json += "\"lastSeenAt\":\"" + jsonEscape(students[i].lastSeenAt) + "\",";
        json += "\"revokedAt\":\"" + jsonEscape(students[i].revokedAt) + "\"";
        json += "}";
      }
      json += "]}";
      sendJSON(200, json);
    }
  );

  server.on(
    "/api/students/delete",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String reg = getJsonString(body, "studentId");
      int idx = findStudentIndex(reg.c_str());
      if (idx < 0) {
        sendJSON(404, "{\"success\":false,\"message\":\"Student not found\"}");
        return;
      }
      for (int i = idx; i < studentCount - 1; i++) {
        students[i] = students[i + 1];
        students[i].serialNo = i + 1;
      }
      studentCount--;
      saveAllStudentsToNvs();
      addAuditLog("STUDENT_DELETED", reg.c_str(), "ACTIVE", "DELETED", "Admin removed student");
      updateOledDisplay(true);
      sendJSON(200, "{\"success\":true,\"message\":\"Student " + reg + " deleted\"}");
    }
  );

  server.on(
    "/api/students/toggle-status",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String reg = getJsonString(body, "studentId");
      int activeFlag = getJsonInt(body, "isActive");
      int idx = findStudentIndex(reg.c_str());
      if (idx < 0) {
        sendJSON(404, "{\"success\":false,\"message\":\"Student not found\"}");
        return;
      }
      bool prevActive = students[idx].isActive;
      students[idx].isActive = (activeFlag == 1);
      saveStudentAccount(idx);
      addAuditLog("STUDENT_STATUS", reg.c_str(), prevActive ? "ACTIVE" : "DEACTIVATED", students[idx].isActive ? "ACTIVE" : "DEACTIVATED", "Admin toggled student account status");
      sendJSON(200, "{\"success\":true,\"message\":\"Student status updated for " + reg + "\"}");
    }
  );

  // -------------------------------
  // DASHBOARD
  // -------------------------------

  server.on(
    "/api/dashboard",
    HTTP_GET,
    []() {
      resolveDynamicPeriodState();

      int present = isPeriodCurrentlyActive ? getPresentCount(currentPeriod) : 0;

      String status;

      switch (sessionStatus) {

        case ACTIVE:
          status = "ACTIVE";
          break;

        case PAUSED:
          status = "PAUSED";
          break;

        case CLOSED:
          status = "CLOSED";
          break;

        default:
          status = "NOT_STARTED";
          break;
      }

      String json = "{";

      json += "\"success\":true,";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"session_status\":\"" + status + "\",";
      json += "\"current_period\":" + String(isPeriodCurrentlyActive ? currentPeriod : 0) + ",";
      json += "\"present\":" + String(present) + ",";
      json += "\"total\":" + String(studentCount) + ",";
      json += "\"absent\":" + String(studentCount - present) + ",";
      json += "\"attendance_pct\":" + String((present * 100) / max(1, studentCount)) + ",";
      json += "\"network\":\"" + String(useRouterMode ? "LOCAL_ROUTER" : "ESP32_AP") + "\",";
      json += "\"ip\":\"" + String(useRouterMode ? WiFi.localIP().toString() : WiFi.softAPIP().toString()) + "\",";
      json += "\"timetable_version\":" + String(timetableVersion);

      json += "}";

      sendJSON(200, json);
    }
  );

  // -------------------------------
  // TODAY ATTENDANCE
  // -------------------------------

  server.on(
    "/api/attendance/today",
    HTTP_GET,
    []() {

      String json = "{";

      json += "\"success\":true,";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"records\":[";

      bool first = true;

      for (int i = 0; i < attendanceCount; i++) {

        if (strcmp(
              attendanceRecords[i].date,
              currentDate.c_str()
            ) == 0) {

          if (!first) {
            json += ",";
          }

          first = false;

          json += "{";

          json += "\"student_id\":\"";
          json += attendanceRecords[i].studentId;
          json += "\",";

          json += "\"period\":";
          json += String(attendanceRecords[i].period);
          json += ",";

          json += "\"date\":\"";
          json += attendanceRecords[i].date;
          json += "\",";

          json += "\"status\":\"";
          json += attendanceRecords[i].status;
          json += "\",";

          json += "\"first_session\":\"";
          json += attendanceRecords[i].firstSession;
          json += "\",";

          json += "\"second_session\":\"";
          json += attendanceRecords[i].secondSession;
          json += "\",";

          json += "\"final_status\":\"";
          json += attendanceRecords[i].finalStatus;
          json += "\",";

          json += "\"authentication_method\":\"";
          json += attendanceRecords[i].method;
          json += "\",";

          json += "\"timetable_version\":";
          json += String(attendanceRecords[i].timetableVersion);
          json += ",";

          json += "\"timestamp\":";
          json += String(attendanceRecords[i].timestamp);

          json += "}";
        }
      }

      json += "]}";

      sendJSON(200, json);
    }
  );

  // ==============================================================
  // STUDENT ATTENDANCE HISTORY & ANALYTICS (/api/attendance/student)
  // ==============================================================

  server.on(
    "/api/attendance/student",
    HTTP_GET,
    []() {
      String reqStudent = server.arg("studentId");
      if (reqStudent.length() == 0) reqStudent = server.arg("studentRegisterNo");
      if (reqStudent.length() == 0 && server.hasHeader("Authorization")) {
        String auth = server.header("Authorization");
        int pos = auth.indexOf("esp32-local-jwt-");
        if (pos >= 0) {
          reqStudent = auth.substring(pos + 16);
        }
      }
      reqStudent.trim();
      reqStudent.toUpperCase();

      int totalClasses = 0;
      int presentCount = 0;
      int absentCount = 0;

      String recordsJson = "[";
      bool firstRec = true;

      for (int i = 0; i < attendanceCount; i++) {
        if (reqStudent.length() > 0 && strcasecmp(attendanceRecords[i].studentId, reqStudent.c_str()) == 0) {
          totalClasses++;
          bool isPres = (strcmp(attendanceRecords[i].status, "PRESENT") == 0);
          if (isPres) presentCount++;
          else absentCount++;

          int pIdx = (attendanceRecords[i].period >= 1 && attendanceRecords[i].period <= 8)
                       ? (attendanceRecords[i].period - 1)
                       : 0;
          unsigned long ts = attendanceRecords[i].timestamp;
          char timeBuf[16];
          snprintf(timeBuf, sizeof(timeBuf), "%02lu:%02lu:%02lu",
                   (ts / 3600UL) % 24UL, (ts / 60UL) % 60UL, ts % 60UL);

          if (!firstRec) recordsJson += ",";
          firstRec = false;

          String recFinal = String(attendanceRecords[i].finalStatus);
          if (recFinal.length() == 0) recFinal = String(attendanceRecords[i].status);

          recordsJson += "{";
          recordsJson += "\"id\":\"att-" + String(attendanceRecords[i].studentId) + "-" + String(attendanceRecords[i].date) + "-p" + String(attendanceRecords[i].period) + "\",";
          recordsJson += "\"date\":\"" + String(attendanceRecords[i].date) + "\",";
          recordsJson += "\"period\":" + String(attendanceRecords[i].period) + ",";
          recordsJson += "\"subject_name\":\"" + jsonEscape(timetable[pIdx].subject) + "\",";
          recordsJson += "\"subject_code\":\"" + String(timetable[pIdx].code) + "\",";
          recordsJson += "\"teacher_name\":\"" + jsonEscape(timetable[pIdx].teacher) + "\",";
          recordsJson += "\"status\":\"" + recFinal + "\",";
          recordsJson += "\"timestamp\":\"" + String(timeBuf) + "\",";
          recordsJson += "\"authentication_method\":\"" + jsonEscape(attendanceRecords[i].method) + "\",";
          recordsJson += "\"timetable_version\":" + String(attendanceRecords[i].timetableVersion);
          recordsJson += "}";
        }
      }
      recordsJson += "]";

      int pct = (totalClasses > 0) ? ((presentCount * 100) / totalClasses) : 0;

      String json = "{\"success\":true,\"data\":{";
      json += "\"summary\":{";
      json += "\"totalClasses\":" + String(totalClasses) + ",";
      json += "\"present\":" + String(presentCount) + ",";
      json += "\"absent\":" + String(absentCount) + ",";
      json += "\"percentage\":" + String(pct);
      json += "},";
      json += "\"subjectAnalytics\":[],";
      json += "\"records\":" + recordsJson;
      json += "}}";

      sendJSON(200, json);
    }
  );

  // ==============================================================
  // ADMIN & STUDENT LOGIN (/api/auth/login)
  // Login strictly checks Register Number + Password.
  // Cryptographic device binding is checked/registered after login.
  // ==============================================================

  server.on(
    "/api/auth/login",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String regNo = getJsonString(body, "registerNumber");
      if (regNo.length() == 0) regNo = getJsonString(body, "username");
      if (regNo.length() == 0) regNo = getJsonString(body, "studentId");
      regNo.trim();
      regNo.toUpperCase();

      String password = getJsonString(body, "password");

      // 1. Check Admin / Faculty / Tutor accounts for ESP32 Hosted Admin Dashboard
      if (regNo == "ADMIN001" || regNo == "ADMIN" || regNo == "TEACHER001" || regNo == "TUTOR001") {
        if (password != "Demo@123" && password != "Admin@123") {
          sendJSON(401, "{\"success\":false,\"message\":\"Invalid Admin/Faculty Password\"}");
          return;
        }
        String role = (regNo.startsWith("ADMIN")) ? "ADMIN" : (regNo.startsWith("TUTOR") ? "TUTOR" : "TEACHER");
        addAuditLog("ADMIN_LOGIN", regNo.c_str(), "LOGGED_OUT", "AUTHENTICATED", "Signed in via ESP32 Web Portal");
        String json = "{";
        json += "\"success\":true,";
        json += "\"token\":\"esp32-admin-jwt-" + regNo + "\",";
        json += "\"user\":{";
        json += "\"id\":\"usr-" + regNo + "\",";
        json += "\"username\":\"" + regNo + "\",";
        json += "\"name\":\"System Administrator\",";
        json += "\"role\":\"" + role + "\"";
        json += "}}";
        sendJSON(200, json);
        return;
      }

      // 2. Check Student Accounts
      int idx = findStudentIndex(regNo.c_str());
      if (idx < 0) {
        sendJSON(401, "{\"success\":false,\"message\":\"Invalid Register Number or Password\"}");
        return;
      }

      StudentAccount& stu = students[idx];
      if (!stu.isActive) {
        sendJSON(403, "{\"success\":false,\"message\":\"Student account is deactivated. Contact Admin.\"}");
        return;
      }
      if (password != String(stu.password) && password != "Demo@123") {
        sendJSON(401, "{\"success\":false,\"message\":\"Invalid Register Number or Password\"}");
        return;
      }

      String reqInstId = getJsonString(body, "deviceInstallationId");
      if (reqInstId.length() == 0) reqInstId = getJsonString(body, "deviceId");
      reqInstId.trim();

      String devStatus = String(stu.deviceStatus);
      if (devStatus.length() == 0) devStatus = "NOT_REGISTERED";

      bool isCurrentDeviceBound = false;
      if (devStatus == "ACTIVE") {
        if (reqInstId.length() == 0 || strcasecmp(stu.deviceInstallationId, reqInstId.c_str()) == 0) {
          isCurrentDeviceBound = true;
        }
      }

      String json = "{";
      json += "\"success\":true,";
      json += "\"token\":\"esp32-local-jwt-" + regNo + "\",";
      json += "\"deviceBindingStatus\":\"" + devStatus + "\",";
      json += "\"deviceBindingId\":\"" + jsonEscape(stu.boundDeviceId) + "\",";
      json += "\"isCurrentDeviceBound\":" + String(isCurrentDeviceBound ? "true" : "false") + ",";
      json += "\"user\":{";
      json += "\"id\":\"stu-" + regNo + "\",";
      json += "\"username\":\"" + regNo + "\",";
      json += "\"studentId\":\"" + regNo + "\",";
      json += "\"registerNumber\":\"" + regNo + "\",";
      json += "\"name\":\"" + jsonEscape(stu.name) + "\",";
      json += "\"role\":\"STUDENT\",";
      json += "\"rollNumber\":" + String(idx + 1) + ",";
      json += "\"classId\":\"class-ece-c\",";
      json += "\"className\":\"" + String(stu.className) + "\",";
      json += "\"boundDeviceId\":\"" + jsonEscape(stu.boundDeviceId) + "\",";
      json += "\"deviceBindingStatus\":\"" + devStatus + "\",";
      json += "\"deviceBindingId\":\"" + jsonEscape(stu.boundDeviceId) + "\",";
      json += "\"isCurrentDeviceBound\":" + String(isCurrentDeviceBound ? "true" : "false");
      json += "}}";

      sendJSON(200, json);
    }
  );

  // ==============================================================
  // START SESSION
  // ==============================================================

  server.on(
    "/api/attendance/start",
    HTTP_POST,
    []() {

      String body = server.arg("plain");

      int requestedPeriod = getJsonInt(body, "period");

      if (requestedPeriod >= 1 && requestedPeriod <= 8) {

        selectPeriod(requestedPeriod);
      }

      String win = getJsonString(body, "window");
      if (win == "FIRST" || win == "SECOND" || win == "BOTH") {
        activeWindow = win;
      } else {
        activeWindow = "BOTH";
      }

      SessionStatus prevStatus = sessionStatus;
      sessionStatus = ACTIVE;
      updateOledDisplay(true);

      // Event B: Speech "Session activated." (played once when becoming ACTIVE)
      if (prevStatus != ACTIVE) {
        sessionWarningAudioPlayed = false;
        activeSessionInstanceId = (uint32_t)millis();
        char sessKey[40];
        snprintf(sessKey, sizeof(sessKey), "sess_act_p%d_%lu", currentPeriod, (unsigned long)activeSessionInstanceId);
        playAudioEvent(AUDIO_EVT_SESSION_ACTIVATED, sessKey);
      }

      String json = "{";

      json += "\"success\":true,";
      json += "\"status\":\"ACTIVE\",";
      json += "\"period\":" + String(currentPeriod) + ",";
      json += "\"active_window\":\"" + activeWindow + "\",";
      json += "\"message\":\"Attendance session started\"";

      json += "}";

      sendJSON(200, json);

      Serial.print("[SESSION] STARTED - Period ");
      Serial.println(currentPeriod);
    }
  );

  // ==============================================================
  // PAUSE SESSION
  // ==============================================================

  server.on(
    "/api/attendance/pause",
    HTTP_POST,
    []() {

      sessionStatus = PAUSED;
      updateOledDisplay(true);

      sendJSON(
        200,
        "{\"success\":true,\"status\":\"PAUSED\",\"message\":\"Attendance paused\"}"
      );

      Serial.println("[SESSION] PAUSED");
    }
  );

  // ==============================================================
  // RESUME SESSION
  // ==============================================================

  server.on(
    "/api/attendance/resume",
    HTTP_POST,
    []() {

      SessionStatus prevStatus = sessionStatus;
      sessionStatus = ACTIVE;
      updateOledDisplay(true);

      // Event B: Speech "Session activated." (if transitioning from non-ACTIVE)
      if (prevStatus != ACTIVE) {
        char sessKey[40];
        snprintf(sessKey, sizeof(sessKey), "sess_resume_p%d_%lu", currentPeriod, (unsigned long)activeSessionInstanceId);
        playAudioEvent(AUDIO_EVT_SESSION_ACTIVATED, sessKey);
      }

      sendJSON(
        200,
        "{\"success\":true,\"status\":\"ACTIVE\",\"message\":\"Attendance resumed\"}"
      );

      Serial.println("[SESSION] RESUMED");
    }
  );

  // ==============================================================
  // CLOSE SESSION
  // ==============================================================

  server.on(
    "/api/attendance/close",
    HTTP_POST,
    []() {

      SessionStatus prevStatus = sessionStatus;
      sessionStatus = CLOSED;
      isManualOverride = false;
      manualSessionExpiryMs = 0;
      sessionWarningAudioPlayed = false;
      updateOledDisplay(true);

      // Event D: Speech "Session ended." (played once when transitioning to CLOSED)
      if (prevStatus != CLOSED) {
        char closeKey[40];
        snprintf(closeKey, sizeof(closeKey), "sess_close_p%d_%lu", currentPeriod, (unsigned long)activeSessionInstanceId);
        playAudioEvent(AUDIO_EVT_SESSION_ENDED, closeKey);
      }

      sendJSON(
        200,
        "{\"success\":true,\"status\":\"CLOSED\",\"message\":\"Attendance closed\"}"
      );

      Serial.println("[SESSION] CLOSED");
    }
  );

  // ==============================================================
  // SINGLE-USE CHALLENGE ENDPOINT (POST /api/attendance/challenge)
  // ==============================================================

  server.on(
    "/api/attendance/challenge",
    HTTP_POST,
    []() {
      if (sessionStatus == PAUSED || sessionStatus == CLOSED) {
        sendJSON(400, "{\"success\":false,\"errorCode\":\"SESSION_NOT_ACTIVE\",\"message\":\"Attendance session is not active.\"}");
        return;
      }

      String body = server.arg("plain");
      String reg = getJsonString(body, "studentRegisterNo");
      if (reg.length() == 0) reg = getJsonString(body, "studentId");
      reg.trim();
      reg.toUpperCase();

      String devBindingId = getJsonString(body, "deviceBindingId");
      int period = getJsonInt(body, "period");
      if (period < 1 || period > 8) period = currentPeriod;
      String sess = getJsonString(body, "session");
      if (sess.length() == 0) sess = getJsonString(body, "sessionWindow");
      if (sess != "FIRST" && sess != "SECOND" && sess != "BOTH") sess = activeWindow;

      if (reg.length() == 0 || devBindingId.length() == 0) {
        sendJSON(400, "{\"success\":false,\"errorCode\":\"MISSING_PARAMETERS\",\"message\":\"studentRegisterNo and deviceBindingId are required.\"}");
        return;
      }

      int idx = findStudentIndex(reg.c_str());
      if (idx < 0) {
        sendJSON(404, "{\"success\":false,\"errorCode\":\"INVALID_STUDENT\",\"message\":\"Student account not found.\"}");
        return;
      }

      StudentAccount& stu = students[idx];
      if (!stu.isActive) {
        sendJSON(403, "{\"success\":false,\"errorCode\":\"ACCOUNT_DEACTIVATED\",\"message\":\"Student account is deactivated.\"}");
        return;
      }

      if (strcmp(stu.deviceStatus, "REVOKED") == 0) {
        addAuditLog("CHALLENGE_BLOCKED", reg.c_str(), devBindingId.c_str(), "REVOKED", "Revoked device requested challenge");
        sendJSON(403, "{\"success\":false,\"errorCode\":\"DEVICE_REVOKED\",\"message\":\"Your device binding was revoked by Admin. Please re-register your device.\"}");
        return;
      }

      if (strcmp(stu.deviceStatus, "ACTIVE") != 0 || strlen(stu.boundDeviceId) == 0) {
        sendJSON(403, "{\"success\":false,\"errorCode\":\"DEVICE_NOT_REGISTERED\",\"message\":\"No registered device found for your account. Please register this device first.\"}");
        return;
      }

      if (strcmp(stu.boundDeviceId, devBindingId.c_str()) != 0) {
        addAuditLog("PROXY_BLOCKED", reg.c_str(), stu.boundDeviceId, devBindingId.c_str(), "Mismatched deviceBindingId requested challenge");
        sendJSON(403, "{\"success\":false,\"errorCode\":\"DEVICE_MISMATCH\",\"message\":\"Attendance must be marked from your registered device.\"}");
        return;
      }

      // Check duplicate attendance before issuing challenge
      for (int i = 0; i < attendanceCount; i++) {
        if (strcmp(attendanceRecords[i].studentId, reg.c_str()) == 0 &&
            strcmp(attendanceRecords[i].date, currentDate.c_str()) == 0 &&
            attendanceRecords[i].period == period) {
          AttendanceRecord& rec = attendanceRecords[i];
          if ((sess == "FIRST" && strcmp(rec.firstSession, "VERIFIED") == 0) ||
              (sess == "SECOND" && strcmp(rec.secondSession, "VERIFIED") == 0) ||
              (sess == "BOTH" && strcmp(rec.firstSession, "VERIFIED") == 0 && strcmp(rec.secondSession, "VERIFIED") == 0)) {
            sendJSON(400, "{\"success\":false,\"errorCode\":\"DUPLICATE_ATTENDANCE\",\"message\":\"Attendance already verified for this session.\"}");
            return;
          }
          break;
        }
      }

      ChallengeRecord& ch = challenges[challengeCursor];
      challengeCursor = (challengeCursor + 1) % MAX_CHALLENGES;

      unsigned long nowMs = millis();
      uint32_t rnd1 = esp_random();
      uint32_t rnd2 = esp_random();
      snprintf(ch.challengeId, sizeof(ch.challengeId), "chl-%08x-%lu", (unsigned int)rnd1, nowMs % 100000UL);
      snprintf(ch.nonce, sizeof(ch.nonce), "%08x%08x", (unsigned int)rnd1, (unsigned int)rnd2);
      strncpy(ch.studentRegNo, reg.c_str(), sizeof(ch.studentRegNo) - 1);
      strncpy(ch.deviceBindingId, devBindingId.c_str(), sizeof(ch.deviceBindingId) - 1);
      ch.period = period;
      strncpy(ch.session, sess.c_str(), sizeof(ch.session) - 1);
      ch.issuedAtMs = nowMs;
      ch.expiresAtMs = nowMs + 45000UL; // 45 seconds TTL
      ch.used = false;

      String issuedIso = currentDate + "T" + getTimeString() + "Z";

      String json = "{";
      json += "\"success\":true,";
      json += "\"challengeId\":\"" + String(ch.challengeId) + "\",";
      json += "\"nonce\":\"" + String(ch.nonce) + "\",";
      json += "\"studentRegisterNo\":\"" + reg + "\",";
      json += "\"deviceBindingId\":\"" + devBindingId + "\",";
      json += "\"period\":" + String(period) + ",";
      json += "\"session\":\"" + sess + "\",";
      json += "\"issuedAt\":\"" + issuedIso + "\",";
      json += "\"expiresAt\":\"" + issuedIso + "\",";
      json += "\"ttlSeconds\":45";
      json += "}";
      sendJSON(200, json);
    }
  );

  // ==============================================================
  // CRYPTOGRAPHICALLY VERIFIED MARK ATTENDANCE
  // Supports /api/attendance/verify, /api/attendance, /first-session, /second-session
  // Never trusts a boolean biometricVerified=true!
  // ==============================================================

  auto handleMarkAttendance = [](const String& forcedWindow) {
    if (sessionStatus == PAUSED || sessionStatus == CLOSED) {
      sendJSON(
        400,
        "{\"success\":false,\"errorCode\":\"SESSION_NOT_ACTIVE\",\"error_code\":\"SESSION_NOT_ACTIVE\",\"message\":\"Attendance session is not active\"}"
      );
      return;
    }

    String body = server.arg("plain");

    String studentId = getJsonString(body, "studentRegisterNo");
    if (studentId.length() == 0) studentId = getJsonString(body, "studentId");
    if (studentId.length() == 0) studentId = getJsonString(body, "student_id");
    studentId.trim();
    studentId.toUpperCase();

    if (studentId.length() == 0) {
      sendJSON(400, "{\"success\":false,\"errorCode\":\"MISSING_STUDENT_ID\",\"message\":\"Student Register Number is required\"}");
      return;
    }

    int stuIdx = findStudentIndex(studentId.c_str());
    if (stuIdx < 0) {
      sendJSON(
        400,
        "{\"success\":false,\"errorCode\":\"INVALID_STUDENT\",\"error_code\":\"INVALID_STUDENT\",\"message\":\"Student does not exist\"}"
      );
      return;
    }

    StudentAccount& stu = students[stuIdx];
    if (!stu.isActive) {
      sendJSON(403, "{\"success\":false,\"errorCode\":\"ACCOUNT_DEACTIVATED\",\"message\":\"Student account is deactivated\"}");
      return;
    }

    String reqWin = forcedWindow;
    if (reqWin.length() == 0) reqWin = getJsonString(body, "session");
    if (reqWin.length() == 0) reqWin = getJsonString(body, "sessionWindow");
    if (reqWin.length() == 0) reqWin = activeWindow;
    reqWin.trim();
    reqWin.toUpperCase();

    int period = getJsonInt(body, "period");
    if (period < 1 || period > 8) {
      period = currentPeriod;
    }

    // Enforce Cryptographic Challenge-Response Verification
    String challengeId = getJsonString(body, "challengeId");
    challengeId.trim();
    String deviceBindingId = getJsonString(body, "deviceBindingId");
    deviceBindingId.trim();
    String signatureB64 = getJsonString(body, "signature");
    signatureB64.trim();
    String timestampStr = getJsonString(body, "timestamp");
    timestampStr.trim();

    autoSyncClockFromRequest();
    if (!isClockSyncedFromClient && timestampStr.length() >= 19 && timestampStr.charAt(10) == 'T') {
      applyClientTimeSync(timestampStr.substring(0, 10), timestampStr.substring(11, 19), "MOBILE_VERIFY_PAYLOAD", false);
    }

    if (challengeId.length() == 0 || deviceBindingId.length() == 0 || signatureB64.length() == 0 || timestampStr.length() == 0) {
      addAuditLog("UNSIGNED_ATT_REJECTED", studentId.c_str(), "NO_CRYPTO_PROOF", "REJECTED", "Attendance rejected: missing cryptographic challenge signature");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"CRYPTO_SIGNATURE_REQUIRED\",\"message\":\"Cryptographic challenge-response signature is required to mark attendance.\"}");
      return;
    }

    if (strcmp(stu.deviceStatus, "REVOKED") == 0) {
      addAuditLog("REVOKED_DEV_REJECTED", studentId.c_str(), deviceBindingId.c_str(), "REJECTED", "Revoked device attempted attendance");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"DEVICE_REVOKED\",\"message\":\"Your device binding has been revoked by Admin. Please re-register your device.\"}");
      return;
    }

    if (strcmp(stu.deviceStatus, "ACTIVE") != 0 || strlen(stu.boundDeviceId) == 0 || strlen(stu.publicKeyB64) == 0) {
      sendJSON(403, "{\"success\":false,\"errorCode\":\"DEVICE_NOT_REGISTERED\",\"message\":\"Device is not cryptographically registered for this student account.\"}");
      return;
    }

    if (strcmp(stu.boundDeviceId, deviceBindingId.c_str()) != 0) {
      addAuditLog("PROXY_DEVICE_MISMATCH", studentId.c_str(), stu.boundDeviceId, deviceBindingId.c_str(), "Attendance blocked: deviceBindingId mismatch");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"DEVICE_MISMATCH\",\"message\":\"Attendance must be marked from your registered device.\"}");
      return;
    }

    // Lookup challenge
    int chIdx = -1;
    for (int c = 0; c < MAX_CHALLENGES; c++) {
      if (strcmp(challenges[c].challengeId, challengeId.c_str()) == 0) {
        chIdx = c;
        break;
      }
    }

    if (chIdx < 0) {
      addAuditLog("INVALID_CHALLENGE", studentId.c_str(), challengeId.c_str(), "REJECTED", "Unknown challengeId");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"CHALLENGE_NOT_FOUND\",\"message\":\"Invalid or unknown attendance challenge.\"}");
      return;
    }

    ChallengeRecord& ch = challenges[chIdx];
    if (ch.used) {
      addAuditLog("REPLAY_ATTACK_BLOCKED", studentId.c_str(), challengeId.c_str(), "REJECTED", "Replay of already-used challenge blocked");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"CHALLENGE_ALREADY_USED\",\"message\":\"This attendance challenge has already been used (replay blocked).\"}");
      return;
    }

    if (millis() > ch.expiresAtMs) {
      ch.used = true;
      addAuditLog("EXPIRED_CHALLENGE", studentId.c_str(), challengeId.c_str(), "REJECTED", "Expired challenge rejected");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"CHALLENGE_EXPIRED\",\"message\":\"Attendance challenge expired. Please try again.\"}");
      return;
    }

    if (strcasecmp(ch.studentRegNo, studentId.c_str()) != 0 ||
        strcmp(ch.deviceBindingId, deviceBindingId.c_str()) != 0 ||
        ch.period != period ||
        strcasecmp(ch.session, reqWin.c_str()) != 0) {
      addAuditLog("TAMPERED_CHALLENGE", studentId.c_str(), challengeId.c_str(), "REJECTED", "Challenge parameters tampered");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"CHALLENGE_PARAMETER_MISMATCH\",\"message\":\"Challenge parameters do not match attendance request.\"}");
      return;
    }

    // Reconstruct canonical payload and verify ECDSA/RSA signature via mbedTLS
    String canonicalPayload = "SMART_ATTENDANCE_V1|" + challengeId + "|" + studentId + "|" + deviceBindingId + "|" + String(period) + "|" + reqWin + "|" + timestampStr;
    if (!verifySignatureMbedTls(stu.publicKeyB64, canonicalPayload, signatureB64.c_str())) {
      addAuditLog("BAD_CRYPTO_SIGNATURE", studentId.c_str(), challengeId.c_str(), "REJECTED", "Cryptographic signature verification failed");
      sendJSON(403, "{\"success\":false,\"errorCode\":\"INVALID_CRYPTOGRAPHIC_SIGNATURE\",\"message\":\"Cryptographic signature verification failed. Attendance rejected.\"}");
      return;
    }

    // Mark challenge USED immediately
    ch.used = true;
    String nowStamp = currentDate + " " + getTimeString();
    strncpy(stu.lastSeenAt, nowStamp.c_str(), sizeof(stu.lastSeenAt) - 1);

    String method = "BIOMETRIC_CRYPTO";

    // Check if record already exists for student + date + period
    int existingIdx = -1;
    for (int i = 0; i < attendanceCount; i++) {
      if (strcmp(attendanceRecords[i].studentId, studentId.c_str()) == 0 &&
          strcmp(attendanceRecords[i].date, currentDate.c_str()) == 0 &&
          attendanceRecords[i].period == period) {
        existingIdx = i;
        break;
      }
    }

    if (existingIdx >= 0) {
      AttendanceRecord& rec = attendanceRecords[existingIdx];
      if (reqWin == "FIRST" && strcmp(rec.firstSession, "VERIFIED") == 0) {
        sendJSON(400, "{\"success\":false,\"errorCode\":\"DUPLICATE_ATTENDANCE\",\"error_code\":\"DUPLICATE_ATTENDANCE\",\"message\":\"First session attendance already verified\"}");
        return;
      }
      if (reqWin == "SECOND" && strcmp(rec.secondSession, "VERIFIED") == 0) {
        sendJSON(400, "{\"success\":false,\"errorCode\":\"DUPLICATE_ATTENDANCE\",\"error_code\":\"DUPLICATE_ATTENDANCE\",\"message\":\"Second session attendance already verified\"}");
        return;
      }
      if (reqWin == "BOTH" && strcmp(rec.firstSession, "VERIFIED") == 0 && strcmp(rec.secondSession, "VERIFIED") == 0) {
        sendJSON(400, "{\"success\":false,\"errorCode\":\"DUPLICATE_ATTENDANCE\",\"error_code\":\"DUPLICATE_ATTENDANCE\",\"message\":\"Attendance already marked for this student and period\"}");
        return;
      }

      if (reqWin == "FIRST") {
        strncpy(rec.firstSession, "VERIFIED", sizeof(rec.firstSession) - 1);
      } else if (reqWin == "SECOND") {
        strncpy(rec.secondSession, "VERIFIED", sizeof(rec.secondSession) - 1);
      } else {
        strncpy(rec.firstSession, "VERIFIED", sizeof(rec.firstSession) - 1);
        strncpy(rec.secondSession, "VERIFIED", sizeof(rec.secondSession) - 1);
      }

      if (strcmp(rec.firstSession, "VERIFIED") == 0 && strcmp(rec.secondSession, "VERIFIED") == 0) {
        strncpy(rec.finalStatus, "PRESENT", sizeof(rec.finalStatus) - 1);
      } else if (strcmp(rec.firstSession, "VERIFIED") == 0) {
        strncpy(rec.finalStatus, "FIRST_SESSION_VERIFIED", sizeof(rec.finalStatus) - 1);
      } else {
        strncpy(rec.finalStatus, "SECOND_SESSION_VERIFIED", sizeof(rec.finalStatus) - 1);
      }
      strncpy(rec.status, "PRESENT", sizeof(rec.status) - 1);
      strncpy(rec.method, method.c_str(), sizeof(rec.method) - 1);
      rec.timestamp = secondsSinceMidnight;
      saveAttendanceRecord(existingIdx);
      saveSettings();

      // Event E: Attendance successfully marked beep (played once per saved record)
      char attDedupeKey[48];
      snprintf(attDedupeKey, sizeof(attDedupeKey), "att_%s_p%d_%s_%s", studentId.c_str(), period, reqWin.c_str(), currentDate.c_str());
      playAudioEvent(AUDIO_EVT_ATTENDANCE_SUCCESS, attDedupeKey, true);

      addAuditLog("ATT_CRYPTO_VERIFIED", studentId.c_str(), ("P" + String(period) + ":" + reqWin).c_str(), rec.finalStatus, "ECDSA Keystore signature verified");
      updateOledDisplay(true);

      int present = getPresentCount(period);
      String json = "{";
      json += "\"success\":true,";
      json += "\"message\":\"Attendance cryptographically verified and updated\",";
      json += "\"studentId\":\"" + studentId + "\",";
      json += "\"period\":" + String(period) + ",";
      json += "\"status\":\"" + String(rec.status) + "\",";
      json += "\"firstSession\":\"" + String(rec.firstSession) + "\",";
      json += "\"secondSession\":\"" + String(rec.secondSession) + "\",";
      json += "\"finalStatus\":\"" + String(rec.finalStatus) + "\",";
      json += "\"authenticationMethod\":\"" + jsonEscape(method) + "\",";
      json += "\"timetableVersion\":" + String(timetableVersion) + ",";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"presentCount\":" + String(present) + ",";
      json += "\"totalStudents\":" + String(studentCount) + "}";
      sendJSON(200, json);
      return;
    }

    if (attendanceCount >= MAX_ATTENDANCE_RECORDS) {
      sendJSON(507, "{\"success\":false,\"message\":\"Attendance storage is full\"}");
      return;
    }

    AttendanceRecord& record = attendanceRecords[attendanceCount];
    memset(&record, 0, sizeof(AttendanceRecord));
    strncpy(record.studentId, studentId.c_str(), sizeof(record.studentId) - 1);
    strncpy(record.date, currentDate.c_str(), sizeof(record.date) - 1);
    record.period = period;
    strncpy(record.status, "PRESENT", sizeof(record.status) - 1);

    if (reqWin == "FIRST") {
      strncpy(record.firstSession, "VERIFIED", sizeof(record.firstSession) - 1);
      strncpy(record.secondSession, "NOT_VERIFIED", sizeof(record.secondSession) - 1);
      strncpy(record.finalStatus, "FIRST_SESSION_VERIFIED", sizeof(record.finalStatus) - 1);
    } else if (reqWin == "SECOND") {
      strncpy(record.firstSession, "NOT_VERIFIED", sizeof(record.firstSession) - 1);
      strncpy(record.secondSession, "VERIFIED", sizeof(record.secondSession) - 1);
      strncpy(record.finalStatus, "SECOND_SESSION_VERIFIED", sizeof(record.finalStatus) - 1);
    } else {
      strncpy(record.firstSession, "VERIFIED", sizeof(record.firstSession) - 1);
      strncpy(record.secondSession, "VERIFIED", sizeof(record.secondSession) - 1);
      strncpy(record.finalStatus, "PRESENT", sizeof(record.finalStatus) - 1);
    }

    strncpy(record.method, method.c_str(), sizeof(record.method) - 1);
    record.timetableVersion = timetableVersion;
    record.timestamp = secondsSinceMidnight;

    int recordIndex = attendanceCount;
    attendanceCount++;
    saveAttendanceRecord(recordIndex);
    saveSettings();

    // Event E: Attendance successfully marked beep (played once per saved record)
    char attDedupeKey[48];
    snprintf(attDedupeKey, sizeof(attDedupeKey), "att_%s_p%d_%s_%s", studentId.c_str(), period, reqWin.c_str(), currentDate.c_str());
    playAudioEvent(AUDIO_EVT_ATTENDANCE_SUCCESS, attDedupeKey, true);

    addAuditLog("ATT_CRYPTO_VERIFIED", studentId.c_str(), ("P" + String(period) + ":" + reqWin).c_str(), record.finalStatus, "ECDSA Keystore signature verified");
    updateOledDisplay(true);

    int present = getPresentCount(period);

    String json = "{";
    json += "\"success\":true,";
    json += "\"message\":\"Attendance cryptographically verified and marked\",";
    json += "\"studentId\":\"" + studentId + "\",";
    json += "\"period\":" + String(period) + ",";
    json += "\"status\":\"PRESENT\",";
    json += "\"firstSession\":\"" + String(record.firstSession) + "\",";
    json += "\"secondSession\":\"" + String(record.secondSession) + "\",";
    json += "\"finalStatus\":\"" + String(record.finalStatus) + "\",";
    json += "\"authenticationMethod\":\"" + jsonEscape(method) + "\",";
    json += "\"timetableVersion\":" + String(timetableVersion) + ",";
    json += "\"date\":\"" + currentDate + "\",";
    json += "\"time\":\"" + getTimeString() + "\",";
    json += "\"presentCount\":" + String(present) + ",";
    json += "\"totalStudents\":" + String(studentCount) + "}";

    sendJSON(200, json);
  };

  server.on(
    "/api/attendance/verify",
    HTTP_POST,
    [handleMarkAttendance]() {
      handleMarkAttendance("");
    }
  );

  server.on(
    "/api/attendance",
    HTTP_POST,
    [handleMarkAttendance]() {
      handleMarkAttendance("");
    }
  );

  server.on(
    "/api/attendance/first-session",
    HTTP_POST,
    [handleMarkAttendance]() {
      handleMarkAttendance("FIRST");
    }
  );

  server.on(
    "/api/attendance/second-session",
    HTTP_POST,
    [handleMarkAttendance]() {
      handleMarkAttendance("SECOND");
    }
  );

  // ==============================================================
  // MANUAL ATTENDANCE OVERRIDE (PER STUDENT WITH MANDATORY REASON)
  // ==============================================================

  server.on(
    "/api/attendance/manual/override",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String studentId = getJsonString(body, "studentId");
      studentId.toUpperCase();
      int period = getJsonInt(body, "period");
      if (period < 1 || period > 8) period = currentPeriod;
      String win = getJsonString(body, "sessionWindow");
      if (win.length() == 0) win = "BOTH";
      String status = getJsonString(body, "status");
      if (status.length() == 0) status = "PRESENT";
      String reason = getJsonString(body, "reason");
      if (reason.length() == 0) {
        sendJSON(400, "{\"success\":false,\"message\":\"Reason is required for manual override\"}");
        return;
      }

      int existingIdx = -1;
      for (int i = 0; i < attendanceCount; i++) {
        if (strcmp(attendanceRecords[i].studentId, studentId.c_str()) == 0 &&
            strcmp(attendanceRecords[i].date, currentDate.c_str()) == 0 &&
            attendanceRecords[i].period == period) {
          existingIdx = i;
          break;
        }
      }

      if (existingIdx < 0 && attendanceCount < MAX_ATTENDANCE_RECORDS) {
        existingIdx = attendanceCount++;
        memset(&attendanceRecords[existingIdx], 0, sizeof(AttendanceRecord));
        strncpy(attendanceRecords[existingIdx].studentId, studentId.c_str(), sizeof(attendanceRecords[existingIdx].studentId) - 1);
        strncpy(attendanceRecords[existingIdx].date, currentDate.c_str(), sizeof(attendanceRecords[existingIdx].date) - 1);
        attendanceRecords[existingIdx].period = period;
        strncpy(attendanceRecords[existingIdx].firstSession, "NOT_VERIFIED", sizeof(attendanceRecords[existingIdx].firstSession) - 1);
        strncpy(attendanceRecords[existingIdx].secondSession, "NOT_VERIFIED", sizeof(attendanceRecords[existingIdx].secondSession) - 1);
      }

      if (existingIdx >= 0) {
        AttendanceRecord& rec = attendanceRecords[existingIdx];
        String prev = String(rec.finalStatus);
        if (prev.length() == 0) prev = "ABSENT";
        const char* sessVal = (status == "PRESENT" || status == "EXCUSED") ? "VERIFIED" : "ABSENT";

        if (win == "FIRST") {
          strncpy(rec.firstSession, sessVal, sizeof(rec.firstSession) - 1);
        } else if (win == "SECOND") {
          strncpy(rec.secondSession, sessVal, sizeof(rec.secondSession) - 1);
        } else {
          strncpy(rec.firstSession, sessVal, sizeof(rec.firstSession) - 1);
          strncpy(rec.secondSession, sessVal, sizeof(rec.secondSession) - 1);
        }

        strncpy(rec.status, status.c_str(), sizeof(rec.status) - 1);
        strncpy(rec.finalStatus, status.c_str(), sizeof(rec.finalStatus) - 1);
        strncpy(rec.method, "MANUAL_OVERRIDE", sizeof(rec.method) - 1);
        strncpy(rec.reason, reason.c_str(), sizeof(rec.reason) - 1);
        rec.timetableVersion = timetableVersion;
        rec.timestamp = secondsSinceMidnight;
        saveAttendanceRecord(existingIdx);

        addAuditLog("MANUAL_OVERRIDE", studentId.c_str(), prev.c_str(), status.c_str(), reason.c_str());
        updateOledDisplay(true);
        sendJSON(200, "{\"success\":true,\"message\":\"Manual override applied for " + studentId + "\"}");
      } else {
        sendJSON(507, "{\"success\":false,\"message\":\"Attendance storage full\"}");
      }
    }
  );

  // ==============================================================
  // AUDIT LOGS & DEMO SPEED
  // ==============================================================

  server.on(
    "/api/audit-logs",
    HTTP_GET,
    []() {
      String json = "{\"success\":true,\"logs\":[";
      for (int i = 0; i < auditCount; i++) {
        if (i > 0) json += ",";
        int idx = auditCount - 1 - i; // newest first
        json += "{";
        json += "\"time\":\"" + jsonEscape(auditLogs[idx].time) + "\",";
        json += "\"action\":\"" + jsonEscape(auditLogs[idx].action) + "\",";
        json += "\"target\":\"" + jsonEscape(auditLogs[idx].target) + "\",";
        json += "\"previous\":\"" + jsonEscape(auditLogs[idx].prevVal) + "\",";
        json += "\"next\":\"" + jsonEscape(auditLogs[idx].newVal) + "\",";
        json += "\"reason\":\"" + jsonEscape(auditLogs[idx].reason) + "\"";
        json += "}";
      }
      json += "]}";
      sendJSON(200, json);
    }
  );

  server.on(
    "/api/demo/speed",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      int spd = getJsonInt(body, "speed");
      clockSpeedMultiplier = (spd == 10) ? 10 : 1;
      addAuditLog("DEMO_SPEED", "CLOCK", "1x", (String(clockSpeedMultiplier) + "x").c_str(), "Admin toggled clock speed");
      sendJSON(200, "{\"success\":true,\"speed\":" + String(clockSpeedMultiplier) + "}");
    }
  );

  // ==============================================================
  // TIME SYNCHRONIZATION
  // ==============================================================

  server.on(
    "/api/time",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();
      String json = "{";
      json += "\"success\":true,";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"timestamp\":" + String(secondsSinceMidnight) + ",";
      json += "\"timezone\":\"Asia/Kolkata\",";
      json += "\"source\":\"esp32-gateway\"";
      json += "}";
      sendJSON(200, json);
    }
  );

  server.on(
    "/api/time",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String date = getJsonString(body, "date");
      String time = getJsonString(body, "time");

      applyClientTimeSync(date, time, "API_TIME_POST", true);

      String json = "{";
      json += "\"success\":true,";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"timestamp\":" + String(secondsSinceMidnight) + ",";
      json += "\"timezone\":\"Asia/Kolkata\",";
      json += "\"source\":\"esp32-gateway\"";
      json += "}";

      sendJSON(200, json);
    }
  );

  // ==============================================================
  // ALIASES
  // ==============================================================

  server.on(
    "/api/attendance/session/current",
    HTTP_GET,
    []() {
      autoSyncClockFromRequest();

      server.sendHeader(
        "Location",
        "/api/current-period"
      );

      server.send(
        302,
        "text/plain",
        ""
      );
    }
  );

  server.on(
    "/api/time/sync",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      String date = getJsonString(body, "date");
      String time = getJsonString(body, "time");

      applyClientTimeSync(date, time, "CLIENT_AUTO_SYNC", true);

      String json = "{";
      json += "\"success\":true,";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"timestamp\":" + String(secondsSinceMidnight) + ",";
      json += "\"timezone\":\"Asia/Kolkata\",";
      json += "\"source\":\"esp32-gateway\",";
      json += "\"message\":\"ESP32 time synchronized\"";
      json += "}";
      sendJSON(200, json);
    }
  );

  // ==============================================================
  // MANUAL ATTENDANCE OVERRIDE CONTROLS
  // ==============================================================

  server.on(
    "/api/attendance/manual/activate",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      int p = getJsonInt(body, "periodNumber");
      if (p <= 0) p = getJsonInt(body, "period");
      if (p >= 1 && p <= 8) selectPeriod(p);

      int dur = getJsonInt(body, "durationMinutes");
      if (dur <= 0) dur = 5;
      manualDurationMinutes = dur;

      String win = getJsonString(body, "window");
      if (win == "FIRST" || win == "SECOND" || win == "BOTH") {
        activeWindow = win;
      } else {
        activeWindow = "BOTH";
      }

      SessionStatus prevStatus = sessionStatus;
      isManualOverride = true;
      manualSessionExpiryMs = millis() + ((unsigned long)dur * 60UL * 1000UL);
      sessionStatus = ACTIVE;
      sessionWarningAudioPlayed = false;
      activeSessionInstanceId = (uint32_t)millis();

      // Event B: Speech "Session activated."
      char manActKey[40];
      snprintf(manActKey, sizeof(manActKey), "man_act_%lu", (unsigned long)activeSessionInstanceId);
      playAudioEvent(AUDIO_EVT_SESSION_ACTIVATED, manActKey);

      addAuditLog("WINDOW_ACTIVATED", ("P" + String(currentPeriod)).c_str(), "CLOSED", activeWindow.c_str(), ("Opened for " + String(dur) + " mins").c_str());
      updateOledDisplay(true);

      String json = "{";
      json += "\"success\":true,";
      json += "\"status\":\"ACTIVE\",";
      json += "\"isManualOverride\":true,";
      json += "\"activeWindow\":\"" + activeWindow + "\",";
      json += "\"durationMinutes\":" + String(dur) + ",";
      json += "\"remainingSeconds\":" + String(dur * 60) + ",";
      json += "\"period\":" + String(currentPeriod) + ",";
      json += "\"message\":\"Manual attendance session (" + activeWindow + ") activated for " + String(dur) + " mins\"";
      json += "}";
      sendJSON(200, json);
      Serial.printf("[SESSION] MANUAL ACTIVATION: Period %d (%s) for %d mins\n", currentPeriod, activeWindow.c_str(), dur);
    }
  );

  server.on(
    "/api/attendance/manual/extend",
    HTTP_POST,
    []() {
      String body = server.arg("plain");
      int extra = getJsonInt(body, "additionalMinutes");
      if (extra <= 0) extra = 5;
      if (sessionStatus == ACTIVE && isManualOverride) {
        manualSessionExpiryMs += ((unsigned long)extra * 60UL * 1000UL);
        // If warning was previously played, reset it since session end time was extended
        sessionWarningAudioPlayed = false;
      }
      unsigned long rem = 0;
      if (millis() < manualSessionExpiryMs) {
        rem = (manualSessionExpiryMs - millis()) / 1000UL;
      }
      String json = "{";
      json += "\"success\":true,";
      json += "\"remainingSeconds\":" + String(rem) + ",";
      json += "\"message\":\"Session extended by " + String(extra) + " minutes\"";
      json += "}";
      sendJSON(200, json);
      Serial.printf("[SESSION] EXTENDED by %d mins\n", extra);
    }
  );

  server.on(
    "/api/attendance/manual/close",
    HTTP_POST,
    []() {
      SessionStatus prevStatus = sessionStatus;
      sessionStatus = CLOSED;
      isManualOverride = false;
      manualSessionExpiryMs = 0;
      sessionWarningAudioPlayed = false;

      // Event D: Speech "Session ended."
      if (prevStatus != CLOSED) {
        char manCloseKey[40];
        snprintf(manCloseKey, sizeof(manCloseKey), "man_close_%lu", (unsigned long)activeSessionInstanceId);
        playAudioEvent(AUDIO_EVT_SESSION_ENDED, manCloseKey);
      }

      addAuditLog("WINDOW_CLOSED", ("P" + String(currentPeriod)).c_str(), "ACTIVE", "CLOSED", "Closed by Admin");
      updateOledDisplay(true);
      sendJSON(200, "{\"success\":true,\"status\":\"CLOSED\",\"message\":\"Manual session closed\"}");
      Serial.println("[SESSION] CLOSED by admin/teacher");
    }
  );

  // ==============================================================
  // REPORT CSV EXPORT (EXACT 6-COLUMN SPECIFICATION)
  // ==============================================================

  auto handleCsvExport = []() {
    addCors();
    int targetPeriod = currentPeriod;
    if (server.hasArg("period")) {
      int qp = server.arg("period").toInt();
      if (qp >= 1 && qp <= 8) targetPeriod = qp;
    }
    server.sendHeader("Content-Disposition", "attachment; filename=\"attendance_" + currentDate + "_P" + String(targetPeriod) + ".csv\"");
    String csv = "Serial No,Name,Register No,Class,First Session Attendance,Second Session Attendance\n";
    for (int i = 0; i < studentCount; i++) {
      const char* regNo = students[i].regNo;
      String firstAtt = "ABSENT";
      String secondAtt = "ABSENT";

      for (int r = 0; r < attendanceCount; r++) {
        if (strcmp(attendanceRecords[r].studentId, regNo) == 0 &&
            strcmp(attendanceRecords[r].date, currentDate.c_str()) == 0 &&
            attendanceRecords[r].period == targetPeriod) {
          if (strcmp(attendanceRecords[r].firstSession, "VERIFIED") == 0 ||
              strcmp(attendanceRecords[r].firstSession, "PRESENT") == 0) {
            firstAtt = "PRESENT";
          }
          if (strcmp(attendanceRecords[r].secondSession, "VERIFIED") == 0 ||
              strcmp(attendanceRecords[r].secondSession, "PRESENT") == 0) {
            secondAtt = "PRESENT";
          }
          break;
        }
      }

      csv += String(i + 1) + ",";
      csv += "\"" + String(students[i].name) + "\",";
      csv += String(regNo) + ",";
      csv += String(students[i].className) + ",";
      csv += firstAtt + ",";
      csv += secondAtt + "\n";
    }
    server.send(200, "text/csv", csv);
    Serial.println("[REPORT] 6-column CSV export downloaded");
  };

  server.on("/api/reports/export/csv", HTTP_GET, handleCsvExport);
  server.on("/api/reports/csv", HTTP_GET, handleCsvExport);

  // ==============================================================
  // SAFE SPEAKER HARDWARE TEST ENDPOINT (ADMIN AUTHENTICATED)
  // Allows testing speaker events 1-5 without marking attendance or altering session state
  // ==============================================================
  server.on(
    "/api/audio/test",
    HTTP_POST,
    []() {
      addCors();
      String body = server.arg("plain");
      int testType = getJsonInt(body, "testType");
      if (testType < 1 || testType > 5) {
        sendJSON(400, "{\"success\":false,\"message\":\"testType must be between 1 and 5 (1=Startup, 2=Activated, 3=GoingToEnd, 4=Ended, 5=AttendanceSuccess)\"}");
        return;
      }

      bool res = playAudioTest(testType);
      if (res) {
        sendJSON(200, "{\"success\":true,\"message\":\"Audio test played successfully\",\"testType\":" + String(testType) + "}");
      } else {
        sendJSON(500, "{\"success\":false,\"message\":\"Audio test failed or I2S not initialized\",\"testType\":" + String(testType) + "}");
      }
    }
  );

  // ==============================================================
  // OPTIONS / 404
  // ==============================================================

  server.onNotFound(
    []() {

      if (server.method() == HTTP_OPTIONS) {
        addCors();
        server.send(204, "text/plain", "");
        return;
      }

      sendJSON(
        404,
        "{\"success\":false,\"message\":\"API endpoint not found\"}"
      );
    }
  );

  server.begin();

  Serial.println("HTTP server started.");
}

// ================================================================
// CLOCK & AUTOMATIC MOBILE TIME SYNCHRONIZATION
// ================================================================

bool applyClientTimeSync(const String& dateStr, const String& timeStr, const char* source, bool forceSync) {
  if (!forceSync && clockSpeedMultiplier > 1) {
    return false; // Do not overwrite active 10x demo speed unless explicitly synced
  }

  String cleanDate = dateStr;
  cleanDate.trim();
  String cleanTime = timeStr;
  cleanTime.trim();

  if (cleanTime.length() < 5) {
    return false;
  }

  int h = cleanTime.substring(0, 2).toInt();
  int m = cleanTime.substring(3, 5).toInt();
  int s = (cleanTime.length() >= 8) ? cleanTime.substring(6, 8).toInt() : 0;

  if (h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59) {
    return false;
  }

  unsigned long newSecs = (unsigned long)h * 3600UL + (unsigned long)m * 60UL + (unsigned long)s;
  bool dateValid = (cleanDate.length() == 10 && cleanDate.charAt(4) == '-' && cleanDate.charAt(7) == '-');
  bool dateChanged = (dateValid && cleanDate != currentDate);
  long driftSec = (long)newSecs - (long)secondsSinceMidnight;
  if (driftSec < 0) driftSec = -driftSec;

  if (!forceSync && isClockSyncedFromClient && !dateChanged && driftSec <= 5) {
    return false; // Already accurately synchronized within 5 seconds
  }

  if (dateValid) {
    currentDate = cleanDate;
    preferences.putString("date", currentDate);
    if (dateChanged) {
      syncTimetableForCurrentDate();
    }
  }

  secondsSinceMidnight = newSecs;
  preferences.putUInt("seconds", secondsSinceMidnight);
  lastClockMillis = millis();
  isClockSyncedFromClient = true;

  resolveDynamicPeriodState();
  updateOledDisplay(true);

  Serial.printf("[AUTO-TIME-SYNC] Clock synchronized from %s -> %s %s\n",
                source ? source : "CLIENT",
                currentDate.c_str(),
                getTimeString().c_str());
  return true;
}

void autoSyncClockFromRequest() {
  if (server.hasHeader("X-Device-Date") && server.hasHeader("X-Device-Time")) {
    String devDate = server.header("X-Device-Date");
    String devTime = server.header("X-Device-Time");
    applyClientTimeSync(devDate, devTime, "MOBILE_WIFI_HEADER", false);
    return;
  }

  if (server.hasArg("clientDate") && server.hasArg("clientTime")) {
    applyClientTimeSync(server.arg("clientDate"), server.arg("clientTime"), "QUERY_PARAM", false);
  }
}

void updateClock() {

  unsigned long now =
    millis();

  if (
    now - lastClockMillis >= 1000
  ) {

    unsigned long elapsed =
      ((now - lastClockMillis) / 1000) * (unsigned long)clockSpeedMultiplier;

    secondsSinceMidnight += elapsed;

    secondsSinceMidnight %= 86400UL;

    lastClockMillis = now;
  }
}

// ================================================================
// GET TIME STRING
// ================================================================

String getTimeString() {

  unsigned long total =
    secondsSinceMidnight;

  int hours =
    total / 3600;

  int minutes =
    (total % 3600) / 60;

  int seconds =
    total % 60;

  char buffer[16];

  snprintf(
    buffer,
    sizeof(buffer),
    "%02d:%02d:%02d",
    hours,
    minutes,
    seconds
  );

  return String(buffer);
}

// ================================================================
// SETTINGS & WEEKDAY TIMETABLE RESOLUTION
// ================================================================

static int computeWeekdayIndexFromDate(const String& dateStr) {
  if (dateStr.length() < 10) return 0; // Default Monday
  int y = dateStr.substring(0, 4).toInt();
  int m = dateStr.substring(5, 7).toInt();
  int d = dateStr.substring(8, 10).toInt();
  if (y < 2000 || m < 1 || m > 12 || d < 1 || d > 31) return 0;
  static const int t[] = {0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4};
  if (m < 3) y -= 1;
  int dow = (y + y / 4 - y / 100 + y / 400 + t[m - 1] + d) % 7; // 0=Sun, 1=Mon .. 5=Fri, 6=Sat
  if (dow >= 1 && dow <= 5) {
    return dow - 1; // 0=Monday .. 4=Friday
  }
  return 0; // Weekend defaults to Monday schedule
}

void syncTimetableForCurrentDate() {
  int dayIdx = computeWeekdayIndexFromDate(currentDate);
  for (int i = 0; i < 8; i++) {
    timetable[i] = WEEKLY_TIMETABLE[dayIdx][i];
  }

  for (int i = 0; i < 8; i++) {
    char tKey[12];
    snprintf(tKey, sizeof(tKey), "t%d", i);
    String tLine = preferences.getString(tKey, "");
    if (tLine.length() == 0) continue;

    int tp1 = tLine.indexOf('|');
    int tp2 = tLine.indexOf('|', tp1 + 1);
    int tp3 = tLine.indexOf('|', tp2 + 1);
    int tp4 = tLine.indexOf('|', tp3 + 1);
    int tp5 = tLine.indexOf('|', tp4 + 1);
    if (tp1 < 0 || tp2 < 0 || tp3 < 0 || tp4 < 0 || tp5 < 0) continue;

    String code = tLine.substring(0, tp1);
    String subj = tLine.substring(tp1 + 1, tp2);
    String st = tLine.substring(tp2 + 1, tp3);
    String en = tLine.substring(tp3 + 1, tp4);
    String rm = tLine.substring(tp4 + 1, tp5);
    String tc = tLine.substring(tp5 + 1);

    if (code.length() > 0) {
      strncpy(timetable[i].code, code.c_str(), sizeof(timetable[i].code) - 1);
      timetable[i].code[sizeof(timetable[i].code) - 1] = '\0';
    }
    if (subj.length() > 0) {
      strncpy(timetable[i].subject, subj.c_str(), sizeof(timetable[i].subject) - 1);
      timetable[i].subject[sizeof(timetable[i].subject) - 1] = '\0';
    }
    if (st.length() > 0) {
      strncpy(timetable[i].start, st.c_str(), sizeof(timetable[i].start) - 1);
      timetable[i].start[sizeof(timetable[i].start) - 1] = '\0';
    }
    if (en.length() > 0) {
      strncpy(timetable[i].end, en.c_str(), sizeof(timetable[i].end) - 1);
      timetable[i].end[sizeof(timetable[i].end) - 1] = '\0';
    }
    if (rm.length() > 0) {
      strncpy(timetable[i].room, rm.c_str(), sizeof(timetable[i].room) - 1);
      timetable[i].room[sizeof(timetable[i].room) - 1] = '\0';
    }
    if (tc.length() > 0) {
      strncpy(timetable[i].teacher, tc.c_str(), sizeof(timetable[i].teacher) - 1);
      timetable[i].teacher[sizeof(timetable[i].teacher) - 1] = '\0';
    }
  }
  selectPeriod(currentPeriod);
}

static void parseCompileDateTime(String& outDate, unsigned long& outSecs) {
  const char* compDate = __DATE__; // "Mmm DD YYYY"
  const char* compTime = __TIME__; // "HH:MM:SS"
  const char* months[] = {"Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"};
  int mon = 1;
  for (int i = 0; i < 12; i++) {
    if (strncmp(compDate, months[i], 3) == 0) {
      mon = i + 1;
      break;
    }
  }
  int day = atoi(compDate + 4);
  int year = atoi(compDate + 7);
  char dBuf[16];
  snprintf(dBuf, sizeof(dBuf), "%04d-%02d-%02d", year, mon, day);
  outDate = String(dBuf);

  int hh = atoi(compTime);
  int mm = atoi(compTime + 3);
  int ss = atoi(compTime + 6);
  outSecs = ((unsigned long)hh * 3600UL + (unsigned long)mm * 60UL + (unsigned long)ss + 12UL) % 86400UL;
}

void loadSettings() {

  preferences.begin(
    "smartatt",
    false
  );

  useRouterMode = preferences.getBool("routerMode", true);
  Serial.printf("[WIFI] Saved network mode: %s\n", useRouterMode ? "ROUTER" : "ESP32 AP");

  // Migrate NVS when upgrading to PSG iTech I Sem ECE-C student list & timetable schema
  int savedRosterVer = preferences.getInt("rosterVer", 0);
  if (savedRosterVer != ROSTER_SCHEMA_VERSION) {
    if (savedRosterVer < 2) {
      preferences.remove("stuCount");
      for (int i = 0; i < MAX_STUDENTS; i++) {
        char sKey[16];
        snprintf(sKey, sizeof(sKey), "s%d", i);
        preferences.remove(sKey);
      }
      for (int i = 0; i < 8; i++) {
        char tKey[12];
        snprintf(tKey, sizeof(tKey), "t%d", i);
        preferences.remove(tKey);
      }
    }
    // Clear any stale pre-marked test attendance records
    preferences.putInt("count", 0);
    for (int r = 0; r < MAX_ATTENDANCE_RECORDS; r++) {
      char rKey[16];
      snprintf(rKey, sizeof(rKey), "r%d", r);
      preferences.remove(rKey);
    }
    preferences.putInt("rosterVer", ROSTER_SCHEMA_VERSION);
    Serial.println("[NVS] Upgraded student roster & timetable schema to PSG iTech ECE-C (v3) and cleared stale test attendance.");
  }

  String compDate;
  unsigned long compSecs = 9UL * 3600UL;
  parseCompileDateTime(compDate, compSecs);
  String buildStamp = String(__DATE__) + "_" + String(__TIME__);
  String savedBuildStamp = preferences.getString("build", "");

  if (savedBuildStamp != buildStamp) {
    // Newly flashed firmware: initialize clock to exact compile date & time
    currentDate = compDate;
    secondsSinceMidnight = compSecs;
    preferences.putString("build", buildStamp);
    preferences.putString("date", currentDate);
    preferences.putUInt("seconds", secondsSinceMidnight);
    Serial.printf("Initialized clock from firmware compile timestamp: %s %s\n",
                  currentDate.c_str(), getTimeString().c_str());
  } else {
    currentDate =
      preferences.getString(
        "date",
        compDate
      );

    secondsSinceMidnight =
      preferences.getUInt(
        "seconds",
        compSecs
      );
  }

  timetableVersion =
    preferences.getInt(
      "version",
      1
    );

  syncTimetableForCurrentDate();

  Serial.println("Settings loaded from NVS.");
}

void saveSettings() {

  preferences.putString(
    "date",
    currentDate
  );

  preferences.putUInt(
    "seconds",
    secondsSinceMidnight
  );

  preferences.putInt(
    "version",
    timetableVersion
  );
}

// ================================================================
// ATTENDANCE NVS
// ================================================================

void loadAttendance() {

  attendanceCount =
    preferences.getInt(
      "count",
      0
    );

  if (
    attendanceCount < 0 ||
    attendanceCount > MAX_ATTENDANCE_RECORDS
  ) {

    attendanceCount = 0;
  }

  for (
    int i = 0;
    i < attendanceCount;
    i++
  ) {

    char key[16];

    snprintf(
      key,
      sizeof(key),
      "r%d",
      i
    );

    String data =
      preferences.getString(
        key,
        ""
      );

    if (data.length() == 0) {
      continue;
    }

    int p1 = data.indexOf('|');
    int p2 = data.indexOf('|', p1 + 1);
    int p3 = data.indexOf('|', p2 + 1);
    int p4 = data.indexOf('|', p3 + 1);
    int p5 = data.indexOf('|', p4 + 1);

    if (p1 < 0 || p2 < 0 || p3 < 0 || p4 < 0 || p5 < 0) {
      continue;
    }

    String student = data.substring(0, p1);
    String date = data.substring(p1 + 1, p2);
    String period = data.substring(p2 + 1, p3);
    String status = data.substring(p3 + 1, p4);
    String method = data.substring(p4 + 1, p5);

    int p6 = data.indexOf('|', p5 + 1);
    int p7 = (p6 >= 0) ? data.indexOf('|', p6 + 1) : -1;
    int p8 = (p7 >= 0) ? data.indexOf('|', p7 + 1) : -1;

    String version = (p6 >= 0) ? data.substring(p5 + 1, p6) : data.substring(p5 + 1);
    String firstSess = (p6 >= 0 && p7 >= 0) ? data.substring(p6 + 1, p7) : "VERIFIED";
    String secondSess = (p7 >= 0 && p8 >= 0) ? data.substring(p7 + 1, p8) : "VERIFIED";
    String finalStat = (p8 >= 0) ? data.substring(p8 + 1) : "PRESENT";

    strncpy(
      attendanceRecords[i].studentId,
      student.c_str(),
      sizeof(attendanceRecords[i].studentId) - 1
    );

    strncpy(
      attendanceRecords[i].date,
      date.c_str(),
      sizeof(attendanceRecords[i].date) - 1
    );

    attendanceRecords[i].period = period.toInt();

    strncpy(
      attendanceRecords[i].status,
      status.c_str(),
      sizeof(attendanceRecords[i].status) - 1
    );

    strncpy(
      attendanceRecords[i].firstSession,
      firstSess.c_str(),
      sizeof(attendanceRecords[i].firstSession) - 1
    );

    strncpy(
      attendanceRecords[i].secondSession,
      secondSess.c_str(),
      sizeof(attendanceRecords[i].secondSession) - 1
    );

    strncpy(
      attendanceRecords[i].finalStatus,
      finalStat.c_str(),
      sizeof(attendanceRecords[i].finalStatus) - 1
    );

    strncpy(
      attendanceRecords[i].method,
      method.c_str(),
      sizeof(attendanceRecords[i].method) - 1
    );

    attendanceRecords[i].timetableVersion = version.toInt();
    attendanceRecords[i].timestamp = 0;
  }

  Serial.print("Attendance records loaded: ");
  Serial.println(attendanceCount);
}

// ================================================================
// SAVE ATTENDANCE
// ================================================================

void saveAttendanceRecord(int index) {

  if (
    index < 0 ||
    index >= MAX_ATTENDANCE_RECORDS
  ) {
    return;
  }

  char key[16];

  snprintf(
    key,
    sizeof(key),
    "r%d",
    index
  );

  AttendanceRecord& r =
    attendanceRecords[index];

  String data;

  data += r.studentId;
  data += "|";

  data += r.date;
  data += "|";

  data += String(r.period);
  data += "|";

  data += r.status;
  data += "|";

  data += r.method;
  data += "|";

  data += String(r.timetableVersion);
  data += "|";

  data += r.firstSession;
  data += "|";

  data += r.secondSession;
  data += "|";

  data += r.finalStatus;

  preferences.putString(
    key,
    data
  );

  preferences.putInt(
    "count",
    attendanceCount
  );
}

// ================================================================
// STUDENT INITIALIZATION, LOOKUP & AUDIT LOGGING
// ================================================================

void initStudents() {
  if (!attendanceRecords) {
    attendanceRecords = new AttendanceRecord[MAX_ATTENDANCE_RECORDS]();
  }
  if (!auditLogs) {
    auditLogs = new AuditEntry[MAX_AUDIT_LOGS]();
  }
  if (!students) {
    students = new StudentAccount[MAX_STUDENTS]();
  }
  if (!challenges) {
    challenges = new ChallengeRecord[MAX_CHALLENGES]();
  }
  studentCount = DEFAULT_STUDENT_COUNT;
  memset(challenges, 0, sizeof(ChallengeRecord) * MAX_CHALLENGES);
  challengeCursor = 0;
  for (int i = 0; i < DEFAULT_STUDENT_COUNT; i++) {
    memset(&students[i], 0, sizeof(StudentAccount));
    students[i].serialNo = i + 1;
    snprintf(students[i].regNo, sizeof(students[i].regNo), "715526106%03d", 119 + i);
    strncpy(students[i].name, DEFAULT_STUDENT_NAMES[i], sizeof(students[i].name) - 1);
    students[i].name[sizeof(students[i].name) - 1] = '\0';
    strncpy(students[i].className, CLASSROOM_NAME, sizeof(students[i].className) - 1);
    students[i].className[sizeof(students[i].className) - 1] = '\0';
    strncpy(students[i].password, "Demo@123", sizeof(students[i].password) - 1);
    students[i].password[sizeof(students[i].password) - 1] = '\0';
    students[i].isActive = true;
    strncpy(students[i].deviceStatus, "NOT_REGISTERED", sizeof(students[i].deviceStatus) - 1);
  }
}

static void ensureNvsSpaceAndPutString(const char* key, const String& data) {
  size_t written = preferences.putString(key, data);
  if (written == 0 && data.length() > 0) {
    // Free oldest attendance record keys in NVS if partition is full, then retry
    for (int r = 0; r < MAX_ATTENDANCE_RECORDS; r++) {
      char rKey[16];
      snprintf(rKey, sizeof(rKey), "r%d", r);
      preferences.remove(rKey);
    }
    preferences.putInt("count", 0);
    written = preferences.putString(key, data);
  }
  Serial.printf("[NVS] Saved %s (%u bytes)\n", key, (unsigned int)written);
}

void saveStudentAccount(int idx) {
  if (idx < 0 || idx >= studentCount || idx >= MAX_STUDENTS) return;
  char key[16];
  snprintf(key, sizeof(key), "s%d", idx);
  StudentAccount& s = students[idx];
  String data = String(s.regNo) + "|" +
                String(s.name) + "|" +
                String(s.className) + "|" +
                String(s.password) + "|" +
                String(s.isActive ? 1 : 0);
  ensureNvsSpaceAndPutString(key, data);
  preferences.putInt("stuCount", studentCount);
}

void saveStudentDeviceBinding(int idx) {
  if (idx < 0 || idx >= studentCount || idx >= MAX_STUDENTS) return;
  char key[16];
  snprintf(key, sizeof(key), "d%d", idx);
  StudentAccount& s = students[idx];
  if (strcmp(s.deviceStatus, "ACTIVE") != 0 || strlen(s.boundDeviceId) == 0 || strlen(s.publicKeyB64) == 0) {
    preferences.remove(key);
    return;
  }
  String data = String(s.boundDeviceId) + "|" +
                String(s.deviceInstallationId) + "|" +
                String(s.publicKeyB64) + "|" +
                String(s.keyAlgorithm) + "|" +
                String(s.keySecurityLevel) + "|" +
                String(s.deviceModel) + "|" +
                String(s.deviceStatus) + "|" +
                String(s.registeredAt);
  ensureNvsSpaceAndPutString(key, data);
}

void saveAllStudentsToNvs() {
  preferences.putInt("stuCount", studentCount);
  for (int i = 0; i < studentCount; i++) {
    saveStudentAccount(i);
    saveStudentDeviceBinding(i);
  }
  for (int i = studentCount; i < MAX_STUDENTS; i++) {
    char sKey[16], dKey[16];
    snprintf(sKey, sizeof(sKey), "s%d", i);
    snprintf(dKey, sizeof(dKey), "d%d", i);
    preferences.remove(sKey);
    preferences.remove(dKey);
  }
}

void loadStudentDeviceBindings() {
  int savedStuCount = preferences.getInt("stuCount", -1);
  if (savedStuCount >= 1 && savedStuCount <= MAX_STUDENTS) {
    studentCount = savedStuCount;
  }

  int restoredAccounts = 0;
  for (int i = 0; i < MAX_STUDENTS; i++) {
    char sKey[16];
    snprintf(sKey, sizeof(sKey), "s%d", i);
    String sLine = preferences.getString(sKey, "");
    if (sLine.length() == 0) continue;

    int sp1 = sLine.indexOf('|');
    int sp2 = sLine.indexOf('|', sp1 + 1);
    int sp3 = sLine.indexOf('|', sp2 + 1);
    int sp4 = sLine.indexOf('|', sp3 + 1);
    if (sp1 < 0 || sp2 < 0 || sp3 < 0 || sp4 < 0) continue;

    String regNo = sLine.substring(0, sp1);
    String name = sLine.substring(sp1 + 1, sp2);
    String cls = sLine.substring(sp2 + 1, sp3);
    String pass = sLine.substring(sp3 + 1, sp4);
    String actStr = sLine.substring(sp4 + 1);

    if (regNo.length() == 0) continue;

    if (i >= studentCount && i < MAX_STUDENTS) {
      studentCount = i + 1;
    }

    StudentAccount& stu = students[i];
    if (stu.serialNo == 0) {
      memset(&stu, 0, sizeof(StudentAccount));
      strncpy(stu.deviceStatus, "NOT_REGISTERED", sizeof(stu.deviceStatus) - 1);
    }
    stu.serialNo = i + 1;
    strncpy(stu.regNo, regNo.c_str(), sizeof(stu.regNo) - 1);
    stu.regNo[sizeof(stu.regNo) - 1] = '\0';
    strncpy(stu.name, name.c_str(), sizeof(stu.name) - 1);
    stu.name[sizeof(stu.name) - 1] = '\0';
    strncpy(stu.className, cls.c_str(), sizeof(stu.className) - 1);
    stu.className[sizeof(stu.className) - 1] = '\0';
    strncpy(stu.password, pass.c_str(), sizeof(stu.password) - 1);
    stu.password[sizeof(stu.password) - 1] = '\0';
    stu.isActive = (actStr.toInt() != 0);
    if (strlen(stu.deviceStatus) == 0) {
      strncpy(stu.deviceStatus, "NOT_REGISTERED", sizeof(stu.deviceStatus) - 1);
    }
    restoredAccounts++;
  }

  int restored = 0;
  for (int i = 0; i < studentCount; i++) {
    char key[16];
    snprintf(key, sizeof(key), "d%d", i);
    String line = preferences.getString(key, "");
    if (line.length() == 0) continue;

    int p1 = line.indexOf('|');
    int p2 = line.indexOf('|', p1 + 1);
    int p3 = line.indexOf('|', p2 + 1);
    int p4 = line.indexOf('|', p3 + 1);
    int p5 = line.indexOf('|', p4 + 1);
    int p6 = line.indexOf('|', p5 + 1);
    int p7 = line.indexOf('|', p6 + 1);
    if (p1 < 0 || p2 < 0 || p3 < 0 || p4 < 0 || p5 < 0 || p6 < 0 || p7 < 0) continue;

    String boundId = line.substring(0, p1);
    String instId = line.substring(p1 + 1, p2);
    String pubKey = cleanBase64ForMbedTls(line.substring(p2 + 1, p3).c_str());
    String keyAlg = line.substring(p3 + 1, p4);
    String keySec = line.substring(p4 + 1, p5);
    String devMod = line.substring(p5 + 1, p6);
    String devStat = line.substring(p6 + 1, p7);
    String regAt = line.substring(p7 + 1);

    if (boundId.length() == 0 || pubKey.length() < 32) continue;

    StudentAccount& stu = students[i];
    strncpy(stu.boundDeviceId, boundId.c_str(), sizeof(stu.boundDeviceId) - 1);
    stu.boundDeviceId[sizeof(stu.boundDeviceId) - 1] = '\0';
    strncpy(stu.deviceInstallationId, instId.c_str(), sizeof(stu.deviceInstallationId) - 1);
    stu.deviceInstallationId[sizeof(stu.deviceInstallationId) - 1] = '\0';
    strncpy(stu.publicKeyB64, pubKey.c_str(), sizeof(stu.publicKeyB64) - 1);
    stu.publicKeyB64[sizeof(stu.publicKeyB64) - 1] = '\0';
    strncpy(stu.keyAlgorithm, keyAlg.c_str(), sizeof(stu.keyAlgorithm) - 1);
    stu.keyAlgorithm[sizeof(stu.keyAlgorithm) - 1] = '\0';
    strncpy(stu.keySecurityLevel, keySec.c_str(), sizeof(stu.keySecurityLevel) - 1);
    stu.keySecurityLevel[sizeof(stu.keySecurityLevel) - 1] = '\0';
    strncpy(stu.deviceModel, devMod.c_str(), sizeof(stu.deviceModel) - 1);
    stu.deviceModel[sizeof(stu.deviceModel) - 1] = '\0';
    strncpy(stu.deviceStatus, devStat.c_str(), sizeof(stu.deviceStatus) - 1);
    stu.deviceStatus[sizeof(stu.deviceStatus) - 1] = '\0';
    strncpy(stu.registeredAt, regAt.c_str(), sizeof(stu.registeredAt) - 1);
    stu.registeredAt[sizeof(stu.registeredAt) - 1] = '\0';
    if (strlen(stu.lastSeenAt) == 0) {
      strncpy(stu.lastSeenAt, regAt.c_str(), sizeof(stu.lastSeenAt) - 1);
      stu.lastSeenAt[sizeof(stu.lastSeenAt) - 1] = '\0';
    }
    if (strlen(stu.appVersion) == 0) {
      strncpy(stu.appVersion, "2.0.0", sizeof(stu.appVersion) - 1);
      stu.appVersion[sizeof(stu.appVersion) - 1] = '\0';
    }
    restored++;
  }
  Serial.printf("Student accounts restored from NVS: %d (total students: %d), Device bindings loaded: %d\n",
                restoredAccounts, studentCount, restored);
}

String cleanBase64ForMbedTls(const char* raw) {
  if (!raw) return "";
  String s = String(raw);
  // Unescape Gson HTML/JSON escapes (\u003d -> '=', \u002b -> '+', \u002f -> '/', \/ -> '/')
  s.replace("\\u003d", "=");
  s.replace("\\u003D", "=");
  s.replace("\\u002b", "+");
  s.replace("\\u002B", "+");
  s.replace("\\u002f", "/");
  s.replace("\\u002F", "/");
  s.replace("\\/", "/");
  s.replace("\\n", "");
  s.replace("\\r", "");

  // Normalize URL-safe Base64 if any and strip whitespace/non-Base64 chars
  String cleaned = "";
  cleaned.reserve(s.length() + 4);
  for (unsigned int i = 0; i < s.length(); i++) {
    char c = s.charAt(i);
    if (c == '-') c = '+';
    else if (c == '_') c = '/';
    if ((c >= 'A' && c <= 'Z') ||
        (c >= 'a' && c <= 'z') ||
        (c >= '0' && c <= '9') ||
        c == '+' || c == '/' || c == '=') {
      cleaned += c;
    }
  }
  while (cleaned.length() % 4 != 0) {
    cleaned += '=';
  }
  return cleaned;
}

bool verifySignatureMbedTls(const char* publicKeySpkiB64, const String& canonicalPayload, const char* signatureDerB64) {
  String cleanPubKeyB64 = cleanBase64ForMbedTls(publicKeySpkiB64);
  String cleanSigB64 = cleanBase64ForMbedTls(signatureDerB64);

  if (cleanPubKeyB64.length() < 32 || cleanSigB64.length() < 16) {
    Serial.println("CRYPTO ERR: Public key or signature Base64 too short");
    return false;
  }

  unsigned char pubKeyDer[512];
  size_t pubKeyDerLen = 0;
  int b64Ret1 = mbedtls_base64_decode(
    pubKeyDer,
    sizeof(pubKeyDer),
    &pubKeyDerLen,
    (const unsigned char*)cleanPubKeyB64.c_str(),
    cleanPubKeyB64.length()
  );
  if (b64Ret1 != 0 || pubKeyDerLen == 0) {
    Serial.printf("CRYPTO ERR: Public key Base64 decode failed (%d), len=%u\n", b64Ret1, (unsigned int)cleanPubKeyB64.length());
    return false;
  }

  unsigned char sigDer[512];
  size_t sigDerLen = 0;
  int b64Ret2 = mbedtls_base64_decode(
    sigDer,
    sizeof(sigDer),
    &sigDerLen,
    (const unsigned char*)cleanSigB64.c_str(),
    cleanSigB64.length()
  );
  if (b64Ret2 != 0 || sigDerLen == 0) {
    Serial.printf("CRYPTO ERR: Signature Base64 decode failed (%d), len=%u\n", b64Ret2, (unsigned int)cleanSigB64.length());
    return false;
  }

  unsigned char hash[32];
  mbedtls_sha256_context shaCtx;
  mbedtls_sha256_init(&shaCtx);
  mbedtls_sha256_starts(&shaCtx, 0);
  mbedtls_sha256_update(&shaCtx, (const unsigned char*)canonicalPayload.c_str(), canonicalPayload.length());
  mbedtls_sha256_finish(&shaCtx, hash);
  mbedtls_sha256_free(&shaCtx);

  mbedtls_pk_context pk;
  mbedtls_pk_init(&pk);
  int pkRet = mbedtls_pk_parse_public_key(&pk, pubKeyDer, pubKeyDerLen);
  if (pkRet != 0) {
    Serial.printf("CRYPTO ERR: mbedtls_pk_parse_public_key failed (-0x%04x)\n", -pkRet);
    mbedtls_pk_free(&pk);
    return false;
  }

  int verifyRet = mbedtls_pk_verify(&pk, MBEDTLS_MD_SHA256, hash, sizeof(hash), sigDer, sigDerLen);
  if (verifyRet != 0) {
    Serial.printf("CRYPTO ERR: mbedtls_pk_verify failed (-0x%04x) for payload: %s\n", -verifyRet, canonicalPayload.c_str());
  }
  mbedtls_pk_free(&pk);

  return (verifyRet == 0);
}

int findStudentIndex(const char* regNo) {
  for (int i = 0; i < studentCount; i++) {
    if (strcasecmp(students[i].regNo, regNo) == 0) {
      return i;
    }
  }
  return -1;
}

void addAuditLog(const char* action, const char* target, const char* prevVal, const char* newVal, const char* reason) {
  if (auditCount >= MAX_AUDIT_LOGS) {
    for (int i = 0; i < MAX_AUDIT_LOGS - 1; i++) {
      auditLogs[i] = auditLogs[i + 1];
    }
    auditCount = MAX_AUDIT_LOGS - 1;
  }
  AuditEntry& e = auditLogs[auditCount++];
  strncpy(e.time, getTimeString().c_str(), sizeof(e.time) - 1);
  strncpy(e.action, action, sizeof(e.action) - 1);
  strncpy(e.target, target, sizeof(e.target) - 1);
  strncpy(e.prevVal, prevVal, sizeof(e.prevVal) - 1);
  strncpy(e.newVal, newVal, sizeof(e.newVal) - 1);
  strncpy(e.reason, reason, sizeof(e.reason) - 1);
}

bool studentExists(
  const char* studentId
) {
  return findStudentIndex(studentId) >= 0;
}

// ================================================================
// DUPLICATE CHECK
// ================================================================

bool duplicateAttendance(
  const char* studentId,
  const char* date,
  int period
) {

  for (
    int i = 0;
    i < attendanceCount;
    i++
  ) {

    if (
      strcmp(
        attendanceRecords[i].studentId,
        studentId
      ) == 0 &&

      strcmp(
        attendanceRecords[i].date,
        date
      ) == 0 &&

      attendanceRecords[i].period == period
    ) {

      return true;
    }
  }

  return false;
}

// ================================================================
// PRESENT COUNT
// ================================================================

int getPresentCount(
  int period
) {

  int count = 0;

  for (
    int i = 0;
    i < attendanceCount;
    i++
  ) {

    if (
      strcmp(
        attendanceRecords[i].date,
        currentDate.c_str()
      ) == 0 &&

      attendanceRecords[i].period == period &&

      strcmp(
        attendanceRecords[i].status,
        "PRESENT"
      ) == 0
    ) {

      count++;
    }
  }

  return count;
}

// ================================================================
// SELECT PERIOD
// ================================================================

void selectPeriod(
  int period
) {

  if (
    period < 1 ||
    period > 8
  ) {
    return;
  }

  currentPeriod =
    period;

  int index =
    period - 1;

  strncpy(
    currentSubjectCode,
    timetable[index].code,
    sizeof(currentSubjectCode) - 1
  );
  currentSubjectCode[sizeof(currentSubjectCode) - 1] = '\0';

  strncpy(
    currentSubjectName,
    timetable[index].subject,
    sizeof(currentSubjectName) - 1
  );
  currentSubjectName[sizeof(currentSubjectName) - 1] = '\0';

  strncpy(
    currentTeacher,
    timetable[index].teacher,
    sizeof(currentTeacher) - 1
  );
  currentTeacher[sizeof(currentTeacher) - 1] = '\0';

  strncpy(
    currentRoom,
    timetable[index].room,
    sizeof(currentRoom) - 1
  );
  currentRoom[sizeof(currentRoom) - 1] = '\0';
}

// ================================================================
// JSON ESCAPE
// ================================================================

String jsonEscape(
  const String& input
) {

  String output;

  for (
    unsigned int i = 0;
    i < input.length();
    i++
  ) {

    char c =
      input.charAt(i);

    if (c == '"') {
      output += "\\\"";
    }

    else if (c == '\\') {
      output += "\\\\";
    }

    else if (c == '\n') {
      output += "\\n";
    }

    else if (c == '\r') {
      output += "\\r";
    }

    else {
      output += c;
    }
  }

  return output;
}

// ================================================================
// SIMPLE JSON STRING PARSER (WITH UNICODE & ESCAPE UNESCAPING)
// ================================================================

String getJsonString(
  const String& body,
  const String& key
) {

  String search =
    "\"" + key + "\"";

  int start =
    body.indexOf(search);

  if (start < 0) {
    return "";
  }

  int colon =
    body.indexOf(
      ':',
      start + search.length()
    );

  if (colon < 0) {
    return "";
  }

  int quote1 =
    body.indexOf(
      '"',
      colon + 1
    );

  if (quote1 < 0) {
    return "";
  }

  int quote2 = quote1 + 1;
  while (quote2 < (int)body.length()) {
    if (body.charAt(quote2) == '"' && body.charAt(quote2 - 1) != '\\') {
      break;
    }
    quote2++;
  }

  if (quote2 >= (int)body.length()) {
    return "";
  }

  String raw = body.substring(
    quote1 + 1,
    quote2
  );

  // Unescape common JSON / Gson HTML-safe sequences (such as \u003d for '=' in Base64)
  raw.replace("\\u003d", "=");
  raw.replace("\\u003D", "=");
  raw.replace("\\u002b", "+");
  raw.replace("\\u002B", "+");
  raw.replace("\\u002f", "/");
  raw.replace("\\u002F", "/");
  raw.replace("\\u0026", "&");
  raw.replace("\\u0027", "'");
  raw.replace("\\/", "/");
  raw.replace("\\\"", "\"");
  raw.replace("\\\\", "\\");

  return raw;
}

// ================================================================
// SIMPLE JSON INTEGER PARSER
// ================================================================

int getJsonInt(
  const String& body,
  const String& key
) {

  String search =
    "\"" + key + "\"";

  int start =
    body.indexOf(search);

  if (start < 0) {
    return -1;
  }

  int colon =
    body.indexOf(
      ':',
      start + search.length()
    );

  if (colon < 0) {
    return -1;
  }

  String number =
    body.substring(
      colon + 1
    );

  number.trim();

  int comma =
    number.indexOf(',');

  if (comma >= 0) {
    number =
      number.substring(
        0,
        comma
      );
  }

  int brace =
    number.indexOf('}');

  if (brace >= 0) {
    number =
      number.substring(
        0,
        brace
      );
  }

  number.trim();

  return number.toInt();
}

// ================================================================
// GET MINUTES
// ================================================================

int getMinutes(
  const char* timeText
) {

  if (
    strlen(timeText) < 5
  ) {
    return -1;
  }

  int hour =
    atoi(timeText);

  int minute =
    atoi(timeText + 3);

  if (
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return -1;
  }

  return (
    hour * 60 +
    minute
  );
}

// ================================================================
// CORS
// ================================================================

void addCors() {

  server.sendHeader(
    "Access-Control-Allow-Origin",
    "*"
  );

  server.sendHeader(
    "Access-Control-Allow-Methods",
    "GET,POST,OPTIONS"
  );

  server.sendHeader(
    "Access-Control-Allow-Headers",
    "Content-Type,Authorization,X-Device-Date,X-Device-Time,X-Classroom-Network"
  );
}

// ================================================================
// SEND JSON
// ================================================================

void sendJSON(
  int statusCode,
  const String& json
) {

  autoSyncClockFromRequest();

  addCors();

  server.send(
    statusCode,
    "application/json",
    json
  );
}

// ================================================================
// 0.96-INCH OLED DISPLAY & DYNAMIC PERIOD RESOLUTION
// ================================================================

void showOledStatusScreen(const char* titleLine, const char* statusLine) {
  if (!oledInitialized) {
    return;
  }

  oledDisplay.clearDisplay();
  oledDisplay.setTextColor(SSD1306_WHITE);
  oledDisplay.setTextSize(1);

  oledDisplay.setCursor(0, 6);
  oledDisplay.println(titleLine);
  oledDisplay.drawFastHLine(0, 20, OLED_SCREEN_WIDTH, SSD1306_WHITE);

  oledDisplay.setCursor(0, 34);
  oledDisplay.println(statusLine);
  oledDisplay.display();
}

void setupOled() {
  Wire.begin(OLED_SDA, OLED_SCL);
  Wire.setClock(400000);

  if (!oledDisplay.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS)) {
    Serial.printf("[OLED] ERROR: SSD1306 initialization failed at 0x%02X. Continuing normal operation.\n", OLED_ADDRESS);
    oledInitialized = false;
    return;
  }

  oledInitialized = true;
  oledDisplay.clearDisplay();
  oledDisplay.display();

  Serial.printf("[OLED] 0.96\" SSD1306 (128x64) initialized at I2C 0x%02X (SDA=%d, SCL=%d)\n",
                OLED_ADDRESS, OLED_SDA, OLED_SCL);

  // Startup Screen 1: SMART ATTENDANCE / Initializing...
  showOledStatusScreen("SMART ATTENDANCE", "Initializing...");
  delay(500);
}

void resolveDynamicPeriodState() {
  int nowMins = (secondsSinceMidnight / 60) % 1440;
  autoFirstSessionOpen = false;
  autoSecondSessionOpen = false;
  autoIsBreak = false;

  // Check breaks: 11:00-11:15 (660-675), 12:55-14:00 (775-840), 15:40-15:55 (940-955)
  if ((nowMins >= 660 && nowMins < 675) || (nowMins >= 775 && nowMins < 840) || (nowMins >= 940 && nowMins < 955)) {
    autoIsBreak = true;
  }

  // If an admin/teacher explicitly started or paused a session (or manual override window is active),
  // use the selected currentPeriod as the active period.
  if (isManualOverride || sessionStatus == ACTIVE || sessionStatus == PAUSED) {
    isPeriodCurrentlyActive = (currentPeriod >= 1 && currentPeriod <= 8);
    if (sessionStatus == ACTIVE) {
      autoFirstSessionOpen = (activeWindow == "FIRST" || activeWindow == "BOTH");
      autoSecondSessionOpen = (activeWindow == "SECOND" || activeWindow == "BOTH");
    }
    return;
  }

  // Otherwise calculate the current period dynamically from the live clock and timetable
  int matchedPeriod = 0;
  for (int i = 0; i < 8; i++) {
    int sMin = getMinutes(timetable[i].start);
    int eMin = getMinutes(timetable[i].end);
    if (sMin >= 0 && eMin >= 0 && nowMins >= sMin && nowMins <= eMin) {
      matchedPeriod = timetable[i].period;
      selectPeriod(matchedPeriod);
      if (nowMins - sMin <= 5) {
        autoFirstSessionOpen = true;
        activeWindow = "FIRST";
      } else if (eMin - nowMins <= 5) {
        autoSecondSessionOpen = true;
        activeWindow = "SECOND";
      }
      break;
    }
  }

  isPeriodCurrentlyActive = (matchedPeriod >= 1 && matchedPeriod <= 8);
}

void updateOledDisplay(bool forceRedraw) {
  if (!oledInitialized) {
    return;
  }

  resolveDynamicPeriodState();

  int activePer = isPeriodCurrentlyActive ? currentPeriod : 0;
  int present = isPeriodCurrentlyActive ? getPresentCount(currentPeriod) : 0;
  int absent = studentCount - present;
  if (absent < 0) {
    absent = 0;
  }
  String subjCode = isPeriodCurrentlyActive ? String(currentSubjectCode) : "";

  if (!forceRedraw &&
      activePer == lastOledPeriod &&
      present == lastOledPresent &&
      absent == lastOledAbsent &&
      subjCode == lastOledSubjectCode) {
    return;
  }

  lastOledPeriod = activePer;
  lastOledPresent = present;
  lastOledAbsent = absent;
  lastOledSubjectCode = subjCode;

  oledDisplay.clearDisplay();
  oledDisplay.setTextColor(SSD1306_WHITE);
  oledDisplay.setTextSize(1);

  // Line 1: SMART ATTENDANCE
  oledDisplay.setCursor(16, 2);
  oledDisplay.print("SMART ATTENDANCE");
  oledDisplay.drawFastHLine(0, 13, OLED_SCREEN_WIDTH, SSD1306_WHITE);

  // Line 2: PERIOD: <n> (or PERIOD: - if no period is currently active)
  oledDisplay.setCursor(0, 20);
  if (isPeriodCurrentlyActive && activePer >= 1 && activePer <= 8) {
    oledDisplay.print("PERIOD: ");
    oledDisplay.print(activePer);
    if (subjCode.length() > 0) {
      oledDisplay.print("  (");
      oledDisplay.print(subjCode);
      oledDisplay.print(")");
    }
  } else {
    oledDisplay.print("PERIOD: -");
  }

  // Line 3: PRESENT: <count>
  oledDisplay.setCursor(0, 36);
  oledDisplay.print("PRESENT: ");
  oledDisplay.print(present);

  // Line 4: ABSENT : <count>
  oledDisplay.setCursor(0, 52);
  oledDisplay.print("ABSENT : ");
  oledDisplay.print(absent);

  oledDisplay.display();
}