import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { StudentsController } from '../controllers/students.controller';
import { AttendanceController } from '../controllers/attendance.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);
router.use(requireRole('ADMIN', 'TUTOR', 'TEACHER'));

router.get('/stats', AdminController.getStats);
router.get('/audit-logs', AdminController.getAuditLogs);
router.get('/periods', AdminController.getPeriods);
router.post('/periods', requireRole('ADMIN', 'TUTOR'), AdminController.createPeriod);
router.put('/periods/:id', requireRole('ADMIN', 'TUTOR'), AdminController.updatePeriod);
router.delete('/periods/:id', requireRole('ADMIN', 'TUTOR'), AdminController.deletePeriod);
router.get('/settings', AdminController.getSettings);
router.put('/settings', requireRole('ADMIN', 'TUTOR'), AdminController.updateSetting);
router.get('/teachers', AdminController.getTeachers);
router.get('/tutors', AdminController.getTutors);

// Admin Student Management aliases
router.get('/students', StudentsController.getAll);
router.get('/students/:id', StudentsController.getById);
router.post('/students', requireRole('ADMIN', 'TUTOR'), StudentsController.create);
router.put('/students/:id', requireRole('ADMIN', 'TUTOR'), StudentsController.update);
router.delete('/students/:id', requireRole('ADMIN', 'TUTOR'), StudentsController.remove);
router.post('/students/:id/password', requireRole('ADMIN', 'TUTOR'), StudentsController.changePassword);
router.post('/students/:id/reset-password', requireRole('ADMIN', 'TUTOR'), StudentsController.changePassword);
router.post('/students/:id/reset-device', requireRole('ADMIN', 'TUTOR'), StudentsController.resetDevice);

// Admin Temporary Session Activation alias
router.post('/session/activate', AttendanceController.activateManualSession);

export default router;
