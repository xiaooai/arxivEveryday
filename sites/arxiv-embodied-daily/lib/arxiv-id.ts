export const arxivIdPattern = /^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})$/;

const arxivHosts = new Set(["arxiv.org", "www.arxiv.org", "export.arxiv.org"]);

export function parseArxivId(reference: string) {
  let id = reference.trim().replace(/^arxiv:\s*/i, "");
  if (/^https?:\/\//i.test(id)) {
    let url: URL;
    try {
      url = new URL(id);
    } catch {
      return null;
    }
    if (!arxivHosts.has(url.hostname) || url.username || url.password || url.port) return null;
    const path = url.pathname.match(/^\/(?:abs|pdf|html)\/(.+?)\/?$/)?.[1];
    if (!path) return null;
    id = path.replace(/\.pdf$/i, "");
  }
  id = id.replace(/v[1-9]\d*$/, "");
  return arxivIdPattern.test(id) ? id : null;
}
