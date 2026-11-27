#!/usr/bin/env python3
"""Fetch GitHub top 10 repos for day / week / month / year and write docs/data.json.

- day, week, month: scraped from https://github.com/trending (no official API exists)
- year: GitHub Search API, most-starred repos created in the last 365 days
Standard library only, so the GitHub Action needs no pip install.
"""
import html
import json
import os
import re
import urllib.request
from datetime import datetime, timedelta, timezone

TOKEN = os.environ.get("GITHUB_TOKEN", "")
HEADERS = {"User-Agent": "github-top10-dashboard"}


def get(url, extra=None):
    req = urllib.request.Request(url, headers={**HEADERS, **(extra or {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def clean(text):
    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()


def scrape_trending(since):
    page = get(f"https://github.com/trending?since={since}")
    repos = []
    for block in re.findall(r'<article class="Box-row">(.*?)</article>', page, re.S):
        name = re.search(r'<h2[^>]*>\s*<a[^>]*href="/([^"]+)"', block, re.S)
        if not name:
            continue
        desc = re.search(r"<p[^>]*>(.*?)</p>", block, re.S)
        lang = re.search(r'itemprop="programmingLanguage">(.*?)</span>', block, re.S)
        gained = re.search(r"([\d,]+)\s+stars\s+(?:today|this week|this month)", block)
        total = re.search(r'href="/[^"]+/stargazers"[^>]*>(.*?)</a>', block, re.S)
        repos.append({
            "name": name.group(1).strip(),
            "url": f"https://github.com/{name.group(1).strip()}",
            "description": clean(desc.group(1)) if desc else "",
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


def main():
    data = {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    for key, since in (("day", "daily"), ("week", "weekly"), ("month", "monthly")):
        try:
            data[key] = scrape_trending(since)
        except Exception as e:  # keep going, one failure should not kill the run
            print(f"{key} failed: {e}")
            data[key] = []
    try:
        data["year"] = search_year()
    except Exception as e:
        print(f"year failed: {e}")
        data["year"] = []

    os.makedirs("docs", exist_ok=True)
    with open("docs/data.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print({k: len(v) for k, v in data.items() if isinstance(v, list)})


if __name__ == "__main__":
    main()
