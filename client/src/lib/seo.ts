import { useEffect } from "react";

/**
 * Per-route SEO for the SPA. client/index.html carries the home-page
 * title/meta/canonical/OG/JSON-LD for crawlers that do not run JS;
 * this hook keeps them correct per public route once JS runs
 * (e.g. /pricing must canonicalise to itself, not to /).
 * Canonical domain is fixed to https://sandhaibook.com so preview /
 * staging / vercel.app hosts never become the indexed copy.
 */
export const SITE_ORIGIN = "https://sandhaibook.com";

function setMeta(selector: string, attr: string, value: string) {
  const el = document.head.querySelector<HTMLMetaElement>(selector);
  if (el) el.setAttribute(attr, value);
}

export function useSeo(opts: {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
}) {
  const { title, description, path, noindex } = opts;
  useEffect(() => {
    const url = `${SITE_ORIGIN}${path}`;
    document.title = title;
    setMeta('meta[name="description"]', "content", description);
    setMeta('meta[name="robots"]', "content", noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1");
    setMeta('meta[property="og:title"]', "content", title);
    setMeta('meta[property="og:description"]', "content", description);
    setMeta('meta[property="og:url"]', "content", url);
    setMeta('meta[name="twitter:title"]', "content", title);
    setMeta('meta[name="twitter:description"]', "content", description);
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = url;
  }, [title, description, path, noindex]);
}
