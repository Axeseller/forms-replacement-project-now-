import { ENDPOINT } from './config.js';

const TIMEOUT_MS = 40_000;

/**
 * Sends one submission. Answers 'ok', or the name of a message in ui.js under `failed`.
 * The body goes as plain text on purpose: with a JSON content type the browser would ask the server
 * for permission first (a CORS preflight), and Apps Script cannot answer that.
 */
export async function send(submission) {
  if (!ENDPOINT) return 'notConnected';
  let result;
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      body: JSON.stringify(submission),
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    ({ result } = await response.json());
  } catch {
    return 'network';
  }
  return ['ok', 'busy', 'invalid'].includes(result) ? result : 'error';
}
