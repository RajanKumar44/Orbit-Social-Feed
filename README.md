# Orbit

A responsive community feed built for the 3W full-stack exercise. Read without a login. Create an account to publish text, a photo or both, add a comment, or like a post. Each card has a shareable link. The Photos, Liked and My posts views use server-side filtering.

## Structure

- frontend — React, Vite, Manrope, Lucide icons, plain CSS and two original SVG illustrations.
- backend — Node, Express and the MongoDB driver. The API serves JSON and WebP photos. No third-party image account is needed.
- backend/test — integration tests using a disposable database on a local MongoDB server.

## Local setup

Use Node 22 or 24, npm and MongoDB running on localhost. Open two PowerShell windows in the repository root.

~~~powershell
cd backend
npm ci
$env:MONGODB_URI = "mongodb://127.0.0.1:27017"
$env:ORBIT_WELCOME = "true"
npm start
~~~

~~~powershell
cd frontend
npm ci
npm run dev
~~~

Open http://localhost:5173. The default development API runs at http://localhost:4100. To run the integration suite, use npm test from backend with the local MongoDB running. The suite creates and removes a timestamped orbit_test database. Never point tests at a production cluster.

## Design decisions

- Only users and posts are used. Usernames and emails have unique indexes. Passwords are bcrypt hashes. Sessions are random, expire after a week and can be revoked. Only token digests are stored by the API.
- Likes are username sets, and comments embed the author, date, text and ID. Atomic MongoDB updates prevent duplicate likes. Owner checks run on the server.
- Each page reads at most nine records to return eight and indicate a next page. An exclusive ID cursor avoids large offsets. Compound indexes cover the author and liked filters.
- Images are validated, resized to fit 1440 pixels and re-encoded as WebP. Feed reads skip the binary payload. Images load separately. The public welcome card is optional and has no simulated engagement.
- Like feedback is optimistic, with rollback on errors. Comments update after the server confirms the write. Other sessions can use Refresh to get updates. There is no background polling.

## Hosting

Render: select backend, use npm ci and npm start. Set MONGODB_URI in the private environment settings with an Atlas user restricted to readWrite on orbit. Limit Atlas network access to the service's outbound ranges. Enable the optional welcome card with ORBIT_WELCOME=true. Health check: /health.

Vercel: select frontend, use the Vite preset, npm run build and dist. Set VITE_API_URL to the API origin without a trailing /api to override the included production endpoint. No secrets belong in frontend variables.

## Review walkthrough

1. Open the feed on desktop and in a private mobile window. Create two different accounts using test email addresses and unique passwords.
2. Publish a text-only update and an image-only update. Try the Photos view and share a card link.
3. On the second device refresh, like a post and leave a comment. Look in Liked. Refresh the first device and inspect the usernames.
4. Remove the post as its author. Sign out and sign back in.

The free Render instance can take a minute to wake. This demonstration is designed for small communities. Public photos and comments should contain no sensitive information. The embedded comment array is capped at 1,000 entries. Production expansion would require moderation, dedicated media storage, account recovery and a shared rate limiter.
