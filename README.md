# arXiv AI 论文日报

每天从 arXiv 首次公布的论文中寻找未来一年有望广泛采用的新技术，具身智能 5 篇、其他 AI 5 篇。每篇提供原文链接、10 分制推荐度、完整的原摘要中文译文和推荐理由。项目支持本地 Markdown 日报和可在线浏览的 ChatGPT Site。[查看在线日报](https://arxiv-embodied-daily.true-tern-3070.chatgpt.site/)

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

我们想找出其他团队在公告后一年内很可能学会、接入并反复使用的技术。先问谁会用、现有做法卡在哪里，再看它相对现有方案的优势和推广障碍。分数是基于论文摘要的前瞻判断，不代表实际采用率。

程序按北京时间的[公告日期](https://info.arxiv.org/help/availability.html)读取 arXiv 的计算机科学全类（`cs`）和统计机器学习（`stat.ML`）首发列表，核对日期、分页和总数后按 ID 去重。

- **具身智能**关注人形机器人、机械臂、视觉语言动作模型、机器人强化学习和物理交互等。排除机械狗。
- **其他 AI** 涵盖其余 AI 技术，包括语言、多模态、智能驾驶、生成模型、AI 基础设施等，不限制子领域名额。

程序依据标题、摘要和 arXiv 分类确定每篇论文的主领域。每栏最多取 48 篇候选，优先阅读有接入成本、跨场景对照、可复用资源和定量收益等线索的论文。这些线索仅用于初筛，可能漏掉缺乏关键词的研究或误分交叉论文。最终评分由审阅者根据原摘要给出。

| 判断问题 | 评分字段 | 满分 |
| --- | --- | --- |
| 新能力解决的需求有多普遍，能否让团队改变现有做法？ | `frontier` | 4 |
| 对照实验是否有说服力，换模型、任务或硬件后效果还能保持吗？ | `evidence` | 3 |
| 算上数据、训练、硬件和改造成本，其他团队在一年内接入有多容易？ | `feasibility` | 3 |

按 0.5 分计，同分先看实验证据，再看新能力与需求广度。每栏选前 5 篇，候选不足时按实际数量推荐，不跨栏、跨日补位。8.5 分起优先精读，8 分建议阅读，低于 8 分标为「补充阅读」。个人推荐不占名额。热点归纳入选论文的共同问题，出现频率不计分。

中文摘要逐句翻译原文，保留实验条件、数字、术语、链接和限制，不设字数上限。推荐理由另用简明中文说明谁可能采用、实验依据和推广障碍。

本地和站点共用 [筛选规则](sites/arxiv-embodied-daily/data/review-policy.json)。调整初筛或评分规则时应更新其中的 `version`，让未发布的日期重新获取候选。自动发布前会核对候选 ID、各栏篇数和分数范围。

## 自动运行

在 macOS 安装本地定时任务。

```sh
python3 schedule_macos.py
```

任务使用电脑系统时区，在 07:15 运行并于 07:45 补跑。日志位于 `.cache/schedule.log`。运行 `python3 schedule_macos.py --remove` 可移除任务。

Site 版支持往期浏览和站点所有者手动荐文。部署和云端定时更新见 [Site 版说明](sites/arxiv-embodied-daily/README.md)。

## 许可证

项目代码采用 [MIT 许可证](LICENSE)。内置 Sites Vite 插件保留其[上游许可](sites/arxiv-embodied-daily/scripts/vite/sites-vite-plugin.LICENSE)。论文材料适用各自的许可条款。[arXiv 许可说明](https://info.arxiv.org/help/license/index.html)
