#!/usr/bin/env python3
"""Fetch GitHub top 10 repos for day / week / month / year and write docs/data.json.

Safer version: retries on errors, and if a list cannot be fetched (or looks
broken) the previous list is kept instead of being replaced by an empty one.
- day, week, month: scraped from https://github.com/trending (no official API)
- year: GitHub Search API, most-starred repos created in the last 365 days
"""
import html
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

TOKEN = os.environ.get("GITHUB_TOKEN", "")
HEADERS = {"User-Agent": "github-top10-dashboard"}
MIN_OK = 5  # fewer repos than this means the page layout probably changed


def get(url, extra=None):
    req = urllib.request.Request(url, headers={**HEADERS, **(extra or {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def clean(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()


def get_description(block):
    """The real description is the <p> with class col-9; GitHub's markup can
    nest it inside another <p> that also holds the Star/Sponsor buttons."""
    m = re.search(r'<p[^>]*col-9[^>]*>(.*?)</p>', block, re.S)
    if m:
        return " ".join(clean(m.group(1)).split())
    m = re.search(r"<p[^>]*>(.*?)</p>", block, re.S)
    if not m:
        return ""
    lines = [l.strip() for l in clean(m.group(1)).splitlines() if l.strip()]
    return lines[-1] if lines else ""


def scrape_trending(since):
    page = get(f"https://github.com/trending?since={since}")
    repos = []
    for block in re.findall(r'<article class="Box-row">(.*?)</article>', page, re.S):
        name = re.search(r'<h2[^>]*>\s*<a[^>]*href="/([^"]+)"', block, re.S)
        if not name:
            continue
        lang = re.search(r'itemprop="programmingLanguage">(.*?)</span>', block, re.S)
        gained = re.search(r"([\d,]+)\s+stars\s+(?:today|this week|this month)", block)
        total = re.search(r'href="/[^"]+/stargazers"[^>]*>(.*?)</a>', block, re.S)
        repos.append({
            "name": name.group(1).strip(),
            "url": f"https://github.com/{name.group(1).strip()}",
            "description": get_description(block),
            "language": clean(lang.group(1)) if lang else "",
            "stars_gained": gained.group(1) if gained else "",
            "stars_total": clean(total.group(1)) if total else "",
        })
        if len(repos) == 10:
            break
    return repos


def search_year():
    since = (datetime.now(timezone.utc) - timedelta(days=365)).strftime("%Y-%m-%d")
    url = ("https://api.github.com/search/repositories"
           f"?q=created:>{since}&sort=stars&order=desc&per_page=10")
    extra = {"Accept": "application/vnd.github+json"}
    if TOKEN:
        extra["Authorization"] = f"Bearer {TOKEN}"
    items = json.loads(get(url, extra))["items"]
    return [{
        "name": i["full_name"],
        "url": i["html_url"],
        "description": i["description"] or "",
        "language": i["language"] or "",
        "stars_gained": "",
        "stars_total": f'{i["stargazers_count"]:,}',
    } for i in items]


def with_retry(fn, tries=3):
    last = None
    for n in range(tries):
        try:
            result = fn()
            if len(result) >= MIN_OK:
                return result
            last = ValueError(f"only {len(result)} repos found")
        except Exception as e:
            last = e
        if n < tries - 1:
            time.sleep(5 * (n + 1))
    raise last


def load_old():
    try:
        with open("docs/data.json", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def main():
    old = load_old()
    data = {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "stale": []}
    jobs = (
        ("day", lambda: scrape_trending("daily")),
        ("week", lambda: scrape_trending("weekly")),
        ("month", lambda: scrape_trending("monthly")),
        ("year", search_year),
    )
    fresh = 0
    for key, fn in jobs:
        try:
            data[key] = with_retry(fn)
            fresh += 1
        except Exception as e:
            print(f"::warning::{key} failed ({e}), keeping the previous list")
            data[key] = old.get(key, [])
            data["stale"].append(key)

    if fresh == 0:
        print("::error::Nothing could be fetched. data.json was not changed.")
        sys.exit(1)

    os.makedirs("docs", exist_ok=True)
    with open("docs/data.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print({k: len(v) for k, v in data.items() if isinstance(v, list)})


if __name__ == "__main__":
    main()
