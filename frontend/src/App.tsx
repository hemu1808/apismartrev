import React, { Suspense, lazy } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";

const OverviewPage = lazy(() => import("./pages/OverviewPage"));
const KnowledgePage = lazy(() => import("./pages/KnowledgePage"));
const ApiDocsPage = lazy(() => import("./pages/ApiDocsPage"));
const ScriptApiReference = lazy(() => import("./pages/ScriptApiReference"));
const ReleaseNotesPage = lazy(() => import("./pages/ReleaseNotesPage"));

interface NavItem {
  to: string;
  label: string;
}

const navItems: NavItem[] = [
  { to: "/overview", label: "Overview" },
  { to: "/knowledge", label: "Knowledge" },
  { to: "/api-docs", label: "REST API Reference" },
  { to: "/script-api", label: "Script API Reference" },
  { to: "/release-notes", label: "Release Notes" }
];

// Analytics tracking
const useAnalytics = () => {
  const location = useLocation();

  React.useEffect(() => {
    // Track page views
    fetch("/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "page_view",
        properties: {
          page: location.pathname,
          referrer: document.referrer
        },
        sessionId: sessionStorage.getItem("sessionId") || Math.random().toString(36)
      })
    }).catch(() => {
      // Silently fail if analytics is unavailable
    });
  }, [location]);
};

export default function App(): React.JSX.Element {
  useAnalytics();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <p className="brand-mark">Knowledge.SmartRev</p>
          <h1>Developer Portal</h1>
          <p className="brand-subtitle">Product docs, API contracts, and integration playbooks</p>
        </div>
        <nav className="nav">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <section className="sidebar-panel">
          <h2>Need Access?</h2>
          <p>Request production API credentials and onboarding from the platform team.</p>
          <code>support@smartreviq.com</code>
        </section>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <p className="topbar-label">Knowledge.SmartRev API and Knowledge Hub</p>
            <h2>Enterprise Revenue Management Documentation</h2>
          </div>
          <div className="topbar-meta">
            <span className="pill">Environment: Sandbox</span>
            <span className="pill">Updated: 2026-02-16</span>
          </div>
        </header>

        <section className="main-content">
          <Suspense fallback={<div className="tile loading">Loading documentation view...</div>}>
            <Routes>
              <Route path="/" element={<Navigate to="/overview" replace />} />
              <Route path="/overview" element={<OverviewPage />} />
              <Route path="/knowledge" element={<KnowledgePage />} />
              <Route path="/api-docs" element={<ApiDocsPage />} />
              <Route path="/script-api" element={<ScriptApiReference />} />
              <Route path="/release-notes" element={<ReleaseNotesPage />} />
            </Routes>
          </Suspense>
        </section>
      </main>
    </div>
  );
}
