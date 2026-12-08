import { getIssue, listIssues } from "../db/issues";
import firstIssue from "../data/first-issue.json";
import { isDate } from "../lib/issue";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "long",
  timeZone: "UTC",
});

function formatDate(day: string) {
  return dateFormatter.format(new Date(day + "T00:00:00Z"));
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const { date } = await searchParams;
  const archive = await listIssues();
  if (!archive.some((issue) => issue.date === firstIssue.date)) {
    archive.push({ date: firstIssue.date, count: firstIssue.papers.length });
    archive.sort((first, second) => second.date.localeCompare(first.date));
  }
  const latest = archive[0].date;
  const selected = typeof date === "string" && isDate(date) ? date : latest;
  const issue = await getIssue(selected) ?? (selected === firstIssue.date ? firstIssue : null);

  return (
    <>
      <header className="site-header">
        <div className="frame header-row">
          <a className="wordmark" href="/" aria-label="arXiv 具身智能论文日报首页">
            <span className="brand-icon" aria-hidden="true">a</span>
            <span>arXiv 日报</span>
          </a>
          <nav className="header-nav" aria-label="主导航">
            <a href="/" aria-current={selected === latest ? "page" : undefined}>最新一期</a>
            <a href="#archive">往期</a>
          </nav>
        </div>
      </header>
      <main className="frame">
        <section className="masthead" aria-labelledby="site-title">
          <div className="masthead-inner">
            <h1 id="site-title">具身智能论文日报</h1>
            <p>每天选读 arXiv 首发论文，了解新方法和它们值得关注的地方。</p>
          </div>
          <div className="edition-date">
            <span>arXiv 公告日期</span>
            <time dateTime={selected}>{selected.replaceAll("-", ".")}</time>
          </div>
        </section>
        <div className="reading-layout">
          <aside id="archive" className="archive">
            <h2 id="archive-title">往期日报</h2>
            <nav aria-labelledby="archive-title" className="archive-list">
              {archive.map((entry) => (
                <a
                  key={entry.date}
                  href={"?date=" + entry.date}
                  aria-current={entry.date === selected ? "page" : undefined}
                >
                  <time dateTime={entry.date}>{formatDate(entry.date)}</time>
                  <span>{entry.count} 篇</span>
                </a>
              ))}
            </nav>
          </aside>
          <section className="recommendations" aria-labelledby="reading-title">
            <div className="section-header">
              <h2 id="reading-title">本期推荐 <span>{issue?.papers.length ?? 0} 篇</span></h2>
              <p>推荐说明依据论文摘要</p>
            </div>
            {issue?.papers.length ? (
              <ol className="paper-list">
                {issue.papers.map((paper, index) => (
                  <li className="paper" key={paper.arxiv_id}>
                    <span className="paper-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <article>
                      <h3 lang="en">{paper.title}</h3>
                      <p>{paper.note}</p>
                      <a
                        className="paper-link"
                        href={"https://arxiv.org/abs/" + paper.arxiv_id}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={"阅读 arXiv 原文 " + paper.arxiv_id}
                      >
                        arXiv {paper.arxiv_id}
                      </a>
                    </article>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="empty-state">
                <p>{issue ? "这一天没有入选论文。" : "这个日期的日报尚未收录。"}</p>
                {selected !== latest && <a href="/">阅读最新一期</a>}
              </div>
            )}
          </section>
        </div>
      </main>
      <footer className="frame site-footer">
        <a href="https://info.arxiv.org/help/availability.html" target="_blank" rel="noreferrer">arXiv 公告时间</a>
        <span>北京时间</span>
      </footer>
    </>
  );
}
