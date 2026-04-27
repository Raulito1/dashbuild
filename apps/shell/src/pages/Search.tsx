import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNlSearchMutation } from "../store/dashbuildApi";

const SUGGESTIONS = [
  '"Revenue by product category"',
  '"Show active user churn trend"',
  '"Compare Q3 vs Q4 pipeline"',
];

const RECENT_INSIGHTS = [
  {
    icon: "monitoring",
    color: "text-tertiary-fixed-dim",
    time: "2m ago",
    text: "Daily active users reached 45k peak in EMEA region.",
    visual: "bars",
  },
  {
    icon: "trending_up",
    color: "text-secondary-fixed-dim",
    time: "1h ago",
    text: "Subscription revenue up 12% YoY following price adjustment.",
    visual: "line",
  },
  {
    icon: "bubble_chart",
    color: "text-primary-fixed-dim",
    time: "3h ago",
    text: "High correlation between user onboarding and 90-day retention.",
    visual: "bubbles",
  },
  {
    icon: "warning",
    color: "text-error",
    time: "Yesterday",
    text: "Checkout drop-off rate spiked in mobile app version 2.4.",
    visual: "bar-error",
  },
];


function InsightVisual({ type }: { type: string }) {
  if (type === "bars") {
    return (
      <div className="h-12 w-full flex items-end gap-1">
        {[0.5, 0.75, 0.65, 1, 0.8].map((h, i) => (
          <div key={i} className="flex-1 bg-tertiary/20 rounded-t-sm" style={{ height: `${h * 100}%`, opacity: 0.3 + i * 0.15 }} />
        ))}
      </div>
    );
  }
  if (type === "line") {
    return (
      <div className="h-12 w-full flex items-center justify-center">
        <div className="w-full h-px bg-secondary/10 relative">
          <div className="absolute inset-0 bg-secondary/40 blur-sm h-[2px]" />
          <div className="absolute right-0 -top-1.5 w-3 h-3 rounded-full bg-secondary shadow-[0_0_8px_#c0c1ff]" />
        </div>
      </div>
    );
  }
  if (type === "bubbles") {
    return (
      <div className="flex gap-2 h-12 items-center">
        {[4, 6, 8].map((s, i) => (
          <div key={i} className="rounded-full bg-primary" style={{ width: s * 4, height: s * 4, opacity: 0.2 + i * 0.2 }} />
        ))}
      </div>
    );
  }
  // bar-error
  return (
    <div className="h-12 w-full flex flex-col justify-center">
      <div className="h-2 w-full bg-surface-container-highest rounded-full overflow-hidden">
        <div className="h-full w-[85%] bg-error/50 rounded-full" />
      </div>
    </div>
  );
}

