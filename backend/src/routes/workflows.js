const express = require('express');
const { ObjectId } = require('mongodb');
const router = express.Router();
const { getDb } = require('../db');
const { tenantContext } = require('../middleware/tenantContext');
const { rateLimiter } = require('../middleware/rateLimiter');
const { validateGraph } = require('../dagValidate');
const { executeWorkflow } = require('../executionEngine');

// Every route below is tenant-scoped (discriminator key, ADR Strategy A):
// every query filters on tenantId, and tenantId is ALWAYS taken from the
// authenticated req.tenantId — never from the request body or params.
router.use(tenantContext, rateLimiter);

function summary(doc) {
  return {
    _id: doc._id,
    name: doc.name,
    isValid: doc.isValid,
    errorCount: doc.errors?.length || 0,
    updatedAt: doc.updatedAt,
  };
}

router.get('/', async (req, res) => {
  const docs = await getDb()
    .collection('workflows')
    .find({ tenantId: req.tenantId })
    .sort({ updatedAt: -1 })
    .toArray();
  res.json(docs.map(summary));
});

router.get('/:id', async (req, res) => {
  try {
    const doc = await getDb()
      .collection('workflows')
      .findOne({ _id: new ObjectId(req.params.id), tenantId: req.tenantId });
    if (!doc) return res.status(404).json({ error: 'Workflow not found' });
    res.json(doc);
  } catch {
    res.status(400).json({ error: 'Invalid id' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, nodes = [], edges = [] } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });

    const report = validateGraph(nodes, edges);
    const now = new Date();
    const doc = {
      tenantId: req.tenantId,
      name,
      nodes,
      edges,
      isValid: report.valid,
      errors: report.errors,
      executionOrder: report.order,
      createdAt: now,
      updatedAt: now,
    };
    const result = await getDb().collection('workflows').insertOne(doc);
    doc._id = result.insertedId;
    res.status(201).json(doc);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { name, nodes = [], edges = [] } = req.body;
    const report = validateGraph(nodes, edges);
    const _id = new ObjectId(req.params.id);

    const result = await getDb()
      .collection('workflows')
      .findOneAndUpdate(
        { _id, tenantId: req.tenantId },
        {
          $set: {
            name,
            nodes,
            edges,
            isValid: report.valid,
            errors: report.errors,
            executionOrder: report.order,
            updatedAt: new Date(),
          },
        },
        { returnDocument: 'after' }
      );
    if (!result) return res.status(404).json({ error: 'Workflow not found' });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const _id = new ObjectId(req.params.id);
    const result = await getDb()
      .collection('workflows')
      .deleteOne({ _id, tenantId: req.tenantId });
    if (!result.deletedCount) return res.status(404).json({ error: 'Workflow not found' });
    res.json({ deleted: true });
  } catch {
    res.status(400).json({ error: 'Invalid id' });
  }
});

// Validate-without-saving — used by the frontend's "Check" action for a
// draft that hasn't been persisted yet.
router.post('/validate', (req, res) => {
  const { nodes = [], edges = [] } = req.body;
  res.json(validateGraph(nodes, edges));
});


router.post('/:id/execute', async (req, res) => {
  try {
    const workflow = await getDb()
       .collection('workflows')
       .findOne({
        _id: new ObjectId(req.params.id),
        tenantId: req.tenantId
      });

    if (!workflow) {
      return res.status(404).json({
        error: 'Workflow not found'
      });
    }

    const result = await executeWorkflow(
      workflow,
      req.body.input || {}
    );

      await getDb()

        .collection('executions')
        .insertOne({
          workflowId: workflow._id,
          tenantId: req.tenantId,
          result: result,
          createdAt: new Date()
      });

    res.json(result);

  } catch (error) {
    res.status(500).json({
      error: error.message
    });
  }
});


module.exports = router;
