import { z } from "zod";

/*
 * Only the fields this app needs are declared; everything else T3 Code returns
 * (titles, links, message text…) is dropped during parsing and never stored.
 */

const nullableString = z.string().nullable().optional();

export const ThreadSummarySchema = z.object({
  threadId: z.string(),
  projectId: nullableString,
  status: z.string(),
  model: nullableString,
  providerInstanceId: nullableString,
  relationshipToParent: nullableString,
  parentThreadId: nullableString,
  updatedAt: z.string(),
});
export type ThreadSummary = z.infer<typeof ThreadSummarySchema>;

export const ThreadListSchema = z.object({
  threads: z.array(ThreadSummarySchema),
  nextCursor: z.number().nullable().optional(),
});

export const ThreadHeadSchema = z.object({
  thread: z.object({
    status: z.string(),
    pendingRequestCount: z.number().nullable().optional(),
    activeRunId: nullableString,
    model: nullableString,
    providerInstanceId: nullableString,
  }),
  recentRuns: z
    .array(
      z.object({
        runId: z.string(),
        status: nullableString,
        model: nullableString,
        providerInstanceId: nullableString,
        startedAt: nullableString,
      }),
    )
    .default([]),
  items: z
    .array(
      z.object({
        type: z.string(),
        status: nullableString,
        // Kept in memory for one poll to classify tool calls by their leading verb; never sent anywhere.
        title: nullableString,
      }),
    )
    .default([]),
});
export type ThreadHead = z.infer<typeof ThreadHeadSchema>;

export const ProjectListSchema = z.object({
  projects: z.array(z.object({ id: z.string(), title: z.string() })),
  nextCursor: z.number().nullable().optional(),
});
