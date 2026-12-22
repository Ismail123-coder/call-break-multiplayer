import mongoose from 'mongoose';

const otpCodeSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['signup_verify', 'login_otp', 'password_reset'],
      required: true,
      index: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 3600 },
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    invalidatedAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false }
);

otpCodeSchema.index({ userId: 1, purpose: 1, createdAt: -1 });

export const OtpCode = mongoose.models.OtpCode || mongoose.model('OtpCode', otpCodeSchema);
