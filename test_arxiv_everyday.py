import json
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import arxiv_everyday as digest
from arxiv_source import NewListing, Paper, fetch_papers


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

        text = "Our training-free method reduces latency across three models. "
        self.assertGreater(relevance("cs.CL", text), 0)
        self.assertEqual(relevance("cs.CL", text), relevance("cs.RO", text * 10))
        self.assertEqual(relevance("stat.ML", text), relevance("cs.CV", text))
        self.assertEqual(digest.relevance(Paper("2612.00002", "Robot arms", "Robot arms", ["cs.RO"])), 0)
        general = "Self-play across compute budgets. "
        self.assertGreater(relevance("cs.CL", text + general), relevance("cs.CL", text))
        self.assertGreater(relevance("cs.CL", text + general), relevance("cs.CL", general))

    def test_adoption_scope(self):
        examples = [
            ("A VLA for a humanoid", "", [], "具身智能"),
            ("Two hands", "We learn bimanual manipulation.", ["cs.CV"], "具身智能"),
            ("Vision-language-action models for autonomous driving", "", ["cs.RO"], "其他 AI"),
            ("An optimizer", "Experiments on language models", ["cs.DC"], "其他 AI"),
            ("Graph generation", "", ["stat.ML"], "其他 AI"),
            ("A better index", "", ["cs.IR"], "其他 AI"),
            ("Robotic control", "Our tests use quadrupedal robots.", ["cs.RO"], None),
            ("Robot dogs with a language model", "", ["cs.LG"], None),
            ("Prime numbers", "We give a proof.", ["cs.DM"], None),
        ]
        for title, abstract, subjects, expected in examples:
            with self.subTest(title=title):
                self.assertEqual(digest.field_for(Paper("2612.00001", title, abstract, subjects)), expected)
        self.assertIn("未来一年", digest.REVIEW_PROMPT)
        self.assertIn("The Bitter Lesson", digest.REVIEW_PROMPT)

    def test_scores_keep_their_real_values(self):
        def assess(a, b):
            return digest.validate_assessment("2612.00001", {
                "frontier": a, "bitter_lesson": b, "topic": "搜索预算",
            })

        self.assertEqual(assess(5, 5).score, 10)
        self.assertEqual(assess(4.5, 3.5).score, 8)
        self.assertEqual(assess(3, 4.5).score, 7.5)
        self.assertEqual(digest.reading_priority(7.5), "补充阅读")
        self.assertEqual(digest.reading_priority(8), "建议阅读")
        self.assertEqual(digest.reading_priority(8.5), "优先精读")
        for scores in [(-1, 2), (5.5, 3), (3, 5.5), (3, -0.5), (4, 2.1), (True, 3)]:
            with self.subTest(scores=scores), self.assertRaises(ValueError):
                assess(*scores)
        with self.assertRaises(ValueError):
            digest.validate_assessment("2612.00001", {
                "frontier": 3, "evidence": 2, "feasibility": 3, "topic": "旧版评分",
            })
        self.assertEqual(digest.validate_selection({"recommendations": []}, []), [])

    def test_balanced_scores_break_ties_only(self):
        def key(a, b):
            return digest.ranking(SimpleNamespace(assessment=digest.Assessment(a, b, "通用学习")))

        self.assertGreater(key(4, 4), key(3, 5))
        self.assertEqual(key(3, 5), key(5, 3))
        self.assertGreater(key(5, 3.5), key(4, 4))

    def test_separate_pools_and_no_duplicates(self):
        titles = ["Language models", "Vision-language models", "Robot manipulation",
                  "Vision-language models for autonomous driving", "Image diffusion models"]
        papers = [Paper(f"2612.{i:05}", title, "LLMs learn from feedback.", [])
                  for i, title in enumerate(titles)]
        crowded = [Paper(f"2612.{i:05}", "LLMs", "Self-play across compute budgets", [])
                   for i in range(10, 100)]
        pool = digest.shortlist(crowded + papers + papers)
        self.assertEqual(len(pool), digest.POLICY["candidates_per_field"] + 1)
        self.assertEqual(pool[0]["field"], "具身智能")
        self.assertTrue(all(p["field"] == "其他 AI" for p in pool[1:]))
        self.assertEqual(len({p["arxiv_id"] for p in pool}), len(pool))

    def test_per_field_quota_and_complete_translation(self):
        papers = [digest.Candidate(f"2612.{i:05}", "Paper", "Abstract", [], field)
                  for i, field in enumerate(["具身智能"] * 6 + ["其他 AI"] * 6)]
        def entry(i, lesson):
            return {
                "arxiv_id": papers[i].arxiv_id, "abstract_zh": "完整翻译所有实验结果。" * 50,
                "note": "同等训练预算下的实验显示出提升。",
                "assessment": {"frontier": 5, "bitter_lesson": lesson, "topic": "自我验证"},
            }
        selected = [entry(i, 2) for i in range(5)] + [entry(i, 3) for i in range(6, 11)]
        picks = digest.validate_selection({"recommendations": selected}, papers)
        self.assertEqual([p.paper for p in picks], papers[:5] + papers[6:11])
        report = digest.render({"date": "2026-12-15", "source": "url", "sources": []}, picks)
        self.assertIn(selected[0]["abstract_zh"], report)
        self.assertIn("未来一年", report)
        self.assertIn("技术前瞻性 5.0/5 · The Bitter Lesson 3.0/5", report)
        self.assertEqual(report.count("本期主推 · 8.0/10"), 1)
        self.assertEqual(report.count("/10 · 补充阅读"), 5)
        for invalid in [selected[:-1], selected[:-1] + [entry(5, 2)], selected[:-1] + [selected[1]], []]:
            with self.assertRaises(ValueError):
                digest.validate_selection({"recommendations": invalid}, papers)
        # Only two embodied candidates. A sixth general AI paper cannot take an unused slot.
        sparse = papers[:2] + papers[6:]
        picks = digest.validate_selection({"recommendations": [entry(0, 1), entry(1, 2)] + selected[5:]}, sparse)
        self.assertEqual([p.paper for p in picks], [papers[1], papers[0]] + papers[6:11])
        with self.assertRaises(ValueError):
            digest.validate_selection({"recommendations": selected[:2] + selected[5:] + [entry(11, 3)]}, sparse)

    def test_original_links_reach_translator(self):
        html = listing(["2612.00001"], 1).decode().replace(
            "We compare self-play across compute budgets.",
            'Code at <a class="link-external" href="https://example.org/code">this https URL</a>.',
        )
        self.assertEqual(NewListing(html).papers[0].abstract, "Code at https://example.org/code.")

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
            (cache / "2026-12-16-adoption-12m-v3.json").write_text(json.dumps({"papers": []}))
            self.assertEqual(digest.collect(date(2026, 12, 16))["review_version"], digest.POLICY["version"])
            digest.collect(date(2026, 12, 16))
            self.assertIsNone(digest.collect(date(2026, 12, 13))["source"])
            fetch.assert_called_once()


if __name__ == "__main__":
    unittest.main()
