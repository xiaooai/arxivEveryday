"""Read dated first-publication listings from arXiv."""

import re
import subprocess
import time
from dataclasses import dataclass
from datetime import date, datetime
from html.parser import HTMLParser


MIRRORS = ("https://arxiv.org", "https://export.arxiv.org")
ARXIV_ID = re.compile(r"(?:\d{4}\.\d{4,5}|[a-z.-]+/\d{7})")
SUBJECT = re.compile(r"\(([a-z]+\.[A-Z][A-Z])\)")


@dataclass(frozen=True)
class Paper:
    arxiv_id: str
    title: str
    abstract: str
    subjects: list[str]


def compact(text):
    return " ".join(text.split())


class NewListing(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.day = None
        self.total = None
        self.in_new = False
        self.papers = []
        self.paper = {}
        self.reading = None
        self.parts = []
        self.links = []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = attrs.get("class", "").split()
        if tag == "h3":
            self.capture(tag, "heading")
        elif self.in_new:
            if tag == "dt":
                self.paper = {}
            elif tag == "a" and attrs.get("title") == "Abstract":
                entry = attrs.get("href", "").removeprefix("/abs/")
                if ARXIV_ID.fullmatch(entry):
                    self.paper["arxiv_id"] = entry
            elif tag == "div" and "list-title" in classes:
                self.capture(tag, "title")
            elif tag == "div" and "list-subjects" in classes:
                self.capture(tag, "subjects")
            elif tag == "p" and "mathjax" in classes:
                self.links = []
                self.capture(tag, "abstract")
            elif tag == "a" and self.reading == ("p", "abstract") and "link-external" in classes:
                self.links.append(attrs.get("href"))

    def capture(self, tag, field):
        self.reading = (tag, field)
        self.parts = []

    def handle_data(self, text):
        if self.reading:
            self.parts.append(text)

    def handle_endtag(self, tag):
        if self.reading and tag == self.reading[0]:
            _, field = self.reading
            content = compact("".join(self.parts))
            self.reading = None
            if field == "heading":
                self.handle_heading(content)
            elif field == "abstract":
                links = iter(self.links)
                self.paper[field] = re.sub(r"this https? URL", lambda m: next(links, None) or m[0], content)
            else:
                self.paper[field] = content
        if tag == "dd" and self.in_new:
            try:
                paper = Paper(
                    arxiv_id=self.paper["arxiv_id"],
                    title=self.paper["title"].removeprefix("Title:").strip(),
                    abstract=self.paper["abstract"],
                    subjects=SUBJECT.findall(self.paper["subjects"]),
                )
            except KeyError as error:
                raise ValueError(f"arXiv 列表缺少论文的 {error.args[0]} 字段") from error
            self.papers.append(paper)

    def handle_heading(self, heading):
        if heading.startswith("Showing new listings for "):
            day_text = heading.split(", ", 1)[-1]
            self.day = datetime.strptime(day_text, "%d %B %Y").date()
        self.in_new = heading.startswith("New submissions (")
        if self.in_new:
            total = re.search(r"\bof (\d+) entr(?:y|ies)\b", heading)
            if not total:
                raise ValueError("无法确认 arXiv 列表的新论文数量")
            self.total = int(total[1])


def fetch_papers(day: date, collections):
    sources, pool = [], {}
    last_request = float("-inf")
    for config in collections:
        collection, page_size = config["name"], config["page_size"]
        errors = []
        for mirror in MIRRORS:
            listing_url = f"{mirror}/list/{collection}/new?show={page_size}"
            papers = {}
            total = None
            try:
                while True:
                    url = listing_url
                    if papers:
                        url += f"&skip={len(papers)}"
                    time.sleep(max(0, 3 - (time.monotonic() - last_request)))
                    last_request = time.monotonic()
                    response = subprocess.run(
                        ["curl", "-fsSL", "--connect-timeout", "6", "--max-time", "18", url],
                        capture_output=True, check=True, timeout=22,
                    )
                    listing = NewListing(response.stdout.decode("utf-8"))
                    if listing.day != day:
                        raise ValueError(f"页面公告日期为 {listing.day or '未知'}")
                    if listing.total is None:
                        raise ValueError("页面没有可验证的首次发布列表")
                    if total is not None and listing.total != total:
                        raise ValueError("翻页时 arXiv 首发总数变化")
                    total = listing.total
                    previous_count = len(papers)
                    papers.update((paper.arxiv_id, paper) for paper in listing.papers)
                    if len(papers) == listing.total:
                        sources.append(listing_url)
                        pool.update(papers)
                        break
                    if len(papers) <= previous_count or len(papers) > listing.total:
                        raise ValueError("首次发布列表未能完整读取")
                break
            except subprocess.CalledProcessError as error:
                message = error.stderr.decode("utf-8", errors="replace").strip()
                errors.append(f"{listing_url} — {message}")
            except subprocess.TimeoutExpired:
                errors.append(f"{listing_url} — 连接超时")
            except ValueError as error:
                errors.append(f"{listing_url} — {error}")
        else:
            details = "\n".join(errors)
            raise RuntimeError(f"未能读取 {day} 的 arXiv 公告。\n{details}")
    return sources, list(pool.values())
