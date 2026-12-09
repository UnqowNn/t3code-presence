import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { z } from "zod";
import { APP_NAME, VERSION } from "../meta.js";
import { ProjectListSchema, ThreadHeadSchema, ThreadListSchema, type ThreadHead, type ThreadSummary } from "./schemas.js";

export class T3ToolError extends Error {
  override name = "T3ToolError";
}

/** Tools this app calls. All of them are read-only and work with the `orchestration:read` scope. */
type ReadTool = "t3_thread_list" | "t3_thread_read" | "t3_project_list";

function firstText(result: unknown): string | undefined {
  const content = (result as { content?: Array<{ type?: string; text?: string }> }).content;
  return content?.find((c) => c.type === "text" && typeof c.text === "string")?.text;
}

export interface ListThreadsArgs {
  statuses?: readonly string[];
  limit?: number;
  /** Also list subagent threads (default false). */
  includeSubagents?: boolean;
}

/** Thin read-only client over T3 Code's MCP endpoint. */
export class T3Client {
  private client: Client | undefined;

  constructor(
    private readonly mcpUrl: string,
    private readonly authProvider: OAuthClientProvider,
  ) {}

  get connected(): boolean {
    return this.client !== undefined;
  }

  async connect(): Promise<void> {
    const transport = new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
      authProvider: this.authProvider,
    });
    const client = new Client({ name: APP_NAME, version: VERSION }, { capabilities: {} });
    client.onclose = () => {
      if (this.client === client) this.client = undefined;
    };
    await client.connect(transport);
    this.client = client;
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await client?.close().catch(() => undefined);
  }

  private async call<T>(name: ReadTool, args: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
    if (!this.client) throw new T3ToolError("Not connected to T3 Code");
    const result = await this.client.callTool({ name, arguments: args });
    if (result.isError) {
      throw new T3ToolError(`${name} failed: ${(firstText(result) ?? "unknown error").slice(0, 300)}`);
    }
    let payload: unknown = (result as { structuredContent?: unknown }).structuredContent;
    if (payload === undefined) {
      const text = firstText(result);
      if (text === undefined) throw new T3ToolError(`${name} returned no content`);
      try {
        payload = JSON.parse(text);
      } catch {
        throw new T3ToolError(`${name} returned a non-JSON response`);
      }
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new T3ToolError(`${name} returned an unexpected shape: ${parsed.error.issues[0]?.message ?? "invalid"}`);
    }
    return parsed.data;
  }

  /** Threads across all projects, newest first. */
  async listThreads(args: ListThreadsArgs = {}): Promise<ThreadSummary[]> {
    const res = await this.call(
      "t3_thread_list",
      {
        allProjects: true,
        includeSubagents: args.includeSubagents ?? false,
        limit: args.limit ?? 25,
        ...(args.statuses ? { statuses: [...args.statuses] } : {}),
      },
      ThreadListSchema,
    );
    return res.threads;
  }

  /**
   * The thread's state, its current run and its single newest activity item.
   * `maxCharsPerItem: 1` keeps message and tool text out of the response.
   */
  async readThreadHead(threadId: string): Promise<ThreadHead> {
    return this.call(
      "t3_thread_read",
      { threadId, view: "activity", limit: 1, maxCharsPerItem: 1, runLimit: 3 },
      ThreadHeadSchema,
    );
  }

  async listProjects(): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    let cursor: number | null | undefined = 0;
    for (let page = 0; page < 10 && cursor !== null && cursor !== undefined; page++) {
      const res: z.infer<typeof ProjectListSchema> = await this.call(
        "t3_project_list",
        { limit: 100, cursor },
        ProjectListSchema,
      );
      for (const p of res.projects) names.set(p.id, p.title);
      cursor = res.nextCursor;
    }
    return names;
  }
}
