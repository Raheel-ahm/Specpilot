const dns = require('dns');
const mongoose = require('mongoose');

const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;
let lastConnectionError = null;

function validateMongoUri(uri) {
  if (!uri || !uri.trim()) {
    throw new Error(
      'MONGO_URI is missing. Set your MongoDB Atlas connection string in backend/.env.'
    );
  }

  const trimmed = uri.trim();
  const hasPlaceholder =
    /<[^>]+>/.test(trimmed) ||
    /your[-_]?password|your[-_]?username|your[-_]?cluster/i.test(trimmed);

  if (hasPlaceholder) {
    throw new Error(
      'MONGO_URI in backend/.env still contains placeholder values. Replace <db_username>, <db_password>, and <cluster-url> with your MongoDB Atlas credentials.'
    );
  }

  if (!/^mongodb(\+srv)?:\/\//.test(trimmed)) {
    throw new Error(
      'MONGO_URI must start with "mongodb+srv://" (MongoDB Atlas) or "mongodb://".'
    );
  }

  return trimmed;
}

function formatAtlasError(err) {
  const msg = err?.message || String(err);

  if (/bad auth|authentication failed/i.test(msg)) {
    return 'MongoDB Atlas authentication failed. Verify your database username, password (URL-encode special characters like @, :, /), and user roles in Atlas > Database Access.';
  }
  if (/querySrv|ENOTFOUND|EBADNAME/i.test(msg)) {
    return 'Could not resolve the MongoDB Atlas SRV hostname. Check the cluster URL in MONGO_URI and your DNS/network connection.';
  }
  if (/whitelist|ip|server selection timed out|ECONNREFUSED/i.test(msg)) {
    return 'Unable to reach MongoDB Atlas cluster. Verify your current IP address is allowed in Atlas > Network Access and that the cluster is active.';
  }
  return msg;
}

function registerConnectionListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
    console.log(
      `[MongoDB] Connected to database "${mongoose.connection.name}" at ${mongoose.connection.host}`
    );
  });

  mongoose.connection.on('reconnected', () => {
    lastConnectionError = null;
    console.log('[MongoDB] Reconnected to database');
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected from database');
  });

  mongoose.connection.on('error', (err) => {
    lastConnectionError = formatAtlasError(err);
    console.error(`[MongoDB] Connection error: ${lastConnectionError}`);
  });
}

async function connectDB() {
  const uri = validateMongoUri(process.env.MONGO_URI);
  const dbName = (process.env.MONGO_DB_NAME || 'specpilot').trim();

  registerConnectionListeners();

  const connectOptions = {
    dbName,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
  };

  try {
    const conn = await mongoose.connect(uri, connectOptions);
    lastConnectionError = null;
    return conn;
  } catch (err) {
    if (uri.startsWith('mongodb+srv://') && /querySrv/i.test(err?.message || '')) {
      console.warn(
        '[MongoDB] System DNS refused SRV lookup; retrying with public DNS resolvers (1.1.1.1, 8.8.8.8)...'
      );
      try {
        dns.setServers(['1.1.1.1', '8.8.8.8']);
        const conn = await mongoose.connect(uri, connectOptions);
        lastConnectionError = null;
        return conn;
      } catch (retryErr) {
        const friendlyMessage = formatAtlasError(retryErr);
        lastConnectionError = friendlyMessage;
        const wrapped = new Error(friendlyMessage);
        wrapped.cause = retryErr;
        throw wrapped;
      }
    }

    const friendlyMessage = formatAtlasError(err);
    lastConnectionError = friendlyMessage;
    const wrapped = new Error(friendlyMessage);
    wrapped.cause = err;
    throw wrapped;
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

function getDBStatus() {
  const uri = process.env.MONGO_URI || '';
  const state = DB_STATES[mongoose.connection.readyState] || 'unknown';
  return {
    state,
    dbName: mongoose.connection.name || process.env.MONGO_DB_NAME || 'specpilot',
    host: mongoose.connection.host || null,
    isAtlas: uri.trim().startsWith('mongodb+srv://'),
    ...(lastConnectionError ? { error: lastConnectionError } : {}),
  };
}

module.exports = {
  connectDB,
  disconnectDB,
  getDBStatus,
};
