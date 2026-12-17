# Visual DAG Workflow Canvas Architecture

## 1. Introduction

This document describes the architecture of the visual workflow canvas for the Distributed Workflow and Saga Orchestration Engine.

Users build a workflow by drawing steps and arrows on a canvas. The workflow is a DAG (Directed Acyclic Graph): a set of steps connected by one-way arrows, where you can never walk in a circle.

The canvas must support three things:

1. Node validation
2. Conditional branching
3. Loop detection

It must also work with the multi-tenant design in `001-multi-tenant-database-isolation.md`.

## 2. Requirements

- Users can add, move, connect, edit and delete steps.
- Every step is checked, and wrong steps are shown clearly.
- A Condition step has a TRUE path and a FALSE path.
- A loop must never be saved.
- The saved workflow is plain JSON that the Node.js backend can read and run.
- One tenant must never see or change another tenant's workflows.

## 3. Strategy A: Use a Graph Library (React Flow)

React Flow is a React library that draws nodes and arrows, and handles dragging, zooming and connecting.

### Advantages
- Fast to build and well tested.
- Custom node types are just React components.
- Built-in zoom, mini map and keyboard delete.
- Gives a hook to block a connection while the user drags it.

### Disadvantages
- Depends on a third-party library.
- Validation rules are not included. We must write them.

## 4. Strategy B: Build the Canvas from Scratch (SVG / HTML Canvas)

We draw the nodes and arrows ourselves.

### Advantages
- Full control over every pixel and behaviour.
- No library dependency.

### Disadvantages
- Much more work: dragging, zooming, arrow routing, selection, touch support.
- More bugs and slower delivery.
- Does not make the workflow engine better. The value is in the rules, not in drawing.

## 5. Comparative Analysis

| Criteria | React Flow | Custom Canvas |
|---|---|---|
| Development time | Short | Long |
| Custom node types | Easy | Manual |
| Zoom, pan, mini map | Included | Must build |
| Connection control | Built-in hook | Must build |
| Risk of bugs | Lower | Higher |
| Control | Medium | Full |

## 6. Decision

Use **React Flow** for drawing, and write our own **validation module** in plain JavaScript (`validate.js`).

The validation module has no React code. This lets the backend use the exact same rules.

## 7. Node Types

| Type | Purpose | Rules |
|---|---|---|
| Start | Where the workflow begins | Exactly one. No incoming arrow. At least one outgoing arrow. |
| Task | One action (call an API, send an email, wait, run a script) | Needs a name and an action. Needs an outgoing arrow. |
| Condition | An if / else decision | Needs a rule. Needs exactly one TRUE arrow and one FALSE arrow. |
| End | Where a path finishes | At least one. No outgoing arrow. |

## 8. Graph Data Model

The workflow is saved as JSON:

```json
{
  "nodes": [
    { "id": "s",  "type": "start", "data": { "label": "Start" } },
    { "id": "c",  "type": "condition", "data": { "label": "Big order?", "expression": "order.amount > 100" } },
    { "id": "t1", "type": "task", "data": { "label": "Manual approval", "action": "email" } },
    { "id": "e",  "type": "end", "data": { "label": "End" } }
  ],
  "edges": [
    { "id": "e1", "source": "s", "target": "c", "branch": null },
    { "id": "e2", "source": "c", "target": "t1", "branch": "true" },
    { "id": "e3", "source": "c", "target": "e", "branch": "false" },
    { "id": "e4", "source": "t1", "target": "e", "branch": null }
  ],
  "executionOrder": ["s", "c", "t1", "e"]
}
```

`branch` is `"true"` or `"false"` only for arrows that leave a Condition step.

## 9. Node Validation

Validation runs on every change. A step with a problem turns red and shows the message.

Rules:

- Exactly one Start and at least one End.
- Task has a name and an action.
- Condition has a rule, a TRUE arrow and a FALSE arrow, each only once.
- Start has no incoming arrow. End has no outgoing arrow.
- Task and Start are not dead ends.
- No duplicate arrows.
- Every step can be reached from Start.
- No loops.

The workflow can be exported or saved only when all rules pass.

## 10. Conditional Branching

A Condition step has two outputs, TRUE and FALSE. The canvas allows only one arrow per output. Both paths must lead to an End step, possibly through other steps, and may join again before the End.

The rule text (for example `order.amount > 100`) is only stored by the canvas. The backend execution engine evaluates it at run time, inside the sandbox planned for Week 3. The canvas never runs user rules.

## 11. Loop Detection

A loop would make a workflow run forever, so it is blocked in two layers.

**Layer 1: while drawing.**
Before an arrow is created, the canvas checks if the arrow's target can already reach the arrow's source. If yes, the arrow would close a circle, so it is refused. This uses depth-first search (DFS).

**Layer 2: whole graph check.**
`findCycle()` checks the full graph again (after import, after delete, before save). It also lists the steps that are part of the loop.

**Run order.**
When the graph is valid, a topological sort (Kahn's algorithm) gives the order in which steps can run. It is saved as `executionOrder`.

Cost: all three checks take O(V + E) time, where V is the number of steps and E the number of arrows. This is fast even for large workflows.

## 12. Multi-Tenant Integration

This design follows `001-multi-tenant-database-isolation.md`.

- The frontend is one React app for all tenants.
- The frontend never sends a `tenantId` as the source of truth. The backend takes the tenant from the authenticated context (token or API key).
- Standard tenants: the workflow document is stored in the shared database with a `tenantId` field, and every query filters by it.
- Strict tenants: the workflow document is stored in the tenant's own database, selected through the tenant registry.
- Example saved document (shared strategy):

```json
{
  "tenantId": "company_A",
  "name": "Order Processing",
  "status": "active",
  "graph": { "nodes": [], "edges": [] },
  "version": 1
}
```

## 13. Security Considerations

- Never trust the frontend. The backend runs the same `validateGraph()` before saving. A user who skips the UI and sends bad JSON is still stopped.
- Limit the graph size (maximum number of steps and arrows) and the request size.
- Treat step names and rule text as plain text. Never run them as code in the browser.
- Check that the user owns the workflow before loading or updating it.
- Keep keys and database credentials out of the frontend code.

## 14. Advantages and Disadvantages

### Advantages
- Quick to build with good user experience.
- One set of rules for frontend and backend.
- Loops are blocked early, so bad workflows are never stored.
- Easy to add new step types later (for example Wait, Parallel).

### Disadvantages
- Depends on React Flow updates.
- Very large graphs (thousands of steps) may need performance work.
- Rule text is not checked for correct syntax by the canvas.

## 15. Architectural Recommendation

Use React Flow for the canvas and keep all graph rules in a separate, framework-free validation module shared with the backend.

Validate three times: while drawing, before saving in the browser, and again on the server.

Next steps:

1. Add `PUT /workflows/:id` and `GET /workflows/:id` using the tenant-aware data access from ADR 001.
2. Add the Express middleware for tenant routing, rate limiting and API keys.
3. In Week 2, the state-machine engine will read `executionOrder` and the branch labels to run the workflow.
