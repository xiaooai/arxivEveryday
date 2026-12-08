import { arxivIdPattern } from "./arxiv-id";

const collections = ["cs/new?show=2000", "cs.RO/new?show=500"];
const origins = ["https://arxiv.org", "https://export.arxiv.org"];
const robot = /\b(?:robots?|robotic\w*|embodied|embodiments?|humanoids?|manipulators?)\b/i;
const topic = /\b(?:vision[- ]language[- ]action|world[- ]action models?|world models?|VLA|polic(?:y|ies)|latent actions?|navigation|manipulation|grasp\w*|locomotion|teleoperation|sim[- ]to[- ]real|tactile|egocentric|spatial reasoning|hand[- ]object|physical reasoning|contact[- ]rich)\b/gi;

type Candidate = { arxiv_id: string; title: string; abstract: string; subjects: string[] };

function compact(text: string) {
  return text.replace(/\s+/g, " ").trim();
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
    .on("#articles dd", {
      element(element) {
        if (!firstPublications) return;
        element.onEndTag(() => {
          const title = compact(current.title).replace(/^Title:\s*/, "");
          const abstract = compact(current.abstract);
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

function relevance(paper: Candidate) {
  const titleMatches = new Set(paper.title.toLowerCase().match(topic));
  const abstractMatches = new Set(paper.abstract.toLowerCase().match(topic));
  const robotics = paper.subjects.includes("cs.RO");
  const robotTitle = robot.test(paper.title);
  const robotAbstract = robot.test(paper.abstract);
  if (!robotics && !robotTitle && !(robotAbstract && (titleMatches.size || abstractMatches.size))) return 0;
  return Number(robotics) * 5 + Number(robotTitle) * 5 + Number(robotAbstract) * 2
    + 3 * Math.min(titleMatches.size, 3) + Math.min(abstractMatches.size, 4);
}

export async function fetchCandidates(date: string) {
  if ([0, 6].includes(new Date(date + "T00:00:00Z").getUTCDay())) {
    return { date, source: null, new_papers: 0, papers: [] };
  }

  const failures: string[] = [];
  for (const collection of collections) {
    for (const origin of origins) {
      const source = origin + "/list/" + collection;
      if (failures.length) await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        const response = await fetch(source, { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const listing = await readListing(response);
        if (listing.date !== date) throw new Error("公告日期 " + (listing.date || "未知"));
        if (listing.papers.size !== listing.total) throw new Error("首次发布列表不完整");
        const papers = [...listing.papers.values()]
          .map((paper) => ({ paper, score: relevance(paper) }))
          .filter(({ score }) => score > 0)
          .sort((first, second) => second.score - first.score || first.paper.arxiv_id.localeCompare(second.paper.arxiv_id))
          .slice(0, 48)
          .map(({ paper }) => paper);
        return { date, source, new_papers: listing.total, papers };
      } catch (error) {
        failures.push(source + " " + (error instanceof Error ? error.message : "请求失败"));
      }
    }
  }
  throw new Error(failures.join("\n"));
}
