import { getIssue, listIssues } from "../db/issues";
import firstIssue from "../data/first-issue.json";
import { hotTopics, isDate, rankPapers, readingPriority, recommendationScore, type Paper } from "../lib/issue";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "long",
  timeZone: "UTC",
});

function formatDate(day: string) {
  return dateFormatter.format(new Date(day + "T00:00:00Z"));
}

function PaperEntry({ paper, rank }: { paper: Paper; rank: number }) {
  const { assessment } = paper;
  const score = assessment ? recommendationScore(assessment) : 0;
  const featured = Boolean(assessment) && rank === 1;
  return (
    <li className={featured ? "paper paper-featured" : "paper"} id={"paper-" + paper.arxiv_id}>
      <span className="paper-number" aria-hidden="true">{String(rank).padStart(2, "0")}</span>
      <article>
        {assessment && (
          <div className="paper-meta">
            {featured && <span className="feature-label">本期主推</span>}
            <span className="paper-score"><strong>{score.toFixed(1)}</strong>/10</span>
            <span className="paper-priority">{readingPriority(score)}</span>
            <span className="paper-topic">{assessment.topic}</span>
          </div>
        )}
        <h3 lang="en">{paper.title}</h3>
        <p className="paper-note">{paper.note}</p>
        {assessment && (
          <>
            <p className="score-breakdown">
              <span>前沿与创新 <b>{assessment.frontier}/4</b></span>
              <span>方法与证据 <b>{assessment.evidence}/3</b></span>
              <span>研究可切入性 <b>{assessment.feasibility}/3</b></span>
            </p>
            <div className="research-lead">
              <h4>研究切口</h4>
              <p>{assessment.experiment}</p>
            </div>
          </>
        )}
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
  );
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
  const papers = rankPapers(issue?.papers ?? []);
  const hotspots = hotTopics(papers);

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
            <p>追踪 arXiv 具身智能前沿，从值得精读的论文中找到可验证的研究切口。</p>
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
          <div>
            {hotspots.length > 0 && (
              <section className="hot-topics" aria-labelledby="hot-topics-title">
                <div className="hot-topics-header">
                  <h2 id="hot-topics-title">本期热点</h2>
                  <p>同日入选论文共同关注的问题</p>
                </div>
                <ul className="topic-list">
                  {hotspots.map(({ topic, papers }) => (
                    <li key={topic}>
                      <h3>{topic}</h3>
                      <div className="topic-links">
                        {papers.map((paper) => (
                          <a key={paper.arxiv_id} href={"#paper-" + paper.arxiv_id} aria-label={"查看推荐论文 " + paper.title}>
                            {paper.arxiv_id}
                          </a>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="recommendations" aria-labelledby="reading-title">
              <div className="section-header">
                <h2 id="reading-title">本期推荐 <span>{papers.length} 篇</span></h2>
                {papers[0]?.assessment ? (
                  <details className="rating-guide">
                    <summary>评分标准</summary>
                    <p>依据论文摘要评分，前沿与创新 4 分、方法与证据 3 分、研究可切入性 3 分。</p>
                    <p>8.5 分起优先精读，7.5 分起建议阅读，其余快速浏览。</p>
                  </details>
                ) : <p>推荐说明依据论文摘要</p>}
              </div>
              {papers.length > 0 ? (
                <ol className="paper-list">
                  {papers.map((paper, index) => <PaperEntry key={paper.arxiv_id} paper={paper} rank={index + 1} />)}
                </ol>
              ) : (
                <div className="empty-state">
                  <p>{issue ? "这一天没有入选论文。" : "这个日期的日报尚未收录。"}</p>
                  {selected !== latest && <a href="/">阅读最新一期</a>}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
      <footer className="frame site-footer">
        <a href="https://info.arxiv.org/help/availability.html" target="_blank" rel="noreferrer">arXiv 公告时间</a>
        <span>北京时间</span>
      </footer>
    </>
  );
}
