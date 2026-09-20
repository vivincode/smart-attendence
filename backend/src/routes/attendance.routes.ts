import { Router } from 'express';
import { AttendanceController } from '../controllers/attendance.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

// Student routes
router.post('/', authenticate, requireRole('STUDENT'), AttendanceController.markAttendance);
router.get('/today', authenticate, AttendanceController.getTodayAttendance);
router.get('/student/:id', authenticate, AttendanceController.getStudentAttendanceHistory);

// Session controls (Teacher, Tutor, Admin)
router.get('/session/current', authenticate, AttendanceController.getCurrentSession);
router.get('/session/:sessionId/live', authenticate, AttendanceController.getLiveSessionStats);
router.post('/start', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.startSession);
router.post('/pause', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.pauseSession);
router.post('/resume', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.resumeSession);
router.post('/close', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.closeSession);

// Manual attendance activation override controls (Admin, Teacher, Tutor)
router.post('/manual/activate', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.activateManualSession);
router.post('/manual/extend', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.extendManualSession);
router.post('/manual/close', authenticate, requireRole('TEACHER', 'TUTOR', 'ADMIN'), AttendanceController.closeManualSession);

export default router;
