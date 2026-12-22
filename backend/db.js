import mongoose from 'mongoose';

let connected = false;

export function isDbConnected() {
  return connected && mongoose.connection.readyState === 1;
}

export async function connectDB(mongoUrl) {
  if (!mongoUrl) {
    console.warn(
      '[DB] MONGO_URL is not configured. Account persistence, leaderboards, and diamond rewards are unavailable until MONGO_URL is set in .env.'
    );
    connected = false;
    return false;
  }

  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(mongoUrl, {
      serverSelectionTimeoutMS: 8000,
    });
    connected = true;
    console.log('[DB] Connected to MongoDB.');
    return true;
  } catch (err) {
    connected = false;
    // Never log connection strings or credentials.
    console.error('[DB] MongoDB connection failed:', err?.name || 'ConnectionError');
    return false;
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connected = false;
}
