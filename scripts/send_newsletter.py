#!/usr/bin/env python3
"""Send an email with the repos that entered the top 10 and were never sent before.

- Reads docs/data.json (written by fetch_trending.py)
- Remembers every repo it has already mailed in state/seen.json
- No new repo = no email
- A repo is only marked as seen AFTER the mail was sent successfully
Uses plain SMTP (works with Gmail, Outlook, any provider). Standard library only.

Settings (environment variables):
  SMTP_USER, SMTP_PASS   required (for Gmail: an App Password, not your normal password)
  SMTP_HOST              default smtp.gmail.com
  SMTP_PORT              default 465
  MAIL_TO                default = SMTP_USER
  NEWSLETTER_STYLE       noir (default), neon or aurora
  DRY_RUN=1              write newsletter_preview.html, send nothing, remember nothing
"""
import html
import json
import os
import smtplib
import ssl
import sys
from datetime import datetime, timezone
from email.message import EmailMessage

DATA, SEEN = "docs/data.json", "state/seen.json"
PERIODS = [("day", "Today", "today"), ("week", "This week", "this week"),
           ("month", "This month", "this month"), ("year", "This year", "")]
STYLES = {
    "noir": dict(bg="#0a0a0d", card="#15151a", text="#f3ede4", muted="#9b9488", accent="#ffb454", line="#2a2a31"),
    "neon": dict(bg="#07041c", card="#120c33", text="#eaf6ff", muted="#8a86b8", accent="#00e5ff", line="#2b2467"),
    "aurora": dict(bg="#04100f", card="#0a1f1c", text="#e9fff7", muted="#7fa59b", accent="#5cffc4", line="#14403a"),
}


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def find_new(data, seen):
    """Return [(label, [repos])]. A repo is listed once, in the shortest period it appears in."""
    shown, result = set(), []
    for key, label, _ in PERIODS:
        fresh = []
        for r in data.get(key, []):
            if r["name"] not in seen and r["name"] not in shown:
                shown.add(r["name"])
                fresh.append((r, key))
        if fresh:
            result.append((label, fresh))
    return result


def render(groups, style):
    c = STYLES.get(style, STYLES["noir"])
    suffix = {k: s for k, _, s in PERIODS}
    out = [f'<div style="background:{c["bg"]};padding:24px 12px;font-family:Arial,Helvetica,sans-serif">'
           f'<div style="max-width:620px;margin:0 auto">'
           f'<h1 style="margin:0 0 4px;font-size:30px;letter-spacing:2px;color:{c["accent"]}">GITHUB TOP 10</h1>'
           f'<p style="margin:0 0 20px;color:{c["muted"]};font-size:13px">New in the top 10 since the last mail</p>']
    for label, rows in groups:
        out.append(f'<h2 style="margin:22px 0 10px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:{c["muted"]}">{html.escape(label)}</h2>')
        for r, key in rows:
            gained = f'+{html.escape(r["stars_gained"])} stars {suffix[key]}' if r["stars_gained"] else ""
            total = html.escape(r["stars_total"])
            out.append(
                f'<div style="background:{c["card"]};border:1px solid {c["line"]};border-radius:12px;padding:14px 16px;margin-bottom:10px">'
                f'<a href="{html.escape(r["url"])}" style="color:{c["text"]};font-size:17px;font-weight:bold;text-decoration:none">{html.escape(r["name"])}</a>'
                + (f'<p style="margin:6px 0 0;color:{c["muted"]};font-size:14px;line-height:1.5">{html.escape(r["description"])}</p>' if r["description"] else "")
                + f'<p style="margin:10px 0 0;font-size:12px;color:{c["accent"]}">{gained}'
                + (f' <span style="color:{c["muted"]}">&middot; {total} total</span>' if gained and total else f'{total} stars total' if total else "")
                + (f' <span style="color:{c["muted"]}">&middot; {html.escape(r["language"])}</span>' if r["language"] else "")
                + '</p></div>')
    out.append('</div></div>')
    return "".join(out)


def render_text(groups):
    lines = ["New in the GitHub top 10:", ""]
    for label, rows in groups:
        lines.append(label.upper())
        for r, _ in rows:
            lines.append(f'- {r["name"]} - {r["url"]}')
        lines.append("")
    return "\n".join(lines)


def send(subject, html_body, text_body):
    user, pw = os.environ.get("SMTP_USER", ""), os.environ.get("SMTP_PASS", "")
    host = os.environ.get("SMTP_HOST") or "smtp.gmail.com"
    port = int(os.environ.get("SMTP_PORT") or 465)
    to = os.environ.get("MAIL_TO") or user
    if not (user and pw):
        print("::warning::SMTP_USER or SMTP_PASS is not set, no mail sent")
        return False
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, user, to
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=ctx, timeout=30) as s:
            s.login(user, pw)
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=30) as s:
            s.starttls(context=ctx)
            s.login(user, pw)
            s.send_message(msg)
    return True


def main():
    data = load(DATA, None)
    if not data:
        sys.exit("docs/data.json not found")
    seen = load(SEEN, {})
    groups = find_new(data, seen)
    names = [r["name"] for _, rows in groups for r, _ in rows]
    if not names:
        print("No new repos in the top 10, no mail.")
        return

    body = render(groups, os.environ.get("NEWSLETTER_STYLE", "noir"))
    n = len(names)
    subject = f"GitHub Top 10: {n} new repo{'s' if n != 1 else ''} ({names[0]}{' and more' if n > 1 else ''})"

    if os.environ.get("DRY_RUN"):
        with open("newsletter_preview.html", "w", encoding="utf-8") as f:
            f.write(body)
        print(f"Dry run: {subject}\nPreview written to newsletter_preview.html")
        return

    if send(subject, body, render_text(groups)):
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        for name in names:
            seen[name] = today
        os.makedirs("state", exist_ok=True)
        with open(SEEN, "w", encoding="utf-8") as f:
            json.dump(seen, f, indent=2, sort_keys=True)
        print(f"Mail sent with {n} new repos.")


if __name__ == "__main__":
    main()
