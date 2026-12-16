import policy from "../data/review-policy.json";

export const reviewInstructions = policy.instructions.join("\n");
export const reviewVersion = policy.version;
export const fields = policy.fields;
export const perField = policy.per_field;
export const issueLimit = fields.length * perField;
export const candidateLimit = fields.length * policy.candidates_per_field;
export const collections = policy.collections;
export const supplementBelow = policy.supplement_below;

const fieldPatterns = Object.entries(policy.field_patterns).map(([field, pattern]) => ({
  field, pattern: new RegExp(pattern, "i"),
}));
const learning = new RegExp(policy.signals.learning, "i");
const signals = Object.entries(policy.signal_weights).map(([key, weight]) => ({
  pattern: new RegExp(policy.signals[key as keyof typeof policy.signal_weights], "i"),
  weight,
}));

type TextSource = { title: string; abstract: string };

// One primary field per paper. Prefer the title over background in the abstract.
export function fieldFor(paper: TextSource) {
  for (const text of [paper.title, paper.abstract.slice(0, 360), paper.abstract]) {
    const match = fieldPatterns.find(({ pattern }) => pattern.test(text));
    if (match) return match.field;
  }
}

// Signals only prioritize candidates for reading within each field.
export function candidateRelevance(paper: TextSource) {
  const text = paper.title + " " + paper.abstract;
  if (!learning.test(text)) return 0;
  return signals.reduce((sum, { pattern, weight }) => sum + (pattern.test(text) ? weight : 0), 0);
}

export function shortlist<T extends TextSource & { arxiv_id: string }>(papers: Iterable<T>) {
  const unique = new Map(Array.from(papers, (p) => [p.arxiv_id, p]));
  const groups = new Map(fields.map(field => [field, [] as {paper: T; score: number}[]]));
  for (const paper of unique.values()) {
    const field = fieldFor(paper);
    if (field) groups.get(field)!.push({ paper, score: candidateRelevance(paper) });
  }
  return fields.flatMap(field => groups.get(field)!
    .sort((a, b) => b.score - a.score || a.paper.arxiv_id.localeCompare(b.paper.arxiv_id))
    .slice(0, policy.candidates_per_field)
    .map(({ paper }) => ({ ...paper, field })));
}

export function fieldCounts(papers: { field?: string }[]) {
  return Object.fromEntries(fields.map(field => [
    field, papers.filter(paper => paper.field === field).length,
  ]));
}

export function fieldTargets(candidates: { field: string }[]) {
  const counts = fieldCounts(candidates);
  return Object.fromEntries(fields.map(field => [field, Math.min(counts[field], perField)]));
}
