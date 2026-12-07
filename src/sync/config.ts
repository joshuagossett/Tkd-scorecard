/**
 * Where the live-ring service (server/) is. Fill in SERVICE_ADDRESS after deploying it, for example
 * 'https://tkd-scorecard-sync.your-name.workers.dev'. VITE_SYNC_URL overrides it for local testing.
 * While both are empty, live rings are switched off and the app looks and works as it did before them.
 */
const SERVICE_ADDRESS = '';

export const SYNC_URL: string = String(import.meta.env.VITE_SYNC_URL || SERVICE_ADDRESS).replace(/\/+$/, '');
export const liveRingsOn = SYNC_URL !== '';
