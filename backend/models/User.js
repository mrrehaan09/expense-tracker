import mongoose from 'mongoose';
import { ALLOWED_AUTH_PROVIDERS } from '../utils/userAuthHelper.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: {
      type: String,
      required: function () {
        const providers =
          Array.isArray(this.authProviders) && this.authProviders.length > 0
            ? this.authProviders
            : ['local'];
        return providers.includes('local');
      },
      default: undefined,
    },
    googleId: {
      type: String,
      trim: true,
      default: undefined,
      set: (value) => (typeof value === 'string' && value.trim() ? value.trim() : undefined),
      required: function () {
        return Array.isArray(this.authProviders) && this.authProviders.includes('google');
      },
    },
    googleEmail: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    authProviders: {
      type: [String],
      enum: ALLOWED_AUTH_PROVIDERS,
      default: () => ['local'],
      validate: {
        validator: (providers) =>
          Array.isArray(providers) &&
          providers.length > 0 &&
          new Set(providers).size === providers.length,
        message: 'authProviders must contain at least one unique provider.',
      },
    },
    hasPassword: {
      type: Boolean,
      default: function () {
        const providers =
          Array.isArray(this.authProviders) && this.authProviders.length > 0
            ? this.authProviders
            : ['local'];
        return providers.includes('local') || Boolean(this.password);
      },
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    avatarUrl: {
      type: String,
      trim: true,
      default: null,
    },
    role: {
      type: String,
      enum: ['user', 'admin', 'superadmin'],
      default: 'user',
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'disabled'],
      default: 'active',
      index: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    resetPasswordToken: {
      type: String,
      default: null,
      index: true,
    },
    resetPasswordExpires: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Partial unique index avoids duplicate `null` collisions while preventing a Google account
// (`sub`) from ever linking to more than one FinTrack user.
userSchema.index(
  { googleId: 1 },
  {
    unique: true,
    partialFilterExpression: { googleId: { $type: 'string' } },
  }
);

export default mongoose.model('User', userSchema);
