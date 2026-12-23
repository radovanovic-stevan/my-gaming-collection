/** The published site: what's shared is always this address, also while editing locally. */
export const SITE = 'https://collection.stevan.co.rs/';

/** Where a year's review has a page of its own, from the site's root. The build writes these (plugins/reviewPages.ts). */
export const reviewPath = (year: number) => `review/${year}/`;

/** The year in a review page's address, or null on every other page. */
export function reviewYear(pathname: string): number | null {
  const m = pathname.match(/\/review\/(\d{4})\/?$/);
  return m ? Number(m[1]) : null;
}

/** Opens the phone's share sheet, or copies the link on a computer. Says what happened. */
export async function shareReview(year: number): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = `${SITE}${reviewPath(year)}`;
  if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: `${year} in review`, url });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
