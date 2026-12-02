import { getCollection } from 'astro:content';

/**
 * Published posts, newest first. Drafts are visible in `astro dev` only.
 * Two posts on the same day tie; give the later one a time (`pubDate: 2026-12-02T12:00:00Z`) to put it on top.
 */
export async function getPosts() {
  const posts = await getCollection('blog', ({ data }) => import.meta.env.DEV || !data.draft);
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export function formatDate(date: Date) {
  return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}
