import React from "react";
import { useEffect, useState } from "react";
import { integrationBlueprint, portalStats, quickStart } from "../data/content";

interface HealthStatus {
  ok: boolean;
  service?: string;
  now?: string;
  openApiAvailable?: boolean;
  proxyConfigured?: boolean;
}

interface DocsMeta {
  title: string;
  version: string;
  description: string;
  counts: { paths: number; operations: number; tags: number };
  tags: string[];
  servers: Array<{ url: string; description: string }>;
  loadedAt: string;
}

export default function OverviewPage(): React.JSX.Element {
  const [meta, setMeta] = useState<DocsMeta | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadRuntime() {
      try {
        const [metaRes, healthRes] = await Promise.all([
          fetch("/docs/meta"),
          fetch("/health")
        ]);

        if (!mounted) {
          return;
        }

        if (metaRes.ok) {
          const metaJson = await metaRes.json();
          setMeta(metaJson);
        }

        if (healthRes.ok) {
          const healthJson: HealthStatus = await healthRes.json();
          setHealth(healthJson);
        }
      } catch {
        if (mounted) {
          setHealth({ ok: false });
        }
      }
    }

    loadRuntime();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="page-stack">
      <section className="hero">
        <h3>Build, integrate, and operate SmartRev at enterprise scale</h3>
        <p>
          Use this portal as the single source of truth for implementation standards, OpenAPI
          contracts, release governance, and operational runbooks.
        </p>
      </section>

      <section className="grid grid-four">
        {portalStats.map((stat) => (
          <article key={stat.label} className="tile stat">
            <p className="stat-label">{stat.label}</p>
            <p className="stat-value">{stat.value}</p>
            <p>{stat.detail}</p>
          </article>
        ))}
      </section>

      <section className="tile">
        <div className="section-heading">
          <h3>Runtime Status</h3>
          <span className={`badge ${health?.ok ? "success" : "warn"}`}>
            {health?.ok ? "Healthy" : "Degraded or Unknown"}
          </span>
        </div>
        <div className="grid grid-three compact">
          <div>
            <p className="meta-label">API Title</p>
            <p>{meta?.title || "Not loaded"}</p>
          </div>
          <div>
            <p className="meta-label">Version</p>
            <p>{meta?.version || "-"}</p>
          </div>
          <div>
            <p className="meta-label">Operations</p>
            <p>{meta?.counts?.operations ?? "-"}</p>
          </div>
        </div>
      </section>

      <section className="tile">
        <div className="section-heading">
          <h3>Quick Start</h3>
          <span className="badge neutral">Implementation</span>
        </div>
        <div className="grid grid-three">
          {quickStart.map((item) => (
            <article key={item.title} className="tile nested">
              <h4>{item.title}</h4>
              <p>{item.description}</p>
              <ul>
                {item.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="tile">
        <div className="section-heading">
          <h3>Integration Blueprint</h3>
          <span className="badge neutral">Reference</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>System</th>
                <th>Pattern</th>
                <th>Data Exchange</th>
              </tr>
            </thead>
            <tbody>
              {integrationBlueprint.map((row) => (
                <tr key={row.system}>
                  <td>{row.system}</td>
                  <td>{row.pattern}</td>
                  <td>{row.exchange}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
