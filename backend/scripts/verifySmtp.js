const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { verifySmtpConnection, isSmtpConfigured } = require('../src/services/emailService');

async function main() {
  if (!isSmtpConfigured()) {
    console.error('[SMTP Verification] SMTP credentials are not configured in backend/.env.');
    process.exit(1);
  }
  try {
    await verifySmtpConnection();
    console.log('[SMTP Verification] Connection and authentication succeeded.');
    console.log(`Host: ${process.env.SMTP_HOST} | Port: ${process.env.SMTP_PORT} | User: ${process.env.SMTP_USER}`);
    process.exit(0);
  } catch (err) {
    console.error('[SMTP Verification Failed]', err.message);
    process.exit(1);
  }
}

main();
