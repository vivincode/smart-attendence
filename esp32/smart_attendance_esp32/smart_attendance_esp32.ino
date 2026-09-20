/*
 * ================================================================
 * SMART ATTENDANCE SYSTEM
 * DIRECT ESP32 ACCESS POINT FIRMWARE
 * ================================================================
 *
 * Hardware : ESP32-WROOM-32
 *
 * Architecture:
 *   Phone
 *      |
 *      | Wi-Fi
 *      v
 *   ESP32
 *      |
 *      +-- REST API
 *      +-- Attendance storage (NVS)
 *      +-- Timetable
 *      +-- Session control
 *
 * NO ROUTER
 * NO INTERNET
 * NO CLOUD
 * NO FIREBASE
 * NO SAP
 * NO EXTERNAL BACKEND
 *
 * Wi-Fi:
 *   SSID     : SMART-ATTENDANCE
 *   Password : Smart@123
 *   IP       : 192.168.4.1
 *
 * ================================================================
 */

#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>

// ================================================================
// NETWORK CONFIGURATION
// ================================================================

const char* AP_SSID = "ESP32-ECEC-GATEWAY";
const char* AP_PASSWORD = "ECEC@2025";

IPAddress AP_IP(192, 168, 4, 1);
IPAddress AP_GATEWAY(192, 168, 4, 1);
IPAddress AP_SUBNET(255, 255, 255, 0);

// ================================================================
// DEVICE INFORMATION
// ================================================================

const char* DEVICE_ID = "ESP32-ECEC-01";
const char* CLASSROOM_NAME = "ECE-C";
const char* FIRMWARE_VERSION = "3.0.0";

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
int timetableVersion = 1;

char currentSubjectCode[20] = "EC301";
char currentSubjectName[50] = "Digital Logic Design";
char currentTeacher[50] = "Prof. S. Meenakshi";
char currentRoom[20] = "EC-101";

// Manual Attendance Override state
bool isManualOverride = false;
unsigned long manualSessionExpiryMs = 0;
int manualDurationMinutes = 10;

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

String currentDate = "2026-09-19";

unsigned long secondsSinceMidnight = 9UL * 3600UL;

unsigned long lastClockMillis = 0;

// ================================================================
// ATTENDANCE RECORD
// ================================================================

struct AttendanceRecord {
  char studentId[16];
  char date[16];
  int period;
  char status[12];
  char method[20];
  int timetableVersion;
  unsigned long timestamp;
};

#define MAX_ATTENDANCE_RECORDS 200

AttendanceRecord attendanceRecords[MAX_ATTENDANCE_RECORDS];

int attendanceCount = 0;

// ================================================================
// STUDENTS
// ================================================================

const char* STUDENT_NAMES[58] = {
  "Aarav Sharma",
  "Aditi Patel",
  "Rohan Verma",
  "Priya Nair",
  "Vikramaditya Rao",
  "Ananya Iyer",
  "Rahul Deshmukh",
  "Sneha Kulkarni",
  "Arjun Nambiar",
  "Pooja Hegde",
  "Siddharth Menon",
  "Divya Pillai",
  "Karan Johar",
  "Neha Reddy",
  "Aditya Joshi",
  "Ishita Gupta",
  "Gaurav Bhatt",
  "Tanvi Mathur",
  "Varun Kapoor",
  "Ritu Aggarwal",
  "Manish Tiwari",
  "Kavita Chawla",
  "Sanjay Dutt",
  "Meera Subramanian",
  "Abhishek Banerjee",
  "Swati Mishra",
  "Nikhil Saxena",
  "Shreya Ghosh",
  "Deepak Chauhan",
  "Komal Jain",
  "Harsh Vardhan",
  "Shalini Mittal",
  "Akash Tripathi",
  "Rashmi Pandey",
  "Mayank Agarwal",
  "Bhavna Goel",
  "Pranav Anand",
  "Poonam Yadav",
  "Vivek Singhal",
  "Preeti Bhardwaj",
  "Kunal Sen",
  "Nandini Das",
  "Ankit Dubey",
  "Sakshi Mehra",
  "Alok Ranjan",
  "Anjali Pathak",
  "Tarun Sethi",
  "Sunita Bhatia",
  "Yash Chopra",
  "Archana Soni",
  "Sumeet Gill",
  "Monika Suri",
  "Sachin Dev",
  "Kiran Bedi",
  "Rajeev Shukla",
  "Deepika Padukone",
  "Ranbir Kapoor",
  "Priyanka Chopra"
};

// ================================================================
// TIMETABLE
// ================================================================

struct PeriodInfo {
  int period;
  const char* code;
  const char* subject;
  const char* start;
  const char* end;
  const char* room;
  const char* teacher;
};

