import { Router } from 'express';
import { ReportsController } from '../controllers/reports.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

router.get('/daily', authenticate, ReportsController.getDailyReport);
router.get('/weekly', authenticate, ReportsController.getWeeklyReport);
router.get('/heatmap', authenticate, ReportsController.getHeatmap);
router.get('/records', authenticate, ReportsController.getFilteredDailyRecords);
router.get('/analytics', authenticate, ReportsController.getAnalytics);
router.get('/student', authenticate, ReportsController.getStudentReport);
router.get('/subject', authenticate, ReportsController.getSubjectReport);
router.get('/export/csv', ReportsController.exportCSV);
router.get('/csv', ReportsController.exportCSV);

export default router;
