import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import { initDatabase } from './database/db';
import { initWebSocketServer } from './websocket/ws.server';
import { detectLocalNetwork, authenticate } from './middleware/auth.middleware';

// Routes
import authRoutes from './routes/auth.routes';
import attendanceRoutes from './routes/attendance.routes';
import timetableRoutes from './routes/timetable.routes';
import studentsRoutes from './routes/students.routes';
import reportsRoutes from './routes/reports.routes';
import esp32Routes from './routes/esp32.routes';
import demoRoutes from './routes/demo.routes';
import adminRoutes from './routes/admin.routes';
import timeRoutes from './routes/time.routes';
import deviceRoutes from './routes/device.routes';
import { ESP32Controller } from './controllers/esp32.controller';
import { AdminController } from './controllers/admin.controller';
import { AttendanceController } from './controllers/attendance.controller';

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 5000;

// Initialize Database
initDatabase();

// Initialize WebSockets
initWebSocketServer(server);

// Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Classroom-Network']
}));
app.use(express.json());
app.use(detectLocalNetwork);

// Request Logger
app.use((req: Request, res: Response, next: NextFunction) => {
  const isLocal = req.isLocalNetwork ? '[LOCAL-LAN]' : '[EXTERNAL]';
  console.log(`${new Date().toISOString()} ${isLocal} ${req.method} ${req.url}`);
  next();
});

// ESP32 Direct Gateway Endpoints (as defined in Section 16 & Section 25)
app.get('/api/health', ESP32Controller.getHealth);
app.get('/api/current-period', ESP32Controller.getCurrentPeriod);
app.get('/api/timetable/summary', ESP32Controller.getTimetableSummary);
app.get('/api/dashboard', ESP32Controller.getDashboardSummary);
app.get('/api/periods', AdminController.getPeriods);
app.get('/api/audit', authenticate, AdminController.getAuditLogs);
app.post('/api/session/activate', authenticate, AttendanceController.activateManualSession);
app.post('/api/session/close', authenticate, AttendanceController.closeManualSession);

// Standard REST API Routes
app.use('/api/time', timeRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/device', deviceRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/esp32', esp32Routes);
app.use('/api/demo', demoRoutes);
app.use('/api/admin', adminRoutes);

// Serve built Web Admin Dashboard static assets if present
const dashboardDistPath = path.resolve(__dirname, '../../web-dashboard/dist');
app.use('/assets', express.static(path.join(dashboardDistPath, 'assets')));

// Root health & status (or Web Admin Dashboard when opened in a browser)
app.get('/', (req: Request, res: Response) => {
  const accept = req.headers.accept || '';
  if (accept.includes('text/html')) {
    res.sendFile(path.join(dashboardDistPath, 'index.html'));
    return;
  }
  res.json({
    name: 'Smart Attendance System - Classroom Local Node',
    status: 'ONLINE',
    mode: 'STANDALONE_LOCAL_OFFLINE',
    network: req.isLocalNetwork ? 'LOCAL_CLASSROOM_NETWORK' : 'INTERNET',
    version: '1.0.0',
    classroom: 'ECE-C'
  });
});

// SPA routes for Admin Dashboard (/admin, /login, /teacher, /tutor, /student)
app.get(['/admin', '/login', '/teacher', '/tutor', '/student'], (req: Request, res: Response) => {
  res.sendFile(path.join(dashboardDistPath, 'index.html'));
});

// Central 404 Handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.url} not found.` });
});

// Central Error Handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Server error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

export { app, server };

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(` SMART ATTENDANCE LOCAL BACKEND SERVER RUNNING`);
    console.log(` Listening on: http://localhost:${PORT} (0.0.0.0)`);
    console.log(` WebSocket Stream: ws://localhost:${PORT}/ws`);
    console.log(` Mode: OFFLINE-READY LOCAL CLASSROOM NETWORK`);
    console.log(` Class: ECE-C (58 Students)`);
    console.log(`====================================================`);
  });
}
