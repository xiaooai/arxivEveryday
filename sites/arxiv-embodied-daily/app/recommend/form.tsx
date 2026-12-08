"use client";

import { useState, type FormEvent } from "react";
import type { PersonalRecommendation } from "../../db/personal-recommendations";

export function RecommendationForm({ date, existing }: { date: string; existing?: PersonalRecommendation }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const score = String(form.get("score") ?? "").trim();
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          reference: form.get("reference"),
          title: form.get("title"),
          note: form.get("note"),
          score: score ? Number(score) : null,
        }),
      });
      const result = await response.json().catch(() => null) as { error?: string; arxiv_id?: string } | null;
      if (!response.ok || !result?.arxiv_id) {
        setError(result?.error ?? "保存失败，请重试。");
        return;
      }
      window.location.assign(`/?date=${date}#paper-${encodeURIComponent(result.arxiv_id)}`);
    } catch {
      setError("暂时无法连接站点，请重试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="recommend-form" onSubmit={submit}>
      <label>
        <span>arXiv 链接或编号</span>
        <input name="reference" type="text" required maxLength={512} autoCapitalize="none" spellCheck={false}
          readOnly={!!existing} defaultValue={existing?.arxiv_id} />
      </label>
      <label>
        <span>标题 <small>选填，留空时从 arXiv 读取</small></span>
        <input name="title" maxLength={650} defaultValue={existing?.title} />
      </label>
      <label>
        <span>推荐理由</span>
        <textarea name="note" required maxLength={420} rows={4} defaultValue={existing?.note} />
      </label>
      <label className="recommend-score-input">
        <span>我的评分 <small>选填，满分 10</small></span>
        <input name="score" type="number" min={0} max={10} step={0.5} defaultValue={existing?.score ?? ""} />
      </label>
      {error && <p className="recommend-error" role="alert">{error}</p>}
      <button className="recommend-button" type="submit" disabled={pending}>
        {pending ? "正在保存…" : existing ? "保存推荐" : "加入本期日报"}
      </button>
    </form>
  );
}
