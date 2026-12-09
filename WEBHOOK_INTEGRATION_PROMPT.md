# Task: receive B-Spoke consultation form submissions in this project

You are working in the **receiving** application. The B-Spoke website backend sends every consultation form submission here, at the moment the visitor submits the form. Build the receiving side so these submissions are stored and shown here automatically. Do not ask the sender to change its format.

First read this project and follow its existing framework, database and UI conventions.

## Configuration (environment variables, never hard-code or commit)

| Variable | Purpose |
|---|---|
| `BSPOKE_WEBHOOK_SECRET` | Verifies incoming webhooks. The project owner supplies it (same value as the sender's `WEBHOOK_SECRET`). |
| `BSPOKE_API_KEY` | Calls the pull API. The owner supplies it (same value as the sender's `INTEGRATION_API_KEY`). |
| `BSPOKE_API_URL` | `https://api.b-spoke.com.au` |

## Part 1: webhook receiver

Create `POST /api/webhooks/bspoke` (public HTTPS URL, no login, no CSRF check).

Headers on every request:

```
Content-Type: application/json
X-Webhook-Id: <uuid, same on every retry of one event>
X-Webhook-Event: consultation.created
X-Webhook-Timestamp: <unix seconds>
X-Webhook-Signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>" using the secret>
```

Body:

```json
{
  "id": "uuid",
  "event": "consultation.created",
  "createdAt": "ISO date",
  "data": {
    "id": "...", "name": "...", "email": "...", "phone": "...", "address": "...",
    "postcode": "...", "propertyType": "...", "service": "...", "bathroom": "...",
    "message": "...", "preferredDate": "...", "preferredTime": "...",
    "timeline": "...", "timelineDetails": "...",
    "confirmed": false, "confirmedAt": null,
    "emailOpened": false, "emailOpenedAt": null, "createdAt": "ISO date"
  }
}
```

Verify against the **raw** request bytes, before JSON parsing. Express example (register it before any global `express.json()`):

```js
const crypto = require('crypto');

app.post('/api/webhooks/bspoke', express.raw({ type: 'application/json', limit: '2mb' }), async (req, res) => {
  const timestamp = req.get('X-Webhook-Timestamp') || '';
  const received = Buffer.from(req.get('X-Webhook-Signature') || '');
  const expected = Buffer.from('sha256=' + crypto
    .createHmac('sha256', process.env.BSPOKE_WEBHOOK_SECRET)
    .update(`${timestamp}.`)
    .update(req.body)
    .digest('hex'));

  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  if (!fresh || received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    return res.sendStatus(401);
  }

  const { id, event, createdAt, data } = JSON.parse(req.body);
  // save here, ignoring an id that was already processed
  res.sendStatus(200);
});
```

Rules:

- Answer 2xx within 10 seconds. Save first; do slow work afterwards.
- The sender retries on timeouts, network errors, 408, 429 and 5xx (4 attempts over about 3 minutes), then gives up. It does not retry other responses.
- Make processing idempotent: unique constraint on the webhook `id` and on `data.id`.
- `bathroom`, `message` and other optional fields can be empty strings. Do not require them.
- Accept unknown event names and fields with 200 (ignore them).

## Part 2: pull API (backfill and recovery)

Webhooks can be lost if either server is down, so also sync by pulling:

```
GET {BSPOKE_API_URL}/api/integration/consultations?since=<ISO date>&limit=<1-200, default 50>
X-API-Key: {BSPOKE_API_KEY}
```

```json
{ "success": true, "data": [ /* same shape as "data" above, oldest first */ ], "hasMore": false, "nextSince": "ISO date" }
```

- Omit `since` for the first import. While `hasMore` is true, request again with `since=nextSince`.
- Upsert by consultation `id`, so webhook and pull never create duplicates.
- Run it once at setup, then on a schedule (for example every 15 minutes).
- `since` filters on `createdAt`, so later changes to old records are not returned.
- Call it from the server only. Never expose the API key to a browser.

## What to build

1. The webhook endpoint with signature check and duplicate protection.
2. Storage for consultations.
3. The pull sync job.
4. An admin-only page listing consultations with all their details. Escape all fields when rendering, because they are typed by website visitors.
5. Tests: valid signature, wrong signature, old timestamp, same `id` twice.

When done, report the full public webhook URL so the owner can put it in the sender's `WEBHOOK_URL`.
