
const STATES = {
  PENDING: "PENDING",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  SKIPPED: "SKIPPED"
};

// Check condition
function checkCondition(expression, input) {
  const operators = [">=", "<=", "==", "!=", ">", "<"];

  let operator = "";

  for (let i = 0; i < operators.length; i++) {
    if (expression.indexOf(operators[i]) !== -1) {
      operator = operators[i];
      break;
    }
  }

  if (!operator) {
    throw new Error("Invalid condition");
  }

  const parts = expression.split(operator);

  if (parts.length !== 2) {
    throw new Error("Invalid condition");
  }

  const key = parts[0].trim();
  const value = parts[1].trim();

  if (!key || !value) {
    throw new Error("Invalid condition");
  }

  const actualValue = key.split(".").reduce(
    function (data, name) {
      return data == null ? undefined : data[name];
    },
    input
  );

  const expectedValue = Number(value);
  const actualNumber = Number(actualValue);

  if (isNaN(actualNumber) || isNaN(expectedValue)) {
    throw new Error("Condition values must be numbers");
  }

  if (operator === ">") return actualNumber > expectedValue;
  if (operator === "<") return actualNumber < expectedValue;
  if (operator === ">=") return actualNumber >= expectedValue;
  if (operator === "<=") return actualNumber <= expectedValue;
  if (operator === "==") return actualNumber === expectedValue;
  if (operator === "!=") return actualNumber !== expectedValue;
}

// Find all nodes connected to a node
function getReachableNodes(startId, edges) {
  const visited = [];
  const queue = [startId];

  while (queue.length > 0) {
    const currentId = queue.shift();

    if (visited.indexOf(currentId) !== -1) {
      continue;
    }

    visited.push(currentId);

    for (let i = 0; i < edges.length; i++) {
      if (edges[i].source === currentId) {
        queue.push(edges[i].target);
      }
    }
  }

  return visited;
}

// Run task
async function runTask(node) {
  const action = node.data.action;

  if (action === "http") {
    return "HTTP task completed";
  }

  if (action === "email") {
    return "Email task completed";
  }
    if (action === "fail") {
    throw new Error("Task failed for testing");
  }

  if (action === "script") {
    return "Script task completed";
  }

  throw new Error("Unknown task action");
}

// Execute workflow
async function executeWorkflow(workflow, input) {
  if (!workflow.isValid) {
    throw new Error("Workflow is not valid");
  }

  const nodes = workflow.nodes;
  const edges = workflow.edges;

  const execution = {
    status: STATES.RUNNING,
    nodeStates: {},
    history: []
  };

  for (let i = 0; i < nodes.length; i++) {
    execution.nodeStates[nodes[i].id] = STATES.PENDING;
  }

  const startNode = nodes.find(function (node) {
    return node.type === "start";
  });

  let currentId = startNode.id;
  let currentNode = null;
  let steps = 0;

  try {
    while (currentId && steps < nodes.length + 1) {
      steps++;

      currentNode = nodes.find(function (node) {
        return node.id === currentId;
      });

      if (!currentNode) {
        throw new Error("Node not found");
      }

      execution.nodeStates[currentId] = STATES.RUNNING;

      const record = {
        nodeId: currentId,
        state: STATES.RUNNING
      };

      execution.history.push(record);

      if (currentNode.type === "task") {
        record.result = await runTask(currentNode);
      }

      if (currentNode.type === "condition") {
        const result = checkCondition(
          currentNode.data.expression,
          input
        );

        record.result = result;

        const branch = edges.find(function (edge) {
          return edge.source === currentId &&
            edge.sourceHandle === String(result);
        });

                if (!branch) {
          throw new Error("Condition path not found");
        }

        const otherBranch = edges.find(function (edge) {
          return edge.source === currentId &&
            edge.sourceHandle !== String(result);
        });

        if (otherBranch) {
          const skippedNodes = getReachableNodes(
            otherBranch.target,
            edges
          );

          const activeNodes = getReachableNodes(
            branch.target,
            edges
          );

          for (let i = 0; i < skippedNodes.length; i++) {
            const id = skippedNodes[i];

            if (
              activeNodes.indexOf(id) === -1 &&
              execution.nodeStates[id] === STATES.PENDING
            ) {
              execution.nodeStates[id] = STATES.SKIPPED;

              execution.history.push({
                nodeId: id,
                state: STATES.SKIPPED
              });
            }
          }
        }

        currentId = branch.target;
      } else if (currentNode.type === "end") {
        currentId = null;
      } else {
        const nextEdge = edges.find(function (edge) {
          return edge.source === currentId;
        });

        if (!nextEdge) {
          throw new Error("Next step not found");
        }

        currentId = nextEdge.target;
      }

      execution.nodeStates[currentNode.id] = STATES.COMPLETED;
      record.state = STATES.COMPLETED;
    }

    if (currentId) {
      throw new Error("Too many execution steps");
    }

    execution.status = STATES.COMPLETED;

  } catch (error) {
    execution.status = STATES.FAILED;
    execution.error = error.message;

    if (currentNode) {
      execution.nodeStates[currentNode.id] = STATES.FAILED;

      const lastRecord = execution.history[
        execution.history.length - 1
      ];

      if (lastRecord) {
        lastRecord.state = STATES.FAILED;
        lastRecord.error = error.message;
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i].id;

      if (execution.nodeStates[id] === STATES.PENDING) {
        execution.nodeStates[id] = STATES.SKIPPED;
      }
    }
  }

  return execution;
}

module.exports = {
  STATES,
  executeWorkflow,
  checkCondition
};
