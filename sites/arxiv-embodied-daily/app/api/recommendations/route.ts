import { z } from "zod";
import { getChatGPTUser, isIssueOwner } from "../../chatgpt-auth";
import { getPublishedIssue } from "../../../db/issues";
import { savePersonalRecommendation } from "../../../db/personal-recommendations";
import { fetchPaperTitle } from "../../../lib/arxiv";
import { parseArxivId } from "../../../lib/arxiv-id";
import { isDate } from "../../../lib/issue";

const recommendationSchema = z.object({
  date: z.string().refine(isDate),
  reference: z.string().trim().min(1).max(512),
  title: z.string().trim().max(650).default(""),
  note: z.string().trim().min(1).max(420),
  score: z.number().min(0).max(10).multipleOf(0.5).nullable().default(null),
}).strict();

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail("请从日报页面提交推荐。", 403);

  const user = await getChatGPTUser();
  if (!user) return fail("登录后即可添加推荐。", 401);
  if (!isIssueOwner(user)) return fail("请使用站点所有者的账号添加推荐。", 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return fail("请使用日报的推荐表单提交。", 415);
  }

  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > 8192) return fail("推荐内容过长。", 413);
    payload = JSON.parse(text);
  } catch {
    return fail("提交内容无法读取。", 400);
  }
  const parsed = recommendationSchema.safeParse(payload);
  if (!parsed.success) return fail("请检查推荐理由、标题和评分的格式。", 400);

  const { date, reference, title, note, score } = parsed.data;
  const arxivId = parseArxivId(reference);
  if (!arxivId) return fail("请输入有效的 arXiv 链接或论文编号。", 400);

  const issue = await getPublishedIssue(date);
  if (!issue) return fail("请选择一期已收录的日报。", 404);
  const publishedPaper = issue.papers.find((paper) => paper.arxiv_id === arxivId);
  const paperTitle = publishedPaper?.title ?? (title || await fetchPaperTitle(arxivId));
  if (!paperTitle) return fail("暂时读不到 arXiv 的标题。确认编号后，可手动填写标题并保存。", 422);

  await savePersonalRecommendation({ date, arxiv_id: arxivId, title: paperTitle, note, score });
  return Response.json({ date, arxiv_id: arxivId });
}
