// Local development without Docker or an installed MongoDB: npm run dev
// Data lives in memory and is gone after you stop the script.
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI ??= mongo.getUri('casino');
process.env.JWT_SECRET ??= 'local-development-only-secret-0123456789';
process.env.PIN_PEPPER ??= 'local-development-only-pepper-0123456789';
process.env.PORT ??= '5001'; // 5000 is the metrics server

await import('../src/index.js');
