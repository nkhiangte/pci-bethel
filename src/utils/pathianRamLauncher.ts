export const PATHIAN_RAM_WEB_URL = 'https://ptr.cpibethel.com/';

/**
 * Opens the Pathian Ram portal directly in a browser tab.
 */
export function launchPathianRam(): void {
  if (typeof window === 'undefined') return;
  window.location.assign(PATHIAN_RAM_WEB_URL);
}
