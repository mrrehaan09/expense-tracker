import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Extracts the database name from a MongoDB connection string.
 * Handles both mongodb+srv:// and multi-host mongodb:// replica set URIs.
 */
function extractDbName(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//i, '');
  const withoutQuery = withoutScheme.split('?')[0];
  const slashIdx = withoutQuery.indexOf('/');
  if (slashIdx === -1) return '';
  return withoutQuery.slice(slashIdx + 1).split('/')[0].trim();
}

/**
 * Strictly connects ONLY to the isolated test database (MONGO_URI_TEST).
 * Aborts immediately if MONGO_URI_TEST is missing, matches MONGO_URI,
 * or targets a database name that does not explicitly include "test".
 */
export async function connectTestDb() {
  const testUri = process.env.MONGO_URI_TEST?.trim();
  const prodOrDevUri = process.env.MONGO_URI?.trim();

  if (!testUri) {
    throw new Error(
      'SAFETY ABORT: MONGO_URI_TEST is not defined. Tests are strictly forbidden from falling back to MONGO_URI.'
    );
  }

  if (prodOrDevUri && testUri === prodOrDevUri) {
    throw new Error(
      'SAFETY ABORT: MONGO_URI_TEST is identical to MONGO_URI. Refusing to run tests against production/dev database.'
    );
  }

  const dbName = extractDbName(testUri);
  if (!dbName || !dbName.toLowerCase().includes('test')) {
    throw new Error(
      `SAFETY ABORT: Target test database name ("${dbName || 'none'}") must explicitly contain "test" (e.g., expense_tracker_test).`
    );
  }

  await mongoose.connect(testUri);

  const connectedDbName = mongoose.connection.name;
  if (!connectedDbName || !connectedDbName.toLowerCase().includes('test')) {
    await mongoose.disconnect();
    throw new Error(
      `SAFETY ABORT: Connected database ("${connectedDbName}") does not contain "test". Disconnected immediately.`
    );
  }

  return connectedDbName;
}

export async function disconnectTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
