import { redirect } from "next/navigation";
import { chatGPTSignInPath, chatGPTSignOutPath, getChatGPTUser, isIssueOwner } from "../chatgpt-auth";
import { getPublishedIssue } from "../../db/issues";
import { getPersonalRecommendation } from "../../db/personal-recommendations";
import { parseArxivId } from "../../lib/arxiv-id";
import { isDate } from "../../lib/issue";
import { RecommendationForm } from "./form";

export const dynamic = "force-dynamic";

export default async function Recommend({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[]; paper?: string | string[] }>;
}) {
  const { date, paper } = await searchParams;
  if (typeof date !== "string" || !isDate(date)) redirect("/");

  const arxivId = typeof paper === "string" ? parseArxivId(paper) : null;
  const back = `/?date=${date}`;
  const returnTo = `/recommend?date=${date}${arxivId ? `&paper=${encodeURIComponent(arxivId)}` : ""}`;
  const user = await getChatGPTUser();
  const owner = isIssueOwner(user);
  const issue = owner ? await getPublishedIssue(date) : null;
  const existing = owner && issue && arxivId ? await getPersonalRecommendation(date, arxivId) : undefined;

  return (
    <main className="frame recommend-page">
      <a className="recommend-back" href={back}>返回日报</a>
      <section className="recommend-panel" aria-labelledby="recommend-title">
        <h1 id="recommend-title">{existing ? "编辑推荐" : "我来推荐"}</h1>
        <p>加入 <time dateTime={date}>{date}</time> 日报，读者可以看到你的推荐理由和评分。</p>
        {!user ? (
          <a className="recommend-button" href={chatGPTSignInPath(returnTo)} target="_top">使用 ChatGPT 登录</a>
        ) : !owner ? (
          <>
            <p>请使用站点所有者的 ChatGPT 账号添加推荐。</p>
            <a className="recommend-button" href={chatGPTSignOutPath(returnTo)} target="_top">退出当前账号</a>
          </>
        ) : issue ? <RecommendationForm date={date} existing={existing} /> : <p>请从已收录的日报进入。</p>}
      </section>
    </main>
  );
}
