const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 3000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Like fetch(url), but retries up to MAX_ATTEMPTS on network failures (when fetch throws).
 * Returns the Response; the caller is responsible for interpreting it.
 * @param {string} url
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
export async function fetchWithRetry(url, init) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fetch(url, init);
    } catch (err) {
      lastError = err;
      if (attempt === MAX_ATTEMPTS) {
        console.error("failed to fetch: " + url);
        throw lastError;
      }
      await sleep(RETRY_DELAY_MS);
    }
  }
}
