#!/usr/bin/env node
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';

dotenv.config();

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const printBanner = () => {
  console.log('\n======================================================');
  console.log('       FinTrack Super Admin Provisioning CLI          ');
  console.log('======================================================\n');
};

const printUsage = () => {
  console.log('Usage:');
  console.log('  1. Elevate an existing registered user:');
  console.log('     node scripts/seedSuperAdmin.js --elevate user@example.com\n');
  console.log('  2. Create a new Super Admin account:');
  console.log('     node scripts/seedSuperAdmin.js --create --email admin@example.com --name "Super Admin"\n');
  console.log('  3. Inspect account status (read-only):');
  console.log('     node scripts/seedSuperAdmin.js --check user@example.com\n');
  console.log('  Environment Variables (Alternative):');
  console.log('     SUPER_ADMIN_EMAIL=admin@example.com');
  console.log('     SUPER_ADMIN_PASSWORD=YourSecurePassword123!\n');
};

const validatePasswordComplexity = (password) => {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must contain at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must contain at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must contain at least one number.';
  }
  return null;
};

async function main() {
  printBanner();

  if (!process.env.MONGO_URI) {
    console.error('Error: MONGO_URI is missing from environment variables (.env).');
    process.exit(1);
  }

  const args = process.argv.slice(2);

  // Parse CLI flags
  let mode = null;
  let email = null;
  let name = 'Super Admin';
  let password = process.env.SUPER_ADMIN_PASSWORD || null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg === '--elevate') {
      mode = 'elevate';
      email = args[i + 1];
      i++;
    } else if (arg === '--create') {
      mode = 'create';
    } else if (arg === '--check') {
      mode = 'check';
      email = args[i + 1];
      i++;
    } else if (arg === '--email') {
      email = args[i + 1];
      i++;
    } else if (arg === '--name') {
      name = args[i + 1];
      i++;
    } else if (arg === '--password') {
      password = args[i + 1];
      i++;
    }
  }

  // Fallback to environment variables if no explicit mode provided
  if (!mode && process.env.SUPER_ADMIN_EMAIL) {
    email = process.env.SUPER_ADMIN_EMAIL.trim();
    mode = password ? 'create_or_elevate' : 'elevate';
  }

  if (!mode || !email) {
    printUsage();
    process.exit(0);
  }

  email = email.toLowerCase().trim();
  if (!emailRegex.test(email)) {
    console.error(`Error: Invalid email format "${email}".`);
    process.exit(1);
  }

  try {
    console.log('Connecting to database...');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB.\n');

    // ── Mode: Read-only Check ────────────────────────────────────────────────
    if (mode === 'check') {
      const user = await User.findOne({ email }).select('-password');
      if (!user) {
        console.log(`Result: No account found with email "${email}".`);
      } else {
        console.log(`Account Profile for: ${user.email}`);
        console.log(`- ID: ${user._id}`);
        console.log(`- Name: ${user.name}`);
        console.log(`- Role: ${user.role || 'user'}`);
        console.log(`- Status: ${user.status || 'active'}`);
        console.log(`- Registered: ${user.createdAt}`);
        console.log(`- Last Login: ${user.lastLoginAt || 'Never'}`);
        console.log(`- Token Version: ${user.tokenVersion || 0}`);
      }
      await mongoose.disconnect();
      process.exit(0);
    }

    // Lookup user
    const existingUser = await User.findOne({ email });

    // ── Mode: Elevate Existing User ──────────────────────────────────────────
    if (mode === 'elevate') {
      if (!existingUser) {
        console.error(`Error: User "${email}" not found.`);
        console.error('The --elevate command requires an existing registered account.');
        console.error('To create a brand-new superadmin, use --create instead.');
        await mongoose.disconnect();
        process.exit(1);
      }

      if (existingUser.role === 'superadmin') {
        console.log(`User "${email}" is already a Super Admin.`);
        await mongoose.disconnect();
        process.exit(0);
      }

      const previousRole = existingUser.role || 'user';
      existingUser.role = 'superadmin';
      existingUser.status = 'active';
      existingUser.tokenVersion = (existingUser.tokenVersion || 0) + 1;
      await existingUser.save();

      // Record in AuditLog
      await AuditLog.create({
        action: 'ELEVATE_SUPERADMIN',
        targetUser: existingUser._id,
        targetEmail: existingUser.email,
        details: {
          previousRole,
          newRole: 'superadmin',
          source: 'CLI_SEED',
        },
      });

      console.log(`Success! User "${email}" has been elevated to Super Admin.`);
      console.log(`- User ID: ${existingUser._id}`);
      console.log(`- Role: ${existingUser.role}`);
      console.log(`- Status: ${existingUser.status}`);
      console.log('- Previous sessions invalidated for security.');
      await mongoose.disconnect();
      process.exit(0);
    }

    // ── Mode: Create New Super Admin Account ─────────────────────────────────
    if (mode === 'create' || mode === 'create_or_elevate') {
      if (existingUser) {
        if (mode === 'create_or_elevate') {
          // Elevate existing
          const previousRole = existingUser.role || 'user';
          existingUser.role = 'superadmin';
          existingUser.status = 'active';
          existingUser.tokenVersion = (existingUser.tokenVersion || 0) + 1;
          await existingUser.save();

          await AuditLog.create({
            action: 'ELEVATE_SUPERADMIN',
            targetUser: existingUser._id,
            targetEmail: existingUser.email,
            details: {
              previousRole,
              newRole: 'superadmin',
              source: 'CLI_SEED_AUTO',
            },
          });

          console.log(`Existing user "${email}" found and elevated to Super Admin.`);
          await mongoose.disconnect();
          process.exit(0);
        } else {
          console.error(`Error: An account with email "${email}" already exists.`);
          console.error('Use --elevate instead if you want to promote this existing account.');
          await mongoose.disconnect();
          process.exit(1);
        }
      }

      // Validate password
      if (!password) {
        console.error('Error: Password is required to create a new Super Admin account.');
        console.error('Provide --password <password> or set SUPER_ADMIN_PASSWORD in environment.');
        await mongoose.disconnect();
        process.exit(1);
      }

      const pwdError = validatePasswordComplexity(password);
      if (pwdError) {
        console.error(`Error: ${pwdError}`);
        await mongoose.disconnect();
        process.exit(1);
      }

      const salt = await bcrypt.genSalt(12);
      const hashedPassword = await bcrypt.hash(password, salt);

      const newUser = await User.create({
        name: name.trim(),
        email,
        password: hashedPassword,
        role: 'superadmin',
        status: 'active',
        tokenVersion: 0,
      });

      await AuditLog.create({
        action: 'CREATE_SUPERADMIN',
        targetUser: newUser._id,
        targetEmail: newUser.email,
        details: {
          name: newUser.name,
          role: newUser.role,
          source: 'CLI_SEED',
        },
      });

      console.log(`Success! Super Admin account created successfully for "${email}".`);
      console.log(`- User ID: ${newUser._id}`);
      console.log(`- Role: ${newUser.role}`);
      console.log(`- Status: ${newUser.status}`);
      console.log('- Ready to log in via standard authentication.');
      await mongoose.disconnect();
      process.exit(0);
    }
  } catch (err) {
    console.error('Execution Error:', err.message);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    process.exit(1);
  }
}

main();
