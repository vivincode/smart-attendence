import { Router } from 'express';
import { TimetableController } from '../controllers/timetable.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.get('/', authenticate, TimetableController.getActiveTimetable);
router.get('/metadata', authenticate, TimetableController.getMetadata);
router.get('/diff', authenticate, TimetableController.getDiff);
router.get('/draft', authenticate, requireRole('TUTOR', 'ADMIN'), TimetableController.getDraftTimetable);
router.post('/draft', authenticate, requireRole('TUTOR', 'ADMIN'), TimetableController.saveDraft);
router.put('/draft', authenticate, requireRole('TUTOR', 'ADMIN'), TimetableController.saveDraft);
router.post('/import', authenticate, requireRole('TUTOR', 'ADMIN'), TimetableController.importTimetable);
router.post('/publish', authenticate, requireRole('TUTOR', 'ADMIN'), TimetableController.publishTimetable);
router.get('/versions', authenticate, TimetableController.getVersionHistory);
router.post('/restore/:versionId', authenticate, requireRole('TUTOR', 'ADMIN'), TimetableController.restoreVersion);

export default router;
