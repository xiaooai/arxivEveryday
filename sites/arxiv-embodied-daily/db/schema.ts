import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Paper } from "../lib/issue";

export const issues = sqliteTable("issues", {
  date: text("date").primaryKey().notNull(),
  papers: text("papers", { mode: "json" }).$type<Paper[]>().notNull(),
});