PeriodInfo timetable[8] = {

  {1,
   "EC301",
   "Digital Logic Design",
   "09:00",
   "09:50",
   "EC-101",
   "Prof. S. Meenakshi"},

  {2,
   "EC302",
   "Electronic Circuits",
   "10:00",
   "10:50",
   "EC-101",
   "Prof. S. Meenakshi"},

  {3,
   "EC303",
   "Signals and Systems",
   "11:00",
   "11:50",
   "EC-101",
   "Dr. K. S. Ramanujam"},

  {4,
   "EC304",
   "Electromagnetic Fields",
   "12:05",
   "12:55",
   "EC-101",
   "Prof. V. Karthik"},

  {5,
   "EC305",
   "Analog Communication",
   "14:00",
   "14:50",
   "EC-101",
   "Dr. Ananya Sen"},

  {6,
   "EC306",
   "VLSI Design",
   "14:50",
   "15:40",
   "VLSI-LAB",
   "Prof. Rajesh Gupta"},

  {7,
   "EC307",
   "Microprocessors & Microcontrollers",
   "15:55",
   "16:45",
   "EC-101",
   "Dr. Sunita Rao"},

  {8,
   "EC308",
   "DSP Laboratory",
   "16:45",
   "17:35",
   "DSP-LAB",
   "Prof. P. Venkatesh"}
};

// ================================================================
// FUNCTION DECLARATIONS
// ================================================================

void setupWiFi();
void setupServer();

void updateClock();
String getTimeString();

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
  Serial.println(" DIRECT ACCESS POINT MODE");
  Serial.println("==============================================");

  lastClockMillis = millis();

  loadSettings();

  loadAttendance();

  setupWiFi();

  setupServer();

  Serial.println();
  Serial.println("==============================================");
  Serial.println(" ESP32 READY");
  Serial.println("==============================================");

  Serial.print("SSID       : ");
  Serial.println(AP_SSID);

  Serial.print("PASSWORD   : ");
  Serial.println(AP_PASSWORD);

  Serial.print("IP ADDRESS : ");
  Serial.println(WiFi.softAPIP());

  Serial.println("SERVER     : HTTP port 80");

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

  // Auto-expiry check for manual override session
  if (sessionStatus == ACTIVE && isManualOverride && manualSessionExpiryMs > 0) {
    if (millis() >= manualSessionExpiryMs) {
      sessionStatus = CLOSED;
      isManualOverride = false;
      manualSessionExpiryMs = 0;
      Serial.println("[AUTO-EXPIRY] ESP32 Manual attendance session expired. Status -> CLOSED");
    }
  }
}

// ================================================================
// WIFI
// ================================================================

void setupWiFi() {

  Serial.println("Starting ESP32 Access Point...");

  WiFi.mode(WIFI_AP);

  WiFi.softAPConfig(
    AP_IP,
    AP_GATEWAY,
    AP_SUBNET
  );

  bool result = WiFi.softAP(
    AP_SSID,
    AP_PASSWORD
  );

  if (result) {

    Serial.println("Access Point started.");

  } else {

    Serial.println("ERROR: Access Point failed.");
  }

  delay(500);

  Serial.print("ESP32 IP: ");
  Serial.println(WiFi.softAPIP());
}

// ================================================================
// EMBEDDED ADMIN PORTAL HTML (PROGMEM)
// ================================================================

