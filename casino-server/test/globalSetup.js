// One in-memory MongoDB for the whole test run. Every test file uses its own databases in it.
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongo;

export async function globalSetup() {
  mongo = await MongoMemoryServer.create();
  process.env.TEST_MONGO_URI = mongo.getUri();
}

export async function globalTeardown() {
  await mongo?.stop();
}
