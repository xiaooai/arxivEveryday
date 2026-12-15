# arXiv 具身智能日报

每天选读至多 10 篇由 arXiv 首次公布的具身智能论文，提供原文链接、10 分制推荐度、中文摘要和推荐理由。每篇摘要用 200 字以内的日常中文讲清问题、做法和关键结果。项目支持本地 Markdown 日报和可在线浏览的 ChatGPT Site。[查看在线日报](https://arxiv-embodied-daily.true-tern-3070.chatgpt.site/)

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

程序以 arXiv 新论文列表的公告日期为准，优先多模态大模型、人形机器人、机械臂与灵巧操作、可复用的强化学习方法，初筛排除机械狗和四足机器人论文。计算机科学列表不可用时会尝试机器人列表。[arXiv 公告时间](https://info.arxiv.org/help/availability.html)

复筛重点关注改变问题表述、训练信号或模型接口的方法，以及未来两年有机会被其他任务沿用的思路。前沿与创新占 4 分，方法与证据占 3 分，学习与复用价值占 3 分。总分 8.5 起优先精读，7.5 起建议阅读。同一期至少两篇论文关注同一问题时，日报会列为热点。

## 自动运行

在 macOS 安装本地定时任务。

```sh
python3 schedule_macos.py
```

任务使用电脑系统时区，在 07:15 运行并于 07:45 补跑。日志位于 `.cache/schedule.log`。运行 `python3 schedule_macos.py --remove` 可移除任务。

Site 版支持往期浏览和站点所有者手动荐文。部署和云端定时更新见 [Site 版说明](sites/arxiv-embodied-daily/README.md)。

## 许可证

项目代码采用 [MIT 许可证](LICENSE)。内置 Sites Vite 插件保留其[上游许可](sites/arxiv-embodied-daily/scripts/vite/sites-vite-plugin.LICENSE)。论文材料适用各自的许可条款。[arXiv 许可说明](https://info.arxiv.org/help/license/index.html)
