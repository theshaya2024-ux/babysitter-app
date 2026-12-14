# Babysitter.com — Phone call & text connection

This is the document to hand to the company that sends our text messages and makes our phone calls.
Most of our babysitters have no smartphone. Every job offer reaches them as a **text** or an
**automated phone call**, and they answer by texting back or pressing a key.

We do the matching, pricing and bookkeeping. **You** only:

1. **Deliver** messages we send you (text or voice call), and
2. **Forward** every reply (text or key press) back to us.

---

## 1. We send you messages (outbound)

For each message we make an HTTPS `POST` to the URL you give us.

```
POST https://your-system.example.com/babysitter
Content-Type: application/json
X-Timestamp: 1765900800
X-Signature: 5d41402abc4b2a76b9719d911017c592...   (hex)
```

```json
{
  "id": "Qm8x2bV0aZ",
  "type": "job_offer",
  "to": { "phone": "+17185550142", "channel": "text", "name": "Chaya" },
  "message": "Babysitter.com: New babysitting job tonight at 8:00 PM, 3 hours. Boro Park, about 7 minutes walk. 2 children. Pay $15 an hour, $45 total. Reply 1 to take it, or 0 to skip. Job number 4821.",
  "replyOptions": [
    { "key": "1", "action": "accept",  "label": "Take the job" },
    { "key": "0", "action": "decline", "label": "Skip" }
  ],
  "jobCode": "4821",
  "offerId": "a1B2c3D4",
  "createdAt": "2026-12-16T00:14:03.120Z"
}
```

| Field | Meaning |
|---|---|
| `id` | Unique message id. If you get the same `id` twice, send it only once. |
| `type` | `job_offer`, `job_confirmed`, `job_taken`, `checkin_confirmed`, `job_cancelled`, `parent_update`, `family_update` |
| `to.phone` | Always `+1` and 10 digits. |
| `to.channel` | `text` = send an SMS. `call` = phone the number and **read `message` out loud** (text-to-speech), then listen for a key press. |
| `message` | Final wording. Send it exactly as is. |
| `replyOptions` | Keys the person may answer with. Empty means no answer is expected. For calls, read the options and accept a key press. |
| `jobCode` / `offerId` | Pass these back to us with the reply when you have them (see below). |

**Answer** with any `2xx` status as soon as you have accepted the message. If you answer anything
else, or time out, we retry a few times.

### Checking that it really came from us

`X-Signature` = hex HMAC-SHA256 of `X-Timestamp + "." + raw body`, using the shared signing secret
we give you privately. Reject requests whose signature does not match or whose timestamp is more
than 5 minutes old.

```js
const expected = crypto.createHmac('sha256', SECRET).update(`${ts}.${rawBody}`).digest('hex');
```

---

## 2. You send us the replies (inbound)

Whenever someone texts back, or presses a key on a call:

```
POST https://babysitter.com/api/gateway
Authorization: Bearer <INBOUND KEY we give you privately>
Content-Type: application/json
```

```json
{ "phone": "+17185550142", "text": "1", "offerId": "a1B2c3D4", "channel": "text" }
```

| Field | Required | Meaning |
|---|---|---|
| `phone` | yes | The number the reply came from. Any US format is fine. |
| `text` | yes | What they texted, or the key they pressed (`"1"`). |
| `offerId` | when known | The `offerId` of the call/text they are answering. For calls, please always send it. |
| `channel` | no | `text` or `call`. |

Replies we understand: `1` or `yes` = take the job · `0` or `no` = skip · `2` = arrived ·
`STOP` = stop all messages. A job number may follow: `1 4821`.

**We answer:**

```json
{ "ok": true, "action": "accept", "reply": "Babysitter.com: The job is yours! Klein family, 1300 50th St. tonight at 8:00 PM, 3 hours. Reply 2 when you arrive. Your parent was told too." }
```

**Please send `reply` back to the person** right away (as a text, or read it out on the same call).
Status `401` = wrong key. `400` = missing phone. `500` = our problem, try again.

---

## 3. What a night looks like

1. A family books for 8 PM. We send `job_offer` to every matching girl within walking distance.
2. Chaya texts `1`. You forward it; we answer "The job is yours! … address …"; you text that to her.
3. Everyone else who got the offer receives `job_taken`. Her parent gets `parent_update`.
4. At the door she texts `2`; her parent gets `parent_update` ("Chaya arrived").

Addresses are only ever sent **after** a girl takes the job.

## 4. Testing together

We can run a test system and give you a test URL, signing secret and inbound key. Every message also
appears in our admin screen ("Texts & calls") with its status, so we can check delivery together.
