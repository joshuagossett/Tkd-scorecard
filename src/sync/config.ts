/**
 * Which version this build is, and where its live-ring service is. The two online versions are served by the
 * service itself (server/), so it is simply this web address. VITE_SYNC_URL points elsewhere for local work.
 * The original scorecard never goes online.
 */
import { editionFor } from '../edition';

export const EDITION = editionFor(import.meta.env.VITE_EDITION);
export const SYNC_URL: string = EDITION.shareMode ? String(import.meta.env.VITE_SYNC_URL || location.origin).replace(/\/+$/, '') : '';
export const liveRingsOn = SYNC_URL !== '';
