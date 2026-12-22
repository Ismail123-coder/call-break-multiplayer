import nodemailer from 'nodemailer';

const PURPOSE_COPY = {
  signup_verify: {
    subject: 'Verify your Call Break Royal account',
    heading: 'Confirm your email address',
    body: 'Use the six-digit verification code below to activate your Call Break Royal account.',
  },
  login_otp: {
    subject: 'Your Call Break Royal login code',
    heading: 'Sign-in verification code',
    body: 'Use the six-digit one-time password below to complete your sign-in.',
  },
  password_reset: {
    subject: 'Reset your Call Break Royal password',
    heading: 'Password reset code',
    body: 'Use the six-digit code below to reset your Call Break Royal password. If you did not request this, you can safely ignore this email.',
  },
};

export function createMailer(config) {
  let transporter = null;

  function getTransporter() {
    if (transporter) return transporter;
    if (!config.emailUser || !config.emailPass) {
      throw new Error('Email SMTP credentials are not configured on the server.');
    }
    transporter = nodemailer.createTransport({
      service: 'gmail',
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: config.emailUser,
        pass: config.emailPass,
      },
    });
    return transporter;
  }

  return {
    isConfigured() {
      return Boolean(config.emailUser && config.emailPass);
    },

    async sendOtpEmail({ to, code, purpose, expiryMinutes = 5, username = 'Player' }) {
      const copy = PURPOSE_COPY[purpose] || PURPOSE_COPY.login_otp;
      const client = getTransporter();

      const text = [
        `Hi ${username},`,
        '',
        copy.body,
        '',
        `Verification Code: ${code}`,
        '',
        `This code expires in ${expiryMinutes} minutes. Do not share it with anyone.`,
        '',
        '— Call Break Royal',
      ].join('\n');

      const html = `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #08271c; color: #f8fafc; border-radius: 16px; padding: 28px; border: 1px solid rgba(245,196,81,0.35);">
          <div style="font-size: 20px; font-weight: 800; color: #f5c451; margin-bottom: 12px;">♠ Call Break Royal</div>
          <h2 style="margin: 0 0 10px; font-size: 18px; color: #ffffff;">${copy.heading}</h2>
          <p style="margin: 0 0 18px; color: #cbd5e1; line-height: 1.5;">Hi ${escapeHtml(username)}, ${copy.body}</p>
          <div style="background: rgba(0,0,0,0.35); border: 1px solid #f5c451; border-radius: 12px; padding: 16px; text-align: center; font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #f5c451; margin-bottom: 18px;">
            ${escapeHtml(code)}
          </div>
          <p style="margin: 0; font-size: 13px; color: #94a3b8;">This code expires in <strong>${expiryMinutes} minutes</strong> and can only be used once. Never share this code with anyone.</p>
        </div>
      `;

      // Never log OTP codes or SMTP credentials.
      await client.sendMail({
        from: `"Call Break Royal" <${config.emailUser}>`,
        to,
        subject: copy.subject,
        text,
        html,
      });
    },
  };
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
