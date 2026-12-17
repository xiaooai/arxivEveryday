import { getPublishedIssue, listIssues } from "../db/issues";
import { countAdditionalRecommendations, listPersonalRecommendations, type PersonalRecommendation } from "../db/personal-recommendations";
import firstIssue from "../data/first-issue.json";
import { hotTopics, isDate, rankPapers, readingPriority, recommendationScore, type Paper } from "../lib/issue";
import { adoptionVersion, fiveFieldVersion, issueFields, perField, reviewVersion, supplementBelow } from "../lib/review-policy";
import { getChatGPTUser, isIssueOwner } from "./chatgpt-auth";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "long",
  timeZone: "UTC",
});

function formatDate(day: string) {
  return dateFormatter.format(new Date(day + "T00:00:00Z"));
}

type ReadingPaper = Omit<Paper, "note"> & { note?: string; personal?: PersonalRecommendation };

function PaperEntry({ paper, rank, canEdit, featured }: { paper: ReadingPaper; rank: number; canEdit: boolean; featured?: boolean }) {
  const { assessment, personal } = paper;
  const score = assessment ? recommendationScore(assessment) : 0;
  const translated = paper.review_version === reviewVersion || paper.review_version === fiveFieldVersion
    || paper.review_version === adoptionVersion;
  const supplement = translated && score < supplementBelow;
  return (
    <li className={featured ? "paper paper-featured" : "paper"} id={"paper-" + paper.arxiv_id}>
      <span className="paper-number" aria-hidden="true">{String(rank).padStart(2, "0")}</span>
      <article>
        {assessment && (
          <div className="paper-meta">
            {featured && <span className="feature-label">本期主推</span>}
            <span className="paper-score"><strong>{score.toFixed(1)}</strong>/10</span>
            <span className={supplement ? "paper-priority supplement" : "paper-priority"}>{readingPriority(score)}</span>
            {"bitter_lesson" in assessment && (
              <>
                <span className="paper-score">技术前瞻性 {assessment.frontier.toFixed(1)}/5</span>
                <span className="paper-score">The Bitter Lesson {assessment.bitter_lesson.toFixed(1)}/5</span>
              </>
            )}
            <span className="paper-topic">{assessment.topic}</span>
          </div>
        )}
        <h3 lang="en">{paper.title}</h3>
        {paper.abstract_zh && (
          <div className="paper-copy">
            <h4>{translated ? "中文摘要 · 原文翻译" : "中文摘要"}</h4>
            <p>{paper.abstract_zh}</p>
          </div>
        )}
        {paper.note && (
          <div className="paper-copy">
            <h4>推荐理由</h4>
            <p>{paper.note}</p>
          </div>
        )}
        {personal && (
          <div className="personal-recommendation">
            <div className="personal-recommendation-header">
              <h4>人工推荐</h4>
              {personal.score !== null && <span>人工评分 {personal.score.toFixed(1)}/10</span>}
              {canEdit && <a href={`/recommend?date=${personal.date}&paper=${encodeURIComponent(personal.arxiv_id)}`}>编辑推荐</a>}
            </div>
            <p>{personal.note}</p>
          </div>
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
  const [archive, extraCounts, user] = await Promise.all([
    listIssues(), countAdditionalRecommendations(firstIssue), getChatGPTUser(),
  ]);
  if (!archive.some((issue) => issue.date === firstIssue.date)) {
    archive.push({ date: firstIssue.date, count: firstIssue.papers.length });
    archive.sort((first, second) => second.date.localeCompare(first.date));
  }
  const latest = archive[0].date;
  const selected = typeof date === "string" && isDate(date) ? date : latest;
  const [issue, personal] = await Promise.all([getPublishedIssue(selected), listPersonalRecommendations(selected)]);
  const systemPapers = rankPapers(issue?.papers ?? []);
  const version = systemPapers[0]?.review_version;
  const currentRubric = version === reviewVersion;
  const previousRubric = version === fiveFieldVersion || version === "bitter-lesson-v1";
  const fields = issueFields(systemPapers);
  const grouped = (currentRubric || version === fiveFieldVersion || version === adoptionVersion)
    && systemPapers.every(p => p.field && fields.includes(p.field));
  const top = systemPapers[0];
  const featured = top?.assessment && recommendationScore(top.assessment) >= supplementBelow ? top.arxiv_id : null;
  const weekend = [0, 6].includes(new Date(selected + "T00:00:00Z").getUTCDay());
  const hotspots = hotTopics(systemPapers);
  const systemIds = new Set(systemPapers.map(({ arxiv_id }) => arxiv_id));
  const personalById = new Map(personal.map((entry) => [entry.arxiv_id, entry]));
  const archiveExtras = new Map(extraCounts.map(({ date, count }) => [date, count]));
  const papers: ReadingPaper[] = [
    ...systemPapers.map((paper) => ({ ...paper, personal: personalById.get(paper.arxiv_id) })),
    ...personal.filter((entry) => !systemIds.has(entry.arxiv_id))
      .map((entry) => ({ arxiv_id: entry.arxiv_id, title: entry.title, personal: entry })),
  ];
  const canEdit = isIssueOwner(user);
  const additional = papers.slice(systemPapers.length);
  const sections = fields.map((field, index) => ({
    field, id: "field-" + (index + 1), papers: papers.filter(p => p.field === field),
  }));
  function entries(items: ReadingPaper[]) {
    return (
      <ol className="paper-list">
        {items.map((paper, index) => (
          <PaperEntry key={paper.arxiv_id} paper={paper} rank={index + 1}
            featured={featured === paper.arxiv_id} canEdit={canEdit} />
        ))}
      </ol>
    );
  }

  return (
    <>
      <header className="site-header">
        <div className="frame header-row">
          <a className="wordmark" href="/" aria-label="arXiv AI 论文日报首页">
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
            <h1 id="site-title">AI 论文日报</h1>
            <p>
              {previousRubric ? (
                <>本期按 <a href="https://www.cs.utexas.edu/~eunsol/courses/data/bitter_lesson.pdf" target="_blank" rel="noreferrer" lang="en">The Bitter Lesson</a> 选读，关注学习和搜索能否替代人工设计。</>
              ) : version === adoptionVersion ? (
                <>哪些新技术有望在未来一年被广泛采用？每天从 arXiv 新论文中选读具身智能 {perField} 篇、其他 AI {perField} 篇。</>
              ) : currentRubric || !systemPapers.length ? (
                <>从技术前瞻性和 <a href="https://www.cs.utexas.edu/~eunsol/courses/data/bitter_lesson.pdf" target="_blank" rel="noreferrer" lang="en">The Bitter Lesson</a> 两个角度，选读具身智能 {perField} 篇、其他 AI {perField} 篇。</>
              ) : "选读 arXiv 具身智能新论文，提供中文摘要和推荐理由。"}
            </p>
          </div>
          <div className="edition-date">
            <span>arXiv 公告日期</span>
            <time dateTime={selected}>{selected.replaceAll("-", ".")}</time>
            {issue && (!user || canEdit) && <a className="recommend-action" href={`/recommend?date=${selected}`}>我来推荐</a>}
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
                  <span>{entry.count + (archiveExtras.get(entry.date) ?? 0)} 篇</span>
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
                    <summary>{currentRubric ? "评分标准" : "本期沿用旧版评分"}</summary>
                    {currentRubric ? (
                      <>
                        <p>技术前瞻性（5 分）看未来一年，哪些团队会用上它，解决什么难题，还要付出多少成本。</p>
                        <p>The Bitter Lesson（5 分）看系统能否靠通用学习或搜索自己找到解法，增加计算后还能否继续改进，减少人手编写的规则。</p>
                        <p>两项均根据原摘要打分，相加为总分。同分优先两项更均衡的工作。每栏各选 {perField} 篇，候选不足时按实际数量展示。人工推荐另计。</p>
                      </>
                    ) : version === adoptionVersion ? (
                      <>
                        <p>新方法能解决多少团队的实际问题（4 分）？换模型、任务或设备后，效果还有多少证据支持（3 分）？一年内接入现有流程有多容易（3 分）？</p>
                        <p>评分是根据原摘要对采用前景的判断。同分先看实验证据，再看新能力与需求广度。</p>
                        <p>每栏独立选 {perField} 篇，候选不足时按实际数量展示。跨领域论文只收录一次，人工推荐另计。</p>
                      </>
                    ) : previousRubric ? (
                      <>
                        <p>根据原摘要判断，学习或搜索替人做了多少决定（4 分），增加计算的效果有多少实验证据（3 分），换任务还需多少人工调整（3 分）。</p>
                        <p>同分时先看计算扩展的证据。研究方向和热度不加分。</p>
                        {grouped && <p>每栏独立选两篇，跨领域论文只收录一次。人工推荐另计。</p>}
                      </>
                    ) : (
                      <p>本期按原有标准选读具身智能论文。前沿与创新占 4 分，方法与证据占 3 分，学习与复用价值占 3 分。</p>
                    )}
                    <p>8.5 分起优先精读，8 分建议阅读，低于 {supplementBelow} 分为补充阅读。</p>
                  </details>
                ) : systemPapers.length > 0 && <p>推荐说明依据论文摘要</p>}
              </div>
              {grouped ? (
                <>
                  <nav className="field-links" aria-label="按领域跳转">
                    {sections.map(({ field, id, papers }) => (
                      <a key={id} href={"#" + id}>{field} <span>{papers.length}</span></a>
                    ))}
                    {additional.length > 0 && <a href="#personal">人工推荐 <span>{additional.length}</span></a>}
                  </nav>
                  {featured && <a className="lead-link" href={"#paper-" + featured}>
                    <strong>本期主推</strong>{top.assessment?.topic}<span aria-hidden="true"> ↘</span>
                  </a>}
                  {sections.map(({ field, id, papers }) => (
                    <section className="field-group" id={id} key={id} aria-labelledby={id + "-title"}>
                      <h2 id={id + "-title"}>{field}<span>{papers.length} 篇</span></h2>
                      {papers.length ? entries(papers) : <p className="empty-state">当日没有该领域的新候选。</p>}
                    </section>
                  ))}
                  {additional.length > 0 && <section className="field-group" id="personal">
                    <h2>人工推荐<span>{additional.length} 篇</span></h2>
                    {entries(additional)}
                  </section>}
                </>
              ) : papers.length > 0 ? entries(papers) : (
                <div className="empty-state">
                  <p>{!issue ? "这个日期的日报尚未收录。" : weekend
                    ? "北京时间这天是周末，arXiv 没有常规新论文公告。"
                    : "本期没有符合条件的 AI 候选论文。"}</p>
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
