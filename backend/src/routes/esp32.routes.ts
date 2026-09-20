import { Router } from 'express';
import { ESP32Controller } from '../controllers/esp32.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

// Device admin monitoring
router.get('/devices', authenticate, ESP32Controller.getDevices);
router.post('/heartbeat', ESP32Controller.heartbeat);

export default router;
