# AI 论文日报

Site 版按技术前瞻性和《The Bitter Lesson》契合度选文，具身智能和其他 AI 每天各选 5 篇，每栏按 10 分制推荐度排序，突出本期主推和热点，提供原摘要完整中文译文、推荐理由、arXiv 原文链接与往期归档。本仓库首期示例只含标题、评分和推荐理由。线上首期包含完整译文，后续日报和个人推荐保存在 D1。

## 本地运行

安装 Node.js 22.13 或更新版本。从仓库根目录运行以下命令来安装依赖并构建站点。

```sh
cd sites/arxiv-embodied-daily
npm run install:ci
npm run build
```

首次运行时，将 `drizzle/` 中的迁移应用到本地 D1。

```sh
for migration in drizzle/*.sql; do
  npx wrangler d1 execute DB --local --config dist/server/wrangler.json \
    --persist-to .wrangler/state --file "$migration" || break
done
npm start
```

打开 Wrangler 输出的本地地址。示例内容在 `data/first-issue.json`，筛选规则在 `data/review-policy.json`。

## 部署到 ChatGPT Sites

以此目录作为 Site 的应用根目录。在自己 Site 的部署工作副本里，把该 Site 的 `project_id` 加入 `.openai/hosting.json`，保留 `DB` 绑定和 `mcp` 能力。通过 Sites 构建并发布该工作副本。

在 Sites 的环境变量设置中配置 `ARXIV_ISSUE_WRITER_EMAIL`，用于识别通过 ChatGPT 登录的站点所有者。已有程序调用 HTTP 写入接口时，可在同处设置专用的 `ARXIV_ISSUE_WRITE_TOKEN`。变量名见 [配置示例](.env.example)。

## 人工推荐

在要补充的日报里点击「我来推荐」，用站点所有者的 ChatGPT 账号登录。粘贴 arXiv 链接或填写论文编号，写上推荐理由，也可给出 10 分制个人评分。标题可留空自动读取。同一期的相同论文合并展示，所有者可通过「编辑推荐」修改理由或评分。

## 每日更新

将 ChatGPT 定时任务链接到当前 Site，设为北京时间（`Asia/Shanghai`）每天 07:15。它会按 arXiv 首次公布列表的公告日期读取前一日的论文。[arXiv 公告时间](https://info.arxiv.org/help/availability.html)

1. 用站点所有者的 Site 应用连接调用 `prepare_daily_issue`。省略日期时取北京时间昨天。站点核对 arXiv 计算机科学全类和统计机器学习首发列表的日期和总数，按 ID 去重。具身智能和其他 AI 各提供最多 48 篇候选。已有日报时结束，否则按 `next_offset` 读完全部候选。
2. 以第一页的 `rules` 为准，技术前瞻性（`frontier`）和 [The Bitter Lesson](https://www.cs.utexas.edu/~eunsol/courses/data/bitter_lesson.pdf) 契合度（`bitter_lesson`）各占 5 分，每项按 0.5 分递增。前者看未来一年推广的潜力，后者看通用学习或搜索能否随计算增加而改善、减少手工设计。同分优先两项更均衡的工作。按 `field` 各取前 5 篇，以 `targets` 为准。候选不足时不跨栏、跨日补位，低于 8 分标为补充阅读。逐句翻译完整原摘要，不限字数。推荐理由另用大白话解释两项评分的依据和局限。
3. 调用 `publish_daily_issue` 写入日期、论文 ID、中文摘要、推荐理由和评分。服务器按 ID 从候选快照读取标题和所属领域，核对并返回日期、总数与各栏的 `counts`。只在已确认没有新公告或两栏均无候选时发空刊。取数失败重试，仍失败时报告错误。

已刊日报保留各自发布时的评分说明，个人推荐独立于自动筛选。所有者确认修订已刊日报时，先用 `prepare_daily_issue` 读取该期的 `revision` 并保存旧稿，再用该值作为 `replaces_revision` 分页读取候选并提交修订。规则变化时需重新核对同日首发列表，无法核对时保留旧稿。版本变化后重新读取当前日报。
