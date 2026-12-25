import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { jobs } from "./jobs";

/** How much of each playground limit was used in one time window. */
export const playgroundUsage = sqliteTable(
  "playground_usage",
  {
    key: text().notNull(),
    windowStart: integer("window_start").notNull(),
    used: integer().notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.key, table.windowStart] }),
    index("playground_usage_expires_at_idx").on(table.expiresAt),
  ],
);

/** The jobs started from the public playground, and the visitor who started each. */
export const playgroundJobs = sqliteTable(
  "playground_jobs",
  {
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    visitor: text().notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("playground_jobs_created_at_idx").on(table.createdAt)],
);
