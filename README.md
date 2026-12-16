# arXiv AI 论文日报

每天选读至多 10 篇由 arXiv 首次公布的 AI 论文，提供原文链接、10 分制推荐度、中文摘要和推荐理由。每篇摘要用 200 字以内的日常中文讲清问题、做法和关键结果。项目支持本地 Markdown 日报和可在线浏览的 ChatGPT Site。[查看在线日报](https://arxiv-embodied-daily.true-tern-3070.chatgpt.site/)

## 快速开始

需要 macOS 或 Linux、Python 3.9 及以上、`curl`，以及已登录的 Codex CLI。

```sh
git clone https://github.com/xiaooai/arxivEveryday.git
cd arxivEveryday
python3 arxiv_everyday.py
```

默认筛选北京时间昨天的公告，并打印 `reports/YYYY-MM-DD.md` 的路径。同一天再次运行时会复用已生成的日报。生成的日报和候选缓存存放在本地。

- `python3 arxiv_everyday.py --date YYYY-MM-DD` 查看或生成指定日期的日报。补跑需要该日期已有候选缓存，或者 arXiv 新论文列表仍显示该日期。
- `python3 arxiv_everyday.py --candidates` 导出初筛后的候选和英文摘要。
- `python3 arxiv_everyday.py --selection review.json` 用已有的评审 JSON 生成日报。
- `python3 arxiv_everyday.py --codex-bin /path/to/codex` 使用指定的 Codex CLI。

需要代理时，可以传入 `--proxy`，设置环境变量 `ARXIV_EVERYDAY_PROXY`，或把代理地址写入 `.cache/proxy-url`。

## 筛选方式

唯一的选文标准取自 Rich Sutton 的 [The Bitter Lesson](https://www.cs.utexas.edu/~eunsol/courses/data/bitter_lesson.pdf)。当算力增加时，系统能否靠通用的学习或搜索，自己发现原本需要人设计的解法？同样欢迎有实验说明这种方法在何处失效的研究。

程序按北京时间的[公告日期](https://info.arxiv.org/help/availability.html)读取 arXiv 的计算机科学全类（`cs`）和统计机器学习（`stat.ML`）首次发布列表。核对日期、分页和总数后按 ID 去重。初筛在标题和摘要里寻找学习、搜索、计算预算、减少人工干预和跨任务迁移等线索，最多取 96 篇交给模型读摘要。每组线索只计一次，研究方向和关键词频率不影响评分。初筛可能漏掉摘要里没有这些线索的论文。

| 判断问题 | 评分字段 | 满分 | 入选下限 |
| --- | --- | --- | --- |
| 系统通过学习或搜索，自己解决了多少过去靠人工设计的问题？ | `frontier` | 4 | 3 |
| 增加计算是否有用，有没有预算对照或能分辨原因的实验？ | `evidence` | 3 | 2 |
| 换任务后，同一方法能否继续用，是否还要人逐项写规则？ | `feasibility` | 3 | 2 |

总分至少 8 分且每项都过线才入选，按 0.5 分计，同分先看实验证据。每期最多 10 篇，可以空刊。热点只归纳已入选论文的共同问题。推荐理由写清实验证据与局限，摘要控制在 200 字以内。历史日报保留当时的评选结果，个人推荐单独展示。

本地和站点共用 [筛选规则](sites/arxiv-embodied-daily/data/review-policy.json)。调整初筛或评分规则时应更新其中的 `version`，让未发布的日期重新获取候选。自动发布前会核对候选 ID 和分数门槛。

## 自动运行

在 macOS 安装本地定时任务。

```sh
python3 schedule_macos.py
```

任务使用电脑系统时区，在 07:15 运行并于 07:45 补跑。日志位于 `.cache/schedule.log`。运行 `python3 schedule_macos.py --remove` 可移除任务。

Site 版支持往期浏览和站点所有者手动荐文。部署和云端定时更新见 [Site 版说明](sites/arxiv-embodied-daily/README.md)。

## 许可证

项目代码采用 [MIT 许可证](LICENSE)。内置 Sites Vite 插件保留其[上游许可](sites/arxiv-embodied-daily/scripts/vite/sites-vite-plugin.LICENSE)。论文材料适用各自的许可条款。[arXiv 许可说明](https://info.arxiv.org/help/license/index.html)
