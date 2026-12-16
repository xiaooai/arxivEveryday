import policy from "../data/review-policy.json";

export const reviewInstructions = policy.instructions.join("\n");
export const reviewVersion = policy.version;
export const abstractMaxLength = policy.abstract_max_length;
export const candidateLimit = policy.candidate_limit;
export const collections = policy.collections;
export const minimumScore = policy.min_score;
export const minimums = policy.minimums;

const learning = new RegExp(policy.signals.learning, "i");
const signals = Object.entries(policy.signal_weights).map(([key, weight]) => ({
  pattern: new RegExp(policy.signals[key as keyof typeof policy.signal_weights], "i"),
  weight,
}));

// Retrieve papers for reading. A signal counts once, regardless of terminology
// frequency, and never contributes to the published assessment.
export function candidateRelevance(paper: { title: string; abstract: string }) {
  const text = paper.title + " " + paper.abstract;
  if (!learning.test(text)) return 0;
  return signals.reduce((sum, { pattern, weight }) => sum + (pattern.test(text) ? weight : 0), 0);
}

export function shortlist<T extends { arxiv_id: string; title: string; abstract: string }>(papers: Iterable<T>) {
  return Array.from(papers, (paper) => ({ paper, score: candidateRelevance(paper) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.paper.arxiv_id.localeCompare(b.paper.arxiv_id))
    .slice(0, candidateLimit)
    .map(({ paper }) => paper);
}
