const crypto = require('crypto');

// Delay before each attempt. The queue lives in memory, so pending retries are lost on restart.
const RETRY_DELAYS_MS = [0, 5000, 30000, 120000];
const TIMEOUT_MS = 10000;

class WebhookService {
  sign(timestamp, body) {
    return 'sha256=' + crypto
      .createHmac('sha256', process.env.WEBHOOK_SECRET)
      .update(`${timestamp}.${body}`)
      .digest('hex');
  }

  // Fire and forget: never throws and never delays the request that triggered it.
  emit(event, data) {
    if (!process.env.WEBHOOK_URL || !process.env.WEBHOOK_SECRET) return;

    const id = crypto.randomUUID();
    const body = JSON.stringify({ id, event, createdAt: new Date().toISOString(), data });

    this.deliver(id, event, body).catch((error) => {
      console.error(`❌ Webhook ${event} (${id}) crashed:`, error.message);
    });
  }

  async deliver(id, event, body) {
    for (const delay of RETRY_DELAYS_MS) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));

      const timestamp = String(Math.floor(Date.now() / 1000));

      try {
        const response = await fetch(process.env.WEBHOOK_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Id': id,
            'X-Webhook-Event': event,
            'X-Webhook-Timestamp': timestamp,
            'X-Webhook-Signature': this.sign(timestamp, body),
          },
          body,
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });

        if (response.ok) {
          console.log(`✅ Webhook ${event} delivered (${id})`);
          return;
        }

        console.error(`⚠️ Webhook ${event} got HTTP ${response.status} (${id})`);

        // Other 3xx/4xx answers mean the URL or secret is wrong; retrying will not help.
        if (response.status < 500 && response.status !== 408 && response.status !== 429) return;
      } catch (error) {
        console.error(`⚠️ Webhook ${event} failed (${id}):`, error.message);
      }
    }

    console.error(`❌ Webhook ${event} gave up (${id})`);
  }
}

module.exports = new WebhookService();