const char ADMIN_PORTAL_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ESP32 Gateway — Admin Portal</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; line-height: 1.5; padding: 16px; }
    .container { max-width: 1100px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 16px; border-bottom: 1px solid #334155; margin-bottom: 20px; flex-wrap: wrap; gap: 12px; }
    .logo-area { display: flex; align-items: center; gap: 12px; }
    .badge-ip { background: #1e293b; color: #38bdf8; padding: 4px 10px; border-radius: 9999px; font-size: 0.8rem; font-weight: 600; border: 1px solid #0284c7; display: inline-flex; align-items: center; gap: 6px; }
    .dot { width: 8px; height: 8px; background: #22c55e; border-radius: 50%; box-shadow: 0 0 8px #22c55e; display: inline-block; }
    .clock-display { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 1.3rem; font-weight: bold; color: #38bdf8; background: #1e293b; padding: 6px 12px; border-radius: 8px; border: 1px solid #334155; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .card { background: #1e293b; border-radius: 10px; padding: 16px; border: 1px solid #334155; }
    .card-title { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; margin-bottom: 6px; font-weight: 600; }
    .card-val { font-size: 1.5rem; font-weight: 700; color: #f8fafc; }
    .status-badge { display: inline-block; padding: 3px 8px; border-radius: 6px; font-size: 0.85rem; font-weight: 700; text-transform: uppercase; }
    .status-ACTIVE { background: rgba(34, 197, 94, 0.2); color: #4ade80; border: 1px solid #22c55e; }
    .status-PAUSED { background: rgba(234, 179, 8, 0.2); color: #facc15; border: 1px solid #eab308; }
    .status-CLOSED { background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid #ef4444; }
    .status-NOT_STARTED { background: rgba(148, 163, 184, 0.2); color: #94a3b8; border: 1px solid #64748b; }
    .btn { padding: 8px 14px; border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer; border: none; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
    .btn-primary { background: #2563eb; color: #fff; }
    .btn-primary:hover { background: #1d4ed8; }
    .btn-success { background: #16a34a; color: #fff; }
    .btn-success:hover { background: #15803d; }
    .btn-danger { background: #dc2626; color: #fff; }
    .btn-danger:hover { background: #b91c1c; }
    .btn-secondary { background: #334155; color: #f8fafc; }
    .pill-group { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
    .pill { padding: 6px 12px; border-radius: 20px; font-size: 0.85rem; font-weight: 600; cursor: pointer; background: #0f172a; border: 1px solid #475569; color: #cbd5e1; }
    .pill.active { background: #0284c7; border-color: #38bdf8; color: #fff; }
    input, select { background: #0f172a; border: 1px solid #475569; color: #f8fafc; padding: 7px 10px; border-radius: 6px; font-size: 0.88rem; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 0.85rem; }
    th { background: #0f172a; color: #94a3b8; text-align: left; padding: 8px 10px; border-bottom: 1px solid #334155; }
    td { padding: 8px 10px; border-bottom: 1px solid #334155; }
    tr:hover { background: rgba(51, 65, 85, 0.3); }
    .flex-between { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 8px; }
    .section-title { font-size: 1.05rem; font-weight: 700; color: #f8fafc; }
    .progress-bar { width: 100%; height: 6px; background: #0f172a; border-radius: 3px; overflow: hidden; margin-top: 6px; }
    .progress-fill { height: 100%; background: #3b82f6; width: 0%; }
    .banner { padding: 12px; border-radius: 8px; margin-bottom: 16px; display: none; }
    .banner-active { background: rgba(34, 197, 94, 0.15); border: 1px solid #22c55e; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="logo-area">
        <div>
          <h2 style="font-size: 1.3rem;">ESP32 Smart Attendance Gateway</h2>
          <div style="font-size: 0.8rem; color: #94a3b8; margin-top: 2px;">
            Classroom: <b style="color: #f8fafc;">ECE-C</b> | Mode: <b style="color: #f8fafc;">Direct AP</b>
            <span class="badge-ip" style="margin-left: 8px;"><span class="dot"></span>192.168.4.1</span>
          </div>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 12px;">
        <div id="clock" class="clock-display">--:--:--</div>
        <button class="btn btn-secondary" onclick="syncBrowserTime()">Sync Time</button>
      </div>
    </header>

    <!-- Active Override Banner -->
    <div id="overrideBanner" class="banner">
      <div>
        <span style="font-weight: 700; color: #4ade80;">⚡ Manual Attendance Override Active:</span>
        <span id="bannerPeriod" style="margin-left: 6px; color: #e2e8f0;">Period 2</span>
        <span id="bannerCountdown" style="margin-left: 12px; font-weight: 700; color: #facc15;">00:00 remaining</span>
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="btn btn-primary" onclick="extendSession(5)">+5 Mins</button>
        <button class="btn btn-danger" onclick="closeManualSession()">Close Session</button>
      </div>
    </div>

    <!-- Quick Stats Grid -->
    <div class="grid">
      <div class="card">
        <div class="card-title">Session State</div>
        <div id="sessionBadge" class="status-badge status-NOT_STARTED">Loading...</div>
        <div id="sessionSubtext" style="font-size: 0.8rem; color: #94a3b8; margin-top: 6px;">--</div>
      </div>
      <div class="card">
        <div class="card-title">Current Period & Subject</div>
        <div id="subjectCode" class="card-val" style="font-size: 1.2rem;">--</div>
        <div id="subjectName" style="font-size: 0.85rem; color: #94a3b8; margin-top: 4px;">--</div>
      </div>
      <div class="card">
        <div class="card-title">Attendance Roster</div>
        <div id="rosterStats" class="card-val">0 / 58</div>
        <div class="progress-bar"><div id="rosterFill" class="progress-fill"></div></div>
      </div>
      <div class="card">
        <div class="card-title">Quick Export</div>
        <a href="/api/reports/export/csv" download class="btn btn-primary" style="margin-top: 4px; width: 100%; justify-content: center;">
          📥 Download CSV Report
        </a>
      </div>
    </div>

    <!-- Manual Attendance Activation Card -->
    <div class="card" style="margin-bottom: 20px;">
      <div class="section-title" style="margin-bottom: 8px;">Manual Attendance Activation</div>
      <p style="font-size: 0.82rem; color: #94a3b8; margin-bottom: 12px;">
        Instantly open student attendance marking with a strictly enforced countdown timer.
      </p>
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
        <div>
          <label style="font-size: 0.8rem; color: #94a3b8; display: block; margin-bottom: 4px;">Period:</label>
          <select id="periodSelect">
            <option value="1">Period 1 (08:30 - 09:20)</option>
            <option value="2" selected>Period 2 (09:20 - 10:10)</option>
            <option value="3">Period 3 (10:10 - 11:00)</option>
            <option value="4">Period 4 (11:15 - 12:05)</option>
            <option value="5">Period 5 (12:05 - 12:55)</option>
            <option value="6">Period 6 (14:00 - 14:50)</option>
            <option value="7">Period 7 (14:50 - 15:40)</option>
            <option value="8">Period 8 (15:55 - 16:45)</option>
          </select>
        </div>
        <div>
          <label style="font-size: 0.8rem; color: #94a3b8; display: block; margin-bottom: 4px;">Duration:</label>
          <div class="pill-group" style="margin-bottom: 0;">
            <div class="pill" onclick="selectDuration(5, this)">5 Mins</div>
            <div class="pill active" onclick="selectDuration(10, this)">10 Mins</div>
            <div class="pill" onclick="selectDuration(15, this)">15 Mins</div>
            <input type="number" id="customDuration" placeholder="Custom" min="1" max="60" style="width: 80px;" oninput="selectDuration(this.value, null)">
          </div>
        </div>
        <div style="margin-top: 18px;">
          <button class="btn btn-success" onclick="activateManualSession()">⚡ Activate Attendance</button>
        </div>
      </div>
    </div>

    <!-- Live Attendance Roster Table -->
    <div class="card" style="margin-bottom: 20px;">
      <div class="flex-between">
        <div>
          <div class="section-title">Live Attendance Roster</div>
          <div style="font-size: 0.8rem; color: #94a3b8;">Real-time verified biometric attendance on this ESP32 gateway</div>
        </div>
        <input type="text" id="filterInput" placeholder="Filter Student ID..." onkeyup="filterRoster()" style="width: 200px;">
      </div>
      <div style="overflow-x: auto;">
        <table id="rosterTable">
          <thead>
            <tr>
              <th>#</th>
              <th>Student Roll No</th>
              <th>Period</th>
              <th>Status</th>
              <th>Method</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody id="rosterBody">
            <tr><td colspan="6" style="text-align: center; color: #64748b;">No attendance records recorded yet today.</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Classroom Timetable Reference -->
    <div class="card">
      <div class="section-title" style="margin-bottom: 10px;">Class Timetable — Semester 5 (ECE-C)</div>
      <div style="overflow-x: auto;">
        <table id="timetableTable">
          <thead>
            <tr>
              <th>Period</th>
              <th>Timing</th>
              <th>Code</th>
              <th>Subject</th>
              <th>Room</th>
              <th>Faculty</th>
            </tr>
          </thead>
          <tbody id="timetableBody"></tbody>
        </table>
      </div>
    </div>
  </div>

  <script>
    let selectedMinutes = 10;
    let pollInterval = null;

    function selectDuration(mins, el) {
      selectedMinutes = parseInt(mins) || 10;
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
      if (el) el.classList.add('active');
    }

    async function fetchDashboard() {
      try {
        const res = await fetch('/api/dashboard');
        const data = await res.json();
        if (data.success) {
          const badge = document.getElementById('sessionBadge');
          badge.textContent = data.session_status;
          badge.className = 'status-badge status-' + data.session_status;

          document.getElementById('rosterStats').textContent = data.present + ' / ' + data.total;
          const pct = Math.round((data.present / data.total) * 100);
          document.getElementById('rosterFill').style.width = pct + '%';
          document.getElementById('sessionSubtext').textContent = pct + '% attendance recorded';

          if (data.session_status === 'ACTIVE') {
            document.getElementById('overrideBanner').style.display = 'flex';
            document.getElementById('overrideBanner').className = 'banner banner-active';
            document.getElementById('bannerPeriod').textContent = 'Period ' + data.current_period;
          } else {
            document.getElementById('overrideBanner').style.display = 'none';
          }
        }
      } catch (err) { console.error('Dashboard poll error', err); }
    }

    async function fetchCurrentPeriod() {
      try {
        const res = await fetch('/api/current-period');
        const data = await res.json();
        if (data.success) {
          document.getElementById('subjectCode').textContent = data.subject_code || 'Period ' + data.period;
          document.getElementById('subjectName').textContent = (data.subject_name || '') + ' (' + (data.teacher || '') + ')';
        }
      } catch (err) {}
    }

    async function fetchClock() {
      try {
        const res = await fetch('/api/time');
        const data = await res.json();
        if (data.time) document.getElementById('clock').textContent = data.time;
      } catch (err) {}
    }

    async function fetchRoster() {
      try {
        const res = await fetch('/api/attendance/today');
        const data = await res.json();
        const tbody = document.getElementById('rosterBody');
        if (data.records && data.records.length > 0) {
          let html = '';
          data.records.forEach((r, idx) => {
            html += `<tr>
              <td>${idx + 1}</td>
              <td><b>${r.student_id}</b></td>
              <td>Period ${r.period}</td>
              <td><span class="status-badge status-ACTIVE">PRESENT</span></td>
              <td><span style="font-size:0.75rem; background:#334155; padding:2px 6px; border-radius:4px;">${r.authentication_method}</span></td>
              <td>${r.timestamp ? new Date(r.timestamp * 1000).toLocaleTimeString() : '--'}</td>
            </tr>`;
          });
          tbody.innerHTML = html;
        } else {
          tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #64748b;">No attendance records recorded yet today.</td></tr>';
        }
      } catch (err) {}
    }

    async function fetchTimetable() {
      try {
        const res = await fetch('/api/timetable');
        const data = await res.json();
        if (data.periods) {
          let html = '';
          data.periods.forEach(p => {
            html += `<tr>
              <td><b>Period ${p.period}</b></td>
              <td>${p.time}</td>
              <td><span style="color:#38bdf8; font-weight:600;">${p.subject_code}</span></td>
              <td>${p.subject_name}</td>
              <td>${p.room}</td>
              <td>${p.teacher}</td>
            </tr>`;
          });
          document.getElementById('timetableBody').innerHTML = html;
        }
      } catch (err) {}
    }

    async function activateManualSession() {
      const period = parseInt(document.getElementById('periodSelect').value);
      try {
        const res = await fetch('/api/attendance/manual/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ periodNumber: period, durationMinutes: selectedMinutes })
        });
        const data = await res.json();
        alert(data.message || 'Session activated!');
        fetchDashboard();
        fetchCurrentPeriod();
      } catch (err) { alert('Failed to activate session.'); }
    }

    async function extendSession(mins) {
      try {
        const res = await fetch('/api/attendance/manual/extend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ additionalMinutes: mins })
        });
        const data = await res.json();
        alert(data.message || 'Session extended!');
        fetchDashboard();
      } catch (err) { alert('Failed to extend session.'); }
    }

    async function closeManualSession() {
      if (!confirm('Are you sure you want to close and finalize this attendance session?')) return;
      try {
        const res = await fetch('/api/attendance/manual/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        const data = await res.json();
        alert(data.message || 'Session closed!');
        fetchDashboard();
      } catch (err) { alert('Failed to close session.'); }
    }

    async function syncBrowserTime() {
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];
      const timeStr = now.toTimeString().split(' ')[0];
      try {
        const res = await fetch('/api/time/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: dateStr, time: timeStr, source: 'browser' })
        });
        const data = await res.json();
        alert('ESP32 RTC Synchronized with your browser time: ' + timeStr);
        fetchClock();
      } catch (err) { alert('Time sync failed.'); }
    }

    function filterRoster() {
      const q = document.getElementById('filterInput').value.toLowerCase();
      const rows = document.querySelectorAll('#rosterBody tr');
      rows.forEach(r => {
        r.style.display = r.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    }

    // Auto-update clock second by second locally
    setInterval(() => {
      const c = document.getElementById('clock');
      if (c && c.textContent && c.textContent.includes(':')) {
        const parts = c.textContent.split(':');
        if (parts.length === 3) {
          let s = parseInt(parts[2]) + 1;
          let m = parseInt(parts[1]);
          let h = parseInt(parts[0]);
          if (s >= 60) { s = 0; m++; }
          if (m >= 60) { m = 0; h++; }
          if (h >= 24) h = 0;
          c.textContent = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
        }
      }
    }, 1000);

    // Initial Load & polling
    fetchDashboard();
    fetchCurrentPeriod();
    fetchClock();
    fetchRoster();
    fetchTimetable();
    setInterval(fetchDashboard, 3000);
    setInterval(fetchRoster, 3000);
  </script>
</body>
</html>)rawliteral";

// ================================================================
// WEB SERVER SETUP
// ================================================================

void setupServer() {

  // -------------------------------
  // EMBEDDED ADMIN PORTAL
  // -------------------------------

  server.on(
    "/",
    HTTP_GET,
    []() {
      addCors();
      server.send_P(200, "text/html", ADMIN_PORTAL_HTML);
    }
  );

  server.on(
    "/admin",
    HTTP_GET,
    []() {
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

      String json = "{";

      json += "\"status\":\"ok\",";
      json += "\"device\":\"ESP32\",";
      json += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"network\":\"DIRECT_ACCESS_POINT\",";
      json += "\"ssid\":\"" + String(AP_SSID) + "\",";
      json += "\"ip\":\"192.168.4.1\",";
      json += "\"date\":\"" + currentDate + "\",";
      json += "\"time\":\"" + getTimeString() + "\",";
      json += "\"firmware\":\"" + String(FIRMWARE_VERSION) + "\",";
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

      String json = "{";

      json += "\"success\":true,";
      json += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
      json += "\"device_name\":\"ESP32 Classroom Gateway\",";
      json += "\"classroom\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"mode\":\"DIRECT_ACCESS_POINT\",";
      json += "\"ssid\":\"" + String(AP_SSID) + "\",";
      json += "\"ip_address\":\"192.168.4.1\",";
      json += "\"firmware_version\":\"" + String(FIRMWARE_VERSION) + "\",";
      json += "\"connected_stations\":" + String(WiFi.softAPgetStationNum());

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

      int present = getPresentCount(currentPeriod);

      String json = "{";

      json += "\"success\":true,";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"period\":" + String(currentPeriod) + ",";
      json += "\"period_name\":\"Period " + String(currentPeriod) + "\",";
      json += "\"subject_code\":\"" + String(currentSubjectCode) + "\",";
      json += "\"subject_name\":\"" + jsonEscape(currentSubjectName) + "\",";
      json += "\"teacher\":\"" + jsonEscape(currentTeacher) + "\",";
      json += "\"room\":\"" + String(currentRoom) + "\",";
      json += "\"session_status\":\"";

      switch (sessionStatus) {

        case ACTIVE:
          json += "ACTIVE";
          break;

        case PAUSED:
          json += "PAUSED";
          break;

        case CLOSED:
          json += "CLOSED";
          break;

        default:
          json += "NOT_STARTED";
          break;
      }

      json += "\",";

      json += "\"present\":" + String(present) + ",";
      json += "\"total\":" + String(TOTAL_STUDENTS) + ",";
      json += "\"absent\":" + String(TOTAL_STUDENTS - present) + ",";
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

  // -------------------------------
  // STUDENTS
  // -------------------------------

  server.on(
    "/api/students",
    HTTP_GET,
    []() {

      String json = "{";

      json += "\"success\":true,";
      json += "\"class\":\"" + String(CLASSROOM_NAME) + "\",";
      json += "\"count\":58,";
      json += "\"students\":[";

      for (int i = 0; i < 58; i++) {

        if (i > 0) {
          json += ",";
        }

        char studentId[16];

        snprintf(
          studentId,
          sizeof(studentId),
          "25EC%03d",
          i + 1
        );

        json += "{";

        json += "\"student_id\":\"" + String(studentId) + "\",";
        json += "\"roll_number\":\"" + String(studentId) + "\",";
        json += "\"name\":\"" + jsonEscape(STUDENT_NAMES[i]) + "\",";
        json += "\"class\":\"" + String(CLASSROOM_NAME) + "\"";

        json += "}";
      }

      json += "]}";

      sendJSON(200, json);
    }
  );

  // -------------------------------
  // DASHBOARD
  // -------------------------------

  server.on(
    "/api/dashboard",
    HTTP_GET,
    []() {

      int present = getPresentCount(currentPeriod);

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
      json += "\"current_period\":" + String(currentPeriod) + ",";
      json += "\"present\":" + String(present) + ",";
      json += "\"total\":58,";
      json += "\"absent\":" + String(58 - present) + ",";
      json += "\"attendance_pct\":" + String((present * 100) / 58) + ",";
      json += "\"network\":\"DIRECT_ACCESS_POINT\",";
      json += "\"ip\":\"192.168.4.1\",";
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

      sessionStatus = ACTIVE;

      String json = "{";

      json += "\"success\":true,";
      json += "\"status\":\"ACTIVE\",";
      json += "\"period\":" + String(currentPeriod) + ",";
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

      sessionStatus = ACTIVE;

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

      sessionStatus = CLOSED;

      sendJSON(
        200,
        "{\"success\":true,\"status\":\"CLOSED\",\"message\":\"Attendance closed\"}"
      );

      Serial.println("[SESSION] CLOSED");
    }
  );

  // ==============================================================
  // MARK ATTENDANCE
  // ==============================================================

  server.on(
    "/api/attendance",
    HTTP_POST,
    []() {

      // ---------------------------------------------
      // Session check
      // ---------------------------------------------

      if (sessionStatus != ACTIVE) {

        sendJSON(
          400,
          "{\"success\":false,\"error_code\":\"SESSION_NOT_ACTIVE\",\"message\":\"Attendance session is not active\"}"
        );

        return;
      }

      String body = server.arg("plain");

      // ---------------------------------------------
      // Student ID
      // ---------------------------------------------

      String studentId = getJsonString(body, "studentId");

      if (studentId.length() == 0) {
        studentId = getJsonString(body, "student_id");
      }

      if (studentId.length() == 0) {

        sendJSON(
          400,
          "{\"success\":false,\"message\":\"Student ID is required\"}"
        );

        return;
      }

      // ---------------------------------------------
      // Authentication method
      // ---------------------------------------------

      String method = getJsonString(
        body,
        "authenticationMethod"
      );

      if (method.length() == 0) {

        method = getJsonString(
          body,
          "authentication_method"
        );
      }

      if (method.length() == 0) {
        method = "BIOMETRIC";
      }

      // ---------------------------------------------
      // Period
      // ---------------------------------------------

      int period = getJsonInt(body, "period");

      if (period < 1 || period > 8) {
        period = currentPeriod;
      }

      // ---------------------------------------------
      // Verify student
      // ---------------------------------------------

      if (!studentExists(studentId.c_str())) {

        sendJSON(
          400,
          "{\"success\":false,\"error_code\":\"INVALID_STUDENT\",\"message\":\"Student does not exist\"}"
        );

        return;
      }

      // ---------------------------------------------
      // Duplicate check
      // ---------------------------------------------

      if (
        duplicateAttendance(
          studentId.c_str(),
          currentDate.c_str(),
          period
        )
      ) {

        String json = "{";

        json += "\"success\":false,";
        json += "\"error_code\":\"DUPLICATE_ATTENDANCE\",";
        json += "\"message\":\"Attendance already marked for this student and period\"";

        json += "}";

        sendJSON(400, json);

        return;
      }

      // ---------------------------------------------
      // Storage capacity
      // ---------------------------------------------

      if (attendanceCount >= MAX_ATTENDANCE_RECORDS) {

        sendJSON(
          507,
          "{\"success\":false,\"message\":\"Attendance storage is full\"}"
        );

        return;
      }

      // ---------------------------------------------
      // Create record
      // ---------------------------------------------

      AttendanceRecord& record =
        attendanceRecords[attendanceCount];

      memset(
        &record,
        0,
        sizeof(AttendanceRecord)
      );

      strncpy(
        record.studentId,
        studentId.c_str(),
        sizeof(record.studentId) - 1
      );

      strncpy(
        record.date,
        currentDate.c_str(),
        sizeof(record.date) - 1
      );

      record.period = period;

      strncpy(
        record.status,
        "PRESENT",
        sizeof(record.status) - 1
      );

      strncpy(
        record.method,
        method.c_str(),
        sizeof(record.method) - 1
      );

      record.timetableVersion =
        timetableVersion;

      record.timestamp =
        secondsSinceMidnight;

      // ---------------------------------------------
      // Save
      // ---------------------------------------------

      int recordIndex = attendanceCount;

      attendanceCount++;

      saveAttendanceRecord(recordIndex);

      saveSettings();

      // ---------------------------------------------
      // Count present
      // ---------------------------------------------

      int present =
        getPresentCount(period);

      // ---------------------------------------------
      // Response
      // ---------------------------------------------

      String json = "{";

      json += "\"success\":true,";
      json += "\"message\":\"Attendance marked successfully\",";
      json += "\"studentId\":\"";
      json += studentId;
      json += "\",";
      json += "\"period\":";
      json += String(period);
      json += ",";
      json += "\"status\":\"PRESENT\",";
      json += "\"authenticationMethod\":\"";
      json += jsonEscape(method);
      json += "\",";
      json += "\"timetableVersion\":";
      json += String(timetableVersion);
      json += ",";
      json += "\"date\":\"";
      json += currentDate;
      json += "\",";
      json += "\"time\":\"";
      json += getTimeString();
      json += "\",";
      json += "\"presentCount\":";
      json += String(present);
      json += ",";
      json += "\"totalStudents\":58";

      json += "}";

      sendJSON(200, json);

      Serial.print("[ATTENDANCE] ");
      Serial.print(studentId);
      Serial.print(" -> PRESENT | Period ");
      Serial.print(period);
      Serial.print(" | ");
      Serial.println(method);
    }
  );

  // ==============================================================
  // TIME SYNCHRONIZATION
  // ==============================================================

  server.on(
    "/api/time",
    HTTP_GET,
    []() {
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

      String date =
        getJsonString(body, "date");

      String time =
        getJsonString(body, "time");

      if (date.length() > 0) {

        currentDate = date;

        preferences.putString(
          "date",
          currentDate
        );
      }

      if (time.length() > 0) {

        int minutes =
          getMinutes(time.c_str());

        int h =
          time.substring(0, 2).toInt();

        int m =
          time.substring(3, 5).toInt();

        int s = 0;

        if (time.length() >= 8) {
          s =
            time.substring(6, 8).toInt();
        }

        if (
          h >= 0 &&
          h <= 23 &&
          m >= 0 &&
          m <= 59 &&
          s >= 0 &&
          s <= 59
        ) {

          secondsSinceMidnight =
            (unsigned long)h * 3600UL +
            (unsigned long)m * 60UL +
            (unsigned long)s;

          preferences.putUInt(
            "seconds",
            secondsSinceMidnight
          );

          lastClockMillis =
            millis();
        }
      }

      String json = "{";

      json += "\"success\":true,";
      json += "\"date\":\"";
      json += currentDate;
      json += "\",";
      json += "\"time\":\"";
      json += getTimeString();
      json += "\"";

      json += "}";

      sendJSON(200, json);

      Serial.print("[CLOCK] ");
      Serial.print(currentDate);
      Serial.print(" ");
      Serial.println(getTimeString());
    }
  );

  // ==============================================================
  // ALIASES
  // ==============================================================

  server.on(
    "/api/attendance/session/current",
    HTTP_GET,
    []() {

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

      String date =
        getJsonString(body, "date");

      String time =
        getJsonString(body, "time");

      if (date.length() > 0) {

        currentDate = date;

        preferences.putString(
          "date",
          currentDate
        );
      }

      if (time.length() > 0) {

        int h =
          time.substring(0, 2).toInt();

        int m =
          time.substring(3, 5).toInt();

        int s = 0;

        if (time.length() >= 8) {
          s =
            time.substring(6, 8).toInt();
        }

        secondsSinceMidnight =
          (unsigned long)h * 3600UL +
          (unsigned long)m * 60UL +
          (unsigned long)s;

        preferences.putUInt(
          "seconds",
          secondsSinceMidnight
        );

        lastClockMillis =
          millis();
      }

      sendJSON(
        200,
        "{\"success\":true,\"message\":\"ESP32 time synchronized\"}"
      );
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
      if (dur <= 0) dur = 10;
      manualDurationMinutes = dur;
      isManualOverride = true;
      manualSessionExpiryMs = millis() + ((unsigned long)dur * 60UL * 1000UL);
      sessionStatus = ACTIVE;

      String json = "{";
      json += "\"success\":true,";
      json += "\"status\":\"ACTIVE\",";
      json += "\"isManualOverride\":true,";
      json += "\"durationMinutes\":" + String(dur) + ",";
      json += "\"remainingSeconds\":" + String(dur * 60) + ",";
      json += "\"period\":" + String(currentPeriod) + ",";
      json += "\"message\":\"Manual attendance session activated for " + String(dur) + " mins\"";
      json += "}";
      sendJSON(200, json);
      Serial.printf("[SESSION] MANUAL ACTIVATION: Period %d for %d mins\n", currentPeriod, dur);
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
      sessionStatus = CLOSED;
      isManualOverride = false;
      manualSessionExpiryMs = 0;
      sendJSON(200, "{\"success\":true,\"status\":\"CLOSED\",\"message\":\"Manual session closed\"}");
      Serial.println("[SESSION] CLOSED by admin/teacher");
    }
  );

  // ==============================================================
  // REPORT CSV EXPORT
  // ==============================================================

  server.on(
    "/api/reports/export/csv",
    HTTP_GET,
    []() {
      addCors();
      server.sendHeader("Content-Disposition", "attachment; filename=\"attendance_" + currentDate + ".csv\"");
      String csv = "Date,Period,Student ID,Status,Auth Method,Timetable Version\n";
      for (int i = 0; i < attendanceCount; i++) {
        csv += String(attendanceRecords[i].date) + ",";
        csv += String(attendanceRecords[i].period) + ",";
        csv += String(attendanceRecords[i].studentId) + ",";
        csv += String(attendanceRecords[i].status) + ",";
        csv += String(attendanceRecords[i].method) + ",";
        csv += String(attendanceRecords[i].timetableVersion) + "\n";
      }
      server.send(200, "text/csv", csv);
      Serial.println("[REPORT] CSV export downloaded");
    }
  );

  // ==============================================================
  // OPTIONS / 404
  // ==============================================================

  server.onNotFound(
    []() {

      if (server.method() == HTTP_OPTIONS) {

        addCors();

        server.send(
          204,
          "text/plain",
          ""
        );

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
// CLOCK
// ================================================================

void updateClock() {

  unsigned long now =
    millis();

  if (
    now - lastClockMillis >= 1000
  ) {

    unsigned long elapsed =
      (now - lastClockMillis) / 1000;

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
// SETTINGS
// ================================================================

void loadSettings() {

  preferences.begin(
    "smartatt",
    false
  );

  currentDate =
    preferences.getString(
      "date",
      "2026-09-19"
    );

  secondsSinceMidnight =
    preferences.getUInt(
      "seconds",
      9UL * 3600UL
    );

  timetableVersion =
    preferences.getInt(
      "version",
      1
    );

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

    int p1 =
      data.indexOf('|');

    int p2 =
      data.indexOf('|', p1 + 1);

    int p3 =
      data.indexOf('|', p2 + 1);

    int p4 =
      data.indexOf('|', p3 + 1);

    int p5 =
      data.indexOf('|', p4 + 1);

    if (
      p1 < 0 ||
      p2 < 0 ||
      p3 < 0 ||
      p4 < 0 ||
      p5 < 0
    ) {
      continue;
    }

    String student =
      data.substring(
        0,
        p1
      );

    String date =
      data.substring(
        p1 + 1,
        p2
      );

    String period =
      data.substring(
        p2 + 1,
        p3
      );

    String status =
      data.substring(
        p3 + 1,
        p4
      );

    String method =
      data.substring(
        p4 + 1,
        p5
      );

    String version =
      data.substring(
        p5 + 1
      );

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

    attendanceRecords[i].period =
      period.toInt();

    strncpy(
      attendanceRecords[i].status,
      status.c_str(),
      sizeof(attendanceRecords[i].status) - 1
    );

    strncpy(
      attendanceRecords[i].method,
      method.c_str(),
      sizeof(attendanceRecords[i].method) - 1
    );

    attendanceRecords[i].timetableVersion =
      version.toInt();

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
// STUDENT VALIDATION
// ================================================================

bool studentExists(
  const char* studentId
) {

  if (
    strlen(studentId) != 7
  ) {
    return false;
  }

  if (
    strncmp(
      studentId,
      "25EC",
      4
    ) != 0
  ) {
    return false;
  }

  int number =
    atoi(studentId + 4);

  return (
    number >= 1 &&
    number <= 58
  );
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

  strncpy(
    currentSubjectName,
    timetable[index].subject,
    sizeof(currentSubjectName) - 1
  );

  strncpy(
    currentTeacher,
    timetable[index].teacher,
    sizeof(currentTeacher) - 1
  );

  strncpy(
    currentRoom,
    timetable[index].room,
    sizeof(currentRoom) - 1
  );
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
// SIMPLE JSON STRING PARSER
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

  int quote2 =
    body.indexOf(
      '"',
      quote1 + 1
    );

  if (quote2 < 0) {
    return "";
  }

  return body.substring(
    quote1 + 1,
    quote2
  );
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
    "Content-Type,Authorization"
  );
}

// ================================================================
// SEND JSON
// ================================================================

void sendJSON(
  int statusCode,
  const String& json
) {

  addCors();

  server.send(
    statusCode,
    "application/json",
    json
  );
}