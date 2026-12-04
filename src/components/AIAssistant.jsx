import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useState, useRef, useEffect } from "react";
import { Sparkles, SendHorizontal, Trash2, UserRound } from "lucide-react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";

const SUGGESTIONS = [
  "Analyze my sales",
  "Why did revenue decrease?",
  "Which products generate the highest revenue?",
  "Which cities have the most orders?",
  "What are the major delivery problems?",
  "Predict next month's revenue",
  "Which customers are at risk of churning?",
  "How should I price a new product?",
];

const SOURCE_LABELS = {
  kpis: "headline numbers",
  last_7_days_vs_prior_7: "last 7 days vs the 7 before",
  monthly_revenue_recent: "monthly revenue",
  top_categories: "top categories",
  top_regions: "top regions",
  top_sellers: "top sellers",
  payment_methods: "payment methods",
  order_status: "order status",
  review_scores: "review scores",
  delivery: "delivery",
  shipping_by_state: "shipping by state",
  recent_anomalies: "recent anomalies",
  customer_risk: "customer risk",
  customer_segments: "customer segments",
  revenue_forecast: "revenue forecast",
};

const HISTORY_TURNS = 12; // the server accepts at most this many earlier turns

function Sources({ message }) {
  if (message.role !== "assistant" || message.error || message.mode === "unavailable") return null;
  if (message.dataUsed?.length) {
    return (
      <div className="ai-source">
        Based on your data: {message.dataUsed.map((k) => SOURCE_LABELS[k] || k).join(", ")}
      </div>
    );
  }
  if (message.mode === "ai") {
    return <div className="ai-source">No data from your dataset was used here. This is general business guidance.</div>;
  }
  return null;
}

export default function AIAssistant({ compact = false, intro = null }) {
  const { data: status } = useApi(api.aiStatus, []);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [messages, sending]);

  const send = async (text) => {
    const question = (text ?? input).trim();
    if (!question || sending) return;

    // Earlier turns only: failed requests aren't part of the conversation.
    const history = messages
      .filter((m) => !m.error)
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, content: m.text }));

    setMessages((m) => [...m, { role: "user", text: question }]);
    setInput("");
    setSending(true);
    try {
      const res = await api.chat(question, history);
      setMessages((m) => [...m, { role: "assistant", text: res.answer, mode: res.mode, dataUsed: res.data_used }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "assistant", text: err.message, error: true }]);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className={`ai-panel ${compact ? "compact" : ""}`}>
      {!compact && (
        <div className="ai-header">
          <span className="ai-header-icon"><Sparkles size={22} aria-hidden="true" /></span>
          <div>
            <h2>MarketAI Assistant</h2>
            <p>Your business copilot. Ask anything; when your data is loaded, answers use it.</p>
          </div>
          {messages.length > 0 && (
            <button className="ghost-btn ai-clear" onClick={() => setMessages([])}>
              <Trash2 size={15} aria-hidden="true" /> Clear chat
            </button>
          )}
        </div>
      )}

      {status && !status.configured && (
        <div className="notice notice-warn" role="note">
          The AI isn't set up yet, so I can only answer questions about your numbers. Add GROQ_API_KEY to
          backend/.env and restart the server to unlock general business advice.
        </div>
      )}

      {intro}

      <div className="ai-thread" role="log" aria-live="polite">
        {messages.length === 0 && (
          <div className="ai-empty">
            <span className="ai-empty-icon"><Sparkles size={26} aria-hidden="true" /></span>
            <strong>Ask a question, or pick a suggestion below.</strong>
            <span>I can look at your sales, customers, delivery and forecasts, or help with pricing, marketing and planning.</span>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`ai-row ${m.role === "user" ? "ai-row-user" : "ai-row-assistant"}`}>
            <span className={`ai-avatar ${m.role}`} aria-hidden="true">
              {m.role === "user" ? <UserRound size={15} /> : <Sparkles size={15} />}
            </span>
            <div className="ai-msg">

<div className={`ai-bubble ${m.role} ${m.error ? "error" : ""}`}>
  {m.role === "assistant" && !m.error ? (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {m.text}
      </ReactMarkdown>
    </div>
  ) : (
    m.text
  )}
</div>

              
              <Sources message={m} />
            </div>
          </div>
        ))}
        {sending && (
          <div className="ai-row ai-row-assistant">
            <span className="ai-avatar assistant" aria-hidden="true"><Sparkles size={15} /></span>
            <div className="ai-bubble assistant typing" role="status">
              <span className="sr-only">Thinking…</span>
              <span className="dots" aria-hidden="true"><i /><i /><i /></span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="quick-questions">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => send(s)} disabled={sending}>{s}</button>
        ))}
      </div>

      <div className="ask-row">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Ask MarketAI a question"
          placeholder="Ask anything about your business…  (Enter to send, Shift+Enter for a new line)"
        />
        <button className="ask-send" onClick={() => send()} disabled={sending || !input.trim()}>
          <SendHorizontal size={17} aria-hidden="true" /> {sending ? "Asking…" : "Ask"}
        </button>
      </div>
    </div>
  );
}
