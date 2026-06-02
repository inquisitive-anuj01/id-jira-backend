import express from 'express';
import {
  getMe,
  updateMe,
  getUsers,
  getUser,
  updateUser,
  deactivateUser,
} from '../controllers/user.controller.js';
import { protect } from '../middlewares/auth.js';

const router = express.Router();

router.use(protect);

// /me routes must come before /:id
router.get('/me', getMe);
router.patch('/me', updateMe);

router.get('/', getUsers);
router.get('/:id', getUser);
router.patch('/:id', updateUser);
router.delete('/:id', deactivateUser);

export default router;
