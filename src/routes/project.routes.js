import express from 'express';
import {
  getProjects,
  createProject,
  getProject,
  updateProject,
  updateVisibility,
  deleteProject,
  addCustomStatus,
  deleteCustomStatus,
  reorderStatuses,
} from '../controllers/project.controller.js';
import { protect, restrictTo } from '../middlewares/auth.js';
import { checkPermission } from '../middlewares/checkPermission.js';

const router = express.Router();

router.use(protect);

router.get('/', getProjects);
router.post('/', checkPermission('create_project'), createProject);
router.get('/:id', getProject);
router.patch('/:id', checkPermission('edit_project'), updateProject);
router.patch('/:id/visibility', restrictTo('admin', 'manager'), updateVisibility);
router.delete('/:id', restrictTo('admin'), deleteProject);

// Custom status routes
router.post('/:id/statuses', checkPermission('edit_project'), addCustomStatus);
router.patch('/:id/statuses/reorder', checkPermission('edit_project'), reorderStatuses);
router.delete('/:id/statuses/:statusId', checkPermission('edit_project'), deleteCustomStatus);

export default router;
