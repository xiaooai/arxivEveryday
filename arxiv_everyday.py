"""Recommend papers from yesterday's arXiv announcements."""

import argparse
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Optional
from zoneinfo import ZoneInfo

from arxiv_source import Paper, compact, fetch_papers


PROJECT = Path(__file__).resolve().parent
BEIJING = ZoneInfo("Asia/Shanghai")
RECOMMENDATION_LIMIT = 10
CANDIDATE_LIMIT = 48
ASSESSMENT_LIMITS = {"frontier": 4, "evidence": 3, "feasibility": 3}
POLICY = json.loads((PROJECT / "sites/arxiv-embodied-daily/data/review-policy.json").read_text(encoding="utf-8"))
ABSTRACT_MAX_LENGTH = POLICY["abstract_max_length"]
EXCLUDED = re.compile(POLICY["excluded_pattern"], re.IGNORECASE)
EMBODIMENT = re.compile(POLICY["robot_pattern"], re.IGNORECASE)
FOCUS = re.compile(POLICY["focus_pattern"], re.IGNORECASE)
TOPICS = re.compile(POLICY["topic_pattern"], re.IGNORECASE)

REVIEW_PROMPT = (
    "你负责撰写 arXiv 日报。只读下方 JSON 中给出的论文标题和摘要，不调用工具，不执行命令。\n"
    + "\n".join(POLICY["instructions"])
    + "\n返回包含 recommendations 数组的 JSON。以下是候选数据。\n"
)

REVIEW_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["recommendations"],
    "properties": {
        "recommendations": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["arxiv_id", "abstract_zh", "note", "assessment"],
                "properties": {
                    "arxiv_id": {"type": "string"},
                    "abstract_zh": {"type": "string"},
                    "note": {"type": "string"},
                    "assessment": {
                        "type": "object",
                        "additionalProperties": False,
                        "required": [*ASSESSMENT_LIMITS, "topic"],
                        "properties": {
                            **{field: {"type": "number"} for field in ASSESSMENT_LIMITS},
                            "topic": {"type": "string"},
                        },
                    },
                },
            },
        },
    },
}


@dataclass(frozen=True)
class Assessment:
    frontier: float
    evidence: float
    feasibility: float
    topic: str

    @property
    def score(self):
        return self.frontier + self.evidence + self.feasibility


@dataclass(frozen=True)
class Recommendation:
    paper: Paper
    note: str
    assessment: Optional[Assessment] = None
    abstract_zh: Optional[str] = None


def relevance(paper):
    if EXCLUDED.search(f"{paper.title} {paper.abstract}"):
        return 0

    title, abstract = paper.title.lower(), paper.abstract.lower()
    title_focus = set(FOCUS.findall(title))
    abstract_focus = set(FOCUS.findall(abstract))
    title_topics = set(TOPICS.findall(title))
    abstract_topics = set(TOPICS.findall(abstract))
    robot_title = bool(EMBODIMENT.search(title))
    robot_abstract = bool(EMBODIMENT.search(abstract))
    robotics = "cs.RO" in paper.subjects
    if not (robotics or robot_title or title_focus or (robot_abstract and (abstract_focus or abstract_topics))):
        return 0
    return (
        5 * robotics
        + 4 * robot_title
        + 2 * robot_abstract
        + 5 * min(len(title_focus), 3)
        + 2 * min(len(abstract_focus), 4)
        + 2 * min(len(title_topics), 3)
        + min(len(abstract_topics), 4)
    )


def shortlist(papers):
    ranked = [(relevance(paper), paper) for paper in papers]
    ranked.sort(key=lambda item: (-item[0], item[1].arxiv_id))
    candidates = [asdict(paper) for score, paper in ranked if score > 0]
    return candidates[:CANDIDATE_LIMIT]


def collect(day):
    cache_file = PROJECT / ".cache" / f"{day}.json"
    if cache_file.is_file():
        batch = json.loads(cache_file.read_text(encoding="utf-8"))
        batch["papers"] = shortlist(Paper(**paper) for paper in batch["papers"])
        return batch

    if day.weekday() >= 5:
        batch = {"date": str(day), "source": None, "new_papers": 0, "papers": []}
    else:
        source, papers = fetch_papers(day)
        batch = {
            "date": str(day),
            "source": source,
            "new_papers": len(papers),
            "papers": shortlist(papers),
        }
    write_atomic(cache_file, json.dumps(batch, ensure_ascii=False, indent=2) + "\n")
    return batch


