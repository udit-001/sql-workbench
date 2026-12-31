const rawBase = import.meta.env.BASE_URL;
export const BASE_PATH = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

/** Prefix a site-root path with the deployed Astro base. */
export function withBase(path: string): string {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path) || path.startsWith("#")) return path;
  if (path.startsWith(BASE_PATH)) return path;
  return `${BASE_PATH}${path.replace(/^\/+/, "")}`;
}
