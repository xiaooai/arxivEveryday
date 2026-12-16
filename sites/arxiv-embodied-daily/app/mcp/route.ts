import { z } from "zod";
import { getChatGPTUser, isIssueOwner } from "../chatgpt-auth";
import { prepareDailyIssue, publishDailyIssue } from "../../db/daily-issues";
import { dailyPublicationSchema, issueSchema, yesterdayInBeijing } from "../../lib/issue";
import { abstractMaxLength, candidateLimit, minimums, minimumScore } from "../../lib/review-policy";

const protocolVersion = "2026-07-28";
const capabilities = { tools: {} };
const serverInfo = { name: "arxiv-embodied-daily", version: "1.0.0" };

const tools = [
  {
    name: "prepare_daily_issue",
    description: "核对并读取北京时区目标日期的 arXiv 首次公布论文。省略日期时取北京时间昨天。若日报已发布则返回当前 revision，否则按 next_offset 读完候选。",
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        date: { type: "string", description: "公告日期 YYYY-MM-DD。默认北京时间昨天。" },
        offset: { type: "integer", minimum: 0, maximum: candidateLimit },
      },
    },
  },
  {
    name: "publish_daily_issue",
    description: "把已核对的 arXiv 论文及中文摘要、推荐理由和评分写入日报并读回。只有所有者明确要求修订已发布日报时，才提供要替换的当前版本。",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object", additionalProperties: false, required: ["date", "papers"],
      properties: {
        date: { type: "string", description: "核对过的公告日期 YYYY-MM-DD。" },
        replaces_revision: { type: "string", pattern: "^[0-9a-f]{64}$", description: "用户明确要求修订已发布日报时，填写刚读取的当前 revision。例行发布请省略。" },
        papers: {
          type: "array", maxItems: 10,
          items: {
            type: "object", additionalProperties: false, required: ["arxiv_id", "abstract_zh", "note", "assessment"],
            properties: {
              arxiv_id: { type: "string" },
              abstract_zh: { type: "string", minLength: 15, maxLength: abstractMaxLength },
              note: { type: "string", minLength: 10, maxLength: 420 },
              assessment: {
                type: "object", additionalProperties: false, required: ["frontier", "evidence", "feasibility", "topic"],
                properties: {
                  frontier: { type: "number", minimum: minimums.frontier, maximum: 4, multipleOf: 0.5, description: "通用学习或搜索替代人工设计的程度" },
                  evidence: { type: "number", minimum: minimums.evidence, maximum: 3, multipleOf: 0.5, description: "计算扩展的实验证据" },
                  feasibility: { type: "number", minimum: minimums.feasibility, maximum: 3, multipleOf: 0.5, description: "换任务时摆脱额外人工规则的程度" },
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
      const { date, offset } = prepareSchema.parse(call.arguments ?? {});
      return reply(toolResult(await prepareDailyIssue(date ?? yesterdayInBeijing(), offset)));
    }
    if (call.name === "publish_daily_issue") {
      return reply(toolResult(await publishDailyIssue(dailyPublicationSchema.parse(call.arguments))));
    }
    return fail("未知日报工具。");
  } catch (error) {
    if (error instanceof z.ZodError) {
      const overLimit = error.issues
        .filter(({ code, path }) => code === "too_big" && path.at(-1) === "abstract_zh")
        .map(({ path }) => Number(path[1]) + 1);
      if (overLimit.length) return fail(`请把第 ${overLimit.join("、")} 篇的中文摘要改写到 ${abstractMaxLength} 字以内，保留完整句子后重新提交。`);
      if (error.issues.some(({ path }) => path.includes("assessment"))) {
        return fail(`请检查评分。仅收录总分至少 ${minimumScore} 分，三项分别至少 ${minimums.frontier}、${minimums.evidence}、${minimums.feasibility} 分的论文。移除未达标项，保留原评分。`);
      }
      return fail("日报参数未通过校验，请核对日期、候选 ID、中文摘要和评分后再提交。");
    }
    return fail(error instanceof Error ? error.message : "日报暂时无法处理，请重试。");
  }
}
