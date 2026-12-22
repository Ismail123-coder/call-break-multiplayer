import mongoose from 'mongoose';

const matchPlayerSchema = new mongoose.Schema(
  {
    seatIndex: { type: Number, required: true },
    playerId: { type: String, default: null },
    username: { type: String, required: true },
    isBot: { type: Boolean, default: false },
    finalScore: { type: Number, required: true },
    rank: { type: Number, required: true },
    result: { type: String, enum: ['win', 'loss'], required: true },
    diamondsAwarded: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchRecordSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    roomCode: {
      type: String,
      default: null,
    },
    totalRounds: {
      type: Number,
      required: true,
    },
    players: {
      type: [matchPlayerSchema],
      required: true,
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false }
);

export const MatchRecord =
  mongoose.models.MatchRecord || mongoose.model('MatchRecord', matchRecordSchema);
