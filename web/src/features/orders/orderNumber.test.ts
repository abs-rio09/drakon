import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeOrderNumber, orderNumberProblem } from './orderNumber.ts'

test('normalizeOrderNumber accepts the ways buyers type a number', () => {
  for (const typed of ['DRK-7K3Q9P', 'drk-7k3q9p', ' DRK-7K3Q9P ', 'DRK7K3Q9P', 'drk 7k3q9p', '7K3Q9P', '7k3 q9p', 'DRK–7K3Q9P', 'DRK — 7K3Q9P']) {
    assert.equal(normalizeOrderNumber(typed), 'DRK-7K3Q9P', typed)
  }
})

test('normalizeOrderNumber leaves other text trimmed and upper-cased', () => {
  assert.equal(normalizeOrderNumber(' abc '), 'ABC')
  assert.equal(normalizeOrderNumber('DRK-7K3Q9PX'), 'DRK-7K3Q9PX')
})

test('orderNumberProblem: a good number has no problem', () => {
  assert.equal(orderNumberProblem('DRK-7K3Q9P'), '')
  assert.equal(orderNumberProblem('7k3q9p'), '')
  // Every character the server can make (tokens.go orderAlphabet).
  assert.equal(orderNumberProblem('DRK-23456Z'), '')
  assert.equal(orderNumberProblem('DRK-ABCDEF'), '')
})

test('orderNumberProblem: empty asks for the number', () => {
  assert.match(orderNumberProblem('   '), /Enter your order number/)
})

test('orderNumberProblem: 0, O, 1 or I get their own hint (never in a real number)', () => {
  for (const typed of ['DRK-7K3Q90', 'DRK-7K3QOP', 'DRK-1K3Q9P', 'DRK-IK3Q9P']) {
    assert.match(orderNumberProblem(typed), /never use 0, O, 1 or I/, typed)
  }
})

test('orderNumberProblem: the wrong shape gets the example', () => {
  for (const typed of ['DRK-7K3Q9', 'DRK-7K3Q9PP', 'ABC-7K3Q9P', 'hello', 'DRK-7K3Q9#']) {
    assert.match(orderNumberProblem(typed), /look like DRK-7K3Q9P/, typed)
  }
})
