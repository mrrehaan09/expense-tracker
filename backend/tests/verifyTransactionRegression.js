import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import app from '../server.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import { connectTestDb, disconnectTestDb } from './testDbHelper.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function startEphemeralServer(expressApp) {
  return new Promise((resolve) => {
    const server = expressApp.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   FinTrack Transaction & Analytics Regression Suite   ');
  console.log('       (Isolated HTTP Integration & Persistence)      ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_regression_key';

  const testPrefix = `tx_reg_${Date.now()}`;
  const createdUserIds = [];
  const createdExpenseIds = [];
  const createdGroupIds = [];
  let server;

  try {
    assert(
      dbName === 'expense_tracker_test',
      `Test DB ("${dbName}") is strictly isolated from production`
    );

    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const userA = await User.create({
      name: `${testPrefix}_UserA`,
      email: `${testPrefix}_a@example.com`,
      password: passwordHash,
      role: 'user',
      status: 'active',
    });
    const userB = await User.create({
      name: `${testPrefix}_UserB`,
      email: `${testPrefix}_b@example.com`,
      password: passwordHash,
      role: 'user',
      status: 'active',
    });
    createdUserIds.push(userA._id, userB._id);

    const tokenA = jwt.sign(
      { id: userA._id.toString(), role: userA.role, tokenVersion: userA.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const tokenB = jwt.sign(
      { id: userB._id.toString(), role: userB.role, tokenVersion: userB.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const srv = await startEphemeralServer(app);
    server = srv.server;
    const baseUrl = srv.baseUrl;

    const authHeadersA = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenA}`,
    };
    const authHeadersB = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenB}`,
    };

    // [1/6] Validation on POST /api/expenses
    console.log('\n[1/6] Testing Expense Validation...');
    const emptyTitleRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: authHeadersA,
      body: JSON.stringify({ title: '   ', amount: 100, type: 'expense', category: 'Food & Dining' }),
    });
    assert(emptyTitleRes.status === 400, 'Rejects empty title with HTTP 400');

    const badAmountRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: authHeadersA,
      body: JSON.stringify({ title: 'Invalid Zero', amount: 0, type: 'expense', category: 'Food & Dining' }),
    });
    assert(badAmountRes.status === 400, 'Rejects amount <= 0 with HTTP 400');

    // [2/6] Create Personal Expense & Income
    console.log('\n[2/6] Testing Personal Expense & Income Creation...');
    const createExpenseRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: authHeadersA,
      body: JSON.stringify({
        title: 'Disposable Coffee',
        amount: 250,
        type: 'expense',
        category: 'Food & Dining',
        paymentMethod: 'UPI - Google Pay',
        date: '2026-12-01',
        note: 'Morning brew',
        group: null,
      }),
    });
    const createExpenseData = await createExpenseRes.json();
    assert(createExpenseRes.status === 201 && createExpenseData.success, 'Creates personal expense (HTTP 201)');
    const expenseId = createExpenseData.transaction?._id;
    if (expenseId) createdExpenseIds.push(expenseId);
    assert(createExpenseData.transaction?.group === null, 'Personal expense stores group=null');

    const createIncomeRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: authHeadersA,
      body: JSON.stringify({
        title: 'Disposable Bonus',
        amount: 1000,
        type: 'income',
        category: 'Salary & Wages',
        paymentMethod: 'Bank Transfer / NEFT',
        date: '2026-12-01',
        note: 'Monthly payout',
        group: null,
      }),
    });
    const createIncomeData = await createIncomeRes.json();
    assert(createIncomeRes.status === 201 && createIncomeData.success, 'Creates personal income (HTTP 201)');
    const incomeId = createIncomeData.transaction?._id;
    if (incomeId) createdExpenseIds.push(incomeId);

    // [3/6] Create Disposable Group & Assign / Reassign Transactions
    console.log('\n[3/6] Testing Group Creation & Transaction Group Assignment...');
    const createGroupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: authHeadersA,
      body: JSON.stringify({ title: `${testPrefix}_Trip`, color: '#E87935' }),
    });
    const createGroupData = await createGroupRes.json();
    assert(createGroupRes.status === 201 && createGroupData.success, 'Creates disposable group (HTTP 201)');
    const groupId = createGroupData.group?._id;
    if (groupId) createdGroupIds.push(groupId);

    // [4/6] Edit Transaction & Verify Persistence on Re-fetch
    console.log('\n[4/6] Testing Transaction Edit (PUT /api/expenses/:id) & Persistence...');
    const editRes = await fetch(`${baseUrl}/api/expenses/${expenseId}`, {
      method: 'PUT',
      headers: authHeadersA,
      body: JSON.stringify({
        title: 'Disposable Dinner Updated',
        amount: 400,
        type: 'expense',
        category: 'Groceries',
        paymentMethod: 'Credit Card',
        date: '2026-11-30',
        note: 'Updated note',
        group: groupId,
      }),
    });
    const editData = await editRes.json();
    assert(editRes.status === 200 && editData.success, 'PUT /api/expenses/:id returns HTTP 200');
    assert(editData.transaction?.title === 'Disposable Dinner Updated', 'Updated title returned');
    assert(editData.transaction?.amount === 400, 'Updated amount (400) returned');
    assert(editData.transaction?.category === 'Groceries', 'Updated category returned');
    assert(editData.transaction?.group?._id === groupId, 'Assigned transaction to group on edit');

    // Cross-user isolation check
    const crossEditRes = await fetch(`${baseUrl}/api/expenses/${expenseId}`, {
      method: 'PUT',
      headers: authHeadersB,
      body: JSON.stringify({ title: 'Hacked Title' }),
    });
    assert(crossEditRes.status === 404, 'Blocks another user from editing transaction (HTTP 404)');

    // Re-fetch GET /api/expenses and verify persistence + dashboard/analytics totals
    console.log('\n[5/6] Testing Re-fetch Persistence, Dashboard Totals & Category Breakdown...');
    const fetchRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'GET',
      headers: authHeadersA,
    });
    const fetchData = await fetchRes.json();
    assert(fetchRes.status === 200 && fetchData.success, 'GET /api/expenses returns HTTP 200');

    const persistedTx = (fetchData.transactions || []).find((t) => t._id === expenseId);
    assert(persistedTx?.title === 'Disposable Dinner Updated', 'Edited title persisted in MongoDB');
    assert(persistedTx?.amount === 400, 'Edited amount persisted in MongoDB');
    assert(persistedTx?.group?._id === groupId, 'Group assignment persisted in MongoDB');
    assert(fetchData.summary?.totalIncome === 1000, 'Dashboard totalIncome = 1000');
    assert(fetchData.summary?.totalExpense === 400, 'Dashboard totalExpense = 400');
    assert(fetchData.summary?.totalBalance === 600, 'Dashboard totalBalance = 600');
    assert(fetchData.summary?.transactionCount === 2, 'Dashboard transactionCount = 2');

    const groceriesCat = (fetchData.categoryBreakdown || []).find(
      (c) => c.name === 'Groceries'
    );
    assert(
      Boolean(groceriesCat && groceriesCat.amount === 400 && groceriesCat.percentage === 100),
      'Category breakdown reflects updated Groceries=400 (100%)'
    );

    // Reassign back to Personal (group: null)
    const unassignRes = await fetch(`${baseUrl}/api/expenses/${expenseId}`, {
      method: 'PUT',
      headers: authHeadersA,
      body: JSON.stringify({ group: null }),
    });
    const unassignData = await unassignRes.json();
    assert(unassignRes.status === 200 && unassignData.transaction?.group === null, 'Reassigns group transaction back to Personal (group: null)');

    // [6/6] Delete Disposable Transactions & Group + Verify Totals Reset
    console.log('\n[6/6] Testing Disposable Transaction & Group Deletion...');
    const crossDeleteRes = await fetch(`${baseUrl}/api/expenses/${expenseId}`, {
      method: 'DELETE',
      headers: authHeadersB,
    });
    assert(crossDeleteRes.status === 404, 'Blocks another user from deleting transaction (HTTP 404)');

    const delExpRes = await fetch(`${baseUrl}/api/expenses/${expenseId}`, {
      method: 'DELETE',
      headers: authHeadersA,
    });
    assert(delExpRes.status === 200, 'Deletes disposable expense (HTTP 200)');

    const delIncRes = await fetch(`${baseUrl}/api/expenses/${incomeId}`, {
      method: 'DELETE',
      headers: authHeadersA,
    });
    assert(delIncRes.status === 200, 'Deletes disposable income (HTTP 200)');

    const delGrpRes = await fetch(`${baseUrl}/api/groups/${groupId}`, {
      method: 'DELETE',
      headers: authHeadersA,
    });
    assert(delGrpRes.status === 200, 'Deletes disposable group (HTTP 200)');

    const afterCleanRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'GET',
      headers: authHeadersA,
    });
    const afterCleanData = await afterCleanRes.json();
    assert(afterCleanData.summary?.transactionCount === 0, 'Transaction count returns to 0 after cleanup');
    assert(afterCleanData.summary?.totalBalance === 0, 'Total balance returns to 0 after cleanup');
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (createdExpenseIds.length > 0) {
      await Expense.deleteMany({ _id: { $in: createdExpenseIds } });
    }
    if (createdGroupIds.length > 0) {
      await Group.deleteMany({ _id: { $in: createdGroupIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await disconnectTestDb();
  }

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Regression test suite crashed:', err);
  process.exit(1);
});
