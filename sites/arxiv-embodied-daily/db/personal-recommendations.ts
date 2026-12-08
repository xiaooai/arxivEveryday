import { and, asc, count, eq, sql } from "drizzle-orm";
import type { Issue } from "../lib/issue";
import { getDb } from "./index";
import { issues, personalRecommendations } from "./schema";

export type PersonalRecommendation = typeof personalRecommendations.$inferSelect;

export function listPersonalRecommendations(date: string) {
  return getDb().select().from(personalRecommendations)
    .where(eq(personalRecommendations.date, date))
    .orderBy(asc(personalRecommendations.arxiv_id)).all();
}

export function getPersonalRecommendation(date: string, arxivId: string) {
  return getDb().select().from(personalRecommendations)
    .where(and(eq(personalRecommendations.date, date), eq(personalRecommendations.arxiv_id, arxivId)))
    .get();
}

export function countAdditionalRecommendations(firstIssue: Issue) {
  const seedIds = JSON.stringify(firstIssue.papers.map(({ arxiv_id }) => ({ arxiv_id })));
  const issuePapers = sql`coalesce(${issues.papers}, case when ${personalRecommendations.date} = ${firstIssue.date} then ${seedIds} else '[]' end)`;

  return getDb().select({ date: personalRecommendations.date, count: count() })
    .from(personalRecommendations)
    .leftJoin(issues, eq(issues.date, personalRecommendations.date))
    .where(sql`not exists (
      select 1 from json_each(${issuePapers}) as paper
      where json_extract(paper.value, '$.arxiv_id') = ${personalRecommendations.arxiv_id}
    )`)
    .groupBy(personalRecommendations.date).all();
}

export function savePersonalRecommendation(recommendation: PersonalRecommendation) {
  const { title, note, score } = recommendation;
  return getDb().insert(personalRecommendations).values(recommendation)
    .onConflictDoUpdate({
      target: [personalRecommendations.date, personalRecommendations.arxiv_id],
      set: { title, note, score },
    }).run();
}
