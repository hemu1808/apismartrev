import React from "react";
import { useEffect, useState } from "react";
import { RedocStandalone } from "redoc";

interface DocsMeta {
  title: string;
  version: string;
  description: string;
  counts: { paths: number; operations: number; tags: number };
  tags: string[];
  servers: Array<{ url: string; description: string }>;
  loadedAt: string;
}

export default function ApiDocsPage(): React.JSX.Element {
  const [meta, setMeta] = useState<DocsMeta | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadMeta() {
      try {
        const response = await fetch("/docs/meta");
        if (!mounted || !response.ok) {
          return;
        }
        const data: DocsMeta = await response.json();
        setMeta(data);
      } catch {
        if (mounted) {
          setMeta(null);
        }
      }
    }

    loadMeta();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="page-stack">
      <section className="tile">
        <div className="section-heading">
          <h3>API Reference</h3>
          <span className="badge neutral">OpenAPI 3.0</span>
        </div>
        <p>
          Contract-first documentation generated from the OpenAPI source. Use tags to navigate by
          business domain.
        </p>
        <div className="grid grid-three compact">
          <div>
            <p className="meta-label">Title</p>
            <p>{meta?.title || "SmartRev Public API"}</p>
          </div>
          <div>
            <p className="meta-label">Version</p>
            <p>{meta?.version || "-"}</p>
          </div>
          <div>
            <p className="meta-label">Path Count</p>
            <p>{meta?.counts?.paths ?? "-"}</p>
          </div>
        </div>
      </section>

      <section className="tile api-wrapper">
        <RedocStandalone
          specUrl="/docs/openapi/v1"
          options={{
            hideDownloadButton: false,
            nativeScrollbars: true,
            expandResponses: "200,201",
            theme: {
              typography: {
                fontFamily: "Sora, Avenir Next, Segoe UI, sans-serif",
                headings: {
                  fontFamily: "Sora, Avenir Next, Segoe UI, sans-serif"
                }
              },
              colors: {
                primary: {
                  main: "#005f73"
                },
                success: {
                  main: "#2a9d8f"
                }
              }
            }
          }}
        />
      </section>
    </div>
  );
}
