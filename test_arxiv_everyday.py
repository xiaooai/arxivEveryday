import json
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import arxiv_everyday as digest
from arxiv_source import Paper, fetch_papers


def listing(ids, total, day="16 December 2026"):
    rows = "".join(
        f'<dt><a title="Abstract" href="/abs/{pid}">link</a></dt>'
        '<dd><div class="list-title">Title: Learning to search</div>'
        '<div class="list-subjects">Machine Learning (cs.LG)</div>'
        '<p class="mathjax">We compare self-play across compute budgets.</p></dd>'
        for pid in ids
    )
    return (
        f"<h3>Showing new listings for Wednesday, {day}</h3>"
        f"<h3>New submissions (showing {len(ids)} of {total} entries)</h3>{rows}"
        f"<h3>Replacement submissions</h3>{rows}"
    ).encode()


class SelectionTests(unittest.TestCase):
    def test_subjects_and_repeated_words_cannot_raise_rank(self):
        def relevance(subject, text):
            return digest.relevance(Paper("2612.00001", "Learning to search", text, [subject]))

        text = "We compare self-play across compute budgets. "
        self.assertGreater(relevance("cs.CL", text), 0)
        self.assertEqual(relevance("cs.CL", text), relevance("cs.RO", text * 10))
        self.assertEqual(relevance("stat.ML", text), relevance("cs.CV", text))
        self.assertEqual(digest.relevance(Paper("2612.00002", "Robot arms", "Robot arms", ["cs.RO"])), 0)

    def test_scores_keep_their_real_values(self):
        def assess(a, b, c):
            return digest.validate_assessment("2612.00001", {
                "frontier": a, "evidence": b, "feasibility": c, "topic": "搜索预算",
            })

        self.assertEqual(assess(3.5, 2.5, 2).score, 8)
        self.assertEqual(assess(3, 2, 2.5).score, 7.5)
        self.assertEqual(digest.reading_priority(7.5), "补充阅读")
        self.assertEqual(digest.reading_priority(8), "建议阅读")
        self.assertEqual(digest.reading_priority(8.5), "优先精读")
        for scores in [(-1, 2, 2), (4.5, 3, 3), (3, 3.5, 2), (3, 2, 4), (4, 2.1, 3)]:
            with self.subTest(scores=scores), self.assertRaises(ValueError):
                assess(*scores)
        self.assertEqual(digest.validate_selection({"recommendations": []}, []), [])

    def test_separate_pools_and_no_duplicates(self):
        titles = ["Language models", "Vision-language models", "Robot manipulation",
                  "Vision-language models for autonomous driving", "Image diffusion models"]
        papers = [Paper(f"2612.{i:05}", title, "LLMs learn from feedback.", [])
                  for i, title in enumerate(titles)]
        crowded = [Paper(f"2612.{i:05}", "LLMs", "Self-play across compute budgets", [])
                   for i in range(10, 100)]
        pool = digest.shortlist(crowded + papers + papers)
        self.assertEqual(len(pool), digest.POLICY["candidates_per_field"] + 4)
        self.assertEqual([p["field"] for p in pool[-4:]], digest.FIELDS[1:])
        self.assertEqual(len({p["arxiv_id"] for p in pool}), len(pool))

    def test_per_field_quota_and_complete_translation(self):
        papers = [digest.Candidate(f"2612.{i:05}", "Paper", "Abstract", [], field)
                  for i, field in enumerate(["语言模型"] * 3 + ["多模态"])]
        def entry(i, evidence):
            return {
                "arxiv_id": papers[i].arxiv_id, "abstract_zh": "完整翻译所有实验结果。" * 50,
                "note": "同等训练预算下的实验显示出提升。",
                "assessment": {"frontier": 3, "evidence": evidence, "feasibility": 2, "topic": "自我验证"},
            }
        selected = [entry(0, 1), entry(1, 2), entry(3, 3)]
        picks = digest.validate_selection({"recommendations": selected}, papers)
        self.assertEqual([p.paper for p in picks], [papers[1], papers[0], papers[3]])
        report = digest.render({"date": "2026-12-15", "source": "url", "sources": []}, picks)
        self.assertIn(selected[0]["abstract_zh"], report)
        self.assertIn("本期主推 · 8.0/10", report)
        self.assertEqual(report.count("/10 · 补充阅读"), 2)
        for invalid in [selected[:-1], selected + [entry(2, 2)], selected + [selected[1]], []]:
            with self.assertRaises(ValueError):
                digest.validate_selection({"recommendations": invalid}, papers)

    @patch("arxiv_source.time.sleep")
    @patch("arxiv_source.subprocess.run")
    def test_pages_and_collections_are_merged_only_once(self, run, sleep):
        pages = [
            listing(["2612.00001"], 2), listing(["2612.00002"], 2),
            listing(["2612.00002", "2612.00003"], 2),
        ]
        run.side_effect = [SimpleNamespace(stdout=page) for page in pages]
        sources, papers = fetch_papers(date(2026, 12, 16), digest.POLICY["collections"])
        self.assertEqual(len(sources), 2)
        self.assertIn("&skip=1", run.call_args_list[1].args[0][-1])
        self.assertIn("/stat.ML/", sources[1])
        self.assertEqual([p.arxiv_id for p in papers], ["2612.00001", "2612.00002", "2612.00003"])

    @patch("arxiv_source.time.sleep")
    @patch("arxiv_source.subprocess.run")
    def test_wrong_day_is_not_an_empty_issue(self, run, sleep):
        run.return_value.stdout = listing(["2612.00001"], 1, day="15 December 2026")
        with self.assertRaises(RuntimeError):
            fetch_papers(date(2026, 12, 16), digest.POLICY["collections"])

    def test_old_shortlist_does_not_leak_into_new_reviews(self):
        with TemporaryDirectory() as tmp, patch.object(digest, "PROJECT", Path(tmp)), \
                patch.object(digest, "fetch_papers", return_value=(["https://arxiv.org/list/cs/new"], [])) as fetch:
            cache = Path(tmp, ".cache")
            cache.mkdir()
            (cache / "2026-12-16.json").write_text(json.dumps({"papers": []}))
            self.assertEqual(digest.collect(date(2026, 12, 16))["review_version"], digest.POLICY["version"])
            digest.collect(date(2026, 12, 16))
            self.assertIsNone(digest.collect(date(2026, 12, 13))["source"])
            fetch.assert_called_once()


if __name__ == "__main__":
    unittest.main()
