import { useState } from "react";
import { api, downloadWeeklyReportPdf } from "../services/api";
import { useApi } from "../hooks/useApi";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useToast } from "../components/ui/Toast";
import { fmtSignedPct } from "../utils/format";

function Kpi({ label, pct }) {
  const tone = pct >= 0 ? "delta-up" : "delta-down";
  return (
    <div className="result-tile">
      <div className="card-label">{label}</div>
      <div className={`result-value ${tone}`}>{fmtSignedPct(pct)}</div>
    </div>
  );
}

function ScheduleStatus({ schedule }) {
  if (!schedule) return null;
  const when = (iso) => (iso ? new Date(iso).toLocaleString() : "never");
  return (
    <div className="panel">
      <h3 className="subhead" style={{ marginTop: 0 }}>Automatic weekly email</h3>
      {schedule.auto_enabled && schedule.email_configured ? (
        <p>
          <span className="badge badge-learned">On</span> A report is emailed every 7 days while the server is running.
          Last sent: {when(schedule.last_sent)}. Next due: {schedule.next_due ? when(schedule.next_due) : "on the next check"}.
        </p>
      ) : (
        <>
          <p><span className="badge badge-assumed">Off</span> Reports aren't being sent automatically.</p>
          <ul className="info-list muted-list">
            {!schedule.email_configured && (
              <li>Email isn't configured yet. Missing in backend/.env: {schedule.missing_email_settings.join(", ")}.</li>
            )}
            {!schedule.auto_enabled && <li>Add WEEKLY_REPORT_AUTO=1 to backend/.env and restart the server to turn it on.</li>}
          </ul>
        </>
      )}
      <p className="muted small">
        Automatic sending runs inside the API server, so it only fires while the server is running.
        You can always send one on demand with the button above.
      </p>
    </div>
  );
}

export default function Reports() {
  const toast = useToast();
  const { data: report, error, loading, reload } = useApi(api.weeklyReport, []);
  const { data: schedule } = useApi(api.reportSchedule, []);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [notice, setNotice] = useState(null); // {kind: "success"|"error", text}

  const downloadPdf = async () => {
    setPdfBusy(true);
    setNotice(null);
    try {
      await downloadWeeklyReportPdf();
      toast.success("Your weekly report PDF was downloaded.");
    } catch (err) {
      setNotice({ kind: "error", text: `Couldn't download the PDF: ${err.message}` });
    } finally {
      setPdfBusy(false);
    }
  };

  const sendEmail = async () => {
    setEmailBusy(true);
    setNotice(null);
    try {
      const res = await api.emailWeeklyReport();
      setNotice({ kind: "success", text: `Report emailed to ${res.sent_to}.` });
    } catch (err) {
      setNotice({ kind: "error", text: err.message });
    } finally {
      setEmailBusy(false);
    }
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2>Weekly business summary</h2>
            <p className="muted">
              {report
                ? `Last ${report.period_days} days compared with the ${report.period_days} before · generated ${new Date(report.generated_at).toLocaleString()}`
                : "Built from your current data."}
            </p>
          </div>
          <div className="action-row" style={{ margin: 0 }}>
            <button className="ghost-btn" onClick={reload} disabled={loading}>Regenerate</button>
            <button className="btn-primary" onClick={downloadPdf} disabled={pdfBusy || !report}>{pdfBusy ? "Preparing…" : "Download PDF"}</button>
            <button className="ghost-btn" onClick={sendEmail} disabled={emailBusy || !report}>{emailBusy ? "Sending…" : "Email me this report"}</button>
          </div>
        </div>
        {notice && (
          <div className={`notice ${notice.kind === "success" ? "notice-success" : "notice-warn"}`} role={notice.kind === "error" ? "alert" : "status"}>
            {notice.text}
          </div>
        )}
      </div>

      <DataBoundary loading={loading} error={error} height={260}>
        {report && (
          <>
            <div className="result-tiles">
              <Kpi label="Revenue" pct={report.kpi_changes.revenue_pct} />
              <Kpi label="Orders" pct={report.kpi_changes.orders_pct} />
              <Kpi label="Average order value" pct={report.kpi_changes.avg_order_value_pct} />
            </div>

            <div className="panel">
              <h3 className="subhead" style={{ marginTop: 0 }}>Key insights</h3>
              <ul className="info-list">
                {report.key_insights.map((i) => (
                  <li key={i.text} title={`Computed from: ${i.grounded_on}`}>{i.text}</li>
                ))}
              </ul>
            </div>

            <div className="panel">
              <h3 className="subhead" style={{ marginTop: 0 }}>Recommended actions</h3>
              <ol className="action-list">
                {report.recommended_actions.map((a) => (
                  <li key={a.text}>
                    <div>{a.text}</div>
                    {a.reason && <div className="muted small">{a.reason}</div>}
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </DataBoundary>

      <ScheduleStatus schedule={schedule} />
    </>
  );
}
