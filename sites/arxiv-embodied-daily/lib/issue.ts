import { z } from "zod";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const arxivIdPattern = /^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})$/;

export function isDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function yesterdayInBeijing(): string {
  const beijingYesterday = new Date(Date.now() - 16 * 60 * 60 * 1000);
  return beijingYesterday.toISOString().slice(0, 10);
}

const assessmentSchema = z.object({
  frontier: z.number().min(0).max(4).multipleOf(0.5),
  evidence: z.number().min(0).max(3).multipleOf(0.5),
  feasibility: z.number().min(0).max(3).multipleOf(0.5),
  topic: z.string().trim().min(2).max(32),
  experiment: z.string().trim().min(10).max(220).refine((text) => /[\u3400-\u9fff]/.test(text)),
}).strict();

const paperSchema = z.object({
  arxiv_id: z.string().regex(arxivIdPattern),
  title: z.string().trim().min(1).max(650),
  note: z.string().trim().min(10).max(420).refine((note) => /[\u3400-\u9fff]/.test(note)),
  assessment: assessmentSchema.optional(),
}).strict();

export const issueSchema = z.object({
  date: z.string().refine(isDate).refine((day) => day <= yesterdayInBeijing()),
  papers: z.array(paperSchema).max(10).refine(
    (papers) => new Set(papers.map(({ arxiv_id }) => arxiv_id)).size === papers.length,
    "Duplicate arXiv ID",
  ),
}).strict();

export type Paper = z.infer<typeof paperSchema>;
export type Issue = z.infer<typeof issueSchema>;

export function recommendationScore({ frontier, evidence, feasibility }: z.infer<typeof assessmentSchema>) {
  return frontier + evidence + feasibility;
}

export function readingPriority(score: number) {
  if (score >= 8.5) return "优先精读";
  if (score >= 7.5) return "建议阅读";
  return "快速浏览";
}

export function rankPapers(papers: Paper[]) {
  return [...papers].sort(({ assessment: first }, { assessment: second }) => {
    if (!first || !second) return Number(Boolean(second)) - Number(Boolean(first));
    return recommendationScore(second) - recommendationScore(first)
      || second.frontier - first.frontier
      || second.evidence - first.evidence;
  });
}

export function hotTopics(papers: Paper[]) {
  const topics = new Map<string, Paper[]>();
  for (const paper of papers) {
    const topic = paper.assessment?.topic;
    if (!topic) continue;
    const group = topics.get(topic);
    if (group) group.push(paper);
    else topics.set(topic, [paper]);
  }
  return Array.from(topics, ([topic, papers]) => ({ topic, papers }))
    .filter(({ papers }) => papers.length >= 2)
    .sort((first, second) => second.papers.length - first.papers.length)
    .slice(0, 3);
}
