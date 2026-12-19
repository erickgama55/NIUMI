const RETRY_DELAYS_MS = Object.freeze([5000, 15000, 30000, 60000, 120000]);

export function getSyncRetryDelay(attempt) {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > RETRY_DELAYS_MS.length) return null;
  return RETRY_DELAYS_MS[attempt - 1];
}

export function shouldScheduleSyncRetry({ online, authenticated, activeMembership, attempt, timerPending = false } = {}) {
  return online === true && authenticated === true && activeMembership === true &&
    timerPending !== true && getSyncRetryDelay(attempt) !== null;
}