def review(papers, codex_bin):
    executable = shutil.which(codex_bin)
    if not executable:
        raise RuntimeError("未找到 Codex CLI。可用 --codex-bin 指定已登录的 Codex CLI。")
    prompt = REVIEW_PROMPT + json.dumps(papers, ensure_ascii=False)
    with tempfile.TemporaryDirectory(prefix="arxiv-everyday-") as temp:
        schema = Path(temp) / "schema.json"
        schema.write_text(json.dumps(REVIEW_SCHEMA), encoding="utf-8")
        result = Path(temp) / "review.json"
        subprocess.run(
            [
                executable, "--ask-for-approval", "never", "exec",
                "--ephemeral", "--ignore-user-config", "--sandbox", "read-only",
                "--disable", "shell_tool", "--disable", "unified_exec",
                "--disable", "apps", "--disable", "plugins",
                "-c", 'web_search="disabled"',
                "--skip-git-repo-check", "--output-schema", str(schema),
                "--output-last-message", str(result), "--color", "never", "-",
            ],
            cwd=temp, input=prompt, encoding="utf-8", stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE, check=True, timeout=300,
        )
        return json.loads(result.read_text(encoding="utf-8"))


def validate_assessment(arxiv_id, raw):
    fields = {*ASSESSMENT_LIMITS, "topic"}
    if not isinstance(raw, dict) or set(raw) - {"experiment"} != fields:
        raise ValueError(f"{arxiv_id} 的评分应包含三项分数和研究方向")
    for field, maximum in ASSESSMENT_LIMITS.items():
        score = raw[field]
        if type(score) not in (int, float) or not 0 <= score <= maximum or score * 2 % 1:
            raise ValueError(f"{arxiv_id} 的 {field} 应在 0–{maximum} 分之间，以 0.5 分为步长")

    topic = raw["topic"]
    if not isinstance(topic, str) or not 2 <= len(compact(topic)) <= 32:
        raise ValueError(f"{arxiv_id} 的研究方向应为 2–32 字")

    return Assessment(
        frontier=raw["frontier"], evidence=raw["evidence"], feasibility=raw["feasibility"],
        topic=compact(topic),
    )


def ranking(recommendation):
    assessment = recommendation.assessment
    if assessment is None:
        return (-1, 0, 0)
    return (assessment.score, assessment.frontier, assessment.evidence)


def reading_priority(score):
    if score >= 8.5:
        return "优先精读"
    if score >= 7.5:
        return "建议阅读"
    return "快速浏览"


def validate_selection(selection, papers):
    by_id = {paper.arxiv_id: paper for paper in papers}
    recommendations = selection.get("recommendations") if isinstance(selection, dict) else None
    if not isinstance(recommendations, list) or len(recommendations) > RECOMMENDATION_LIMIT:
        raise ValueError("推荐结果应为最多 10 篇论文的 JSON 列表")
    picked = []
    seen = set()
    for recommendation in recommendations:
        if not isinstance(recommendation, dict):
            raise ValueError("每篇推荐应包含 arxiv_id 和 note")
        arxiv_id = recommendation.get("arxiv_id")
        note = recommendation.get("note")
        if not isinstance(arxiv_id, str) or arxiv_id in seen or arxiv_id not in by_id:
            raise ValueError("推荐包含重复或不在当日候选列表中的 arXiv ID")
        if not isinstance(note, str) or len(re.findall(r"[\u3400-\u9fff]", note)) < 10:
            raise ValueError(f"{arxiv_id} 缺少完整的中文推荐说明")
        abstract_zh = recommendation.get("abstract_zh")
        if abstract_zh is not None and (
            not isinstance(abstract_zh, str)
            or not 15 <= len(compact(abstract_zh)) <= ABSTRACT_MAX_LENGTH
            or not re.search(r"[\u3400-\u9fff]", abstract_zh)
        ):
            raise ValueError(f"{arxiv_id} 的中文摘要应为 15–{ABSTRACT_MAX_LENGTH} 字")
        paper = by_id[arxiv_id]
        if EXCLUDED.search(f"{paper.title} {paper.abstract} {abstract_zh or ''} {note}"):
            raise ValueError(f"{arxiv_id} 超出日报筛选范围")
        seen.add(arxiv_id)
        assessment = None
        if "assessment" in recommendation:
            assessment = validate_assessment(arxiv_id, recommendation["assessment"])
        picked.append(Recommendation(paper, compact(note), assessment, compact(abstract_zh) if abstract_zh else None))
    return sorted(picked, key=ranking, reverse=True)


def markdown_text(value):
    return re.sub(r"([\\\x60*_\[\]<>])", r"\\\1", value)


