import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const { allowedAggregationTransitions, assertAggregationJobTransition } = await loadTypeScript('src/services/aggregation-job-state.ts', { root });

test('queued jobs may enter running or failed', () => {
  assert.deepEqual([...allowedAggregationTransitions.QUEUED], ['RUNNING', 'FAILED']);
  assert.doesNotThrow(() => assertAggregationJobTransition('QUEUED', 'RUNNING'));
  assert.doesNotThrow(() => assertAggregationJobTransition('QUEUED', 'FAILED'));
});

test('running jobs may complete or fail but terminal jobs cannot reopen', () => {
  assert.doesNotThrow(() => assertAggregationJobTransition('RUNNING', 'SUCCEEDED'));
  assert.doesNotThrow(() => assertAggregationJobTransition('RUNNING', 'FAILED'));
  for (const status of ['SUCCEEDED', 'FAILED']) {
    for (const next of ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED']) {
      assert.throws(() => assertAggregationJobTransition(status, next), e => e.code === 'INVALID_JOB_TRANSITION' && e.status === 409);
    }
  }
});

test('queued jobs cannot skip directly to success', () => {
  assert.throws(() => assertAggregationJobTransition('QUEUED', 'SUCCEEDED'), e => e.code === 'INVALID_JOB_TRANSITION');
});

test('transition error names both current and requested states', () => {
  assert.throws(() => assertAggregationJobTransition('FAILED', 'RUNNING'), e => /FAILED.*RUNNING/.test(e.message));
});
