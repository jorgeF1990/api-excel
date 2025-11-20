import mongoose from "mongoose";

export async function connectMongo() {
  const uri = process.env.MONGODB_URI!;
  await mongoose.connect(uri, { dbName: process.env.DB_NAME || "api-pisa" });
  // Opcional: fijar strictQuery, etc.
}
