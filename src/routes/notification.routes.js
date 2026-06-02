import express from 'express';
import {
  getNotifications,
  markAllRead,
  markOneRead,
  deleteNotification,
} from '../controllers/notification.controller.js';
import { protect } from '../middlewares/auth.js';

const router = express.Router();

router.use(protect);

router.get('/', getNotifications);
router.patch('/mark-all-read', markAllRead);
router.patch('/:id/read', markOneRead);
router.delete('/:id', deleteNotification);

export default router;
