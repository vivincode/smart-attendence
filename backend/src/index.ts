import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import { initDatabase } from './database/db';
import { initWebSocketServer } from './websocket/ws.server';
import { detectLocalNetwork } from './middleware/auth.middleware';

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
import { ESP32Controller } from './controllers/esp32.controller';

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

// ESP32 Direct Gateway Endpoints (as defined in Section 16 & Section 26)
app.get('/api/health', ESP32Controller.getHealth);
app.get('/api/current-period', ESP32Controller.getCurrentPeriod);
app.get('/api/timetable/summary', ESP32Controller.getTimetableSummary);
app.get('/api/dashboard', ESP32Controller.getDashboardSummary);

// Standard REST API Routes
app.use('/api/time', timeRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/esp32', esp32Routes);
app.use('/api/demo', demoRoutes);
app.use('/api/admin', adminRoutes);

// Root health & status
app.get('/', (req: Request, res: Response) => {
  res.json({
    name: 'Smart Attendance System - Classroom Local Node',
    status: 'ONLINE',
    mode: 'STANDALONE_LOCAL_OFFLINE',
    network: req.isLocalNetwork ? 'LOCAL_CLASSROOM_NETWORK' : 'INTERNET',
    version: '1.0.0',
    classroom: 'ECE-C'
  });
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
