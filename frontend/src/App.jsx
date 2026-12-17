import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap,
  addEdge, useNodesState, useEdgesState, MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { nodeTypes, makeNode, ACTIONS } from './nodes.jsx';
import { validateGraph, wouldCreateCycle } from './graph/validate.js';
import Login from './components/Login.jsx';
import Sidebar from './components/Sidebar.jsx';
import Toast from './components/Toast.jsx';
import {
  getStoredApiKey, storeApiKey, clearStoredApiKey,
  listWorkflows, getWorkflow, createWorkflow, updateWorkflow, deleteWorkflow,
} from './api.js';

const arrow = { type: MarkerType.ArrowClosed };

const toEdge = (e) => ({
  id: e.id,
  source: e.source,
  target: e.target,
  sourceHandle: e.sourceHandle || undefined,
  type: 'smoothstep',
  markerEnd: arrow,
  label: e.sourceHandle ? e.sourceHandle.toUpperCase() : undefined,
  className: e.sourceHandle || undefined,
});

const sample = () => ({
  nodes: [
    { id: 's', type: 'start', position: { x: 250, y: 0 }, data: { label: 'Start' } },
    { id: 't1', type: 'task', position: { x: 220, y: 110 }, data: { label: 'Check order', action: 'http' } },
    { id: 'c', type: 'condition', position: { x: 210, y: 240 }, data: { label: 'Big order?', expression: 'order.amount > 100' } },
    { id: 't2', type: 'task', position: { x: 60, y: 400 }, data: { label: 'Manual approval', action: 'email' } },
    { id: 't3', type: 'task', position: { x: 380, y: 400 }, data: { label: 'Auto approve', action: 'script' } },
    { id: 'e', type: 'end', position: { x: 270, y: 540 }, data: { label: 'End' } },
  ],
  edges: [
    { id: 'e1', source: 's', target: 't1' },
    { id: 'e2', source: 't1', target: 'c' },
    { id: 'e3', source: 'c', target: 't2', sourceHandle: 'true' },
    { id: 'e4', source: 'c', target: 't3', sourceHandle: 'false' },
    { id: 'e5', source: 't2', target: 'e' },
    { id: 'e6', source: 't3', target: 'e' },
  ].map(toEdge),
});

function storageKeyFor(workflowId) {
  return `dag-canvas-v1:${workflowId || 'draft'}`;
}

function loadInitial(workflowId, fallbackGraph) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKeyFor(workflowId)));
    if (saved && Array.isArray(saved.nodes) && Array.isArray(saved.edges)) return saved;
  } catch { /* ignore: use fallback */ }
  return fallbackGraph || sample();
}

