import { primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { CandidateBatch } from "../lib/arxiv";
import type { Paper } from "../lib/issue";

export const issues = sqliteTable("issues", {
  date: text("date").primaryKey().notNull(),
  papers: text("papers", { mode: "json" }).$type<Paper[]>().notNull(),
});

export const dailyCandidateBatches = sqliteTable("daily_candidate_batches", {
  date: text("date").primaryKey().notNull(),
  batch: text("batch", { mode: "json" }).$type<CandidateBatch>().notNull(),
});

export const personalRecommendations = sqliteTable("personal_recommendations", {
  date: text("date").notNull(),
  arxiv_id: text("arxiv_id").notNull(),
  title: text("title").notNull(),
  note: text("note").notNull(),
  score: real("score"),
}, (table) => [primaryKey({ columns: [table.date, table.arxiv_id] })]);
