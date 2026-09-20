import { Router } from 'express';
import { DemoController } from '../controllers/demo.controller';

const router = Router();

router.post('/simulate-checkin', DemoController.simulateCheckin);
router.post('/reset', DemoController.resetDemo);

export default router;
