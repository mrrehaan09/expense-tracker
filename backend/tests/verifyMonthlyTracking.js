import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import app from '../server.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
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
  console.log('   FinTrack Monthly Financial Aggregation Test Suite  ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_monthly_key';

  const prefix = `monthly_${Date.now()}`;
  const createdUserIds = [];
  const createdExpenseIds = [];
  let server;

  try {
    assert(dbName === 'expense_tracker_test', `Isolated test DB ("${dbName}")`);

    const serverInfo = await startEphemeralServer(app);
    server = serverInfo.server;
    const { baseUrl } = serverInfo;

    const hashedPassword = await bcrypt.hash('TestPass123!', 10);
    const [userA, userB, userC] = await User.create([
      {
        name: 'Monthly User A',
        email: `${prefix}_a@fintrack.test`,
        password: hashedPassword,
        isVerified: true,
      },
      {
        name: 'Monthly User B',
        email: `${prefix}_b@fintrack.test`,
        password: hashedPassword,
        isVerified: true,
      },
      {
        name: 'Monthly User C Empty',
        email: `${prefix}_c@fintrack.test`,
        password: hashedPassword,
        isVerified: true,
      },
    ]);
    createdUserIds.push(userA._id, userB._id, userC._id);

    const tokenA = jwt.sign({ id: userA._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const tokenC = jwt.sign({ id: userC._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const headersA = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenA}`,
    };
    const headersC = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenC}`,
    };

    // Seed User A across 2024, 2025, 2026 + User B isolation record
    const seeded = await Expense.create([
      // 2024-06 (Positive savings)
      {
        user: userA._id,
        title: '2024 Salary',
        amount: 40000,
        type: 'income',
        category: 'Salary & Wages',
        date: new Date('2024-06-10T10:00:00.000Z'),
      },
      {
        user: userA._id,
        title: '2024 Rent',
        amount: 15000,
        type: 'expense',
        category: 'Rent',
        date: new Date('2024-06-12T10:00:00.000Z'),
      },
      // 2025-12 (December baseline for Jan 2026 MoM comparison)
      {
        user: userA._id,
        title: 'Dec 2025 Salary',
        amount: 50000,
        type: 'income',
        category: 'Salary & Wages',
        date: new Date('2025-12-05T10:00:00.000Z'),
      },
      {
        user: userA._id,
        title: 'Dec 2025 Expenses',
        amount: 40000,
        type: 'expense',
        category: 'Shopping',
        date: new Date('2025-12-20T10:00:00.000Z'),
      },
      // 2026-01 (Negative savings: income 20000, expense 30000 => -10000, -50%)
      {
        user: userA._id,
        title: 'Jan 2026 Freelance',
        amount: 20000,
        type: 'income',
        category: 'Freelance & Consulting',
        date: new Date('2026-01-15T10:00:00.000Z'),
      },
      {
        user: userA._id,
        title: 'Jan 2026 Medical',
        amount: 30000,
        type: 'expense',
        category: 'Healthcare',
        date: new Date('2026-01-18T10:00:00.000Z'),
      },
      // Timezone boundary record: 2026-01-31T18:30:00.000Z
      // In IST (tzOffset=-330) this is 2026-02-01 00:00 -> Feb 2026 (zero-income expense month)
      // In UTC (tzOffset=0) this is 2026-01-31 18:30 -> Jan 2026
      {
        user: userA._id,
        title: 'Midnight Boundary Expense',
        amount: 1500,
        type: 'expense',
        category: 'Food & Dining',
        date: new Date('2026-01-31T18:30:00.000Z'),
      },
      // User B record (must NEVER appear in User A's monthly totals)
      {
        user: userB._id,
        title: 'User B Secret Income',
        amount: 999999,
        type: 'income',
        category: 'Salary & Wages',
        date: new Date('2026-01-10T10:00:00.000Z'),
      },
    ]);
    seeded.forEach((doc) => createdExpenseIds.push(doc._id));
    const boundaryExpenseId = seeded[6]._id;

    // [1/5] Auth & Validation Checks
    console.log('[1/5] Testing Auth & Query Validation...');
    const unauthRes = await fetch(`${baseUrl}/api/expenses/monthly`);
    assert(unauthRes.status === 401, 'Rejects unauthenticated request with HTTP 401');

    const badYearRes = await fetch(`${baseUrl}/api/expenses/monthly?year=abc`, { headers: headersA });
    assert(badYearRes.status === 400, 'Rejects non-numeric year with HTTP 400');

    const oldYearRes = await fetch(`${baseUrl}/api/expenses/monthly?year=1800`, { headers: headersA });
    assert(oldYearRes.status === 400, 'Rejects out-of-range year 1800 with HTTP 400');

    const badTzRes = await fetch(`${baseUrl}/api/expenses/monthly?tzOffset=9999`, { headers: headersA });
    assert(badTzRes.status === 400, 'Rejects invalid tzOffset=9999 with HTTP 400');

    // [2/5] Year=2026 with IST (tzOffset=-330): 12 months, zero-filling, negative savings, Dec->Jan MoM, zero-income
    console.log('\n[2/5] Testing 2026 IST Aggregation, Zero-Filling, Negative Savings & Dec->Jan MoM...');
    const istRes = await fetch(`${baseUrl}/api/expenses/monthly?year=2026&tzOffset=-330`, {
      headers: headersA,
    });
    const istData = await istRes.json();
    assert(istRes.status === 200 && istData.success === true, 'GET /api/expenses/monthly?year=2026 returns HTTP 200');
    assert(
      JSON.stringify(istData.availableYears) === JSON.stringify([2026, 2025, 2024]),
      `availableYears descending: ${JSON.stringify(istData.availableYears)}`
    );
    assert(istData.selectedYear === 2026, 'selectedYear is 2026');
    assert(istData.months.length === 12, 'Selected year returns all 12 calendar months');

    const janIst = istData.months[0];
    const febIst = istData.months[1];
    const marIst = istData.months[2];

    assert(
      janIst.key === '2026-01' &&
        janIst.income === 20000 &&
        janIst.expense === 30000 &&
        janIst.savings === -10000 &&
        janIst.savingsRate === -50 &&
        janIst.transactionCount === 2,
      `Jan 2026 IST totals & negative savings (-50%) accurate (got savings=${janIst.savings}, rate=${janIst.savingsRate})`
    );
    assert(
      janIst.comparison.previousKey === '2025-12' &&
        janIst.comparison.incomeDelta === -30000 &&
        janIst.comparison.incomeDeltaPct === -60 &&
        janIst.comparison.expenseDelta === -10000 &&
        janIst.comparison.expenseDeltaPct === -25 &&
        janIst.comparison.savingsDelta === -20000,
      'Dec 2025 -> Jan 2026 cross-year MoM comparison accurate'
    );

    assert(
      febIst.key === '2026-02' &&
        febIst.income === 0 &&
        febIst.expense === 1500 &&
        febIst.savings === -1500 &&
        febIst.savingsRate === 0 &&
        febIst.transactionCount === 1,
      '2026-01-31T18:30Z maps to Feb 2026 under tzOffset=-330 with safe savingsRate=0'
    );

    assert(
      marIst.key === '2026-03' &&
        marIst.income === 0 &&
        marIst.expense === 0 &&
        marIst.savings === 0 &&
        marIst.savingsRate === 0 &&
        marIst.comparison.incomeDeltaPct === null &&
        marIst.comparison.expenseDelta === -1500 &&
        marIst.comparison.expenseDeltaPct === -100,
      'Zero-filled Mar 2026 returns null incomeDeltaPct for zero baseline (not Infinity/NaN)'
    );

    assert(
      istData.totals.income === 20000 &&
        istData.totals.expense === 31500 &&
        istData.totals.savings === -11500 &&
        istData.totals.transactionCount === 3,
      '2026 totals exclude User B and match sum of User A months'
    );

    // [3/5] Verify agreement with /api/expenses/explore for Feb 2026 IST
    console.log('\n[3/5] Testing Consistency with /api/expenses/explore & UTC Boundary...');
    const febExploreRes = await fetch(
      `${baseUrl}/api/expenses/explore?startDate=${febIst.startDate}&endDate=${febIst.endDate}&tzOffset=-330`,
      { headers: headersA }
    );
    const febExploreData = await febExploreRes.json();
    assert(
      febExploreData.summary.totalExpense === febIst.expense &&
        febExploreData.summary.transactionCount === febIst.transactionCount,
      'Monthly Feb 2026 IST totals match /api/expenses/explore drill-down 1:1'
    );

    const utcRes = await fetch(`${baseUrl}/api/expenses/monthly?year=2026&tzOffset=0`, {
      headers: headersA,
    });
    const utcData = await utcRes.json();
    assert(
      utcData.months[0].expense === 31500 && utcData.months[1].expense === 0,
      '2026-01-31T18:30Z maps to Jan 2026 under tzOffset=0 (Feb expense=0)'
    );

    // [4/6] Test ?year=all continuous zero-filling & leap-year February
    console.log('\n[4/6] Testing All-Years Continuous Timeline & Leap-Year Feb...');
    const allRes = await fetch(`${baseUrl}/api/expenses/monthly?year=all&tzOffset=-330`, {
      headers: headersA,
    });
    const allData = await allRes.json();
    assert(
      allData.selectedYear === 'all' &&
        allData.months.length === 21 &&
        allData.months[0].key === '2024-06' &&
        allData.months[allData.months.length - 1].key === '2026-02',
      `All-years mode zero-fills continuous range 2024-06..2026-02 (21 months, got ${allData.months.length})`
    );
    const jul2024 = allData.months.find((m) => m.key === '2024-07');
    assert(
      jul2024 && jul2024.income === 0 && jul2024.expense === 0 && jul2024.transactionCount === 0,
      'Intermediate zero-transaction month 2024-07 is zero-filled inside All-Years range'
    );
    assert(
      allData.months[0].comparison.incomeDeltaPct === null &&
        allData.totals.income === 110000 &&
        allData.totals.expense === 86500,
      'All-years totals & null baseline percentage deltas accurate'
    );

    const leapRes = await fetch(`${baseUrl}/api/expenses/monthly?year=2024&tzOffset=0`, {
      headers: headersA,
    });
    const leapData = await leapRes.json();
    const nonLeapRes = await fetch(`${baseUrl}/api/expenses/monthly?year=2025&tzOffset=0`, {
      headers: headersA,
    });
    const nonLeapData = await nonLeapRes.json();
    assert(
      leapData.months[1].endDate === '2024-02-29' &&
        nonLeapData.months[1].endDate === '2025-02-28',
      'Leap-year Feb 2024 ends on 2024-02-29 and non-leap Feb 2025 ends on 2025-02-28'
    );

    // [5/6] Positive timezone offset (tzOffset=300, UTC-5) & empty user account
    console.log('\n[5/6] Testing Positive Timezone Offset (UTC-5) & Empty Account...');
    const estBoundary = await Expense.create({
      user: userA._id,
      title: 'EST Midnight Boundary',
      amount: 750,
      type: 'expense',
      category: 'Food & Dining',
      date: new Date('2026-02-01T02:00:00.000Z'),
    });
    createdExpenseIds.push(estBoundary._id);

    const estRes = await fetch(`${baseUrl}/api/expenses/monthly?year=2026&tzOffset=300`, {
      headers: headersA,
    });
    const estData = await estRes.json();
    assert(
      estData.months[0].expense === 32250 && estData.months[1].expense === 0,
      '2026-02-01T02:00Z maps to Jan 2026 under positive tzOffset=300 (UTC-5)'
    );

    const emptyAllRes = await fetch(`${baseUrl}/api/expenses/monthly?year=all`, {
      headers: headersC,
    });
    const emptyAllData = await emptyAllRes.json();
    assert(
      emptyAllData.availableYears.length === 0 &&
        emptyAllData.months.length === 0 &&
        emptyAllData.totals.transactionCount === 0,
      'Empty account with year=all returns empty months and no fabricated data'
    );

    // [6/6] Hard-deleted transactions excluded
    console.log('\n[6/6] Testing Hard-Deleted Transaction Exclusion...');
    const delBoundaryRes = await fetch(`${baseUrl}/api/expenses/${boundaryExpenseId}`, {
      method: 'DELETE',
      headers: headersA,
    });
    const delEstRes = await fetch(`${baseUrl}/api/expenses/${estBoundary._id}`, {
      method: 'DELETE',
      headers: headersA,
    });
    assert(delBoundaryRes.status === 200 && delEstRes.status === 200, 'Deleted boundary expenses (HTTP 200)');

    const afterDelRes = await fetch(`${baseUrl}/api/expenses/monthly?year=2026&tzOffset=-330`, {
      headers: headersA,
    });
    const afterDelData = await afterDelRes.json();
    assert(
      afterDelData.months[1].expense === 0 &&
        afterDelData.months[1].transactionCount === 0 &&
        afterDelData.totals.expense === 30000,
      'Deleted transaction is immediately excluded from monthly aggregation'
    );
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (createdExpenseIds.length > 0) {
      await Expense.deleteMany({ _id: { $in: createdExpenseIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await disconnectTestDb();
  }

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(async (err) => {
  console.error('Monthly tracking test suite crashed:', err);
  await disconnectTestDb().catch(() => {});
  process.exit(1);
});