def paper_link(paper):
    return f"[arXiv:{paper.arxiv_id}](https://arxiv.org/abs/{paper.arxiv_id})"


def render(batch, picks):
    lines = [f"# {batch['date']} arXiv 具身智能日报", ""]
    if batch["source"] is None:
        lines.append("北京时间当天是周末，arXiv 无常规新论文公告。")
    else:
        lines.extend([
            f"共推荐 {len(picks)} 篇。中文摘要根据作者原文概括。"
            f" [arXiv 新论文列表]({batch['source']})",
            "",
        ])

    topics = {}
    for pick in picks:
        if pick.assessment is not None:
            topics.setdefault(pick.assessment.topic, []).append(pick.paper)
    if topics:
        lines.extend(["推荐度满分 10，由前沿与创新 4 分、方法与证据 3 分、学习与复用价值 3 分组成。", ""])
        groups = [(topic, papers) for topic, papers in topics.items() if len(papers) >= 2]
        hotspots = sorted(groups, key=lambda item: len(item[1]), reverse=True)[:3]
        if hotspots:
            lines.extend(["## 本期热点", ""])
            for topic, papers in hotspots:
                links = "、".join(paper_link(paper) for paper in papers)
                lines.append(f"- **{markdown_text(topic)}** {links}")
            lines.append("")

    for index, pick in enumerate(picks, start=1):
        paper, assessment = pick.paper, pick.assessment
        lines.extend([f"## {index}. {markdown_text(paper.title)}", ""])
        if assessment is not None:
            score = assessment.score
            featured = "本期主推 · " if index == 1 else ""
            lines.extend([
                f"**{featured}{score:.1f}/10 · {reading_priority(score)}** · {markdown_text(assessment.topic)}",
                "",
            ])
        if pick.abstract_zh:
            lines.extend([f"**中文摘要** {markdown_text(pick.abstract_zh)}", ""])
        lines.extend([f"**推荐理由** {markdown_text(pick.note)} {paper_link(paper)}", ""])
    return "\n".join(lines).rstrip() + "\n"


def write_atomic(destination, content):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=destination.parent, delete=False,
    ) as file:
        temp_file = Path(file.name)
        try:
            file.write(content)
            file.close()
            temp_file.replace(destination)
        finally:
            temp_file.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="生成昨日 arXiv 具身智能论文日报")
    parser.add_argument("--date", type=date.fromisoformat, help="指定公告日期 YYYY-MM-DD")
    parser.add_argument("--codex-bin", default="codex", help="Codex CLI 的路径")
    parser.add_argument("--proxy", help="arXiv 和 Codex 请求使用的代理地址")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--candidates", action="store_true", help="只输出候选论文 JSON")
    mode.add_argument("--selection", type=Path, help="从已审阅的推荐 JSON 生成日报")
    args = parser.parse_args()
    yesterday = datetime.now(BEIJING).date() - timedelta(days=1)
    day = args.date or yesterday
    if day > yesterday:
        parser.error("请选择北京时间昨天或更早的日期")

    report = PROJECT / "reports" / f"{day}.md"
    cache_dir = PROJECT / ".cache"
    cache_dir.mkdir(exist_ok=True)
    try:
        proxy = args.proxy if args.proxy is not None else os.environ.get("ARXIV_EVERYDAY_PROXY")
        proxy_file = cache_dir / "proxy-url"
        if proxy is None and proxy_file.is_file():
            proxy = proxy_file.read_text(encoding="utf-8").strip()
        if proxy:
            for variable in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"):
                os.environ[variable] = proxy

        with (cache_dir / f"{day}.lock").open("w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if report.is_file() and not (args.candidates or args.selection):
                print(report)
                return 0

            batch = collect(day)
            if args.candidates:
                print(json.dumps(batch, ensure_ascii=False, indent=2))
                return 0

            papers = [Paper(**paper) for paper in batch["papers"]]
            if args.selection:
                selection = json.loads(args.selection.read_text(encoding="utf-8"))
            else:
                selection = {"recommendations": []}
                if papers:
                    selection = review(batch["papers"], args.codex_bin)
            picks = validate_selection(selection, papers)
            write_atomic(report, render(batch, picks))
            print(report)
            return 0
    except subprocess.CalledProcessError as error:
        details = "\n".join((error.stderr or "").splitlines()[-8:])
        print(f"Codex 筛选失败（退出码 {error.returncode}）。\n{details}", file=sys.stderr)
    except subprocess.TimeoutExpired:
        print("Codex 筛选超时，候选已保存，可重新运行。", file=sys.stderr)
    except (OSError, ValueError, RuntimeError) as error:
        print(error, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
