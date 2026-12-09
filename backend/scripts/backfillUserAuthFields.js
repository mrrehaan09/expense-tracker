#!/usr/bin/env node
/**
 * Safe, idempotent, non-destructive user auth metadata backfill utility.
 *
 * Defaults to DRY-RUN mode so running it accidentally never mutates any database.
 * Pass `--apply` explicitly when intentionally backfilling legacy user documents.
 *
 * Usage:
 *   node scripts/backfillUserAuthFields.js           # Dry run against MONGO_URI
 *   node scripts/backfillUserAuthFields.js --apply   # Apply non-destructive backfill
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';

dotenv.config();

/**
 * Computes idempotent backfill field updates for a legacy user record without overwriting
 * existing Google auth state or touching password hashes, roles, status, or tokenVersion.
 */
export function buildUserAuthBackfillUpdate(rawUser) {
  const $set = {};
  const $unset = {};

  if (!Array.isArray(rawUser.authProviders) || rawUser.authProviders.length === 0) {
    $set.authProviders = rawUser.googleId && !rawUser.password ? ['google'] : ['local'];
  }

  if (typeof rawUser.hasPassword !== 'boolean') {
    $set.hasPassword = typeof rawUser.password === 'string' && rawUser.password.length > 0;
  }

  if (typeof rawUser.emailVerified !== 'boolean') {
    $set.emailVerified = false;
  }

  if (rawUser.googleEmail === undefined) {
    $set.googleEmail = null;
  }

  if (rawUser.avatarUrl === undefined) {
    $set.avatarUrl = null;
  }

  // Ensure legacy or placeholder null/empty googleId values are absent for partial unique index cleanliness
  if (rawUser.googleId === null || rawUser.googleId === '') {
    $unset.googleId = '';
  }

  const update = {};
  if (Object.keys($set).length > 0) update.$set = $set;
  if (Object.keys($unset).length > 0) update.$unset = $unset;
  return update;
}

export async function runBackfill({ apply = false } = {}) {
  const cursor = User.collection.find(
    {
      $or: [
        { authProviders: { $exists: false } },
        { authProviders: { $size: 0 } },
        { hasPassword: { $exists: false } },
        { emailVerified: { $exists: false } },
        { googleEmail: { $exists: false } },
        { avatarUrl: { $exists: false } },
        { googleId: null },
        { googleId: '' },
      ],
    },
    {
      projection: {
        _id: 1,
        password: 1,
        googleId: 1,
        googleEmail: 1,
        authProviders: 1,
        hasPassword: 1,
        emailVerified: 1,
        avatarUrl: 1,
      },
    }
  );

  let inspected = 0;
  let needsUpdate = 0;
  let modified = 0;
  const bulkOps = [];

  for await (const doc of cursor) {
    inspected++;
    const update = buildUserAuthBackfillUpdate(doc);
    if (Object.keys(update).length > 0) {
      needsUpdate++;
      if (apply) {
        bulkOps.push({
          updateOne: {
            filter: { _id: doc._id },
            update,
          },
        });
      }
    }
  }

  if (apply && bulkOps.length > 0) {
    const result = await User.collection.bulkWrite(bulkOps, { ordered: false });
    modified = result.modifiedCount || 0;
  }

  if (apply) {
    await User.syncIndexes();
  }

  return { apply, inspected, needsUpdate, modified };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');

  if (!process.env.MONGO_URI) {
    console.error('Error: MONGO_URI is missing from environment variables.');
    process.exit(1);
  }

  try {
    await mongoose.connect(process.env.MONGO_URI);
    const summary = await runBackfill({ apply });
    console.log(
      `[backfillUserAuthFields] mode=${apply ? 'APPLY' : 'DRY_RUN'} inspected=${summary.inspected} needsUpdate=${summary.needsUpdate} modified=${summary.modified}`
    );
  } finally {
    await mongoose.disconnect();
  }
}

const isDirectExecution =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  main().catch((err) => {
    console.error('[backfillUserAuthFields] failed:', err.message);
    process.exit(1);
  });
}
