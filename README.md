# Smart Attendance System

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Class](https://img.shields.io/badge/Class-ECE--C%20(59%20Students)-brightgreen.svg)]()
[![Works Offline](https://img.shields.io/badge/Internet-Not%20Required-orange.svg)]()
[![Biometric Check-In](https://img.shields.io/badge/Check--In-Phone%20Fingerprint-blueviolet.svg)]()

A simple, fast, and tamper-proof classroom attendance system built for **Class ECE-C** (59 students). Students check in on their phones in seconds using their fingerprint, teachers see the live class list update right away, and **no internet connection is needed**.

---

## Why This Exists

Taking roll call by hand wastes class time, and paper sheets or shared codes are easy to fake. Smart Attendance solves both problems:

- **No Internet Needed:** A small Wi-Fi box in the classroom connects everyone locally — no cloud accounts, no mobile data, and no server lag.
- **No Proxy Attendance:** Students confirm with their phone's fingerprint (or face unlock), and each account is locked to their own phone. Your fingerprint never leaves your phone.
- **Two Quick Check-Ins:** Attendance opens for 5 minutes at the start of class and 5 minutes near the end, so everyone is present for the whole lecture.
- **Live Updates:** Teachers watch students check in live on the web dashboard, and a mini screen + speaker on the classroom box announce updates in real time.
- **Safe History:** Changing next week's timetable never alters or breaks past attendance records.

---

## How It Works

```
  1. Teacher starts class        2. Student taps "Mark"       3. Phone checks fingerprint      4. Saved & shown live
  ┌─────────────────────┐        ┌─────────────────────┐      ┌──────────────────────────┐     ┌─────────────────────┐
  │ Teacher clicks      │        │ Student connects to │      │ Phone asks for           │     │ Box beeps / speaks, │
  │ "Start Attendance"  │  ───►  │ classroom Wi-Fi and │ ───► │ fingerprint and sends a  │ ───►│ teacher screen      │
  │ on the dashboard.   │        │ opens the app.      │      │ secure "I'm here" proof. │     │ turns green live!   │
  └─────────────────────┘        └─────────────────────┘      └──────────────────────────┘     └─────────────────────┘
```

1. **Connect in Class:** Students and the teacher connect to the classroom Wi-Fi (hosted by the small ESP32 hardware box or the classroom router).
2. **Start the Period:** The teacher clicks **Start Attendance** on the web dashboard.
3. **Tap & Scan:** Students open the Android app, tap **Mark Attendance**, and touch their phone's fingerprint sensor.
4. **Instant Confirmation:**
   - The student gets a green **"You're Marked!"** screen.
   - The teacher's web page updates that student's row to **Present** right away.
   - The classroom hardware box shows the updated count on its mini screen and plays a quick confirmation chime.

---

## Web Dashboard Screenshots

The web dashboard gives **Teachers**, **Class Tutors**, **Admins**, and **Students** everything they need in one place.

### Sign-In Screen
Clean login page with one-click demo buttons so anyone can test all four roles right away.

![Web Login Screen](docs/images/web-login.png)

### Teacher Dashboard
Teachers can start or pause a class session with one click, see how many students are present, and search or filter the 59-student list live.

![Teacher Dashboard](docs/images/web-teacher-dashboard.png)

### Admin Control Center
Admins can monitor the classroom hardware box, open check-in windows, manage student accounts, and export attendance sheets as CSV files.

![Admin Control Center](docs/images/web-admin-dashboard.png)

### Student Web Portal
Students can also view their attendance percentage, check the current period, and review their past check-ins from any browser on the classroom Wi-Fi.

![Student Web Portal](docs/images/web-student-portal.png)

---

## Android App Screenshots

Students use the Android app to check their timetable, view their attendance score, and mark attendance with their fingerprint.

| Sign-In | Student Home | Weekly Timetable |
| :---: | :---: | :---: |
| <img src="docs/images/app-login.png" width="240" alt="Android Login Screen" /> | <img src="docs/images/app-home.png" width="240" alt="Android Student Home" /> | <img src="docs/images/app-timetable.png" width="240" alt="Android Weekly Timetable" /> |

---

## Circuit Diagram & Classroom Hardware

At the heart of the classroom setup is an affordable **ESP32** Wi-Fi board powered by any regular 5V USB phone charger or power bank. You can use the ESP32 by itself, or plug in the optional mini screen, speaker, and status lights below.

![Classroom Hardware Circuit Diagram](docs/images/circuit-diagram.svg)

### Parts & Connections

| Part | What It Does | Connects To (ESP32 Pin) |
| :--- | :--- | :--- |
| **ESP32-WROOM-32** | Main classroom Wi-Fi brain | Powered via USB (5V) |
| **0.96" OLED Screen** *(optional)* | Shows current period and Present / Absent count | `VCC → 3.3V`, `GND → GND`, `SDA → GPIO 21`, `SCL → GPIO 22` |
| **MAX98357A Audio Amp + Speaker** *(optional)* | Plays voice & chime alerts when students check in | `VIN → 5V`, `GND → GND`, `BCLK → GPIO 26`, `LRC → GPIO 25`, `DIN → GPIO 27` |
| **Green & Red LEDs** *(optional)* | Green flashes on check-in; Red flashes on error | `Green → GPIO 4`, `Red → GPIO 5` (with 220Ω resistors) |
| **Piezo Buzzer** *(optional)* | Short confirmation beep | `GPIO 18` |

---

## Try It Out (Quick Start)

### Demo Accounts
You can log in with any of these ready-made accounts (or use the quick buttons on the login page):

| Role | Username / Roll No. | Password | What You Can Do |
| :--- | :--- | :--- | :--- |
| **Student** | `715526106119` (up to `...177`) | `Demo@123` | View classes, check attendance history, mark attendance |
| **Teacher** | `TEACHER001` | `Demo@123` | Start/pause class check-ins and watch the live roster |
| **Tutor** | `TUTOR001` | `Demo@123` | Edit, publish, or restore class timetables |
| **Admin** | `ADMIN001` | `Demo@123` | Manage students, hardware status, and export CSV reports |

### 1. Run the Backend Server
```bash
cd backend
npm install
npm run seed    # Loads the 59 students, timetable, and sample data
npm run dev     # Starts the server on http://localhost:5000
```

### 2. Run the Web Dashboard
```bash
cd web-dashboard
npm install
npm run dev     # Opens the dashboard on http://localhost:3000
```

### 3. Run the Android App
1. Open the `android-app/` folder in **Android Studio**.
2. Wait for the project to finish syncing, then click **Run** on an Android phone or emulator.
3. In the app's **Settings** screen, point it to your server address (for example `http://10.0.2.2:5000` on an emulator, or `http://192.168.4.1` when connected to the ESP32).

### 4. Set Up the ESP32 Box (Optional Hardware)
1. Open `esp32/smart_attendance_esp32/smart_attendance_esp32.ino` in **Arduino IDE**.
2. Install the **ESP32** board package and the **ArduinoJson** library.
3. Select **ESP32 Dev Module**, plug in your board via USB, and click **Upload**.

---

## What's Inside Each Folder

```
smart-attendance/
├── android-app/     # Android student app (Kotlin + Jetpack Compose)
├── web-dashboard/   # Web dashboards for Teachers, Tutors, Admins & Students
├── backend/         # Local server that stores attendance & handles live updates
├── database/        # SQLite database file and table layout
├── esp32/           # Code for the ESP32 classroom Wi-Fi hardware box
└── docs/            # Detailed technical guides and screenshots
```

---

## More Guides (For Developers)

If you want to dive into the technical details:
- [System Architecture](docs/ARCHITECTURE.md)
- [API & Live Events Reference](docs/API.md)
- [Database Structure](docs/DATABASE.md)
- [ESP32 Flashing & Setup Guide](docs/ESP32_SETUP.md)
- [Step-by-Step Demo Walkthrough](docs/DEMO.md)
