import { randomInt } from 'node:crypto';
import http from 'node:http';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

// Numbers in [0, 1) that nobody can predict from earlier ones, unlike Math.random().
const RANGE = 2 ** 47;
const rng = () => randomInt(RANGE) / RANGE;

const config = loadConfig(process.env);
const client = await new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10_000 }).connect();
const server = http.createServer(await createApp({ db: client.db(), config, rng }));
server.listen(config.port, () => console.log(`Casino listens on port ${config.port}`));

// Kubernetes sends SIGTERM before it replaces the pod. Requests in progress are finished first.
function shutDown() {
  server.close(async () => {
    await client.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
