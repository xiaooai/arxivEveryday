import { getIssue, listIssues, saveIssue } from "../../../db/issues";
import { isDate, issueSchema } from "../../../lib/issue";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  const headers = { "Cache-Control": "no-store" };
  if (date === null) return Response.json({ issues: await listIssues() }, { headers });
  if (!isDate(date)) return Response.json({ error: "Invalid date" }, { status: 400, headers });
  const issue = await getIssue(date);
  return issue
    ? Response.json(issue, { headers })
    : Response.json({ error: "Issue not found" }, { status: 404, headers });
}

// This shared writer is hosted behind the owner-private Sites access boundary.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin write" }, { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({ error: "Expected an application/json body" }, { status: 415 });
  }
  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > 32_768) {
      return Response.json({ error: "Issue too large" }, { status: 413 });
    }
    payload = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const issue = issueSchema.safeParse(payload);
  if (!issue.success) {
    return Response.json({ error: "Invalid issue", fields: issue.error.flatten() }, { status: 400 });
  }
  const inserted = await saveIssue(issue.data);
  if (inserted) return Response.json(inserted, { status: 201 });
  return Response.json(await getIssue(issue.data.date));
}
