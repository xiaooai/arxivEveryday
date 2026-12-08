import { fetchCandidates } from "../../../lib/arxiv";
import { isDate, yesterdayInBeijing } from "../../../lib/issue";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date") ?? yesterdayInBeijing();
  const headers = { "Cache-Control": "no-store" };
  if (!isDate(date) || date > yesterdayInBeijing()) {
    return Response.json({ error: "Invalid announcement date" }, { status: 400, headers });
  }
  try {
    return Response.json(await fetchCandidates(date), { headers });
  } catch (error) {
    return Response.json(
      { error: "无法确认指定日期的 arXiv 公告", details: error instanceof Error ? error.message : "" },
      { status: 502, headers },
    );
  }
}
