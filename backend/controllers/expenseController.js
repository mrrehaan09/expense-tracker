import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import {
  buildExplorerQuery,
  getSortSpec,
  MAX_EXPORT_LIMIT,
  normalizeTags,
} from '../utils/expenseExplorer.js';
import {
  buildMonthlyAnalyticsResponse,
  validateMonthlyQueryParams,
} from '../utils/monthlyAnalytics.js';

// ─── @route  GET /api/expenses ───────────────────────────────────────────────
export const getExpenses = async (req, res) => {
  try {
    const userId = req.user.id;

    // Fetch all transactions for this user, newest first, populated with group info
    const transactions = await Expense.find({ user: userId })
      .populate('group', 'title color')
      .sort({ date: -1, createdAt: -1 })
      .lean();

    // Calculate summaries from real data
    let totalIncome = 0;
    let totalExpense = 0;
    const categoryTotals = {};
    const monthlyMap = {};

    transactions.forEach((tx) => {
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'income') {
        totalIncome += amount;
      } else {
        totalExpense += amount;
        // Category breakdown for expenses
        const cat = tx.category || 'Other';
        categoryTotals[cat] = (categoryTotals[cat] || 0) + amount;
      }

      // Monthly aggregation: Format as 'YYYY-MM' and 'MMM YYYY'
      const txDate = new Date(tx.date);
      const yearMonthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;
      const monthLabel = txDate.toLocaleString('en-IN', { month: 'short' });

      if (!monthlyMap[yearMonthKey]) {
        monthlyMap[yearMonthKey] = {
          key: yearMonthKey,
          month: monthLabel,
          year: txDate.getFullYear(),
          income: 0,
          expense: 0,
        };
      }
      if (tx.type === 'income') {
        monthlyMap[yearMonthKey].income += amount;
      } else {
        monthlyMap[yearMonthKey].expense += amount;
      }
    });

    const totalBalance = totalIncome - totalExpense;

    // Format category breakdown
    const categoryBreakdown = Object.keys(categoryTotals).map((cat) => ({
      name: cat,
      amount: categoryTotals[cat],
      percentage: totalExpense > 0 ? Math.round((categoryTotals[cat] / totalExpense) * 100) : 0,
    })).sort((a, b) => b.amount - a.amount);

    // Format monthly stats sorted chronologically
    const monthlyStats = Object.keys(monthlyMap)
      .sort()
      .map((k) => monthlyMap[k]);

    res.status(200).json({
      success: true,
      summary: {
        totalBalance,
        totalIncome,
        totalExpense,
        transactionCount: transactions.length,
      },
      categoryBreakdown,
      monthlyStats,
      transactions,
    });
  } catch (err) {
    console.error('[getExpenses error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch expenses' });
  }
};

// ─── @route  POST /api/expenses ──────────────────────────────────────────────
export const createExpense = async (req, res) => {
  try {
    const { title, amount, type, category, paymentMethod, date, note } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Transaction title is required' });
    }

    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Please provide a valid amount greater than 0' });
    }

    const txType = type === 'income' ? 'income' : 'expense';

    if (!category || !category.trim()) {
      return res.status(400).json({ success: false, message: 'Category is required' });
    }

    // Verify group ownership if group is assigned
    let validatedGroupId = null;
    const targetGroup = req.body.group || req.body.groupId;
    if (targetGroup && targetGroup !== 'null') {
      if (!mongoose.Types.ObjectId.isValid(targetGroup)) {
        return res.status(400).json({ success: false, message: 'Invalid group ID format' });
      }
      const groupDoc = await Group.findOne({ _id: targetGroup, user: req.user.id });
      if (!groupDoc) {
        return res.status(404).json({ success: false, message: 'Selected group does not exist or unauthorized' });
      }
      validatedGroupId = groupDoc._id;
    }

    const tagResult = normalizeTags(req.body.tags);
    if (!tagResult.valid) {
      return res.status(400).json({ success: false, message: tagResult.error });
    }

    const expense = await Expense.create({
      user: req.user.id,
      group: validatedGroupId,
      title: title.trim(),
      amount: parsedAmount,
      type: txType,
      category: category.trim(),
      paymentMethod: paymentMethod && paymentMethod.trim() ? paymentMethod.trim() : 'Other',
      date: date ? new Date(date) : new Date(),
      note: note ? note.trim() : '',
      tags: tagResult.tags,
    });

    await expense.populate('group', 'title color');

    res.status(201).json({
      success: true,
      message: 'Transaction added successfully',
      transaction: expense,
    });
  } catch (err) {
    console.error('[createExpense error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to create transaction' });
  }
};

