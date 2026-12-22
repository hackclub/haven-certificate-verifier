# Haven Certificate Verifier

A small API that answers one question: **is this person a trusted organizer for Haven?**

Someone types the name printed on their trusted organizer certificate, and the API checks it against Haven's Airtable base.

## Who counts as a trusted organizer

Someone is verified if either:

1. their **Users** record has **Is Trusted Organizer** ticked (event PoCs, plus anyone flagged by hand), or
2. they **organized a qualifying event**: an **Active** event whose PoC is a trusted organizer. Every organizer of those events got a certificate. "Organizer" means an Attendees row with Role = Organizer that isn't soft deleted, the same rule as the Organizers field on Events.

So to add a new batch, tick **Is Trusted Organizer** on each event's PoC. Their co-organizers are covered automatically. The tables and fields used are listed in `src/airtable/schema.ts`.

## Quick start

You need [Bun](https://bun.sh) 1.3 or newer. For local development, Airtable credentials are optional: without them, the API uses a local mock that verifies Ada Lovelace and Alan Turing. Set `DEV_VERIFIED_NAMES` in `.env` to change those names. Add both Airtable values to `.env` to use the real base.

```sh
bun install
cp .env.example .env   # then fill in the Airtable values
bun dev                # restarts when you edit files
```

Try it:

```sh
curl "http://127.0.0.1:3000/api/verify?name=Ada%20Lovelace"
```

You don't need Airtable access to work on the code: `bun test` runs against a fake Airtable.

## API

### `GET /api/verify?name=<name>` or `POST /api/verify` with `{ "name": "<name>" }`

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | `{ "verified": true, "name": "Ada Lovelace" }` | A trusted organizer. `name` is how it's stored in Airtable (sometimes all lowercase). |
| 200 | `{ "verified": false }` | Not on the list. |
| 400 | `{ "error": "..." }` | Missing, too short (under 2) or too long (over 100 characters) name. |
| 429 | `{ "error": "..." }` | This visitor made too many lookups. Wait `Retry-After` seconds. |
| 503 | `{ "error": "..." }` | Airtable is busy or unreachable. Wait `Retry-After` seconds. |
| 500 | `{ "error": "..." }` | Server setup problem (bad token, wrong table...). Check the server logs. |

Matching ignores capital letters, spaces at the ends, and double spaces. Everything else (accents, hyphens, apostrophes) has to match the certificate.

Responses include `RateLimit-Remaining` and `RateLimit-Reset` headers.

### `GET /health`

Returns `{ "ok": true }`. It doesn't call Airtable.

## Staying under Airtable's rate limit

Airtable allows **5 requests per second per base**. Go over and it answers `429` and blocks you for **30 seconds**. The verifier is built so that doesn't happen:

1. **One shared queue** (`src/airtable/rateLimiter.ts`). Every Airtable request waits for a slot, 4 per second by default. If more than `AIRTABLE_MAX_QUEUE` lookups are waiting, new ones get a `503` right away instead of piling up.
2. **30-second cooldown.** If a `429` still happens (say another app uses the same base), the verifier stops calling Airtable for 30 seconds and answers `503` with `Retry-After`.
3. **Cache** (`src/cache.ts`). Answers are reused for a while (10 minutes for "verified", 1 minute for "not found"), and identical lookups that arrive together share the same requests. A lookup costs 1 Airtable request for a flagged user and 2 or 3 for everyone else.
4. **Per-visitor limit** (`src/clientLimit.ts`). 10 lookups per minute per IP by default, so one person can't use up the budget or guess names in bulk.

Each lookup asks Airtable only for names, flags and event links (never emails or other personal data), and the verifier checks every flag again itself.

## Configuration

Everything is set with environment variables. `.env.example` lists them all with explanations. The required ones:

| Variable | What it is |
| --- | --- |
| `AIRTABLE_TOKEN` | Personal access token with the `data.records:read` scope, limited to the Haven base |
| `AIRTABLE_BASE_ID` | Base ID (`app...`) |

## Project layout

```
src/
  index.ts              starts the server
  app.ts                HTTP routes and error responses
  verifier.ts           name cleanup, the two rules above, caching
  airtable/schema.ts    which Airtable tables and fields are read
  airtable/client.ts    Airtable requests, 429 and error handling
  airtable/rateLimiter.ts  the request queue
  cache.ts              in-memory cache with expiry
  clientLimit.ts        per-visitor limit
  config.ts             reads environment variables
test/                   bun test, with a fake Airtable
```

## Deploying

There's a `Dockerfile`:

```sh
docker build -t haven-verifier .
docker run --env-file .env -p 3000:3000 haven-verifier
```

Behind a reverse proxy (Cloudflare, nginx, Coolify...), set `TRUST_PROXY=true` so the per-visitor limit sees real visitor IPs. Without a proxy, leave it `false`, or anyone could fake their IP with a header.

The cache and the per-visitor limit live in memory, so run **one** instance. Several instances would each have their own queue and could go over Airtable's limit together.

## Ideas for contributors

- Connect the Next.js frontend in the repo root: `../lib/verify-certificate.ts` is still a stub, and it could call `/api/verify` with a name.
- Shared limits and cache in Redis, to run more than one instance.
- Verify by certificate ID or QR code as well as by name.
- Structured logs and simple metrics (lookups, cache hits, 429s).

## License

MIT
