import express from 'express';
import {
  getWorkspace,
  updateWorkspace,
  deleteWorkspace,
  resetInviteToken,
  getMembers,
  updateMemberPermissions,
  removeMember,
  createWorkspace,
  createWorkspaceMember,
} from '../controllers/workspace.controller.js';
import { protect, restrictTo } from '../middlewares/auth.js';

const router = express.Router();

// All workspace routes require auth
router.use(protect);

router.post('/', restrictTo('admin'), createWorkspace);
router.get('/', getWorkspace);
router.get('/:id', getWorkspace);
router.patch('/:id', restrictTo('admin'), updateWorkspace);
router.delete('/:id', restrictTo('admin'), deleteWorkspace);
router.post('/:id/reset-invite', restrictTo('admin'), resetInviteToken);
router.get('/:id/members', getMembers);
router.post('/:id/members', restrictTo('admin'), createWorkspaceMember);
router.patch('/:id/members/:userId/permissions', restrictTo('admin'), updateMemberPermissions);
router.delete('/:id/members/:userId', restrictTo('admin'), removeMember);

export default router;
