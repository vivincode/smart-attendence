import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);
router.use(requireRole('ADMIN', 'TUTOR'));

router.get('/stats', AdminController.getStats);
router.get('/audit-logs', AdminController.getAuditLogs);
router.get('/periods', AdminController.getPeriods);
router.put('/periods/:id', requireRole('ADMIN'), AdminController.updatePeriod);
router.get('/settings', AdminController.getSettings);
router.put('/settings', requireRole('ADMIN'), AdminController.updateSetting);
router.get('/teachers', AdminController.getTeachers);
router.get('/tutors', AdminController.getTutors);

export default router;
