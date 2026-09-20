import { Router } from 'express';
import { TimeController } from '../controllers/time.controller';

const router = Router();

router.get('/', TimeController.getTime);
router.post('/', TimeController.syncTime);
router.post('/sync', TimeController.syncTime);

export default router;
