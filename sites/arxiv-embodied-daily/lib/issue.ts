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

const paperSchema = z.object({
  arxiv_id: z.string().regex(arxivIdPattern),
  title: z.string().trim().min(1).max(650),
  note: z.string().trim().min(10).max(420).refine((note) => /[\u3400-\u9fff]/.test(note)),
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
