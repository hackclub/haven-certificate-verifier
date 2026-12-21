# Haven Certificate Verifier

A small API that answers one question: **is this person a trusted organizer for Haven?**

Someone types the name printed on their trusted organizer certificate, and the API checks it against the trusted organizer list in Airtable.

This repo is the backend only. Build any frontend you like on top of it.

## Quick start

You need [Bun](https://bun.sh) 1.3 or newer.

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
| 200 | `{ "verified": true, "name": "Ada Lovelace" }` | On the list. `name` is how it's written on the certificate. |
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
3. **Cache** (`src/cache.ts`). Answers are reused for a while (10 minutes for "verified", 1 minute for "not found"), and identical lookups that arrive together share one request.
4. **Per-visitor limit** (`src/clientLimit.ts`). 10 lookups per minute per IP by default, so one person can't use up the budget or guess names in bulk.

Each lookup asks Airtable for one record and only the name field, so no emails or other personal data ever leave Airtable.

## Configuration

Everything is set with environment variables. `.env.example` lists them all with explanations. The required ones:

| Variable | What it is |
| --- | --- |
| `AIRTABLE_TOKEN` | Personal access token with the `data.records:read` scope, limited to the Haven base |
| `AIRTABLE_BASE_ID` | Base ID (`app...`) |
| `AIRTABLE_TABLE` | Table name or ID (`tbl...`) |
| `AIRTABLE_NAME_FIELDS` | Field(s) that make up the name on the certificate, joined with spaces (e.g. `First Name,Last Name`) |

## Project layout

```
src/
  index.ts              starts the server
  app.ts                HTTP routes and error responses
  verifier.ts           name cleanup, matching, caching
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

- A frontend: a single page with a name box and a clear yes/no.
- Shared limits and cache in Redis, to run more than one instance.
- Verify by certificate ID or QR code as well as by name.
- Structured logs and simple metrics (lookups, cache hits, 429s).

## License

MIT
