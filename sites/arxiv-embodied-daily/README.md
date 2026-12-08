# 具身智能论文日报

Sites 版本按 10 分制推荐度排列论文，突出本期主推，归纳同日多篇入选论文共同关注的热点。每篇附原文和一个可验证的研究切口。首次打开可以阅读项目已有的 2026 年 12 月 7 日日报。之后的日报保存在 D1。

## 本地验证

在本目录安装依赖并构建站点。

```sh
npm run install:ci
npm run build
```

用 Wrangler 将 `drizzle/` 中的迁移应用到本地 D1，再运行 `npm start`。现有迁移只建立结构，首期内容在 `data/first-issue.json`。

## 每日更新

可以按站点的共享设置阅读日报。写入需要已登录的所有者，或携带站点专用写入令牌。在 Sites 设置中将 `.env.example` 中的所有者邮箱配置项设为机密变量。无人值守更新使用独立的长随机令牌，通过 `Authorization: Bearer <写入令牌>` 提交。站点限制访问时，后台任务还需使用 Sites 的服务访问凭证。

1. 按北京时间计算昨天。用 `GET /api/issues?date=YYYY-MM-DD` 检查该期是否已保存。
2. 用 `GET /api/candidates?date=YYYY-MM-DD` 读取经过公告日期核对的候选标题和摘要。这个接口会拒绝其他日期的列表。
3. 从相关论文中选至多 10 篇。使用候选的原始 ID 和标题，根据摘要撰写 1–2 句中文推荐说明，交代具体方法及其证据范围。
4. 向 `POST /api/issues` 提交 `{date, papers: [{arxiv_id, title, note, assessment: {frontier, evidence, feasibility, topic, experiment}}]}`。`frontier`（0–4）、`evidence`（0–3）和 `feasibility`（0–3）分别对应前沿与创新、方法与证据、研究可切入性，以 0.5 分为步长。`topic` 为 2–32 字，同日论文围绕同一具体问题时使用相同标签。`experiment` 为 10–220 字的中文研究切口，包含对照基线、改动变量和观察指标。无常规公告的周末可用空数组记录，相同日期的重复提交会返回已保存的日报。
5. 读取相同日期并核对推荐篇数。候选获取失败时不保存空结果，稍后重试。
