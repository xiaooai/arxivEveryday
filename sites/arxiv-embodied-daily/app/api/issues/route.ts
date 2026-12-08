import { env } from "cloudflare:workers";
import { timingSafeEqual } from "node:crypto";
import { getChatGPTUser } from "../../chatgpt-auth";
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

const encoder = new TextEncoder();

async function canWriteIssue(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const expectedToken = env.ARXIV_ISSUE_WRITE_TOKEN;
  if (token && expectedToken) {
    const provided = encoder.encode(token);
    const expected = encoder.encode(expectedToken);
    if (provided.length === expected.length && timingSafeEqual(provided, expected)) return true;
  }

  const writerEmail = env.ARXIV_ISSUE_WRITER_EMAIL?.trim().toLowerCase();
  if (!writerEmail) return false;
  const user = await getChatGPTUser();
  return user?.email.toLowerCase() === writerEmail;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin write" }, { status: 403 });
  }
  if (!await canWriteIssue(request)) {
    return Response.json({ error: "Issue write access required" }, { status: 403 });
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
