import React, { useEffect, useState } from "react";
import "./styles.css";

interface ScriptApiData {
  title: string;
  description: string;
  overview: {
    description: string;
    types: { type: string; uses: string; purpose: string }[];
    warning: string;
  };
  sections: {
    id: string;
    title: string;
    content?: string;
    methods?: {
      name: string;
      description: string;
      code?: string;
      table?: { col1: string; col2: string; col3: string }[];
    }[];
  }[];
}

export default function ScriptApiReference(): React.JSX.Element {
  const [data, setData] = useState<ScriptApiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<string>("");

  useEffect(() => {
    fetch("http://localhost:4000/docs/script-api")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load Script API data");
        return res.json();
      })
      .then((json) => {
        setData(json);
        setLoading(false);
        if (json.sections && json.sections.length > 0) {
          setActiveSection(json.sections[0].id);
        }
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const sections = document.querySelectorAll("section[id]");
      let currentSectionId = activeSection;

      sections.forEach((section) => {
        const sectionTop = section.getBoundingClientRect().top;
        // Adjust the offset for when a section is considered "active"
        if (sectionTop <= 150 && sectionTop >= -section.clientHeight) {
          currentSectionId = section.getAttribute("id") || "";
        }
      });
      if (currentSectionId !== activeSection) {
        setActiveSection(currentSectionId);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [activeSection]);

  const scrollToSection = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    const target = document.getElementById(id);
    if (target) {
      window.scrollTo({
        top: target.offsetTop - 80, // Offset for top header if any
        behavior: "smooth"
      });
      setActiveSection(id);
    }
  };

  if (loading) {
    return <div className="tile loading fade-in">Loading Script API Reference...</div>;
  }

  if (error || !data) {
    return (
      <div className="tile error-tile fade-in">
        <h3>Unable to load documentation</h3>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="script-api-layout fade-in">
      <aside className="script-api-sidebar">
        <h4 className="sidebar-title">Table of Contents</h4>
        <nav className="toc-nav">
          <a
            href="#overview"
            className={`toc-link ${activeSection === "overview" ? "active" : ""}`}
            onClick={(e) => scrollToSection(e, "overview")}
          >
            Overview
          </a>
          {data.sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className={`toc-link ${activeSection === section.id ? "active" : ""}`}
              onClick={(e) => scrollToSection(e, section.id)}
            >
              {section.title}
            </a>
          ))}
        </nav>
      </aside>

      <div className="script-api-main">
        <header className="script-api-header">
          <h1 className="gradient-text">{data.title}</h1>
          <p className="lead">{data.description}</p>
        </header>

        <section id="overview" className="doc-section glass-panel">
          <h2>Overview</h2>
          <p>{data.overview.description}</p>
          <div className="table-responsive styled-table-container">
            <table className="styled-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Uses</th>
                  <th>Purpose</th>
                </tr>
              </thead>
              <tbody>
                {data.overview.types.map((type, i) => (
                  <tr key={i}>
                    <td><span className="badge badge-primary">{type.type}</span></td>
                    <td><code className="inline-code">{type.uses}</code></td>
                    <td>{type.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="warning-callout">
            <strong>⚠ Warning:</strong> {data.overview.warning}
          </div>
        </section>

        {data.sections.map((section) => (
          <section key={section.id} id={section.id} className="doc-section glass-panel">
            <h2 className="section-title">{section.title}</h2>
            {section.content && <p className="section-content doc-text">{section.content}</p>}
            
            {section.methods?.map((method, idx) => (
              <div key={idx} className="method-card">
                <h3 className="method-name highlight">{method.name}</h3>
                <p className="method-desc doc-text">{method.description}</p>
                
                {method.table && method.table.length > 0 && (
                  <div className="table-responsive">
                    <table className="styled-table method-table">
                      <thead>
                        <tr>
                          <th>Parameter / Option</th>
                          <th>Type / Example</th>
                          <th>Description</th>
                        </tr>
                      </thead>
                      <tbody>
                        {method.table.map((row, rIdx) => (
                          <tr key={rIdx}>
                            <td><strong>{row.col1}</strong></td>
                            <td><span className="type-badge">{row.col2}</span></td>
                            <td>{row.col3 || ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                
                {method.code && (
                  <div className="code-block-wrapper">
                    <pre className="custom-code-block">
                      <code>{method.code}</code>
                    </pre>
                  </div>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
