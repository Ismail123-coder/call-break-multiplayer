import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    playerId: {
      type: String,
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['win_reward', 'purchase'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    balanceAfter: {
      type: Number,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    matchId: {
      type: String,
      default: null,
    },
    designId: {
      type: String,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { versionKey: false }
);

transactionSchema.index({ playerId: 1, createdAt: -1 });

export const Transaction =
  mongoose.models.Transaction || mongoose.model('Transaction', transactionSchema);