export default function Search() {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const [nlSearch, { isLoading }] = useNlSearchMutation();

  async function handleSearch(q: string) {
    const searchQuery = q.trim();
    if (!searchQuery) return;
    try {
      await nlSearch({ query: searchQuery, table: "" }).unwrap();
      navigate("/builder");
    } catch {
      navigate("/builder");
    }
  }

  return (
    <div className="p-8 lg:p-12 max-w-7xl mx-auto animate-fade-in">
      {/* ── Hero Search ─────────────────────────────────────────────────── */}
      <section className="max-w-4xl mx-auto mb-16 text-center">
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 flex items-center justify-center bg-primary-container/20 rounded-xl">
            <span className="text-4xl">📊</span>
          </div>
        </div>
        <h2 className="text-4xl lg:text-5xl font-extrabold tracking-tight text-on-surface mb-3">
          build dashboards that illuminate your data
        </h2>
        <p className="text-on-surface-variant mb-8 text-lg">
          Ask Dash Build anything about your business metrics.
        </p>

        {/* Search bar */}
        <div className="relative group">
          <div className="absolute inset-0 bg-primary/10 blur-xl opacity-0 group-focus-within:opacity-100 transition-opacity duration-500 rounded-xl" />
          <div className="relative flex items-center bg-surface-container-lowest ghost-border rounded-lg p-2 focus-within:ring-1 ring-primary/40 transition-all">
            <div className="pl-4 flex items-center text-primary-fixed-dim">
              <span className="material-symbols-outlined" style={{ fontSize: 22 }}>visibility</span>
            </div>
            <input
              className="w-full bg-transparent border-none focus:outline-none focus:ring-0 text-on-surface placeholder:text-on-surface-variant/50 text-lg px-4 py-3"
              placeholder="What was our highest growth region last quarter?"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch(query)}
              autoFocus
            />
            <button
              onClick={() => handleSearch(query)}
              disabled={isLoading}
              className="bg-surface-bright text-on-surface px-6 py-2.5 rounded text-xs font-medium uppercase tracking-widest hover:bg-surface-container-highest transition-colors disabled:opacity-50"
            >
              {isLoading ? "Thinking…" : "Ask AI"}
            </button>
          </div>
        </div>

        {/* Suggestion chips */}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <span className="text-on-surface-variant text-xs pt-1">Try asking:</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => handleSearch(s.replace(/"/g, ""))}
              className="bg-surface-container-low hover:bg-surface-container-high text-on-surface-variant text-xs px-3 py-1.5 ghost-border rounded-full transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      </section>

      {/* ── Recent Insights ─────────────────────────────────────────────── */}
      <section className="mb-16">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant">
            Recent Insights
          </h3>
          <a className="text-primary-fixed-dim hover:underline text-xs font-medium" href="#">
            View History
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {RECENT_INSIGHTS.map((item, i) => (
            <div
              key={i}
              className="bg-surface-container-low ghost-border p-5 hover:bg-surface-container-high transition-all cursor-pointer group"
            >
              <div className="flex items-start justify-between mb-4">
                <span className={`material-symbols-outlined ${item.color}`} style={{ fontSize: 20 }}>
                  {item.icon}
                </span>
                <span className="text-[10px] text-on-surface-variant/60 font-mono">{item.time}</span>
              </div>
              <p className="text-sm font-medium text-on-surface mb-5 line-clamp-2">{item.text}</p>
              <InsightVisual type={item.visual} />
            </div>
          ))}
        </div>
      </section>

      {/* ── Pinned Views ────────────────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant">
            Pinned Dashboards
          </h3>
          <button className="flex items-center gap-1 text-on-surface-variant hover:text-on-surface text-xs font-medium">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>add</span>
            Customize
          </button>
        </div>

        <div className="grid grid-cols-12 gap-5">
          {/* Large card */}
          <div className="col-span-12 lg:col-span-8 bg-surface-container-low ghost-border overflow-hidden relative group cursor-pointer hover:bg-surface-container transition-all">
            <div className="p-8 relative z-10">
              <div className="flex justify-between items-start mb-10">
                <div>
                  <h4 className="text-xl font-bold text-on-surface tracking-tight">Global Operational Overview</h4>
                  <p className="text-on-surface-variant text-sm mt-1">Real-time telemetry across all server clusters.</p>
                </div>
                <span className="material-symbols-outlined text-primary opacity-50" style={{ fontSize: 18 }}>push_pin</span>
              </div>
              <div className="h-48 w-full bg-surface-container-lowest/50 rounded relative overflow-hidden border border-outline-variant/5">
                <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_50%_50%,_#3f64de_0%,_transparent_70%)]" />
                <div className="absolute inset-4 flex items-end gap-2">
                  {[20, 45, 30, 60, 50, 85, 70, 40, 65].map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 bg-primary/30 rounded-t-sm"
                      style={{ height: `${h}%`, opacity: i === 5 ? 0.8 : 0.3 + (i % 3) * 0.1 }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
              <button className="bg-surface-bright p-1.5 rounded text-on-surface hover:text-primary transition-colors">
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>open_in_new</span>
              </button>
            </div>
          </div>

          {/* Right column — two metric cards */}
          <div className="col-span-12 lg:col-span-4 flex flex-col gap-5">
            {[
              { title: "Marketing ROI",  metric: "$2.4M", delta: "+18.4%", ok: true },
              { title: "Customer Health", metric: "94.2",  delta: "-2.1%",  ok: false },
            ].map(({ title, metric, delta, ok }) => (
              <div key={title} className="flex-1 bg-surface-container-low ghost-border p-6 group hover:bg-surface-container transition-all cursor-pointer">
                <div className="flex justify-between mb-4">
                  <h4 className="font-bold text-on-surface text-sm">{title}</h4>
                  <span className="material-symbols-outlined text-on-surface-variant opacity-50" style={{ fontSize: 14 }}>push_pin</span>
                </div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="text-3xl font-bold tracking-tighter text-on-surface">{metric}</div>
                  <div
                    className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                      ok
                        ? "bg-tertiary-container/30 text-tertiary"
                        : "bg-error-container/30 text-error"
                    }`}
                  >
                    {delta}
                  </div>
                </div>
                {/* Sparkline placeholder */}
                <div className="h-12 w-full bg-surface-container-lowest/50 rounded overflow-hidden flex items-end gap-1 p-1">
                  {[40, 55, 45, 70, 65, 80].map((h, i) => (
                    <div
                      key={i}
                      className={`flex-1 rounded-t-sm ${ok ? "bg-tertiary/40" : "bg-error/30"}`}
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
