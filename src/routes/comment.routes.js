import express from 'express';
import {
  getComments,
  createComment,
  updateComment,
  deleteComment,
} from '../controllers/comment.controller.js';
import { protect } from '../middlewares/auth.js';
import { checkPermission } from '../middlewares/checkPermission.js';

const router = express.Router();

router.use(protect);

router.get('/', getComments);
router.post('/', checkPermission('comment'), createComment);
router.patch('/:id', updateComment);
router.delete('/:id', deleteComment);

export default router;