// ─── @route  PUT /api/expenses/:id ───────────────────────────────────────────
// @desc   Update a transaction and assign, change, or remove its group
export const updateExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, amount, type, category, paymentMethod, date, note } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID format' });
    }

    const expense = await Expense.findOne({ _id: id, user: req.user.id });
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Transaction not found or unauthorized' });
    }

    // Handle group assignment / reassignment / removal
    if ('group' in req.body || 'groupId' in req.body) {
      const targetGroup = req.body.group !== undefined ? req.body.group : req.body.groupId;

      if (!targetGroup || targetGroup === 'null') {
        // Disassociate from group (make it personal)
        expense.group = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(targetGroup)) {
          return res.status(400).json({ success: false, message: 'Invalid group ID format' });
        }
        // Strict ownership check: ensure target group belongs to the authenticated user
        const groupDoc = await Group.findOne({ _id: targetGroup, user: req.user.id });
        if (!groupDoc) {
          return res.status(404).json({ success: false, message: 'Selected group does not exist or unauthorized' });
        }
        expense.group = groupDoc._id;
      }
    }

    if (title !== undefined) {
      if (!title || !title.trim()) {
        return res.status(400).json({ success: false, message: 'Transaction title cannot be empty' });
      }
      expense.title = title.trim();
    }

    if (amount !== undefined) {
      const parsedAmount = Number(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Please provide a valid amount greater than 0' });
      }
      expense.amount = parsedAmount;
    }

    if (type !== undefined) {
      expense.type = type === 'income' ? 'income' : 'expense';
    }

    if (category !== undefined) {
      if (!category || !category.trim()) {
        return res.status(400).json({ success: false, message: 'Category is required' });
      }
      expense.category = category.trim();
    }

    if (paymentMethod !== undefined) {
      expense.paymentMethod = paymentMethod && paymentMethod.trim() ? paymentMethod.trim() : 'Other';
    }

    if (date !== undefined) {
      const parsedDate = new Date(date);
      if (!isNaN(parsedDate.getTime())) {
        expense.date = parsedDate;
      }
    }

    if (note !== undefined) {
      expense.note = note ? note.trim() : '';
    }

    if ('tags' in req.body) {
      const tagResult = normalizeTags(req.body.tags);
      if (!tagResult.valid) {
        return res.status(400).json({ success: false, message: tagResult.error });
      }
      expense.tags = tagResult.tags;
    }

    await expense.save();
    await expense.populate('group', 'title color');

    res.status(200).json({
      success: true,
      message: 'Transaction updated successfully',
      transaction: expense,
    });
  } catch (err) {
    console.error('[updateExpense error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to update transaction' });
  }
};

// ─── @route  DELETE /api/expenses/:id ────────────────────────────────────────
export const deleteExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await Expense.findOneAndDelete({ _id: id, user: req.user.id });

    if (!expense) {
      return res.status(404).json({ success: false, message: 'Transaction not found or unauthorized' });
    }

    res.status(200).json({
      success: true,
      message: 'Transaction deleted successfully',
      id,
    });
  } catch (err) {
    console.error('[deleteExpense error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to delete transaction' });
  }
};

// ─── @route  GET /api/expenses/monthly ───────────────────────────────────────
// @desc   Timezone-aware historical monthly income, expense, savings & MoM aggregation
export const getMonthlyAnalytics = async (req, res) => {
  try {
    const validated = validateMonthlyQueryParams(req.query);
    if (!validated.valid) {
      return res.status(400).json({ success: false, message: validated.error });
    }

    const { tzOffset, yearFilter } = validated;
    const tzOffsetMs = tzOffset * 60 * 1000;
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);

    const aggRows = await Expense.aggregate([
      { $match: { user: userObjectId } },
      {
        $project: {
          type: 1,
          amount: 1,
          localDate: { $subtract: ['$date', tzOffsetMs] },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: '$localDate' },
            month: { $month: '$localDate' },
            type: '$type',
          },
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]);

    const result = buildMonthlyAnalyticsResponse(aggRows, { yearFilter, tzOffset });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('[getMonthlyAnalytics error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to load monthly analytics' });
  }
};