// ---------------------------------------------------------------------
// Canvas — this is the team's original DAG editor, unchanged in behavior.
// Only additions: workflowId/initialGraph props (so it can load a workflow
// chosen from the sidebar) and an onSave callback (so "Save" also persists
// to MongoDB, not just localStorage).
// ---------------------------------------------------------------------
function Canvas({ workflowId, workflowName, initialGraph, onSave, saveStatus }) {
  const initial = useRef(loadInitial(workflowId, initialGraph)).current;
  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const [showReport, setShowReport] = useState(false);
  const fileRef = useRef(null);

  const report = useMemo(() => validateGraph(nodes, edges), [nodes, edges]);

  const displayNodes = useMemo(
    () => nodes.map((n) => ({ ...n, data: { ...n.data, errors: report.byNode[n.id] || [] } })),
    [nodes, report]
  );

  useEffect(() => {
    try { localStorage.setItem(storageKeyFor(workflowId), JSON.stringify({ nodes, edges })); } catch { /* ignore */ }
  }, [nodes, edges, workflowId]);

  const isValidConnection = useCallback((c) => {
    const src = nodes.find((n) => n.id === c.source);
    const tgt = nodes.find((n) => n.id === c.target);
    if (!src || !tgt) return false;
    if (c.source === c.target) return false;
    if (tgt.type === 'start' || src.type === 'end') return false;
    const handle = c.sourceHandle || null;
    if (edges.some((e) => e.source === c.source && e.target === c.target && (e.sourceHandle || null) === handle)) return false;
    if (src.type === 'condition' && edges.some((e) => e.source === c.source && e.sourceHandle === c.sourceHandle)) return false;
    if (wouldCreateCycle(edges, c.source, c.target)) return false;
    return true;
  }, [nodes, edges]);

  const onConnect = useCallback((c) => {
    setEdges((eds) => addEdge(toEdge({ ...c, id: `e-${Date.now().toString(36)}` }), eds));
  }, [setEdges]);

  const addNode = (type) => {
    const position = { x: 80 + Math.random() * 300, y: 60 + Math.random() * 300 };
    setNodes((ns) => ns.concat(makeNode(type, position)));
  };

  const selected = nodes.find((n) => n.selected);
  const updateData = (patch) =>
    setNodes((ns) => ns.map((n) => (n.id === selected.id ? { ...n, data: { ...n.data, ...patch } } : n)));

  const exportJson = () => {
    if (!report.valid) { setShowReport(true); return; }
    const payload = {
      version: 1,
      nodes: nodes.map(({ id, type, position, data }) => ({ id, type, position, data })),
      edges: edges.map(({ id, source, target, sourceHandle }) => ({ id, source, target, branch: sourceHandle || null })),
      executionOrder: report.order,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'workflow.json'; a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error('bad file');
      setNodes(data.nodes.map(({ id, type, position, data: d }) => ({ id, type, position, data: d })));
      setEdges(data.edges.map((e) => toEdge({ id: e.id, source: e.source, target: e.target, sourceHandle: e.branch })));
    } catch {
      alert('This file is not a valid workflow.');
    }
  };

  const clearAll = () => {
    if (!window.confirm('Remove everything from the canvas?')) return;
    setNodes([]); setEdges([]);
  };

  return (
    <div className="app">
      <header className="toolbar">
        <strong className="brand">{workflowName || 'Untitled workflow'}</strong>
        <div className="group">
          <button onClick={() => addNode('start')}>+ Start</button>
          <button onClick={() => addNode('task')}>+ Task</button>
          <button onClick={() => addNode('condition')}>+ Condition</button>
          <button onClick={() => addNode('end')}>+ End</button>
        </div>
        <div className="group">
          <button onClick={() => setShowReport((v) => !v)} className={report.valid ? 'ok' : 'warn'}>
            {report.valid ? '✓ Valid' : `⚠ ${report.errors.length} problem${report.errors.length > 1 ? 's' : ''}`}
          </button>
          <button onClick={exportJson} disabled={!report.valid} title={report.valid ? '' : 'Fix the problems first'}>Export JSON</button>
          <button onClick={() => fileRef.current.click()}>Import</button>
          <button onClick={() => {
            const s = sample();
            setNodes(s.nodes);
            setEdges(s.edges);
          }}>Example</button>
          <button onClick={clearAll}>Clear</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={importJson} />
        </div>
        <div className="group group--save">
          <span className="save-status">{saveStatus}</span>
          <button className="save-btn" onClick={() => onSave(nodes, edges, report)}>
            Save to cloud
          </button>
        </div>
      </header>

      <div className="main">
        <div className="canvas">
          <ReactFlow
            nodes={displayNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            fitView
            deleteKeyCode={['Backspace', 'Delete']}
          >
            <Background gap={20} />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
          <div className="hint">Drag from a dot to another step to connect. Loops, duplicate and wrong arrows are blocked.</div>
        </div>

        <aside className="panel">
          {showReport && (
            <section>
              <h3>Check result</h3>
              {report.valid ? (
                <p className="good">All good. Run order: {report.order.map((id) => nodes.find((n) => n.id === id)?.data.label || id).join(' → ')}</p>
              ) : (
                <ul className="errors">
                  {report.errors.map((er, i) => {
                    const node = nodes.find((n) => n.id === er.nodeId);
                    return <li key={i}>{node ? <b>{node.data.label || node.type}: </b> : null}{er.message}</li>;
                  })}
                </ul>
              )}
            </section>
          )}

          <section>
            <h3>Selected step</h3>
            {!selected && <p className="muted">Click a step to edit it.</p>}
            {selected && (
              <div className="form">
                <label>Name
                  <input value={selected.data.label || ''} onChange={(e) => updateData({ label: e.target.value })} />
                </label>
                {selected.type === 'task' && (
                  <label>Action
                    <select value={selected.data.action || ''} onChange={(e) => updateData({ action: e.target.value })}>
                      <option value="">Choose…</option>
                      {ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                    </select>
                  </label>
                )}
                {selected.type === 'condition' && (
                  <label>Rule (true or false)
                    <input placeholder="order.amount > 100" value={selected.data.expression || ''} onChange={(e) => updateData({ expression: e.target.value })} />
                  </label>
                )}
                <p className="muted">Press Delete to remove the step.</p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// AppRoot — new: auth gate, sidebar of saved workflows, topbar, and the
// MongoDB wiring. The canvas above stays the single source of truth for
// DAG editing; this layer only loads/saves it.
// ---------------------------------------------------------------------
export default function AppRoot() {
  const [apiKey, setApiKey] = useState(getStoredApiKey());
  const [workflows, setWorkflows] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [activeName, setActiveName] = useState('Untitled workflow');
  const [activeGraph, setActiveGraph] = useState(null); // null = use localStorage draft
  const [saveStatus, setSaveStatus] = useState('');
  const [toast, setToast] = useState(null);
  const [canvasKey, setCanvasKey] = useState(0); // bump to remount Canvas on load/new

  const pushToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 2600);
  };

  const refreshList = useCallback(async () => {
    if (!apiKey) return;
    setLoadingList(true);
    try {
      const list = await listWorkflows(apiKey);
      setWorkflows(list);
    } catch (err) {
      if (err?.response?.status === 401) {
        pushToast('That API key was rejected.', 'error');
        clearStoredApiKey();
        setApiKey('');
      } else {
        pushToast('Backend not reachable — is the API running?', 'error');
      }
    } finally {
      setLoadingList(false);
    }
  }, [apiKey]);

  useEffect(() => { refreshList(); }, [refreshList]);

  const handleAuthenticated = (key) => {
    storeApiKey(key);
    setApiKey(key);
  };

  const handleLogout = () => {
    clearStoredApiKey();
    setApiKey('');
    setWorkflows([]);
    setActiveId(null);
  };

  const handleNew = () => {
    try { localStorage.removeItem(storageKeyFor(null)); } catch { /* ignore */ }
    setActiveId(null);
    setActiveName('Untitled workflow');
    setActiveGraph(sample());
    setSaveStatus('');
    setCanvasKey((k) => k + 1);
  };

  const handleLoad = async (id) => {
    try {
      const wf = await getWorkflow(apiKey, id);
      setActiveId(wf._id);
      setActiveName(wf.name);
      setActiveGraph({
        nodes: wf.nodes,
        edges: wf.edges.map((e) => toEdge({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle })),
      });
      setSaveStatus('Loaded from cloud');
      setCanvasKey((k) => k + 1);
    } catch {
      pushToast('Could not load that workflow.', 'error');
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteWorkflow(apiKey, id);
      if (id === activeId) handleNew();
      refreshList();
    } catch {
      pushToast('Delete failed.', 'error');
    }
  };

  const handleSave = async (nodes, edges, report) => {
    const rawEdges = edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle || null }));
    const rawNodes = nodes.map(({ id, type, position, data }) => ({ id, type, position, data }));
    const name = window.prompt('Workflow name:', activeName) || activeName;
    setActiveName(name);
    setSaveStatus('Saving…');
    try {
      const payload = { name, nodes: rawNodes, edges: rawEdges };
      const saved = activeId
        ? await updateWorkflow(apiKey, activeId, payload)
        : await createWorkflow(apiKey, payload);
      setActiveId(saved._id);
      setSaveStatus(saved.isValid ? 'Saved ✓' : `Saved (⚠ ${saved.errors?.length || 0} issues)`);
      pushToast('Workflow saved to MongoDB.', 'success');
      refreshList();
    } catch (err) {
      setSaveStatus('Save failed');
      pushToast(err?.response?.data?.error || 'Save failed.', 'error');
    }
  };

  if (!apiKey) {
    return <Login onAuthenticated={handleAuthenticated} pushToast={pushToast} />;
  }

  return (
    <div className="shell">
      <header className="shell-topbar glass">
        <div className="shell-topbar__brand">
          <span className="brand-dot" />
          Workflow Canvas
        </div>
        <button className="link-btn" onClick={handleLogout}>
          Switch workspace
        </button>
      </header>

      <div className="shell-body">
        <Sidebar
          workflows={workflows}
          activeId={activeId}
          onLoad={handleLoad}
          onNew={handleNew}
          onDelete={handleDelete}
          loading={loadingList}
        />
        <div className="shell-canvas">
          <ReactFlowProvider>
            <Canvas
              key={canvasKey}
              workflowId={activeId}
              workflowName={activeName}
              initialGraph={activeGraph}
              onSave={handleSave}
              saveStatus={saveStatus}
            />
          </ReactFlowProvider>
        </div>
      </div>

      <Toast toast={toast} />
    </div>
  );
}
