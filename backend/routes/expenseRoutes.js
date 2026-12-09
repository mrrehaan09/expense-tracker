import express from 'express';
import {
  getExpenses,
  getMonthlyAnalytics,
  exploreExpenses,
  exportExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
} from '../controllers/expenseController.js';
import protect from '../middleware/authMiddleware.js';

const router = express.Router();

// All expense routes require valid JWT auth
router.use(protect);

router.get('/', getExpenses);
router.get('/monthly', getMonthlyAnalytics);
router.get('/explore', exploreExpenses);
router.get('/export', exportExpenses);
router.post('/', createExpense);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

export default router;
