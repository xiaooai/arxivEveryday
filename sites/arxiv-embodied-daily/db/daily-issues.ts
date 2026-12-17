import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { fetchCandidates } from "../lib/arxiv";
import { dailyPublicationSchema, issueSchema, type Issue } from "../lib/issue";
import { fieldCounts, fieldTargets, issueFields, reviewInstructions, reviewVersion } from "../lib/review-policy";
import { getDb } from "./index";
import { getIssue, getPublishedIssue, replaceIssue, saveIssue } from "./issues";
import { dailyCandidateBatches } from "./schema";

const candidatePageSize = 12;

function readCandidateBatch(date: string) {
  return getDb().select().from(dailyCandidateBatches).where(eq(dailyCandidateBatches.date, date)).get();
}

function issueRevision(issue: Issue) {
  return createHash("sha256").update(JSON.stringify(issue.papers)).digest("hex");
}

function existingIssueResult(issue: Issue) {
  const counts = fieldCounts(issue.papers, issueFields(issue.papers));
  return { status: "already_published", date: issue.date, count: issue.papers.length, counts, revision: issueRevision(issue) };
}

async function currentBatch(date: string) {
  const snapshot = await readCandidateBatch(date);
  if (snapshot?.batch.review_version === reviewVersion) return snapshot.batch;
  // A policy change can alter the pool itself. Never re-rank only the old shortlist.
  const batch = await fetchCandidates(date);
  await getDb().insert(dailyCandidateBatches).values({ date, batch }).onConflictDoUpdate({
    target: dailyCandidateBatches.date, set: { batch },
  }).run();
  return batch;
}

function checkRevision(existing: Issue | null, revision: string) {
  if (!existing || issueRevision(existing) !== revision) {
    throw new Error("日报版本已变化，请重新读取当前版本后提交修订。");
  }
}

export async function prepareDailyIssue(date: string, offset: number, replacesRevision?: string) {
  const existing = await getPublishedIssue(date);
  if (existing && !replacesRevision) return existingIssueResult(existing);
  if (replacesRevision) checkRevision(existing, replacesRevision);
  const { source, sources, new_papers, papers } = await currentBatch(date);
  const end = offset + candidatePageSize;
  return {
    status: "ready", date, source, sources, new_papers, candidate_count: papers.length, targets: fieldTargets(papers),
    next_offset: end < papers.length ? end : null,
    rules: offset === 0 ? reviewInstructions : undefined,
    papers: papers.slice(offset, end),
  };
}

export async function publishDailyIssue({ date, papers, replaces_revision: replacesRevision }: z.infer<typeof dailyPublicationSchema>) {
  const existing = await getPublishedIssue(date);
  if (existing && !replacesRevision) return existingIssueResult(existing);
  if (replacesRevision) checkRevision(existing, replacesRevision);
  const batch = replacesRevision ? await currentBatch(date) : (await readCandidateBatch(date))?.batch;
  if (!batch) throw new Error("请先读取并核对这一天的 arXiv 候选。");
  if (batch.review_version !== reviewVersion) {
    throw new Error("筛选标准已更新，请重新获取当天的候选论文。");
  }
  const byId = new Map(batch.papers.map((paper) => [paper.arxiv_id, paper]));
  const issue = issueSchema.parse({
    date,
    papers: papers.map(paper => {
      const original = byId.get(paper.arxiv_id);
      if (!original) throw new Error("论文 ID 不在当天候选中，请按原始列表核对。");
      return { ...paper, title: original.title, field: original.field };
    }),
  });
  const counts = fieldCounts(issue.papers);
  for (const [field, target] of Object.entries(fieldTargets(batch.papers))) {
    if (counts[field] !== target) throw new Error(field + "应选 " + target + " 篇，请按候选的 field 核对。");
  }
  let status: "published" | "already_published" | "revised";
  if (existing && replacesRevision) {
    if (replacesRevision === issueRevision(issue)) return existingIssueResult(existing);
    if (!await replaceIssue(issue, existing.papers)) {
      throw new Error("日报版本已变化，请重新读取当前版本后提交修订。");
    }
    status = "revised";
  } else {
    status = await saveIssue(issue) ? "published" : "already_published";
  }
  const saved = await getIssue(date);
  if (!saved) throw new Error("日报保存后未能读回，请重试。");
  const revision = issueRevision(saved);
  if (status === "revised" && revision !== issueRevision(issue)) {
    throw new Error("刚保存的修订已有更改，请读取当前日报。");
  }
  return {
    status, date, revision, count: saved.papers.length, counts: fieldCounts(saved.papers), arxiv_ids: saved.papers.map((paper) => paper.arxiv_id),
  };
}
