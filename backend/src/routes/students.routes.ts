import { Router } from 'express';
import { StudentsController } from '../controllers/students.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.get('/', authenticate, StudentsController.getAll);
router.get('/:id', authenticate, StudentsController.getById);
router.post('/', authenticate, requireRole('ADMIN', 'TUTOR'), StudentsController.create);
router.put('/:id', authenticate, requireRole('ADMIN', 'TUTOR'), StudentsController.update);
router.delete('/:id', authenticate, requireRole('ADMIN', 'TUTOR'), StudentsController.remove);
router.post('/:id/password', authenticate, requireRole('ADMIN', 'TUTOR'), StudentsController.changePassword);
router.post('/:id/reset-password', authenticate, requireRole('ADMIN', 'TUTOR'), StudentsController.changePassword);
router.post('/:id/reset-device', authenticate, requireRole('ADMIN', 'TUTOR'), StudentsController.resetDevice);

export default router;
