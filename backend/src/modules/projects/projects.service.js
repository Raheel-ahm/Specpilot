const crypto = require('crypto');

const parsedInviteHours = Number(process.env.INVITE_EXPIRY_HOURS);
const INVITE_EXPIRY_HOURS =
  Number.isFinite(parsedInviteHours) && parsedInviteHours >= 1 && parsedInviteHours <= 720
    ? Math.floor(parsedInviteHours)
    : 72;
const INVITE_EXPIRY_MS = INVITE_EXPIRY_HOURS * 60 * 60 * 1000;

function getInviteHmacSecret() {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('Server token signing secret is not configured.');
  }
  return secret;
}

function generateInviteToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashInviteToken(rawToken) {
  return crypto
    .createHmac('sha256', getInviteHmacSecret())
    .update(`client_invite:${String(rawToken).trim()}`)
    .digest('hex');
}

function buildClientInviteUrl(rawToken) {
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  return `${clientUrl}/client/invite/${rawToken}`;
}

function formatInvitationStatus(invitation) {
  if (!invitation) return 'Pending';
  if (invitation.status === 'accepted') return 'Accepted';
  if (invitation.status === 'revoked') return 'Revoked';
  if (invitation.status === 'expired' || (invitation.expiresAt && new Date(invitation.expiresAt) <= new Date())) {
    return 'Expired';
  }
  if (invitation.resentCount > 0) return 'Resent';
  return 'Pending';
}

module.exports = {
  INVITE_EXPIRY_HOURS,
  INVITE_EXPIRY_MS,
  generateInviteToken,
  hashInviteToken,
  buildClientInviteUrl,
  formatInvitationStatus,
};
