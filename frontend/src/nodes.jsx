import { Handle, Position } from '@xyflow/react';

export const ACTIONS = [
  { value: 'http', label: 'Call an API (HTTP)' },
  { value: 'email', label: 'Send an email' },
  { value: 'wait', label: 'Wait / delay' },
  { value: 'script', label: 'Run a script' },
];

const defaults = {
  start: { label: 'Start' },
  task: { label: 'New task', action: 'http' },
  condition: { label: 'Condition', expression: '' },
  end: { label: 'End' },
};

let counter = 0;
export function makeNode(type, position) {
  counter += 1;
  return { id: `${type}-${Date.now().toString(36)}-${counter}`, type, position, data: { ...defaults[type] } };
}

function Box({ kind, title, selected, errors, children }) {
  const bad = errors && errors.length > 0;
  return (
    <div className={`node ${kind} ${selected ? 'selected' : ''} ${bad ? 'bad' : ''}`} title={bad ? errors.join('\n') : ''}>
      <div className="node-title">{title}</div>
      {children}
      {bad && <div className="node-err">⚠ {errors[0]}{errors.length > 1 ? ` (+${errors.length - 1})` : ''}</div>}
    </div>
  );
}

export function StartNode({ data, selected }) {
  return (
    <Box kind="start" title="▶ Start" selected={selected} errors={data.errors}>
      <Handle type="source" position={Position.Bottom} />
    </Box>
  );
}

export function TaskNode({ data, selected }) {
  const action = ACTIONS.find((a) => a.value === data.action);
  return (
    <Box kind="task" title={data.label || '(no name)'} selected={selected} errors={data.errors}>
      <Handle type="target" position={Position.Top} />
      <div className="node-sub">{action ? action.label : 'No action'}</div>
      <Handle type="source" position={Position.Bottom} />
    </Box>
  );
}

export function ConditionNode({ data, selected }) {
  return (
    <Box kind="condition" title={`◆ ${data.label || 'Condition'}`} selected={selected} errors={data.errors}>
      <Handle type="target" position={Position.Top} />
      <div className="node-sub">{data.expression || 'No rule yet'}</div>
      <div className="branches"><span className="yes">TRUE</span><span className="no">FALSE</span></div>
      <Handle id="true" type="source" position={Position.Bottom} style={{ left: '25%' }} />
      <Handle id="false" type="source" position={Position.Bottom} style={{ left: '75%' }} />
    </Box>
  );
}

export function EndNode({ data, selected }) {
  return (
    <Box kind="end" title="■ End" selected={selected} errors={data.errors}>
      <Handle type="target" position={Position.Top} />
    </Box>
  );
}

export const nodeTypes = { start: StartNode, task: TaskNode, condition: ConditionNode, end: EndNode };
