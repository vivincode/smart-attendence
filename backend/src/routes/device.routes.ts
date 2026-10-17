import { Router } from 'express';
import { optionalAuth } from '../middleware/auth.middleware';
import {
  getDeviceStatus,
  registerDevice,
  revokeDevice,
  listDeviceBindings
} from '../controllers/device.controller';

const router = Router();

router.get('/status', optionalAuth, getDeviceStatus);
router.post('/register', optionalAuth, registerDevice);
router.post('/revoke', optionalAuth, revokeDevice);
router.get('/list', optionalAuth, listDeviceBindings);

export default router;
