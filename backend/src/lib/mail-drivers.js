class LogMailDriver {
  send({ to, subject, text }) {
    console.log(`[mail] to: ${to}
subject: ${subject}
${text}`);
  }
}

class ResendMailDriver {
  constructor(settings) {
    this.settings = settings;
  }

  async send({ to, subject, text, html }) {
    const { resendApiUrl, resendApiKey, from, timeoutMs } = this.settings;
    const response = await fetch(resendApiUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text, html }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  }
}

module.exports = { LogMailDriver, ResendMailDriver };
