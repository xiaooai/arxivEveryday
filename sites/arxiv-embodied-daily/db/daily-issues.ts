import { eq } from "drizzle-orm";
import type { z } from "zod";
import { fetchCandidates } from "../lib/arxiv";
import { dailyPublicationSchema, issueSchema } from "../lib/issue";
import { reviewInstructions } from "../lib/review-policy";
import { getDb } from "./index";
import { getIssue, getPublishedIssue, saveIssue } from "./issues";
import { dailyCandidateBatches } from "./schema";

const candidatePageSize = 12;

function readCandidateBatch(date: string) {
  return getDb().select().from(dailyCandidateBatches).where(eq(dailyCandidateBatches.date, date)).get();
}

export async function prepareDailyIssue(date: string, offset: number) {
  const existing = await getPublishedIssue(date);
  if (existing) return { status: "already_published", date, count: existing.papers.length };

  let snapshot = await readCandidateBatch(date);
  if (!snapshot) {
    const batch = await fetchCandidates(date);
    await getDb().insert(dailyCandidateBatches).values({ date, batch }).onConflictDoNothing().run();
    snapshot = await readCandidateBatch(date);
    if (!snapshot) throw new Error("未能保存 arXiv 候选快照，请重试。");
  }

  const { source, new_papers, papers } = snapshot.batch;
  const end = offset + candidatePageSize;
  return {
    status: "ready", date, source, new_papers, candidate_count: papers.length,
    next_offset: end < papers.length ? end : null,
    rules: offset === 0 ? reviewInstructions : undefined,
    papers: papers.slice(offset, end),
  };
}

export async function publishDailyIssue({ date, papers }: z.infer<typeof dailyPublicationSchema>) {
  const existing = await getPublishedIssue(date);
  if (existing) return { status: "already_published", date, count: existing.papers.length };

  const snapshot = await readCandidateBatch(date);
  if (!snapshot) throw new Error("请先读取并核对这一天的 arXiv 候选。");
  const byId = new Map(snapshot.batch.papers.map((paper) => [paper.arxiv_id, paper.title]));
  const issue = issueSchema.parse({
    date,
    papers: papers.map((paper) => ({ ...paper, title: byId.get(paper.arxiv_id) })),
  });
  const inserted = await saveIssue(issue);
  const saved = await getIssue(date);
  if (!saved) throw new Error("日报保存后未能读回，请重试。");
  return {
    status: inserted ? "published" : "already_published",
    date, count: saved.papers.length, arxiv_ids: saved.papers.map((paper) => paper.arxiv_id),
  };
}
