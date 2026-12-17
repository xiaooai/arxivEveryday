import { z } from "zod";
import { arxivIdPattern } from "./arxiv-id";
import { fieldCounts, fields, issueLimit, perField, previousVersion, reviewVersion, supplementBelow } from "./review-policy";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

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
}).strict();

const translation = z.string().trim().min(1).refine((text) => /[\u3400-\u9fff]/.test(text));

const paperSchema = z.object({
  arxiv_id: z.string().regex(arxivIdPattern),
  title: z.string().trim().min(1).max(650),
  note: z.string().trim().min(10).max(420).refine((note) => /[\u3400-\u9fff]/.test(note)),
  abstract_zh: translation,
  field: z.string().refine(value => fields.includes(value)),
  assessment: assessmentSchema,
  review_version: z.string().optional(),
}).strict();

export const issueSchema = z.object({
  date: z.string().refine(isDate).refine((day) => day <= yesterdayInBeijing()),
  papers: z.array(paperSchema).max(issueLimit).refine(
    (papers) => Object.values(fieldCounts(papers)).every(count => count <= perField),
    "Too many papers in one field",
  ).refine(
    (papers) => new Set(papers.map(({ arxiv_id }) => arxiv_id)).size === papers.length,
    "Duplicate arXiv ID",
  ).transform((papers): typeof papers => papers.map((paper) => ({ ...paper, review_version: reviewVersion }))),
}).strict();

export const dailyPublicationSchema = z.object({
  date: issueSchema.shape.date,
  replaces_revision: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  papers: z.array(paperSchema.pick({ arxiv_id: true, note: true }).extend({
    abstract_zh: translation,
    assessment: assessmentSchema,
  })).max(issueLimit),
}).strict();

// The archive can contain recommendations saved before fields and translations existed.
type ReviewedPaper = z.infer<typeof paperSchema>;
export type Paper = Pick<ReviewedPaper, "arxiv_id" | "title" | "note"> & Partial<ReviewedPaper>;
export type Issue = { date: string; papers: Paper[] };

export function recommendationScore({ frontier, evidence, feasibility }: z.infer<typeof assessmentSchema>) {
  return frontier + evidence + feasibility;
}

export function readingPriority(score: number) {
  if (score >= 8.5) return "优先精读";
  if (score >= supplementBelow) return "建议阅读";
  return "补充阅读";
}

export function rankPapers(papers: Paper[]) {
  const evidenceFirst = papers.every(({ review_version }) =>
    review_version === reviewVersion || review_version === previousVersion || review_version === "bitter-lesson-v1");
  return [...papers].sort(({ assessment: first }, { assessment: second }) => {
    if (!first || !second) return Number(Boolean(second)) - Number(Boolean(first));
    const byFrontier = second.frontier - first.frontier;
    const byEvidence = second.evidence - first.evidence;
    return recommendationScore(second) - recommendationScore(first)
      || (evidenceFirst ? byEvidence || byFrontier : byFrontier || byEvidence);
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
