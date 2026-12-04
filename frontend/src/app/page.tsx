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
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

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
      setRecentLinks((prev) =>
        [created, ...prev.filter((x) => x.code !== created.code)].slice(0, 5)
      );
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
    <div className="min-h-screen flex flex-col justify-between px-5 sm:px-8 lg:px-12 py-8 sm:py-10 max-w-[1040px] mx-auto">
      {/* Top Bar */}
      <header className="enter flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E4E2DC]">
        <div className="flex items-center gap-3">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D4ED8]" />
          <span className="font-semibold tracking-tight text-[16px] text-[#111318]">
            shortlink
          </span>
          <span className="text-[12px] font-mono text-[#5E6470]">v{probe.version}</span>
        </div>

        <button
          type="button"
          onClick={runProbes}
          disabled={probe.checking}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#E4E2DC] hover:border-[#1D4ED8]/50 text-[11px] font-mono text-[#5E6470] hover:text-[#111318] active:scale-[0.98] transition-all cursor-pointer"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              probe.checking
                ? "bg-amber-500 animate-pulse"
                : isHealthy
                  ? "bg-[#1D4ED8]"
                  : "bg-red-600"
            }`}
          />
          <span>
            {probe.health}/{probe.ready} · {probe.backend}
            {probe.latencyMs !== null ? ` · ${probe.latencyMs}ms` : ""}
          </span>
        </button>
      </header>

      {/* Main Two-Column Workbench */}
      <main className="py-10 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: Shorten Form & Output */}
        <section className="enter lg:col-span-7 flex flex-col space-y-8">
          <div className="space-y-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#1D4ED8]">
              URL Shortener · FastAPI + Redis
            </span>
            <h1 className="text-[32px] sm:text-[40px] font-semibold tracking-tight leading-[1.1] text-[#111318]">
              Short links with live route inspection.
            </h1>
            <p className="text-[15px] text-[#5E6470] leading-[1.65] max-w-[48ch]">
              Create a 6-character redirect link via <code className="font-mono text-[#111318]">POST /shorten</code> and verify hits in real time.
            </p>
          </div>

          <form
            onSubmit={handleShorten}
            className="bg-white border border-[#E4E2DC] rounded-xl p-2 flex flex-col sm:flex-row gap-2 shadow-[0_1px_2px_rgba(17,19,24,0.04)] focus-within:border-[#1D4ED8] transition-colors"
          >
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/docs/release-notes"
              aria-label="Destination URL"
              className="flex-1 bg-transparent px-3 py-2.5 text-[14px] text-[#111318] placeholder:text-[#5E6470]/50 focus:outline-none font-mono"
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg text-[13px] font-medium bg-[#1D4ED8] text-white hover:bg-[#1E40AF] active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer shrink-0"
            >
              {submitting ? "Creating..." : "Shorten URL"}
            </button>
          </form>

          {formError && (
            <p className="text-[12px] font-mono text-red-600">{formError}</p>
          )}
          {probe.error && (
            <p className="text-[12px] font-mono text-amber-700">{probe.error}</p>
          )}

          {lookupResult && (
            <div className="bg-white border border-[#E4E2DC] rounded-xl p-5 flex flex-col space-y-3 shadow-[0_1px_2px_rgba(17,19,24,0.04)]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5E6470]">
                  Active Route
                </span>
                <span className="text-[12px] font-mono px-2.5 py-0.5 rounded-full bg-[#1D4ED8]/10 text-[#1D4ED8] font-medium">
                  {lookupResult.hits} {lookupResult.hits === 1 ? "hit" : "hits"}
                </span>
              </div>

              <a
                href={lookupResult.short_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[17px] font-mono font-medium text-[#1D4ED8] hover:underline break-all"
              >
                {lookupResult.short_url} ↗
              </a>

              <p className="text-[12px] font-mono text-[#5E6470] truncate">
                → {lookupResult.target_url}
              </p>

              <div className="pt-2 flex items-center gap-4 text-[12px] font-mono">
                <button
                  type="button"
                  onClick={() => handleCopy(lookupResult.short_url, lookupResult.code)}
                  className="px-3 py-1.5 rounded-md border border-[#E4E2DC] hover:border-[#1D4ED8] text-[#111318] active:scale-[0.98] transition-all cursor-pointer"
                >
                  {copiedCode === lookupResult.code ? "Copied!" : "Copy link"}
                </button>
                <button
                  type="button"
                  onClick={() => fetchStats(lookupResult.code)}
                  className="px-3 py-1.5 rounded-md border border-[#E4E2DC] hover:border-[#1D4ED8] text-[#5E6470] hover:text-[#111318] active:scale-[0.98] transition-all cursor-pointer"
                >
                  Refresh stats
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Code Inspector, Session Links & Endpoints */}
        <aside className="enter lg:col-span-5 flex flex-col space-y-6">
          <div className="bg-white border border-[#E4E2DC] rounded-xl p-5 flex flex-col space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5E6470]">
              Inspect Code · GET /stats/&#123;code&#125;
            </span>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchStats(lookupCode);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="e.g. 1DSJbQ"
                aria-label="Short code lookup"
                className="flex-1 bg-[#F8F7F4] border border-[#E4E2DC] focus:border-[#1D4ED8] rounded-lg px-3 py-2 text-[13px] font-mono text-[#111318] placeholder:text-[#5E6470]/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="px-3.5 py-2 rounded-lg text-[12px] font-mono bg-[#111318] text-white hover:bg-[#1D4ED8] active:scale-[0.98] transition-all cursor-pointer"
              >
                {lookupLoading ? "..." : "Lookup"}
              </button>
            </form>

            {lookupError && (
              <p className="text-[12px] font-mono text-red-600">{lookupError}</p>
            )}
          </div>

          {recentLinks.length > 0 && (
            <div className="bg-white border border-[#E4E2DC] rounded-xl p-5 flex flex-col space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5E6470]">
                Session Links
              </span>
              <div className="divide-y divide-[#E4E2DC]">
                {recentLinks.map((item) => (
                  <div
                    key={item.code}
                    className="py-2.5 flex items-center justify-between gap-3 text-[12px] font-mono"
                  >
                    <div className="min-w-0">
                      <a
                        href={item.short_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1D4ED8] hover:underline block"
                      >
                        /{item.code} ↗
                      </a>
                      <span className="text-[#5E6470] truncate block">
                        {item.target_url}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => fetchStats(item.code)}
                      className="shrink-0 text-[#5E6470] hover:text-[#111318] cursor-pointer"
                    >
                      {item.hits} ↻
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E4E2DC] rounded-xl p-5 flex flex-col space-y-2.5">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5E6470]">
              API Routes (GET /)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(probe.endpoints.length > 0
                ? probe.endpoints
                : ["GET /health", "GET /ready", "POST /shorten", "GET /{code}", "GET /stats/{code}"]
              ).map((ep) => (
                <span
                  key={ep}
                  className="text-[11px] font-mono px-2 py-1 rounded bg-[#F8F7F4] border border-[#E4E2DC] text-[#111318]"
                >
                  {ep}
                </span>
              ))}
            </div>
          </div>
        </aside>
      </main>

      {/* Footer */}
      <footer className="pt-6 border-t border-[#E4E2DC] flex flex-wrap items-center justify-between gap-4 text-[12px] font-mono text-[#5E6470]">
        <span>Backend: {API_URL.replace(/^https?:\/\//, "")}</span>
        <div className="flex items-center gap-5">
          <a
            href={`${API_URL}/docs`}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#1D4ED8] transition-colors"
          >
            OpenAPI /docs ↗
          </a>
          <a
            href="https://github.com/tarunpandore/shortlink-k8s"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#1D4ED8] transition-colors"
          >
            GitHub ↗
          </a>
        </div>
      </footer>
    </div>
  );
}
