import express from 'express';
import {
  getProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
} from '../controllers/project.controller.js';
import { protect, restrictTo } from '../middlewares/auth.js';
import { checkPermission } from '../middlewares/checkPermission.js';

const router = express.Router();

router.use(protect);

router.get('/', getProjects);
router.post('/', checkPermission('create_project'), createProject);
router.get('/:id', getProject);
router.patch('/:id', checkPermission('edit_project'), updateProject);
router.delete('/:id', restrictTo('admin'), deleteProject);

export default router;
