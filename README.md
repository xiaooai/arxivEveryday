# arXiv 具身智能日报

每天推荐至多 10 篇北京时间昨天由 arXiv 首次公布的论文。每篇保留英文标题和原文链接，提供 10 分制推荐度、中文说明和可验证的研究切口。 [arXiv 公告时间](https://info.arxiv.org/help/availability.html)

## 使用

需要 macOS 或 Linux、Python 3.9 以上、curl，以及已登录的 Codex CLI。

```sh
python3 arxiv_everyday.py
```

运行后会显示日报路径。日报保存在 `reports/YYYY-MM-DD.md`，同一天再次运行时会复用已生成的文件。

- `python3 arxiv_everyday.py --date 2026-12-07` 查看或生成指定日期的日报。补跑需要该日期已有候选缓存，或者 arXiv 新论文列表仍显示该日期。
- `python3 arxiv_everyday.py --candidates` 查看筛选前的候选和摘要。
- `python3 arxiv_everyday.py --codex-bin /path/to/codex` 使用指定的 Codex CLI。

## 每日运行

```sh
python3 schedule_macos.py
```

这会为当前 macOS 用户安装定时任务，使用系统时区的 07:15 运行。07:45 再检查一次，已有日报时直接返回。当前电脑使用北京时间。任务会复用 Codex 登录，运行日志位于 `.cache/schedule.log`。移除定时任务可运行 `python3 schedule_macos.py --remove`。

## Clash 代理

本机的 `.cache/proxy-url` 保存 Clash 的本地 HTTP 代理地址。手动运行和定时任务都会读取它。也可以用 `--proxy` 临时指定地址，或为进程设置 `ARXIV_EVERYDAY_PROXY`。

```sh
python3 arxiv_everyday.py --proxy http://127.0.0.1:7890
```

## 筛选方式

程序从 arXiv 计算机科学的新论文列表检索，优先初筛具身智能、机器人学习、操作、导航、感知与控制。计算机科学列表不可用时会尝试机器人列表。

摘要复筛以 0.5 分为步长评估前沿与创新（4 分）、方法与证据（3 分）、研究可切入性（3 分）。总分从高到低排列，8.5 分起优先精读、7.5 分起建议阅读，其余快速浏览。同一期至少两篇入选论文聚焦同一研究问题时，日报会将该方向列为热点。每个研究切口给出最小验证思路、对照基线和观察指标。

候选不足时按实际数量推荐，周末写明当天无常规公告。程序会校验公告日期，网页取数或摘要筛选失败时会记录具体报错，成功获取的候选可以用于重试。

网站代码位于 [Sites 版本](sites/arxiv-embodied-daily/README.md)。
