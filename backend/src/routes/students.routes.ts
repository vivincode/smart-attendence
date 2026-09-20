import { Router } from 'express';
import { StudentsController } from '../controllers/students.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.get('/', authenticate, StudentsController.getAll);
router.get('/:id', authenticate, StudentsController.getById);
router.post('/', authenticate, requireRole('ADMIN'), StudentsController.create);
router.put('/:id', authenticate, requireRole('ADMIN'), StudentsController.update);

export default router;
