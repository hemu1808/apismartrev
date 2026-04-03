import React from "react";
import { releaseNotes } from "../data/content";

export default function ReleaseNotesPage(): React.JSX.Element {
  return (
    <div className="page-stack">
      <section className="tile">
        <div className="section-heading">
          <h3>Release Notes</h3>
          <span className="badge neutral">Versioned changes</span>
        </div>
        <p>
          Track feature delivery, reliability updates, and security improvements across SmartRev API
          releases.
        </p>
      </section>

      <section className="timeline">
        {releaseNotes.map((note) => (
          <article key={`${note.version}-${note.date}`} className="timeline-item">
            <div className="timeline-dot" />
            <div className="tile nested">
              <div className="section-heading">
                <h4>
                  {note.version} | {note.title}
                </h4>
                <span className="badge neutral">{note.category}</span>
              </div>
              <p className="meta-label">Released: {note.date}</p>
              <p>{note.details}</p>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