// ─── @route  GET /api/expenses/explore ───────────────────────────────────────
// @desc   Smart Transaction Explorer: combined filtering, sorting, pagination & full-dataset summary
export const exploreExpenses = async (req, res) => {
  try {
    const built = buildExplorerQuery(req.user.id, req.query);
    if (!built.valid) {
      return res.status(400).json({ success: false, message: built.error });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const sortSpec = getSortSpec(req.query.sort);
    const { filter } = built;

    const [transactions, aggStats, availableTags] = await Promise.all([
      Expense.find(filter)
        .select('-__v')
        .populate('group', 'title color')
        .sort(sortSpec)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Expense.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$type',
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
      Expense.distinct('tags', { user: new mongoose.Types.ObjectId(req.user.id) }),
    ]);

    let totalIncome = 0;
    let totalExpense = 0;
    let transactionCount = 0;

    for (const row of aggStats) {
      const amt = Number(row.total) || 0;
      const cnt = Number(row.count) || 0;
      transactionCount += cnt;
      if (row._id === 'income') {
        totalIncome += amt;
      } else {
        totalExpense += amt;
      }
    }

    const totalPages = Math.max(1, Math.ceil(transactionCount / limit));

    res.status(200).json({
      success: true,
      transactions,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
        transactionCount,
      },
      pagination: {
        page,
        limit,
        total: transactionCount,
        totalPages,
      },
      availableTags: (availableTags || []).filter(Boolean).sort((a, b) => a.localeCompare(b)),
    });
  } catch (err) {
    console.error('[exploreExpenses error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to explore transactions' });
  }
};

function escapeCsvCell(value) {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// ─── @route  GET /api/expenses/export ────────────────────────────────────────
// @desc   Export all filtered matching transactions (JSON for PDF, or UTF-8 CSV)
export const exportExpenses = async (req, res) => {
  try {
    const built = buildExplorerQuery(req.user.id, req.query);
    if (!built.valid) {
      return res.status(400).json({ success: false, message: built.error });
    }

    const sortSpec = getSortSpec(req.query.sort);
    const transactions = await Expense.find(built.filter)
      .select('-__v')
      .populate('group', 'title color')
      .sort(sortSpec)
      .limit(MAX_EXPORT_LIMIT)
      .lean();

    let totalIncome = 0;
    let totalExpense = 0;
    for (const tx of transactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'income') totalIncome += amt;
      else totalExpense += amt;
    }

    if (req.query.format === 'csv') {
      const headers = [
        'Date',
        'Title',
        'Description',
        'Type',
        'Category',
        'Group',
        'Tags',
        'Payment Method',
        'Amount',
        'Notes',
      ];
      const rows = transactions.map((tx) => {
        const d = tx.date ? new Date(tx.date).toISOString().slice(0, 10) : '';
        const groupLabel = tx.group?.title || 'Personal Transaction';
        const tagsLabel = Array.isArray(tx.tags) ? tx.tags.join('; ') : '';
        const noteText = tx.note || '';
        return [
          d,
          tx.title || '',
          tx.description || noteText,
          tx.type === 'income' ? 'Income' : 'Expense',
          tx.category || 'Other',
          groupLabel,
          tagsLabel,
          tx.paymentMethod || 'Other',
          Number(tx.amount || 0).toFixed(2),
          noteText,
        ]
          .map(escapeCsvCell)
          .join(',');
      });

      const csvContent = `\uFEFF${headers.join(',')}\r\n${rows.join('\r\n')}`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="FinTrack_Transactions_${new Date().toISOString().slice(0, 10)}.csv"`
      );
      return res.status(200).send(csvContent);
    }

    res.status(200).json({
      success: true,
      transactions,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
        transactionCount: transactions.length,
      },
    });
  } catch (err) {
    console.error('[exportExpenses error]:', err.message);
    res.status(500).json({ success: false, message: 'Failed to export transactions' });
  }
};
