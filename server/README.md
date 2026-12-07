# Live-ring service

A small Cloudflare Worker with one Durable Object per ring code. The app itself stays on GitHub Pages.
The rules for who may change what are in `../src/sync/room.ts`.

## Publish it (once)

The code has to be on the branch Cloudflare watches (`main` unless you change it).

1. Sign in at dash.cloudflare.com. The free plan works.
2. **Workers & Pages** > **Create application** > **Import a repository** > **Get started**, then connect GitHub and pick `Tkd-scorecard`.
3. Project name: `tkd-scorecard-sync` (it must match `wrangler.jsonc` or the build fails).
4. Root directory: `server`. Leave the build command empty and the deploy command as `npx wrangler deploy`.
5. **Save and Deploy**. Copy the address it gives you (`https://tkd-scorecard-sync.<your-name>.workers.dev`). Opening it should say that live rings are running.

Then put that address in `SERVICE_ADDRESS` in `../src/sync/config.ts` and push to `main`. That turns on the share and join buttons.

To turn live rings off again, set `SERVICE_ADDRESS` back to `''`.

If the app ever moves to another web address, add it to `ALLOWED_ORIGINS` in `wrangler.jsonc`.

## Work on it

```bash
npm install
npm run dev        # local service on http://127.0.0.1:8787
npm test           # starts the service locally and checks it with simulated phones
npm run typecheck
```

To try the app against the local service, add `http://localhost:5173` to the origins it allows and point the app at it:

```bash
npm run dev -- --var ALLOWED_ORIGINS:http://localhost:5173    # in server/
VITE_SYNC_URL=http://127.0.0.1:8787 npm run dev               # in the repository root
```
