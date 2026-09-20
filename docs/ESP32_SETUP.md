# ESP32 Hardware Gateway Setup & Flashing Guide

## 1. Hardware Specifications

The **Smart Attendance ESP32 Gateway** runs on any standard **ESP32-WROOM-32** (or ESP32 NodeMCU 38-pin / 30-pin board).

| Feature | Specification |
| :--- | :--- |
| **SoC** | Espressif ESP32-D0WDQ6 (Xtensa dual-core 32-bit LX6 @ 240 MHz) |
| **SRAM** | 520 KB internal SRAM |
| **Flash Memory** | 4 MB SPI Flash |
| **Wi-Fi** | 802.11 b/g/n (up to 150 Mbps) |
| **Antenna** | On-board PCB trace antenna |
| **Operating Voltage** | 3.3V logic (5V input via micro-USB or VIN pin) |
| **Power Consumption** | ~80 mA average in SoftAP mode, 160 mA burst |

---

## 2. Operating Modes & Network Architecture

### Autonomous Direct SoftAP Architecture (100% Standalone Offline)
In this mode, the ESP32 creates the classroom Wi-Fi Access Point directly. No external router, laptop backend server, internet connection, or cloud infrastructure is needed.
* **SSID**: `SMART-ATTENDANCE`
* **Password**: `Smart@123`
* **Static Gateway IP**: `192.168.4.1`
* **Subnet Mask**: `255.255.255.0`
* **Gateway**: `192.168.4.1`
* **Android App Direct Base URL**: `http://192.168.4.1` (REST API at `http://192.168.4.1/api/`)

---

## 3. Hardware Pinout & Indicator Circuitry

```
                  +-------------------+
                  |   ESP32-WROOM-32  |
                  |                   |
    [5V USB/VIN] -| VIN           GND |- [GND Rail]
                  |                   |
    [Green LED]  -| GPIO 4       GPIO2|- [Built-in Blue Status LED]
    [Red LED]    -| GPIO 5            |
    [Buzzer]     -| GPIO 18           |
                  +-------------------+
```

### Pin Allocation
| GPIO Pin | Peripheral | Behavior |
| :--- | :--- | :--- |
| **GPIO 2** | Built-in Blue LED | Solid ON = SoftAP active; Fast blink = Handling incoming HTTP request |
| **GPIO 4** *(Optional)* | Green LED (220Ω resistor) | Pulses 500ms on successful attendance marked |
| **GPIO 5** *(Optional)* | Red LED (220Ω resistor) | Pulses 500ms on duplicate attendance or validation failure |
| **GPIO 18** *(Optional)* | Active 5V Piezo Buzzer | 100ms chirp on attendance confirmation |

---

## 4. Software & Flashing Instructions

### 4.1 Arduino IDE Configuration
1. Install **Arduino IDE v2.3+**.
2. Open **File &rarr; Preferences**.
3. In **Additional Boards Manager URLs**, add:
   ```
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
4. Open **Tools &rarr; Board &rarr; Boards Manager**, search for `esp32` by **Espressif Systems**, and click **Install**.
5. Open **Tools &rarr; Manage Libraries**, search for **ArduinoJson** by *Benoît Blanchon*, and install version **6.21.x** or **7.x**.

### 4.2 Board Settings
In the **Tools** menu, select the following parameters:
* **Board**: `ESP32 Dev Module`
* **Upload Speed**: `921600` (or `115200` if connection is unstable)
* **CPU Frequency**: `240MHz (WiFi/BT)`
* **Flash Frequency**: `80MHz`
* **Flash Mode**: `QIO`
* **Flash Size**: `4MB (32Mb)`
* **Partition Scheme**: `Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)`
* **Port**: Select the COM port corresponding to Silicon Labs CP210x or CH340 USB driver.

### 4.3 Flashing the Firmware
1. Open `esp32/smart_attendance_esp32/smart_attendance_esp32.ino`.
2. Verify Wi-Fi configuration constants at the top of the file:
   ```cpp
   const char* ap_ssid = "SMART-ATTENDANCE";
   const char* ap_password = "Smart@123";
   IPAddress local_ip(192, 168, 4, 1);
   IPAddress gateway(192, 168, 4, 1);
   IPAddress subnet(255, 255, 255, 0);
   ```
3. Click **Upload** (Arrow icon).
4. If your board requires boot intervention, hold down the **BOOT** button on the ESP32 until the upload console displays `Connecting........_____.....`.
5. Once complete, open **Tools &rarr; Serial Monitor** at `115200 baud`.
6. You will observe the startup log:
   ```
   =========================================
   SMART ATTENDANCE SYSTEM - ESP32 GATEWAY
   Class: ECE-C (58 Students)
   Direct SoftAP: SMART-ATTENDANCE
   IP Address: 192.168.4.1
   HTTP Server: Port 80
   Health: OK
   =========================================
   ```

---

## 5. Firmware REST Endpoints

The ESP32 firmware implements a standalone embedded HTTP server on port 80:

| Endpoint | Method | Function |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Returns device status, uptime, free heap memory, and classroom ID |
| `/api/current-period` | `GET` | Returns active period, subject, room, and present count |
| `/api/timetable` | `GET` | Returns active timetable structure |
| `/api/dashboard` | `GET` | Returns live stats (Total: 58, Present: 42, Absent: 16) |
| `/api/students` | `GET` | Returns student roster |
| `/api/attendance` | `POST` | Marks student attendance with biometric validation |
| `/api/attendance/start` | `POST` | Starts a period attendance session |
| `/api/attendance/pause` | `POST` | Pauses the active attendance session |
| `/api/attendance/resume` | `POST` | Resumes a paused session |
| `/api/attendance/close` | `POST` | Finalizes and closes the session |
| `/api/time/sync` | `POST` | Synchronizes internal RTC clock without internet NTP |

---

## 6. Classroom Field Troubleshooting

### Symptom 1: Mobile Devices Cannot Connect to SoftAP
* **Cause**: Some modern Android phones disconnect from Wi-Fi networks that do not have active internet uplinks.
* **Resolution**: When Android displays `"This network has no internet access. Stay connected?"`, select **"Always stay connected"** or **"Don't ask again"**.

### Symptom 2: ESP32 Bootloops on Power Up
* **Cause**: Insufficient current during Wi-Fi transmission bursts (requires up to 250mA peak).
* **Resolution**: Power the ESP32 using a dedicated 5V/2A USB wall adapter rather than an unpowered USB hub, or solder a 470µF 10V electrolytic capacitor across `VIN` and `GND`.

### Symptom 3: Duplicate Device MAC Conflicts
* **Resolution**: If multiple ESP32 gateways are used across departments (e.g. ECE-A, ECE-B, ECE-C), configure distinct AP channels (Channel 1, 6, 11) in `WiFi.softAP(ap_ssid, ap_password, channel)` to prevent 2.4 GHz RF collisions.
