import express from 'express';
import { register, login, logout, changePassword, joinWorkspace } from '../controllers/auth.controller.js';
import { protect } from '../middlewares/auth.js';
import rateLimit from 'express-rate-limit';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { status: 'fail', message: 'Too many requests, please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/register', register);                   // public signup
router.post('/login', authLimiter, login);
router.post('/logout', protect, logout);
router.patch('/change-password', protect, changePassword);
router.post('/join/:inviteToken', joinWorkspace);      // public — user may not be logged in yet

export default router;
