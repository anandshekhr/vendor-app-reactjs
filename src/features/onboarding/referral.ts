/**
 * BDE attribution. A registration link or sticker opens /onboarding?ref=<token> (via api-services'
 * /vendors/onboarding/, which records the page visit and redirects here). The token is kept for the tab's session
 * so it survives the OTP step and refreshes, and is sent as `attribution_token` with the OTP and application
 * requests: api-services credits the BDE from it (it used to come from a cookie on the API's own page).
 */
const KEY = 'tnbs.onboarding.ref';
const TOKEN = /^[\w.:-]{8,2048}$/;

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Remember `?ref=` from the current URL (a newer link replaces an older one). */
export function rememberReferral(search: string): void {
  const ref = new URLSearchParams(search).get('ref')?.trim();
  if (!ref || !TOKEN.test(ref)) return;
  try {
    store()?.setItem(KEY, ref);
  } catch {
    /* private mode: attribution only lasts while the page is open */
  }
}

export function referralToken(): string | undefined {
  try {
    return store()?.getItem(KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function clearReferral(): void {
  try {
    store()?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
