"""Automated weekly business report.

Every statement in the report is computed from a real endpoint already in
this app - nothing is invented - and each insight carries a `grounded_on`
tag saying where its number came from. Insights that need data the active
dataset doesn't have (shipping, categories...) are simply left out.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import analytics
from .anomaly import detect_anomalies
from .churn import top_at_risk

LATE_DELIVERY_ALERT_PCT = 30.0
_SKIPPABLE = (FileNotFoundError, ValueError, KeyError)


def _direction(pct: float) -> str:
    return "up" if pct >= 0 else "down"


def build_weekly_report(days: int = 7) -> dict:
    rev = analytics.metric_change("revenue", days)
    orders = analytics.metric_change("orders", days)
    aov = analytics.metric_change("aov", days)
    window = rev["window_days"]

    insights, actions = [], []

    insights.append({
        "text": (f"Revenue is {_direction(rev['pct_change'])} {abs(rev['pct_change'])}% vs the prior "
                 f"{window} days ({rev['recent']:,.2f} vs {rev['prior']:,.2f})."),
        "grounded_on": f"analytics.metric_change(revenue, {window})"})
    insights.append({
        "text": f"Orders are {_direction(orders['pct_change'])} {abs(orders['pct_change'])}% vs the prior {window} days.",
        "grounded_on": f"analytics.metric_change(orders, {window})"})

    # Unusual days inside this window, with what drove them when we can tell.
    try:
        recent_dates = set(analytics.load_daily().tail(window)["date"].dt.strftime("%Y-%m-%d"))
        for a in [x for x in detect_anomalies() if x["date"] in recent_dates][:2]:
            dev = (f" ({abs(a['deviation_pct'])}% {a['direction']} expected)"
                   if a["deviation_pct"] is not None else "")
            driver = (f" Largest contributor: {a['driver']['dimension']} {a['driver']['name']}."
                      if a["driver"] else "")
            insights.append({"text": f"Revenue on {a['date']} was unusual{dev}.{driver}",
                             "grounded_on": "anomaly.detect_anomalies()"})
            actions.append({"text": f"Review what happened on {a['date']}.",
                            "reason": f"Flagged as a {a['severity']}-severity anomaly. "
                                      "Unusual is not the same as a confirmed problem."})
    except _SKIPPABLE:
        pass

    categories = analytics.load_json_or_none("categories.json")
    if categories:
        top = categories[0]
        insights.append({
            "text": (f"Best-performing category overall is {top['category']}, generating "
                     f"{top['pct_of_revenue']}% of total revenue."),
            "grounded_on": "categories.json"})

    try:
        shipping = analytics.load_shipping().sort_values("late_pct", ascending=False)
        worst = shipping.iloc[0]
        insights.append({
            "text": (f"Delivery delays are highest in {worst['customer_state']} "
                     f"({worst['late_pct']}% of deliveries late)."),
            "grounded_on": "shipping.json"})
        if worst["late_pct"] >= LATE_DELIVERY_ALERT_PCT:
            actions.append({"text": f"Investigate delivery delays in {worst['customer_state']}.",
                            "reason": f"{worst['late_pct']}% late-delivery rate, the highest of any region."})
    except _SKIPPABLE:
        pass

    summary = analytics.load_summary()
    insights.append({
        "text": f"Returning customers make up {summary['repeat_customer_rate_pct']}% of your customer base.",
        "grounded_on": "summary.repeat_customer_rate_pct"})

    try:
        high = top_at_risk(5)["risk_level_counts"].get("High", 0)
        if high:
            insights.append({"text": f"{high} customer(s) are currently flagged High risk of churn.",
                             "grounded_on": "churn.top_at_risk()"})
            actions.append({"text": "Target at-risk customers with a win-back campaign.",
                            "reason": f"{high} customers currently scored High risk."})
    except _SKIPPABLE:
        pass

    if not actions:
        actions.append({"text": "No urgent issues detected this week.",
                        "reason": "Based on the data available, nothing crossed an attention threshold."})

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "period_days": window,
        "kpi_changes": {"revenue_pct": rev["pct_change"], "orders_pct": orders["pct_change"],
                        "avg_order_value_pct": aov["pct_change"]},
        "key_insights": insights,
        "recommended_actions": actions,
    }


def _pdf_safe(text: str) -> str:
    """fpdf2's built-in fonts only support strict Latin-1: no em-dashes, smart
    quotes, or non-Latin-1 accents that uploaded data (or Portuguese category
    names) might contain. Transliterate what's safe and replace the rest, so a
    stray character in a category name never breaks the whole export."""
    text = (str(text)
            .replace("\u2014", "-").replace("\u2013", "-")
            .replace("\u2018", "'").replace("\u2019", "'")
            .replace("\u201c", '"').replace("\u201d", '"')
            .replace("\u2022", "-"))
    return text.encode("latin-1", errors="replace").decode("latin-1")


def render_weekly_report_pdf(report: dict) -> bytes:
    from fpdf import FPDF

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    def line(text, height=8, style="", size=11, gray=False, multi=False):
        pdf.set_font("Helvetica", style, size)
        pdf.set_text_color(*((120, 120, 120) if gray else (0, 0, 0)))
        fn = pdf.multi_cell if multi else pdf.cell
        # new_x/new_y reset the cursor: multi_cell otherwise leaves it at the
        # right edge and the NEXT call fails with "not enough horizontal space".
        fn(0, height, _pdf_safe(text), new_x="LMARGIN", new_y="NEXT")

    line("MarketAI - Weekly Business Report", 12, "B", 18)
    generated = report["generated_at"][:16].replace("T", " ")
    line(f"Generated {generated} UTC - last {report['period_days']} days vs the prior "
         f"{report['period_days']}", 8, "", 10, gray=True)
    pdf.ln(4)

    line("KPI changes", 10, "B", 13)
    for label, key in [("Revenue", "revenue_pct"), ("Orders", "orders_pct"),
                       ("Average order value", "avg_order_value_pct")]:
        val = report["kpi_changes"][key]
        line(f"  {label}: {'+' if val >= 0 else ''}{val}%")
    pdf.ln(4)

    line("Key insights", 10, "B", 13)
    for item in report["key_insights"]:
        line(f"  - {item['text']}", 7, multi=True)
    pdf.ln(4)

    line("Recommended actions", 10, "B", 13)
    for i, item in enumerate(report["recommended_actions"], 1):
        line(f"  {i}. {item['text']}", 7, multi=True)
        if item.get("reason"):
            line(f"     Reason: {item['reason']}", 6, "", 10, gray=True, multi=True)
    return bytes(pdf.output())


REQUIRED_SMTP_VARS = ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "REPORT_EMAIL_TO")
AUTO_SEND_INTERVAL = timedelta(days=7)
SMTP_TIMEOUT_SECONDS = 20
LAST_SENT_FILE = Path(__file__).parent.parent / "data" / "last_report_sent.txt"


def _missing_smtp_vars() -> list:
    import os
    return [name for name in REQUIRED_SMTP_VARS if not os.environ.get(name)]


def send_weekly_report_email(report: dict, pdf_bytes: bytes) -> dict:
    """Sends the report right now via the SMTP credentials in environment
    variables (see .env.example). Recurring sending is a separate, opt-in
    feature: see weekly_report_scheduler / WEEKLY_REPORT_AUTO below."""
    import os
    import smtplib
    from email.message import EmailMessage

    missing = _missing_smtp_vars()
    if missing:
        raise ValueError(
            f"Email isn't configured \u2014 missing env var(s): {', '.join(missing)}. "
            "Set these in backend/.env (see .env.example).")
    host, port = os.environ["SMTP_HOST"], int(os.environ["SMTP_PORT"])
    user, password = os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"]
    to_addr = os.environ["REPORT_EMAIL_TO"]

    msg = EmailMessage()
    msg["Subject"] = f"MarketAI Weekly Report - {report['generated_at'][:10]}"
    msg["From"] = user
    msg["To"] = to_addr
    k = report["kpi_changes"]
    msg.set_content(
        f"Revenue {k['revenue_pct']:+}%, Orders {k['orders_pct']:+}%, "
        f"AOV {k['avg_order_value_pct']:+}%.\n\nFull report attached as PDF.")
    msg.add_attachment(pdf_bytes, maintype="application", subtype="pdf",
                       filename=f"marketai_weekly_report_{report['generated_at'][:10]}.pdf")

    if port == 465:  # implicit TLS (SMTPS); other ports use STARTTLS
        with smtplib.SMTP_SSL(host, port, timeout=SMTP_TIMEOUT_SECONDS) as server:
            server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=SMTP_TIMEOUT_SECONDS) as server:
            server.starttls()
            server.login(user, password)
            server.send_message(msg)
    return {"sent_to": to_addr, "sent_at": datetime.now(timezone.utc).isoformat()}


# ------------------------------------------------------------ Automatic weekly send
# Opt-in (WEEKLY_REPORT_AUTO=1). Runs inside the API process, so it only
# fires while the server is running, and the server must run as a SINGLE
# worker or each worker would send its own copy. For anything fancier,
# point cron / Task Scheduler at POST /reports/weekly/email instead.

def auto_send_enabled() -> bool:
    import os
    return os.environ.get("WEEKLY_REPORT_AUTO", "").strip().lower() in ("1", "true", "yes", "on")


def _read_last_sent():
    try:
        return datetime.fromisoformat(LAST_SENT_FILE.read_text().strip())
    except (FileNotFoundError, ValueError):
        return None


def _write_last_sent(when: datetime):
    LAST_SENT_FILE.parent.mkdir(parents=True, exist_ok=True)
    LAST_SENT_FILE.write_text(when.isoformat())


def should_send_now(last_sent, now: datetime, interval: timedelta = AUTO_SEND_INTERVAL) -> bool:
    return last_sent is None or (now - last_sent) >= interval


def schedule_status() -> dict:
    last = _read_last_sent()
    return {
        "auto_enabled": auto_send_enabled(),
        "email_configured": not _missing_smtp_vars(),
        "missing_email_settings": _missing_smtp_vars(),
        "last_sent": last.isoformat() if last else None,
        "next_due": (last + AUTO_SEND_INTERVAL).isoformat() if last else None,
    }


def run_scheduled_tick(now: datetime | None = None) -> str:
    """One scheduler check. Returns 'disabled' | 'not_due' | 'sent' | 'failed: <why>'.
    A failed send does NOT update last_sent, so the next tick retries."""
    now = now or datetime.now(timezone.utc)
    if not auto_send_enabled():
        return "disabled"
    if not should_send_now(_read_last_sent(), now):
        return "not_due"
    try:
        report = build_weekly_report()
        send_weekly_report_email(report, render_weekly_report_pdf(report))
    except Exception as e:
        return f"failed: {e}"
    _write_last_sent(now)
    return "sent"


async def weekly_report_scheduler(check_every_seconds: int = 3600):
    import asyncio
    import logging
    log = logging.getLogger("marketai.reports")
    while True:
        result = await asyncio.to_thread(run_scheduled_tick)
        if result == "sent":
            log.info("Automatic weekly report sent.")
        elif result.startswith("failed"):
            log.warning("Automatic weekly report %s (will retry next check)", result)
        await asyncio.sleep(check_every_seconds)
