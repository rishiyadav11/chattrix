# Chattrix

Real-time one-to-one and group chat. React on the front, Express and Socket.IO behind it, MongoDB for storage.

![Chattrix home page](image.png)

## What it does

- One-to-one and group messages, with images and emoji reactions
- Read status on direct messages, and who's online
- Groups with an admin who can add, remove and rename
- Email and password accounts, with the session in an HTTP-only cookie

## Run it

With Docker:

```bash
JWT_SECRET=$(openssl rand -hex 32) docker compose up --build
```

Then open http://localhost:8181.

Without Docker (needs Node 22 and a local MongoDB):

```bash
cd backend
cp env.example .env      # set JWT_SECRET
npm install
npm run seed             # optional demo users, password 123456
npm run dev

# in a second terminal
cd frontend
cp env.example .env
npm install
npm run dev
```

Image uploads need a Cloudinary account. Everything else works without one.

## How it works

Messages are sent over HTTP and saved first, then pushed to recipients over a socket. If the socket drops, nothing is lost: the next page load reads from MongoDB.

**Socket identity comes from the session cookie.** The server verifies the JWT during the handshake and ignores any user id the client sends. Joining a group room checks membership in the database, and removing someone pulls their open tabs out of the room straight away.

**Each user has a room, not a socket id.** Every tab joins `user:<id>`, so a message reaches all of them, and a user goes offline only when the last tab closes.

## Tests

```bash
cd backend && npm test
```

They cover the socket layer: rejected and forged sessions, impersonation attempts, several tabs, and group membership.

## Known limits

- Online status lives in memory, so it supports one backend instance. Running more needs the Socket.IO Redis adapter.
- Message history loads in full, without pagination.
