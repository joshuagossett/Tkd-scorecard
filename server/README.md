# Live-ring service

A Cloudflare Worker with one Durable Object per ring code. It also serves the two online versions of the app, at `/parents/` and `/live/`. The original scorecard stays on GitHub Pages and never talks to it.

The rules for who may change what are in `../src/sync/room.ts`.

## Publishing

Connected to this repository with Cloudflare Workers Builds, so every push to `main` publishes it:

- Project name `tkd-scorecard-sync` (it must match `wrangler.jsonc`)
- Root directory `/server`, no build command, deploy command `npx wrangler deploy`

Workers Builds ignores the `build` setting in `wrangler.jsonc`, so the two apps are built by this folder's `postinstall` script (`../scripts/build-live-apps.mjs`) into `public/`.

If a build fails at the start saying the build token belongs to a user who has left your organization, create a new token under the Worker's **Settings** > **Build** > **API token** and retry.

If the apps ever call the service from another web address, add it to `ALLOWED_ORIGINS` in `wrangler.jsonc`.

## Work on it

```bash
npm install        # also builds the two apps into public/
npm run dev        # service and both apps on http://127.0.0.1:8787/parents/ and /live/
npm run build:apps # after changing the app
npm test           # starts the service locally and checks it with simulated phones
npm run typecheck
SERVICE_URL=https://tkd-scorecard-sync.joshua-gossett.workers.dev node test/smoke.mjs   # check the published one
```
