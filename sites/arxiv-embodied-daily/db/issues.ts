import { and, desc, eq, sql } from "drizzle-orm";
import firstIssue from "../data/first-issue.json";
import { getDb } from "./index";
import { issues } from "./schema";
import type { Issue } from "../lib/issue";

export function listIssues() {
  return getDb()
    .select({ date: issues.date, count: sql<number>`json_array_length(${issues.papers})` })
    .from(issues)
    .orderBy(desc(issues.date))
    .all();
}

export function getIssue(date: string) {
  return getDb().select().from(issues).where(eq(issues.date, date)).get();
}

export async function getPublishedIssue(date: string): Promise<Issue | null> {
  return await getIssue(date) ?? (date === firstIssue.date ? firstIssue : null);
}

export async function saveIssue(issue: Issue) {
  const inserted = await getDb()
    .insert(issues)
    .values(issue)
    .onConflictDoNothing()
    .returning();
  return inserted[0];
}

export async function replaceIssue(issue: Issue, previousPapers: Issue["papers"]) {
  const updated = await getDb()
    .update(issues)
    .set({ papers: issue.papers })
    .where(and(eq(issues.date, issue.date), eq(issues.papers, previousPapers)))
    .returning();
  return updated[0];
}
