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
  console.log('   FinTrack Smart Transaction Explorer Test Suite     ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_explorer_key';

  const prefix = `explorer_${Date.now()}`;
  const createdUserIds = [];
  const createdExpenseIds = [];
  const createdGroupIds = [];
  let server;

  try {
    assert(dbName === 'expense_tracker_test', `Isolated test DB ("${dbName}")`);

    const passwordHash = await bcrypt.hash('TestPass123!', 10);
    const userA = await User.create({
      name: `${prefix}_A`,
      email: `${prefix}_a@example.com`,
      password: passwordHash,
      role: 'user',
      status: 'active',
    });
    const userB = await User.create({
      name: `${prefix}_B`,
      email: `${prefix}_b@example.com`,
      password: passwordHash,
      role: 'user',
      status: 'active',
    });
    createdUserIds.push(userA._id, userB._id);

    const tokenA = jwt.sign(
      { id: userA._id.toString(), role: userA.role, tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const tokenB = jwt.sign(
      { id: userB._id.toString(), role: userB.role, tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const headersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` };
    const headersB = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` };

    const srv = await startEphemeralServer(app);
    server = srv.server;
    const baseUrl = srv.baseUrl;

    // Create a group for User A
    const grpRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ title: 'Goa Trip', color: '#E87935' }),
    });
    const grpData = await grpRes.json();
    const groupAId = grpData.group._id;
    createdGroupIds.push(groupAId);

    // [1/6] Custom Tag Validation
    console.log('\n[1/6] Testing Custom Tag Validation & Normalization...');
    const tooLongTagRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'Bad Tag',
        amount: 50,
        type: 'expense',
        category: 'Other',
        tags: ['ThisTagIsDefinitelyWayTooLongFor24Chars'],
      }),
    });
    assert(tooLongTagRes.status === 400, 'Rejects tag > 24 chars with HTTP 400');

    const tooManyTagsRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'Many Tags',
        amount: 50,
        type: 'expense',
        category: 'Other',
        tags: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11'],
      }),
    });
    assert(tooManyTagsRes.status === 400, 'Rejects > 10 tags with HTTP 400');

    // Seed diverse transactions for User A and 1 for User B (isolation check)
    const fixturesA = [
      {
        title: 'BPCL Petrol Pump',
        amount: 1200.5,
        type: 'expense',
        category: 'Travel & Transport',
        paymentMethod: 'UPI - Google Pay',
        date: '2026-01-15T10:00:00.000Z',
        note: 'Highway refuel, "pump 2"',
        tags: [' Office ', 'office', 'Reimbursement'],
        group: groupAId,
      },
      {
        title: 'Monthly Salary',
        amount: 50000,
        type: 'income',
        category: 'Salary & Wages',
        paymentMethod: 'Bank Transfer',
        date: '2026-01-01T00:00:00.000Z',
        note: 'January payroll',
        tags: ['Personal'],
        group: null,
      },
      {
        title: 'Evening Snacks',
        amount: 500,
        type: 'expense',
        category: 'Food & Dining',
        paymentMethod: 'Cash',
        date: '2026-01-31T18:00:00.000Z',
        note: 'Bought petrol lighter and tea',
        tags: ['Family'],
        group: null,
      },
      {
        title: 'Leap Day Flight',
        amount: 4500,
        type: 'expense',
        category: 'Legacy Travel',
        paymentMethod: 'Credit Card',
        date: '2024-02-29T12:00:00.000Z',
        note: 'Leap year booking',
        tags: ['Vacation', 'PetrolTrip'],
        group: groupAId,
      },
    ];

    for (const item of fixturesA) {
      const r = await fetch(`${baseUrl}/api/expenses`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify(item),
      });
      const d = await r.json();
      assert(r.status === 201 && d.success, `Seeded "${item.title}" (HTTP 201)`);
      createdExpenseIds.push(d.transaction._id);
      if (item.title === 'BPCL Petrol Pump') {
        assert(
          d.transaction.tags.length === 2 &&
            d.transaction.tags[0] === 'Office' &&
            d.transaction.tags[1] === 'Reimbursement',
          'Trimmed and deduplicated case-insensitive tags on create'
        );
      }
    }

    // User B transaction (must NEVER appear in User A's explore or export)
    const rB = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({
        title: 'UserB Petrol Secret',
        amount: 9999,
        type: 'expense',
        category: 'Other',
        date: '2026-01-15T10:00:00.000Z',
        tags: ['Office'],
      }),
    });
    const dB = await rB.json();
    createdExpenseIds.push(dB.transaction._id);

    // [2/6] Search Tests
    console.log('\n[2/6] Testing Search Across Title, Notes & Tags...');
    const searchRes = await fetch(`${baseUrl}/api/expenses/explore?search=${encodeURIComponent('  petrol ')}`, {
      headers: headersA,
    });
    const searchData = await searchRes.json();
    assert(searchRes.status === 200, 'Search returns HTTP 200');
    assert(
      searchData.summary.transactionCount === 3,
      `Case-insensitive partial search "petrol" finds all 3 UserA matches (title, note, tag), excluding UserB (got ${searchData.summary.transactionCount})`
    );

    // [3/6] Date Range, Leap Year, Timezone & Validation Tests
    console.log('\n[3/6] Testing Date Range, Leap Year, Timezone & Invalid Ranges...');
    const janRes = await fetch(
      `${baseUrl}/api/expenses/explore?startDate=2026-01-01&endDate=2026-01-31&tzOffset=-330`,
      { headers: headersA }
    );
    const janData = await janRes.json();
    assert(
      janRes.status === 200 && janData.summary.transactionCount === 3,
      `Jan 2026 range (IST tzOffset=-330) captures all 3 Jan transactions including 2026-01-31T18:00Z (got ${janData.summary.transactionCount})`
    );

    const sameDayRes = await fetch(
      `${baseUrl}/api/expenses/explore?startDate=2026-01-15&endDate=2026-01-15`,
      { headers: headersA }
    );
    const sameDayData = await sameDayRes.json();
    assert(sameDayData.summary.transactionCount === 1, 'Same start and end date matches exact day');

    const leapRes = await fetch(
      `${baseUrl}/api/expenses/explore?startDate=2024-02-29&endDate=2024-02-29`,
      { headers: headersA }
    );
    const leapData = await leapRes.json();
    assert(leapRes.status === 200 && leapData.summary.transactionCount === 1, 'Leap year 2024-02-29 supported');

    const invalidLeapRes = await fetch(
      `${baseUrl}/api/expenses/explore?startDate=2025-02-29`,
      { headers: headersA }
    );
    assert(invalidLeapRes.status === 400, 'Non-leap year 2025-02-29 rejected with 400');

    const invalidRangeRes = await fetch(
      `${baseUrl}/api/expenses/explore?startDate=2026-02-01&endDate=2026-01-01`,
      { headers: headersA }
    );
    assert(invalidRangeRes.status === 400, 'endDate < startDate rejected with 400');

    // [4/6] Combined Filters, Personal vs Group, Amount, Tags & Sorting
    console.log('\n[4/6] Testing Combined Filters, Personal vs Group, Amount & Tags...');
    const personalRes = await fetch(`${baseUrl}/api/expenses/explore?group=personal`, {
      headers: headersA,
    });
    const personalData = await personalRes.json();
    assert(
      personalData.summary.transactionCount === 2 &&
        personalData.transactions.every((t) => t.group === null),
      'Personal filter returns only group=null transactions'
    );

    const groupOnlyRes = await fetch(`${baseUrl}/api/expenses/explore?group=${groupAId}`, {
      headers: headersA,
    });
    const groupOnlyData = await groupOnlyRes.json();
    assert(
      groupOnlyData.summary.transactionCount === 2 &&
        groupOnlyData.transactions.every((t) => t.group?._id === groupAId),
      'Group filter returns only selected group transactions'
    );

    const exactAmtRes = await fetch(
      `${baseUrl}/api/expenses/explore?minAmount=500&maxAmount=500`,
      { headers: headersA }
    );
    const exactAmtData = await exactAmtRes.json();
    assert(
      exactAmtData.summary.transactionCount === 1 && exactAmtData.transactions[0].amount === 500,
      'Exact amount filter (min === max === 500) works'
    );

    const badAmtRes = await fetch(`${baseUrl}/api/expenses/explore?minAmount=500&maxAmount=100`, {
      headers: headersA,
    });
    assert(badAmtRes.status === 400, 'maxAmount < minAmount rejected with 400');

    const negAmtRes = await fetch(`${baseUrl}/api/expenses/explore?minAmount=-10`, {
      headers: headersA,
    });
    assert(negAmtRes.status === 400, 'Negative minAmount rejected with 400');

    const tagsRes = await fetch(
      `${baseUrl}/api/expenses/explore?tags=vacation,office&paymentMethod=${encodeURIComponent('Credit Card')}`,
      { headers: headersA }
    );
    const tagsData = await tagsRes.json();
    assert(
      tagsData.summary.transactionCount === 1 && tagsData.transactions[0].title === 'Leap Day Flight',
      'Combined multi-tag + paymentMethod filter matches exact record'
    );

    // [5/6] Summary Independence from Pagination
    console.log('\n[5/6] Testing Full-Dataset Summary Independence from Pagination...');
    const pagedRes = await fetch(`${baseUrl}/api/expenses/explore?page=1&limit=1&sort=highest`, {
      headers: headersA,
    });
    const pagedData = await pagedRes.json();
    assert(pagedData.transactions.length === 1, 'Page 1 limit 1 returns 1 row');
    assert(pagedData.transactions[0].amount === 50000, 'Highest sort puts 50000 first');
    assert(pagedData.pagination.total === 4 && pagedData.pagination.totalPages === 4, 'Pagination reports total=4, totalPages=4');
    assert(pagedData.summary.totalIncome === 50000, 'Summary totalIncome=50000 across all pages');
    assert(pagedData.summary.totalExpense === 6200.5, 'Summary totalExpense=6200.5 across all pages');
    assert(pagedData.summary.netBalance === 43799.5, 'Summary netBalance=43799.5 across all pages');

    // [6/6] Filtered Export (JSON & CSV Escaping + Isolation)
    console.log('\n[6/6] Testing Filtered Export (JSON & CSV Escaping + Isolation)...');
    const csvRes = await fetch(
      `${baseUrl}/api/expenses/export?format=csv&group=${groupAId}`,
      { headers: headersA }
    );
    const csvText = await csvRes.text();
    assert(csvRes.status === 200, 'CSV export returns HTTP 200');
    assert(csvText.includes('BPCL Petrol Pump'), 'CSV includes matching group transaction');
    assert(
      csvText.includes('"Highway refuel, ""pump 2"""'),
      'CSV properly escapes embedded double quotes and commas'
    );
    assert(!csvText.includes('UserB Petrol Secret'), 'CSV never leaks another user data');
    assert(!csvText.includes('Monthly Salary'), 'CSV respects active group filter');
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
  console.error('Smart Explorer test suite crashed:', err);
  process.exit(1);
});
