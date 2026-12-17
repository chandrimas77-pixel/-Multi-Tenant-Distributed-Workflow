import React from 'react';

export default function Sidebar({ workflows, activeId, onLoad, onNew, onDelete, loading }) {
  return (
    <aside className="wf-sidebar glass">
      <div className="wf-sidebar__header">
        <span>Saved workflows</span>
        <button className="link-btn" onClick={onNew}>
          + New
        </button>
      </div>
      <div className="wf-sidebar__list">
        {loading && <div className="wf-sidebar__empty">Loading…</div>}
        {!loading && workflows.length === 0 && (
          <div className="wf-sidebar__empty">
            None yet. Build one on the canvas and hit Save.
          </div>
        )}
        {workflows.map((w) => (
          <div
            key={w._id}
            className={`wf-item ${w._id === activeId ? 'is-active' : ''}`}
          >
            <button className="wf-item__main" onClick={() => onLoad(w._id)}>
              <span className={`wf-item__dot ${w.isValid ? 'dot-ok' : 'dot-bad'}`} />
              <span className="wf-item__name">{w.name}</span>
            </button>
            <button className="wf-item__delete" onClick={() => onDelete(w._id)} title="Delete">
              ×
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
}
