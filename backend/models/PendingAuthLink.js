import mongoose from 'mongoose';

const pendingAuthLinkSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    googleId: {
      type: String,
      required: true,
      trim: true,
    },
    googleEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
      min: 1,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true }
);

// Auto-expire short-lived pending link challenges after 5 minutes
pendingAuthLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
pendingAuthLinkSchema.index({ userId: 1, googleId: 1 });

export default mongoose.model('PendingAuthLink', pendingAuthLinkSchema);
