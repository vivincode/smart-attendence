import { Router } from 'express';
import { AttendanceController } from '../controllers/attendance.controller';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.middleware';

const router = Router();

// Cryptographic Challenge-Response Attendance routes
router.post('/challenge', optionalAuth, AttendanceController.issueChallenge);
router.post('/verify', optionalAuth, AttendanceController.verifyAttendance);

// Student routes (Two-Stage Attendance + Generic endpoint)
router.post('/', authenticate, requireRole('STUDENT'), AttendanceController.markAttendance);
router.post('/first-session', authenticate, requireRole('STUDENT'), AttendanceController.markFirstSession);
router.post('/second-session', authenticate, requireRole('STUDENT'), AttendanceController.markSecondSession);
router.get('/today', authenticate, AttendanceController.getTodayAttendance);
router.get('/student/:id', authenticate, AttendanceController.getStudentAttendanceHistory);

// Session controls (Teacher, Tutor, Admin)
router.get('/session/current', authenticate, AttendanceController.getCurrentSession);
router.get('/session/:sessionId/live', authenticate, AttendanceController.getLiveSessionStats);
router.post('/start', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.startSession);
router.post('/pause', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.pauseSession);
router.post('/resume', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.resumeSession);
router.post('/close', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.closeSession);

// Manual attendance activation & manual student marking override controls (Admin, Teacher, Tutor)
router.post('/manual/activate', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.activateManualSession);
router.post('/manual/extend', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.extendManualSession);
router.post('/manual/close', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.closeManualSession);
router.post('/manual/mark', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.markManualAttendance);

export default router;
