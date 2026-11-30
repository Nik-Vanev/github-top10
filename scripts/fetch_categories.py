#!/usr/bin/env python3
"""Daily refresh of the Finder categories -> docs/categories.json

For every category it runs a few GitHub searches, keeps repos that are
popular (MIN_STARS) and still active (ACTIVE_DAYS), and stores the best ones.
To add or change a category, edit the CATEGORIES list below.
If a category fails, its previous list is kept. Standard library only.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

TOKEN = os.environ.get("GITHUB_TOKEN", "")
MIN_STARS = 200
ACTIVE_DAYS = 180
PER_CATEGORY = 12

CATEGORIES = [
    {"id": "skills", "title": "Claude Code skills & agents",
     "queries": ["claude code skills", "claude code agent", "topic:claude-code"]},
    {"id": "mcp", "title": "MCP servers",
     "queries": ["topic:mcp-server", "mcp server"]},
    {"id": "social", "title": "Social media automation",
     "queries": ["social media automation", "auto post instagram tiktok youtube", "topic:social-media automation"]},
    {"id": "media", "title": "AI video & images",
     "queries": ["ai video generation", "text to image", "video editing automation"]},
    {"id": "workflow", "title": "Workflow automation",
     "queries": ["topic:workflow-automation", "n8n workflows", "ai agent automation"]},
    {"id": "scraping", "title": "Web scraping & data",
     "queries": ["topic:web-scraping", "crawler for llm", "data pipeline"]},
    {"id": "ui", "title": "Dashboards & UI",
     "queries": ["dashboard template", "ui components library", "design system"]},
    {"id": "seo", "title": "SEO & marketing",
     "queries": ["seo tool", "marketing automation ai"]},
]


def search(query):
    since = (datetime.now(timezone.utc) - timedelta(days=ACTIVE_DAYS)).strftime("%Y-%m-%d")
    q = f"{query} stars:>={MIN_STARS} archived:false pushed:>{since}"
    if "topic:" not in query:
        q += " in:name,description,topics"
    url = ("https://api.github.com/search/repositories?per_page=30&sort=stars&order=desc&q="
           + urllib.parse.quote(q))
    headers = {"User-Agent": "github-top10-dashboard", "Accept": "application/vnd.github+json"}
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as r:
                return json.loads(r.read().decode("utf-8")).get("items", [])
        except Exception as e:
            if attempt == 2:
                raise
            time.sleep(10 * (attempt + 1))


def slim(i):
    return {
        "full_name": i["full_name"],
        "html_url": i["html_url"],
        "description": i.get("description") or "",
        "language": i.get("language") or "",
        "stargazers_count": i["stargazers_count"],
        "pushed_at": i["pushed_at"],
        "topics": (i.get("topics") or [])[:5],
    }


def load_old():
    try:
        with open("docs/categories.json", encoding="utf-8") as f:
            return {c["id"]: c for c in json.load(f).get("categories", [])}
    except Exception:
        return {}


def main():
    old = load_old()
    out, fresh = [], 0
    for cat in CATEGORIES:
        found = {}
        for q in cat["queries"]:
            try:
                for item in search(q):
                    found[item["full_name"]] = item
            except Exception as e:
                print(f"::warning::{cat['id']} query '{q}' failed: {e}")
            time.sleep(2.5)  # stay well below the search rate limit
        repos = sorted(found.values(), key=lambda x: x["stargazers_count"], reverse=True)[:PER_CATEGORY]
        if repos:
            out.append({"id": cat["id"], "title": cat["title"], "repos": [slim(r) for r in repos]})
            fresh += 1
        elif cat["id"] in old:
            print(f"::warning::{cat['id']} returned nothing, keeping the previous list")
            out.append({**old[cat["id"]], "title": cat["title"]})
    if fresh == 0:
        print("::error::No category could be refreshed. categories.json was not changed.")
        sys.exit(1)
    os.makedirs("docs", exist_ok=True)
    with open("docs/categories.json", "w", encoding="utf-8") as f:
        json.dump({"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "categories": out},
                  f, ensure_ascii=False, indent=1)
    print({c["id"]: len(c["repos"]) for c in out})


if __name__ == "__main__":
    main()
