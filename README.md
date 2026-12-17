# arXiv AI 论文日报

每天从 arXiv 首次公布的论文中按技术前瞻性和《The Bitter Lesson》契合度选读，具身智能 5 篇、其他 AI 5 篇。每篇提供原文链接、10 分制推荐度、完整的原摘要中文译文和推荐理由。项目支持本地 Markdown 日报和可在线浏览的 ChatGPT Site。[查看在线日报](https://arxiv-embodied-daily.true-tern-3070.chatgpt.site/)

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

每天围绕两个问题选文。新技术能否在未来一年得到广泛应用？它能否利用更多计算，让通用学习或搜索逐步替代手工设计？第二个问题来自 Rich Sutton 的 [The Bitter Lesson](https://www.cs.utexas.edu/~eunsol/courses/data/bitter_lesson.pdf)。两项分数均为基于论文原摘要的判断。

程序按北京时间的[公告日期](https://info.arxiv.org/help/availability.html)读取 arXiv 的计算机科学全类（`cs`）和统计机器学习（`stat.ML`）首发列表，核对日期、分页和总数后按 ID 去重。

- **具身智能**关注人形机器人、机械臂、视觉语言动作模型、机器人强化学习和物理交互等。排除机械狗。
- **其他 AI** 涵盖其余 AI 技术，包括语言、多模态、智能驾驶、生成模型、AI 基础设施等，不限制子领域名额。

程序依据标题、摘要和 arXiv 分类确定每篇论文的主领域。每栏最多取 48 篇候选，优先阅读有复用价值、对照实验、通用学习、搜索和不同计算预算等线索的论文。这些线索仅用于初筛，可能漏掉缺乏关键词的研究或误分交叉论文。最终评分由审阅者根据原摘要给出。

| 判断问题 | 评分字段 | 满分 |
| --- | --- | --- |
| 技术前瞻性。谁会在未来一年采用它？新能力和收益能抵得上接入成本吗？ | `frontier` | 5 |
| The Bitter Lesson 契合度。系统自己学会或搜到了什么？扩大训练、数据或搜索预算后能否继续改进？ | `bitter_lesson` | 5 |

每项按 0.5 分计，直接相加。同分优先两项更均衡的工作。例如 4 + 4 排在 5 + 3 前。按原摘要区分已经验证的收益和对未来的推测。模型大、速度快或热度高都不能单独证明方法能随计算量增加而持续改善。

每栏选前 5 篇，候选不足时按实际数量推荐，不跨栏、跨日补位。8.5 分起优先精读，8 分建议阅读，低于 8 分标为「补充阅读」。个人推荐不占名额。热点归纳入选论文的共同问题，出现频率不计分。

中文摘要逐句翻译原文，保留实验条件、数字、术语、链接和限制，不设字数上限。推荐理由另用简明中文说明谁可能采用、哪些步骤交给了学习或搜索、有哪些证据和局限。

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
