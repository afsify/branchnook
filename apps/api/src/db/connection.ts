import mongoose from "mongoose";

export const DEFAULT_MONGODB_URI =
  "mongodb://127.0.0.1:27018/branchnook?replicaSet=rs0";

export function getMongoUri(): string {
  return process.env.MONGODB_URI ?? DEFAULT_MONGODB_URI;
}

export async function connectToMongo(uri = getMongoUri()): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  return mongoose.connect(uri);
}

export async function disconnectFromMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
