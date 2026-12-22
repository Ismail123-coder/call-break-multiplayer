import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { DEFAULT_CARD_DESIGN } from '../../shared/constants.js';

const matchHistoryEntrySchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now },
    finalScore: { type: Number, required: true },
    result: { type: String, enum: ['win', 'loss'], required: true },
    rank: { type: Number, required: true },
    totalRounds: { type: Number, default: 5 },
    diamondsEarned: { type: Number, default: 0 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    playerId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => crypto.randomUUID(),
    },
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 18,
    },
    usernameLower: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    avatar: {
      type: String,
      default: '😎',
    },
    countryCode: {
      type: String,
      default: 'IN',
      uppercase: true,
      trim: true,
      minlength: 2,
      maxlength: 2,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    sessionVersion: {
      type: Number,
      default: 1,
    },
    highestScore: {
      type: Number,
      default: null,
    },
    completedMatches: {
      type: Number,
      default: 0,
    },
    wins: {
      type: Number,
      default: 0,
    },
    losses: {
      type: Number,
      default: 0,
    },
    winRate: {
      type: Number,
      default: 0,
    },
    diamondBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    unlockedCardDesigns: {
      type: [String],
      default: () => [DEFAULT_CARD_DESIGN],
    },
    equippedCardDesign: {
      type: String,
      default: DEFAULT_CARD_DESIGN,
    },
    matchHistory: {
      type: [matchHistoryEntrySchema],
      default: () => [],
    },
  },
  {
    versionKey: false,
  }
);

userSchema.index({ highestScore: -1, wins: -1, winRate: -1, completedMatches: -1 });
userSchema.index({ countryCode: 1, highestScore: -1, wins: -1, winRate: -1 });
userSchema.index({ wins: -1, winRate: -1, highestScore: -1, completedMatches: -1 });
userSchema.index({ winRate: -1, wins: -1, highestScore: -1, completedMatches: -1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
