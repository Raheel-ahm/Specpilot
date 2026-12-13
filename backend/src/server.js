require('dotenv').config();
const http = require('http');
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { recoverInterruptedJobs } = require('./services/documentProcessingService');
const { recoverInterruptedNlpJobs } = require('./services/nlpProcessingService');
const initSocket = require('./socket');

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);
initSocket(server);

async function startServer() {
  try {
    await connectDB();
    await recoverInterruptedJobs();
    await recoverInterruptedNlpJobs();
  } catch (err) {
    console.error(`[Startup] MongoDB connection failed: ${err.message}`);
    console.warn(
      '[Startup] API server will still start in degraded mode until MONGO_URI is configured in backend/.env.'
    );
  }

  server.listen(PORT, () => {
    console.log(`SpecPilot API listening on http://localhost:${PORT}`);
  });
}

async function shutdown(signal) {
  console.log(`\n[Shutdown] Received ${signal}. Closing server and MongoDB connection...`);
  server.close(async () => {
    try {
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      console.error('[Shutdown] Error closing MongoDB connection:', err.message);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
