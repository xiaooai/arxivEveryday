import { z } from "zod";
import { getChatGPTUser, isIssueOwner } from "../chatgpt-auth";
import { prepareDailyIssue, publishDailyIssue } from "../../db/daily-issues";
import { dailyPublicationSchema, issueSchema, yesterdayInBeijing } from "../../lib/issue";
import { candidateLimit, issueLimit } from "../../lib/review-policy";

const protocolVersion = "2026-07-28";
const capabilities = { tools: {} };
const serverInfo = { name: "arxiv-embodied-daily", version: "1.0.0" };

const tools = [
  {
    name: "prepare_daily_issue",
    description: "核对 arXiv 首次公布论文，默认北京时间昨天。已发布则返回当前 revision。仅在所有者明确要求重筛时带上该 revision 获取新候选。按 next_offset 读完候选。",
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        date: { type: "string", description: "公告日期 YYYY-MM-DD。默认北京时间昨天。" },
        replaces_revision: { type: "string", pattern: "^[0-9a-f]{64}$", description: "所有者要求重筛时使用当前 revision。例行更新请省略。" },
        offset: { type: "integer", minimum: 0, maximum: candidateLimit },
      },
    },
  },
  {
    name: "publish_daily_issue",
    description: "按未来一年广泛采用的前景，具身智能和其他 AI 各选五篇。按候选 ID 写入完整译文、推荐理由和真实评分，核对各栏篇数。仅在所有者明确要求修订已刊日报时提供当前版本。",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object", additionalProperties: false, required: ["date", "papers"],
      properties: {
        date: { type: "string", description: "核对过的公告日期 YYYY-MM-DD。" },
        replaces_revision: { type: "string", pattern: "^[0-9a-f]{64}$", description: "用户明确要求修订已发布日报时，填写刚读取的当前 revision。例行发布请省略。" },
        papers: {
          type: "array", maxItems: issueLimit,
          items: {
            type: "object", additionalProperties: false, required: ["arxiv_id", "abstract_zh", "note", "assessment"],
            properties: {
              arxiv_id: { type: "string" },
              abstract_zh: { type: "string", minLength: 1, description: "按原文完整翻译的中文摘要，不概括、不限字数" },
              note: { type: "string", minLength: 10, maxLength: 420 },
              assessment: {
                type: "object", additionalProperties: false, required: ["frontier", "evidence", "feasibility", "topic"],
                properties: {
                  frontier: { type: "number", minimum: 0, maximum: 4, multipleOf: 0.5, description: "新能力与需求广度" },
                  evidence: { type: "number", minimum: 0, maximum: 3, multipleOf: 0.5, description: "效果能否推广的实验证据" },
                  feasibility: { type: "number", minimum: 0, maximum: 3, multipleOf: 0.5, description: "一年内接入现有流程的可行性，成本越低分数越高" },
                  topic: { type: "string", minLength: 2, maxLength: 32 },
                },
              },
            },
          },
        },
      },
    },
  },
];

const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(),
  params: z.unknown().optional(),
});
const callSchema = z.object({ name: z.string(), arguments: z.unknown().optional() });
const prepareSchema = z.object({
  date: issueSchema.shape.date.optional(),
  replaces_revision: dailyPublicationSchema.shape.replaces_revision,
  offset: z.number().int().min(0).max(candidateLimit).default(0),
}).strict();

function toolResult(value: object) {
  return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
}

export async function POST(request: Request) {
  let input: unknown;
  try {
    const text = await request.text();
    if (text.length > 64_000) return new Response("Request too large", { status: 413 });
    input = JSON.parse(text);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }

  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } });
  }
  const { id, method, params } = parsed.data;
  if (id === undefined) return new Response(null, { status: 204 });
  const reply = (result: object) => Response.json({ jsonrpc: "2.0", id, result });
  const fail = (message: string) => reply({ isError: true, content: [{ type: "text", text: message }] });

  if (method === "server/discover") return reply({ supportedVersions: [protocolVersion], capabilities, serverInfo });
  if (method === "initialize") {
    const requested = z.object({ protocolVersion: z.string() }).safeParse(params);
    const version = requested.success && ["2025-06-18", "2025-11-25"].includes(requested.data.protocolVersion)
      ? requested.data.protocolVersion : protocolVersion;
    return reply({ protocolVersion: version, capabilities, serverInfo });
  }
  if (method === "tools/list") return reply({ tools });
  if (method !== "tools/call") {
    return Response.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
  }

  if (!isIssueOwner(await getChatGPTUser())) return fail("日报工具需要站点所有者的已验证身份。");
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail("请通过 Site 应用连接调用日报工具。");
  try {
    const call = callSchema.parse(params);
    if (call.name === "prepare_daily_issue") {
      const { date, offset, replaces_revision } = prepareSchema.parse(call.arguments ?? {});
      return reply(toolResult(await prepareDailyIssue(date ?? yesterdayInBeijing(), offset, replaces_revision)));
    }
    if (call.name === "publish_daily_issue") {
      return reply(toolResult(await publishDailyIssue(dailyPublicationSchema.parse(call.arguments))));
    }
    return fail("未知日报工具。");
  } catch (error) {
    if (error instanceof z.ZodError) {
      if (error.issues.some(({ path }) => path.includes("assessment"))) {
        return fail("请核对每项分数，三项范围分别为 0–4、0–3、0–3，按 0.5 分递增。低于 8 分可作为补充阅读。");
      }
      return fail("请核对日期、候选 ID、每栏目标篇数、完整中文译文和评分后再提交。");
    }
    return fail(error instanceof Error ? error.message : "日报暂时无法处理，请重试。");
  }
}
