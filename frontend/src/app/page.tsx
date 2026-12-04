"use client";

import React, { useCallback, useEffect, useState } from "react";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://shortlink-k8s.onrender.com"
).replace(/\/$/, "");

interface ProbeState {
  service: string;
  version: string;
  health: string;
  ready: string;
  backend: string;
  latencyMs: number | null;
  endpoints: string[];
  checking: boolean;
  error: string | null;
}

interface ShortLinkItem {
  code: string;
  short_url: string;
  target_url: string;
  hits: number;
}

export default function Home() {
  const [urlInput, setUrlInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [lookupCode, setLookupCode] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<ShortLinkItem | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [recentLinks, setRecentLinks] = useState<ShortLinkItem[]>([]);

  const [probe, setProbe] = useState<ProbeState>({
    service: "shortlink-k8s",
    version: "—",
    health: "checking",
    ready: "checking",
    backend: "—",
    latencyMs: null,
    endpoints: [],
    checking: true,
    error: null,
  });

  const runProbes = useCallback(async () => {
    setProbe((prev) => ({ ...prev, checking: true, error: null }));
    const started = performance.now();
    try {
      const [rootRes, healthRes, readyRes] = await Promise.all([
        fetch(`${API_URL}/`, { cache: "no-store" }),
        fetch(`${API_URL}/health`, { cache: "no-store" }),
        fetch(`${API_URL}/ready`, { cache: "no-store" }),
      ]);
      const latencyMs = Math.round(performance.now() - started);

      const rootJson = rootRes.ok ? await rootRes.json() : {};
      const healthJson = healthRes.ok ? await healthRes.json() : {};
      const readyJson = readyRes.ok ? await readyRes.json() : {};

      setProbe({
        service: rootJson.service || "shortlink-k8s",
        version: healthJson.version || rootJson.version || "1.0.0",
        health: healthRes.ok ? healthJson.status || "ok" : `${healthRes.status}`,
        ready: readyRes.ok ? readyJson.status || "ready" : `${readyRes.status}`,
        backend: readyJson.backend || "unavailable",
        latencyMs,
        endpoints: Array.isArray(rootJson.endpoints) ? rootJson.endpoints : [],
        checking: false,
        error: null,
      });
    } catch {
      setProbe((prev) => ({
        ...prev,
        health: "unreachable",
        ready: "unreachable",
        checking: false,
        error: "Backend waking up or unreachable — retry in a few seconds.",
      }));
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void runProbes();
    }, 0);
    return () => clearTimeout(id);
  }, [runProbes]);

  const handleShorten = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setFormError("Enter a valid https:// URL.");
      return;
    }
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/shorten`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: normalized }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.detail?.[0]?.msg || data.detail || "Failed to shorten URL.");
        return;
      }

      const created: ShortLinkItem = {
        code: data.code,
        short_url: data.short_url,
        target_url: data.target_url,
        hits: 0,
      };
      setRecentLinks((prev) => [created, ...prev.filter((x) => x.code !== created.code)].slice(0, 6));
      setLookupResult(created);
      setLookupCode(created.code);
      setUrlInput("");
    } catch {
      setFormError("Network error calling POST /shorten.");
    } finally {
      setSubmitting(false);
    }
  };

  const fetchStats = async (codeToCheck: string) => {
    const clean = codeToCheck.trim().replace(/^.*\//, "");
    if (!clean) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      const res = await fetch(`${API_URL}/stats/${encodeURIComponent(clean)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.detail || `HTTP ${res.status}`);
        setLookupResult(null);
        return;
      }
      const item: ShortLinkItem = {
        code: data.code,
        short_url: `${API_URL}/${data.code}`,
        target_url: data.target_url,
        hits: data.hits,
      };
      setLookupResult(item);
      setRecentLinks((prev) =>
        prev.map((x) => (x.code === item.code ? { ...x, hits: item.hits } : x))
      );
    } catch {
      setLookupError("Failed to fetch stats.");
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCopy = async (text: string, code: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((curr) => (curr === code ? null : curr)), 1600);
  };

  const isHealthy = probe.health === "ok" && probe.ready === "ready";

  return (
    <main className="min-h-screen flex justify-center px-5 sm:px-8 py-14 sm:py-20">
      <div className="w-full max-w-[780px] flex flex-col space-y-14">
        {/* 01. Header & Live Probe Strip */}
        <header className="enter flex flex-col space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#E2E4E9]/45">
              {probe.service} · v{probe.version}
            </span>

            <button
              type="button"
              onClick={runProbes}
              disabled={probe.checking}
              className="inline-flex items-center gap-2 text-[11px] font-mono text-[#E2E4E9]/60 hover:text-[#E2E4E9] active:scale-[0.98] transition-all cursor-pointer"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  probe.checking
                    ? "bg-amber-400 animate-pulse"
                    : isHealthy
                      ? "bg-emerald-400"
                      : "bg-[#C43042]"
                }`}
              />
              <span>
                /health: {probe.health} · /ready: {probe.ready} ({probe.backend})
                {probe.latencyMs !== null ? ` · ${probe.latencyMs}ms` : ""}
              </span>
            </button>
          </div>

          <h1 className="text-[24px] sm:text-[28px] font-medium tracking-tight text-[#E2E4E9]">
            Shorten a URL, inspect its route.
          </h1>

          <p className="text-[14px] sm:text-[15px] text-[#E2E4E9]/60 leading-[1.7] max-w-[62ch]">
            Minimal client for{" "}
            <a
              href="https://github.com/tarunpandore/shortlink-k8s"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E2E4E9] border-b border-[#3A080E] hover:border-[#C43042] transition-colors"
            >
              shortlink-k8s
            </a>
            , backed by FastAPI, Redis on Kubernetes, and Render.
          </p>

          {probe.error && (
            <p className="text-[12px] font-mono text-[#C43042]">{probe.error}</p>
          )}
        </header>

        {/* 02. Primary Action: POST /shorten */}
        <section className="enter flex flex-col space-y-4">
          <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#E2E4E9]/40">
            POST /shorten
          </span>

          <form
            onSubmit={handleShorten}
            className="flex flex-col sm:flex-row gap-3 border-b border-[#E2E4E9]/15 pb-4 focus-within:border-[#E2E4E9]/45 transition-colors"
          >
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://tarunpandore.runs-on.dev"
              aria-label="Destination URL"
              className="flex-1 bg-transparent text-[15px] text-[#E2E4E9] placeholder:text-[#E2E4E9]/30 focus:outline-none font-mono"
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-[12px] font-mono uppercase tracking-wider bg-[#E2E4E9] text-[#0B0B0D] hover:bg-white active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer self-start sm:self-auto"
            >
              {submitting ? "Shortening..." : "Shorten →"}
            </button>
          </form>

          {formError && (
            <p className="text-[12px] font-mono text-[#C43042]">{formError}</p>
          )}
        </section>

        {/* 03. Redirect & Stats Inspector: GET /{code} & GET /stats/{code} */}
        <section className="enter flex flex-col space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#E2E4E9]/40">
              GET /stats/&#123;code&#125; &amp; GET /&#123;code&#125;
            </span>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchStats(lookupCode);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="code (e.g. 1DSJbQ)"
                aria-label="Short code lookup"
                className="w-36 bg-transparent border-b border-[#E2E4E9]/15 focus:border-[#E2E4E9]/45 text-[12px] font-mono text-[#E2E4E9] placeholder:text-[#E2E4E9]/30 py-1 focus:outline-none"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="text-[12px] font-mono text-[#E2E4E9]/70 hover:text-[#E2E4E9] active:scale-[0.98] transition-all cursor-pointer"
              >
                {lookupLoading ? "..." : "Inspect"}
              </button>
            </form>
          </div>

          {lookupError && (
            <p className="text-[12px] font-mono text-[#C43042]">{lookupError}</p>
          )}

          {lookupResult && (
            <div className="border-t border-b border-[#E2E4E9]/10 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col space-y-1 min-w-0">
                <div className="flex items-center gap-3">
                  <a
                    href={lookupResult.short_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[15px] font-mono text-[#E2E4E9] hover:text-white hover:-translate-y-0.5 transition-all truncate"
                  >
                    {lookupResult.short_url} ↗
                  </a>
                  <span className="text-[11px] font-mono text-[#E2E4E9]/45">
                    {lookupResult.hits} {lookupResult.hits === 1 ? "hit" : "hits"}
                  </span>
                </div>
                <span className="text-[12px] font-mono text-[#E2E4E9]/45 truncate">
                  → {lookupResult.target_url}
                </span>
              </div>

              <div className="flex items-center gap-4 shrink-0 text-[12px] font-mono">
                <button
                  type="button"
                  onClick={() => handleCopy(lookupResult.short_url, lookupResult.code)}
                  className="text-[#E2E4E9]/70 hover:text-[#E2E4E9] active:scale-[0.98] transition-all cursor-pointer"
                >
                  {copiedCode === lookupResult.code ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => fetchStats(lookupResult.code)}
                  className="text-[#E2E4E9]/70 hover:text-[#E2E4E9] active:scale-[0.98] transition-all cursor-pointer"
                >
                  Refresh hits
                </button>
              </div>
            </div>
          )}

          {recentLinks.length > 0 && (
            <div className="flex flex-col space-y-2.5 pt-2">
              <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#E2E4E9]/35">
                Session Links
              </span>
              {recentLinks.map((item) => (
                <div
                  key={item.code}
                  className="flex items-center justify-between gap-4 py-1.5 text-[13px] font-mono hover:-translate-y-0.5 transition-transform"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <a
                      href={item.short_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#E2E4E9] hover:text-white shrink-0"
                    >
                      /{item.code} ↗
                    </a>
                    <span className="text-[#E2E4E9]/40 truncate">{item.target_url}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-[12px] text-[#E2E4E9]/50">
                    <span>{item.hits} hits</span>
                    <button
                      type="button"
                      onClick={() => fetchStats(item.code)}
                      className="hover:text-[#E2E4E9] cursor-pointer"
                    >
                      ↻
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 04. Footer: API & Links */}
        <footer className="pt-4 border-t border-[#E2E4E9]/10 flex flex-wrap items-center justify-between gap-4 text-[12px] font-mono text-[#E2E4E9]/45">
          <span>
            API: {API_URL.replace(/^https?:\/\//, "")}
            {probe.endpoints.length > 0 ? ` · ${probe.endpoints.length} routes` : ""}
          </span>
          <div className="flex items-center gap-5">
            <a
              href={`${API_URL}/docs`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#E2E4E9] transition-colors"
            >
              OpenAPI /docs ↗
            </a>
            <a
              href="https://tarunpandore.runs-on.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#E2E4E9] transition-colors"
            >
              Portfolio ↗
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
