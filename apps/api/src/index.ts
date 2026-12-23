import { createApp } from "./app.js";
import { createAuth } from "./auth/auth.js";
import { connectToMongo } from "./db/connection.js";
import { ensureCollectionsAndIndexes } from "./db/models.js";
import { logger } from "./lib/logger.js";

const HOST = process.env.HOST ?? "127.0.0.1";
const parsedPort = Number.parseInt(process.env.PORT ?? "4000", 10);
const PORT = Number.isNaN(parsedPort) ? 4000 : parsedPort;

async function startServer() {
  const mongooseInstance = await connectToMongo();
  await ensureCollectionsAndIndexes();

  const db = mongooseInstance.connection.db;
  if (!db) {
    throw new Error("MongoDB database handle unavailable after connect.");
  }
  const client = mongooseInstance.connection.getClient();
  const auth = createAuth({ db, client, logger });

  const app = createApp(auth);
  app.listen(PORT, HOST, () => {
    logger.info({ event: "server.listening", host: HOST, port: PORT });
  });
}

void startServer().catch((err) => {
  logger.error({ event: "server.startup_failed", err });
  process.exit(1);
});
