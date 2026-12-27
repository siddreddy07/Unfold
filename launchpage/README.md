# Unfold: launch page

The waitlist page for Unfold. Next.js, with the list in MongoDB and the rate limit in Upstash Redis.

## Run it

```bash
npm install
cp .env.example .env   # then fill in the three settings
npm run dev
```

## The waitlist

The first 100 who join hold seats 1 to 100. The next 500 can still join. Addresses are checked on the server (shape, typos, temporary mail, a domain that takes mail) and stored once.

## Dashboard

`/admin-login` (nothing links to it). Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ADMIN_SECRET`. The waitlist is read from MongoDB; visits and clicks are kept in Redis, recorded on the live site only, and never for your own browser or connections. It loads when opened or reloaded, never on a timer.

## Deploy

Add the settings in `.env.example` to the host, and let the host connect in Atlas under Network Access.
