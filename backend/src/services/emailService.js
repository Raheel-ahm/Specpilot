const nodemailer = require('nodemailer');

let cachedTransporter = null;
let cachedConfigKey = null;

function isPlaceholder(val) {
  if (!val || !String(val).trim()) return true;
  const s = String(val).trim();
  return (
    /<[^>]+>/.test(s) ||
    /^your[_-]/i.test(s) ||
    /replace[_-]?with/i.test(s) ||
    s === 'your_email@gmail.com' ||
    s === 'your_app_password'
  );
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true' || port === 465;
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.MAIL_FROM || user).trim();

  return { host, port, secure, user, pass, from };
}

function isSmtpConfigured() {
  const cfg = getSmtpConfig();
  return !isPlaceholder(cfg.host) && !isPlaceholder(cfg.user) && !isPlaceholder(cfg.pass);
}

function getTransporter() {
  const cfg = getSmtpConfig();

  if (!isSmtpConfigured()) {
    console.error('[EmailService] SMTP credentials are missing or contain placeholder values.');
    const err = new Error(
      'Email delivery service is temporarily unavailable. Please try again later.'
    );
    err.status = 503;
    err.code = 'SMTP_NOT_CONFIGURED';
    throw err;
  }

  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}`;
  if (cachedTransporter && cachedConfigKey === key) {
    return { transporter: cachedTransporter, from: cfg.from };
  }

  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  cachedConfigKey = key;

  return { transporter: cachedTransporter, from: cfg.from };
}

async function verifySmtpConnection() {
  const { transporter } = getTransporter();
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    console.error(`[EmailService] SMTP verification failed (${err.code || 'SMTP_ERROR'}): ${err.responseCode || ''}`);
    const wrapped = new Error(formatSmtpError(err));
    wrapped.status = 502;
    wrapped.code = 'SMTP_CONNECTION_FAILED';
    throw wrapped;
  }
}

function formatSmtpError(err) {
  const msg = err?.message || String(err);
  if (/invalid login|username and password not accepted|535|EAUTH/i.test(msg)) {
    return 'Unable to authenticate with the email service right now. Please try again later.';
  }
  if (/ECONNECTION|ETIMEDOUT|ECONNREFUSED|ENOTFOUND/i.test(msg)) {
    return 'Email delivery server is currently unreachable. Please try again shortly.';
  }
  return 'Failed to send verification email due to an email server error. Please try again shortly.';
}

async function sendEmail({ to, subject, html, text }) {
  const { transporter, from } = getTransporter();
  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      html,
      text,
    });
    return { messageId: info.messageId };
  } catch (err) {
    console.error(`[EmailService] Delivery failed (${err.code || 'SMTP_ERROR'})`);
    const wrapped = new Error(formatSmtpError(err));
    wrapped.status = 502;
    wrapped.code = 'EMAIL_DELIVERY_FAILED';
    throw wrapped;
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPasswordResetOtpEmail({ name, otp, expiresMinutes = 5 }) {
  const safeName = escapeHtml(name || 'Manager');
  const spacedOtp = String(otp).split('').join(' ');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SpecPilot Password Reset Code</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F6F9;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#172B4D;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F6F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E2E8F0;">
          <tr>
            <td style="background-color:#1E4F91;padding:24px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding-right:10px;vertical-align:middle;">
                    <div style="width:28px;height:28px;border-radius:6px;background-color:#FFFFFF;color:#1E4F91;font-weight:700;font-size:15px;line-height:28px;text-align:center;">SP</div>
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="color:#FFFFFF;font-size:19px;font-weight:700;letter-spacing:-0.01em;">SpecPilot</span>
                  </td>
                </tr>
              </table>
              <p style="margin:6px 0 0 0;color:#DBEAFE;font-size:12px;">AI-Driven Software Requirements Management Platform</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:600;color:#172B4D;">Password Reset Verification Code</h1>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hello ${safeName},
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#475569;">
                We received a request to reset the password for your SpecPilot Manager account. Enter the six-digit verification code below to continue:
              </p>
              <div style="background-color:#F4F6F9;border:1px solid #CBD5E1;border-radius:10px;padding:20px;text-align:center;margin:0 0 24px 0;">
                <span style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:6px;color:#163B70;">${escapeHtml(spacedOtp)}</span>
                <p style="margin:10px 0 0 0;font-size:12px;color:#64748B;">
                  This verification code expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.
                </p>
              </div>
              <div style="background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:6px;padding:12px 16px;margin:0 0 20px 0;">
                <p style="margin:0;font-size:13px;line-height:1.5;color:#991B1B;">
                  <strong>Security Notice:</strong> Never share this code with anyone. SpecPilot staff will never ask for your verification code or password.
                </p>
              </div>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#64748B;">
                If you did not request a password reset, you can safely ignore this email. Your account password will remain unchanged.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:18px 32px;text-align:center;">
              <p style="margin:0;font-size:12px;color:#64748B;">
                &copy; ${new Date().getFullYear()} SpecPilot &mdash; Automated Software Requirements Engineering
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    'SpecPilot — Password Reset Verification Code',
    '',
    `Hello ${name || 'Manager'},`,
    '',
    'We received a request to reset the password for your SpecPilot Manager account.',
    `Your 6-digit verification code is: ${otp}`,
    '',
    `This code is valid for ${expiresMinutes} minutes and can only be used once.`,
    '',
    'SECURITY WARNING: Do not share this code with anyone.',
    'If you did not request a password reset, please ignore this email.',
  ].join('\n');

  return { html, text };
}

async function sendPasswordResetOtp({ to, name, otp, expiresMinutes = 5 }) {
  const { html, text } = buildPasswordResetOtpEmail({ name, otp, expiresMinutes });
  return sendEmail({
    to,
    subject: 'SpecPilot — Your Password Reset Verification Code',
    html,
    text,
  });
}

function buildClientInvitationEmail({
  clientName,
  managerName,
  projectId,
  projectName,
  projectDescription,
  inviteUrl,
  expiresHours = 72,
}) {
  const safeClient = escapeHtml(clientName || 'Client');
  const safeManager = escapeHtml(managerName || 'Your Project Manager');
  const safeProjectId = escapeHtml(projectId || '');
  const safeProjectName = escapeHtml(projectName || 'SpecPilot Project');
  const safeDesc = escapeHtml(projectDescription || '');
  const safeUrl = escapeHtml(inviteUrl || '');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SpecPilot Project Invitation</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F6F9;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#172B4D;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F6F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E2E8F0;">
          <tr>
            <td style="background-color:#1E4F91;padding:24px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding-right:10px;vertical-align:middle;">
                    <div style="width:28px;height:28px;border-radius:6px;background-color:#FFFFFF;color:#1E4F91;font-weight:700;font-size:15px;line-height:28px;text-align:center;">SP</div>
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="color:#FFFFFF;font-size:19px;font-weight:700;letter-spacing:-0.01em;">SpecPilot</span>
                  </td>
                </tr>
              </table>
              <p style="margin:6px 0 0 0;color:#DBEAFE;font-size:12px;">AI-Driven Software Requirements Management Platform &mdash; Client Portal</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:700;color:#172B4D;">You Have Been Invited to a SpecPilot Project</h1>
              <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hello ${safeClient},
              </p>
              <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#475569;">
                <strong>${safeManager}</strong> has invited you to join the SpecPilot Client Portal to share project documents, collaborate on requirements, and review approved specifications.
              </p>
              <div style="background-color:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:18px 20px;margin:0 0 24px 0;">
                <p style="margin:0 0 6px 0;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748B;">Assigned Project &bull; ${safeProjectId}</p>
                <p style="margin:0 0 8px 0;font-size:16px;font-weight:700;color:#172B4D;">${safeProjectName}</p>
                <p style="margin:0;font-size:13px;line-height:1.55;color:#475569;">${safeDesc}</p>
              </div>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px 0;">
                <tr>
                  <td style="border-radius:8px;background-color:#1E4F91;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">
                      Activate Client Account &amp; Set Password
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 10px 0;font-size:12px;line-height:1.6;color:#64748B;">
                Or copy and paste this secure invitation URL into your browser:
              </p>
              <p style="margin:0 0 20px 0;word-break:break-all;font-size:12px;color:#1E4F91;">
                <a href="${safeUrl}" style="color:#1E4F91;text-decoration:underline;">${safeUrl}</a>
              </p>
              <div style="background-color:#EFF6FF;border-left:4px solid #1E4F91;border-radius:6px;padding:12px 16px;margin:0 0 18px 0;">
                <p style="margin:0;font-size:12px;line-height:1.5;color:#163B70;">
                  This invitation link is single-use and expires in <strong>${expiresHours} hours</strong>. Client access is by invitation only.
                </p>
              </div>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#64748B;">
                If you were not expecting this invitation, you may safely ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:18px 32px;text-align:center;">
              <p style="margin:0;font-size:12px;color:#64748B;">
                &copy; ${new Date().getFullYear()} SpecPilot &mdash; Automated Software Requirements Engineering
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    'SpecPilot — Project Invitation (Client Portal)',
    '',
    `Hello ${clientName || 'Client'},`,
    '',
    `${managerName || 'Your Project Manager'} has invited you to join SpecPilot for the project:`,
    `Project ID: ${projectId}`,
    `Project Name: ${projectName}`,
    `Description: ${projectDescription}`,
    '',
    'Open the secure link below to activate your Client account and set your password:',
    inviteUrl,
    '',
    `This invitation link is single-use and valid for ${expiresHours} hours.`,
    'If you were not expecting this invitation, you can safely ignore this email.',
  ].join('\n');

  return { html, text };
}

async function sendClientInvitationEmail({
  to,
  clientName,
  managerName,
  projectId,
  projectName,
  projectDescription,
  inviteUrl,
  expiresHours = 72,
}) {
  const { html, text } = buildClientInvitationEmail({
    clientName,
    managerName,
    projectId,
    projectName,
    projectDescription,
    inviteUrl,
    expiresHours,
  });
  return sendEmail({
    to,
    subject: `SpecPilot Invitation — Join ${projectName} (${projectId})`,
    html,
    text,
  });
}

module.exports = {
  isSmtpConfigured,
  verifySmtpConnection,
  sendEmail,
  sendPasswordResetOtp,
  buildPasswordResetOtpEmail,
  sendClientInvitationEmail,
  buildClientInvitationEmail,
};
