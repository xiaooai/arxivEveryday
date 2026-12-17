import { arxivIdPattern } from "./arxiv-id";
import { collections, reviewVersion, shortlist } from "./review-policy";

const origins = ["https://arxiv.org", "https://export.arxiv.org"];

type Candidate = { arxiv_id: string; title: string; abstract: string; subjects: string[] };

function compact(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

// HTMLRewriter exposes the spelling of entities in the original listing.
function listingText(text: string) {
  return compact(text).replaceAll("&#39;", "'").replaceAll("&#34;", '"')
    .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

export async function fetchPaperTitle(arxivId: string) {
  for (const origin of origins) {
    try {
      const response = await fetch(`${origin}/abs/${arxivId}`, {
        redirect: "manual",
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) continue;
      let title = "";
      const html = new HTMLRewriter().on('meta[name="citation_title"]', {
        element(element) { title = compact(element.getAttribute("content") ?? ""); },
      });
      await html.transform(response).text();
      if (title && title.length <= 650) return title;
    } catch {
      // Try the arXiv mirror before asking the owner to enter a title.
    }
  }
  return null;
}

async function readListing(response: Response) {
  let date = "";
  let total = -1;
  let firstPublications = false;
  let heading = "";
  let current: Candidate = { arxiv_id: "", title: "", abstract: "", subjects: [] };
  let rawSubjects = "";
  let links: string[] = [];
  const papers = new Map<string, Candidate>();

  const rewriter = new HTMLRewriter()
    .on("h3", {
      element(element) {
        heading = "";
        element.onEndTag(() => {
          const label = compact(heading);
          const announced = label.match(/^Showing new listings for \w+, (\d{1,2} \w+ \d{4})$/);
          if (announced) {
            const parsed = new Date(announced[1] + " UTC");
            if (Number.isFinite(parsed.getTime())) date = parsed.toISOString().slice(0, 10);
          }
          firstPublications = label.startsWith("New submissions (");
          if (firstPublications) total = Number(label.match(/\bof (\d+) entr(?:y|ies)\b/)?.[1] ?? -1);
        });
      },
      text(text) { heading += text.text; },
    })
    .on("#articles dt", {
      element() {
        if (!firstPublications) return;
        current = { arxiv_id: "", title: "", abstract: "", subjects: [] };
        rawSubjects = "";
        links = [];
      },
    })
    .on('#articles dt a[title="Abstract"]', {
      element(element) {
        if (!firstPublications) return;
        const id = element.getAttribute("href")?.replace(/^\/abs\//, "");
        if (id && arxivIdPattern.test(id)) current.arxiv_id = id;
      },
    })
    .on("#articles dd .list-title", { text(text) { if (firstPublications) current.title += text.text; } })
    .on("#articles dd .list-subjects", { text(text) { if (firstPublications) rawSubjects += text.text; } })
    .on("#articles dd p.mathjax", { text(text) { if (firstPublications) current.abstract += text.text; } })
    .on("#articles dd p.mathjax a.link-external", {
      element(element) {
        if (firstPublications) links.push(element.getAttribute("href") ?? "");
      },
    })
    .on("#articles dd", {
      element(element) {
        if (!firstPublications) return;
        element.onEndTag(() => {
          const title = listingText(current.title).replace(/^Title:\s*/, "");
          const abstract = listingText(current.abstract).replace(/this https? URL/g, match => links.shift() || match);
          if (current.arxiv_id && title && abstract) {
            papers.set(current.arxiv_id, {
              arxiv_id: current.arxiv_id,
              title,
              abstract,
              subjects: Array.from(rawSubjects.matchAll(/\(([a-z]+\.[A-Z]{2})\)/g), (match) => match[1]),
            });
          }
        });
      },
    });

  await rewriter.transform(response).text();
  return { date, total, papers };
}

// Verify all pages of one collection before merging it into the daily pool.
async function readCollection(date: string, name: string, size: number, request: (url: string) => Promise<Response>) {
  const failures: string[] = [];
  for (const origin of origins) {
    const source = origin + "/list/" + name + "/new?show=" + size;
    const papers = new Map<string, Candidate>();
    let total: number | undefined;
    try {
      do {
        const before = papers.size;
        const response = await request(source + (before ? "&skip=" + before : ""));
        if (!response.ok) throw new Error("HTTP " + response.status);
        const listing = await readListing(response);
        if (listing.date !== date) throw new Error("公告日期 " + (listing.date || "未知"));
        total ??= listing.total;
        if (total < 0 || listing.total !== total) throw new Error("无法核对首发总数");
        for (const [id, paper] of listing.papers) papers.set(id, paper);
        if (papers.size > total || (papers.size !== total && papers.size === before)) {
          throw new Error("首次发布列表不完整");
        }
      } while (papers.size < total);
      return { source, papers };
    } catch (error) {
      failures.push(source + " " + (error instanceof Error ? error.message : "请求失败"));
    }
  }
  throw new Error(failures.join("\n"));
}

export async function fetchCandidates(date: string) {
  const sources: string[] = [];
  const pool = new Map<string, Candidate>();
  if (![0, 6].includes(new Date(date + "T00:00:00Z").getUTCDay())) {
    let lastRequest = 0;
    const request = async (url: string) => {
      const wait = 3000 - (Date.now() - lastRequest);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastRequest = Date.now();
      return fetch(url, { signal: AbortSignal.timeout(15_000) });
    };
    for (const { name, page_size } of collections) {
      const result = await readCollection(date, name, page_size, request);
      sources.push(result.source);
      for (const [id, paper] of result.papers) pool.set(id, paper);
    }
  }
  return {
    date, source: sources[0] ?? null, sources, new_papers: pool.size,
    review_version: reviewVersion, papers: shortlist(pool.values()),
  };
}

export type CandidateBatch = Awaited<ReturnType<typeof fetchCandidates>>;
