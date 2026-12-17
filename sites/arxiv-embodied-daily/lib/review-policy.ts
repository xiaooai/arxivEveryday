import policy from "../data/review-policy.json";

export const reviewInstructions = policy.instructions.join("\n");
export const reviewVersion = policy.version;
export const fields = policy.fields;
export const perField = policy.per_field;
export const issueLimit = fields.length * perField;
export const candidateLimit = fields.length * policy.candidates_per_field;
export const collections = policy.collections;
export const supplementBelow = policy.supplement_below;

// Published five-column editions keep their original navigation and rubric.
export const fiveFieldVersion = "bitter-lesson-fields-v2";
export const adoptionVersion = "adoption-12m-v3";
const previousFields = ["语言模型", "多模态", "具身智能", "智能驾驶", "扩散模型"];

export function issueFields(papers: { review_version?: string }[]) {
  return papers[0]?.review_version === fiveFieldVersion ? previousFields : fields;
}

const patterns = Object.fromEntries(
  Object.entries(policy.patterns).map(([name, pattern]) => [name, new RegExp(pattern, "i")]),
);
const signals = Object.entries(policy.signal_weights).map(([key, weight]) => ({
  pattern: new RegExp(policy.signals[key as keyof typeof policy.signal_weights], "i"),
  weight,
}));

type TextSource = { title: string; abstract: string; subjects: string[] };

// Keep the same primary field and exclusions as the local digest.
export function fieldFor(paper: TextSource) {
  const text = paper.title + " " + paper.abstract;
  if (patterns.excluded.test(text)) return;
  const focus = paper.title + " " + paper.abstract.slice(0, 360);
  if (patterns.driving.test(focus)) return fields[1];
  if (patterns.embodied.test(focus)
      || (paper.subjects.includes("cs.RO") && patterns.robot_task.test(text))) return fields[0];
  if (paper.subjects.some(s => policy.ai_subjects.includes(s)) || patterns.ai.test(text)) return fields[1];
}

// Signals only prioritize candidates for reading within each field.
export function candidateRelevance(paper: TextSource) {
  const text = paper.title + " " + paper.abstract;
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

export function fieldCounts(papers: { field?: string }[], columns = fields) {
  return Object.fromEntries(columns.map(field => [
    field, papers.filter(paper => paper.field === field).length,
  ]));
}

export function fieldTargets(candidates: { field: string }[]) {
  const counts = fieldCounts(candidates);
  return Object.fromEntries(fields.map(field => [field, Math.min(counts[field], perField)]));
}
