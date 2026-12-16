# AI 论文日报

Site 版按语言模型、多模态、具身智能、智能驾驶和扩散模型分栏，每栏按 10 分制推荐度排序，突出本期主推和热点，提供原摘要完整中文译文、推荐理由、arXiv 原文链接与往期归档。本仓库首期示例只含标题、评分和推荐理由。线上首期包含完整译文，后续日报和个人推荐保存在 D1。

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

1. 站点合并 arXiv 的计算机科学全类和统计机器学习首发列表，核对日期与总数，按 ID 去重，每篇只归入一个领域，每个领域选取最多 18 篇候选。用站点所有者的 Site 应用连接调用 `prepare_daily_issue`。省略日期则按北京时间取昨天。已有日报时结束，其他情况按 `next_offset` 读完候选。
2. 选文只看 [The Bitter Lesson](https://www.cs.utexas.edu/~eunsol/courses/data/bitter_lesson.pdf)。系统能否用通用的学习或搜索替代人工设计（4 分），增加计算有多少实验证据（3 分），同一方法能否跨任务复用（3 分）。各栏独立打分，按每篇的 `field` 和返回的 `targets` 每栏选两篇。候选不足两篇时按实际篇数选取，不跨栏借用。低于 8 分列为补充阅读。完整翻译作者的原摘要，保留术语、数字和局限，不设字数上限。推荐理由另用简明中文写。
3. 调用 `publish_daily_issue` 写入日期、论文 ID、中文摘要、推荐理由和评分。服务器按 ID 从候选快照读取标题和所属领域，验证各栏篇数并读回日期、总数与各栏的 `counts`。相同日期的重复调用会返回已保存的日报。已确认没有常规公告或五个领域都没有候选时可用空数组，候选读取失败时重试。

已刊日报保留各自发布时的评分说明，个人推荐独立于自动筛选。所有者确认修订已刊日报时，先用 `prepare_daily_issue` 读取该期的 `revision` 并保存旧稿，再在提交中填写 `replaces_revision`。版本变化后重新核对当前日报。
