import express from 'express';
import {
  getTasks,
  createTask,
  getTask,
  updateTask,
  deleteTask,
  changeStatus,
  assignTask,
  reorderTasks,
  getTaskActivity,
  getArchivedTasks,
  unarchiveTask
} from '../controllers/task.controller.js';
import { protect } from '../middlewares/auth.js';
import { checkPermission } from '../middlewares/checkPermission.js';

const router = express.Router();

router.use(protect);

// Reorder must come before /:id to avoid route conflict
router.patch('/reorder', reorderTasks);
router.get('/archived', getArchivedTasks);

router.get('/', getTasks);
router.post('/', checkPermission('create_task'), createTask);
router.get('/:id', getTask);
router.patch('/:id/unarchive', checkPermission('edit_task'), unarchiveTask);
router.patch('/:id', updateTask);
router.delete('/:id', checkPermission('delete_task'), deleteTask);
router.patch('/:id/status', checkPermission('change_task_status'), changeStatus);
router.patch('/:id/assign', checkPermission('assign_task'), assignTask);
router.get('/:id/activity', getTaskActivity);

export default router;
