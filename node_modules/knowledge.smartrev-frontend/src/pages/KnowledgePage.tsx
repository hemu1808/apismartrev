import React from "react";
import { useMemo, useState } from "react";
import { knowledgeArticles, operatingModel } from "../data/content";

interface Article {
  title: string;
  summary: string;
  domain: string;
  audience: string;
  keywords: string[];
}

function matchesQuery(article: Article, query: string): boolean {
  if (!query) {
    return true;
  }

  const haystack = [article.title, article.summary, article.domain, article.audience, ...article.keywords]
    .join(" ")
    .toLowerCase();

  return haystack.includes(query.toLowerCase());
}

export default function KnowledgePage(): React.JSX.Element {
  const [query, setQuery] = useState<string>("");

  const filteredArticles = useMemo(
    () => knowledgeArticles.filter((article) => matchesQuery(article, query)),
    [query]
  );

  return (
    <div className="page-stack">
      <section className="tile">
        <div className="section-heading">
          <h3>Knowledge Center</h3>
          <span className="badge neutral">{filteredArticles.length} articles</span>
        </div>
        <p>
          Business and technical guides for pricing strategy, promotion execution, integration
          design, and operations controls.
        </p>
        <label className="search-box" htmlFor="article-search">
          Search guides
          <input
            id="article-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try: pricing, rebate, security, salesforce"
          />
        </label>
      </section>

      <section className="grid grid-two">
        {filteredArticles.map((article) => (
          <article key={article.id} className="tile nested">
            <div className="section-heading">
              <h4>{article.title}</h4>
              <span className="badge neutral">{article.domain}</span>
            </div>
            <p>{article.summary}</p>
            <p className="meta-label">
              Audience: {article.audience} | Updated: {article.updated}
            </p>
            <ul>
              {article.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="tile">
        <div className="section-heading">
          <h3>Operating Model</h3>
          <span className="badge neutral">Governance</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Area</th>
                <th>Standard</th>
                <th>Owner</th>
                <th>Control</th>
              </tr>
            </thead>
            <tbody>
              {operatingModel.map((row) => (
                <tr key={row.area}>
                  <td>{row.area}</td>
                  <td>{row.standard}</td>
                  <td>{row.owner}</td>
                  <td>{row.controls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
