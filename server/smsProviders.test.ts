import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveNtfyTopic, getNtfyUrl, hasLiveMobileProvider, resolveSmsProvider } from './smsProviders';

test('resolveSmsProvider defaults directly to ntfy with zero configuration', () => {
  assert.equal(resolveSmsProvider({}), 'ntfy');
  assert.equal(hasLiveMobileProvider({}), true);
});

test('resolveSmsProvider respects explicit SMS_PROVIDER override and optional SMS gateways', () => {
  assert.equal(resolveSmsProvider({ TEXTBEE_API_KEY: 'tb_123' }), 'textbee');
  assert.equal(resolveSmsProvider({ TEXTBELT_API_KEY: 'textbelt' }), 'textbelt');
  assert.equal(resolveSmsProvider({ SMS_PROVIDER: 'ntfy', TEXTBEE_API_KEY: 'tb_123' }), 'ntfy');
  assert.equal(resolveSmsProvider({ SMS_PROVIDER: 'preview' }), 'preview');
});

test('deriveNtfyTopic hides raw mobile number and produces deterministic URL-safe topic', () => {
  const topicA = deriveNtfyTopic('ConJin Alerts!', '+1 (555) 234-5678');
  const topicB = deriveNtfyTopic('conjin-alerts-', '+15552345678');
  assert.equal(topicA, topicB);
  assert.ok(/^[a-z0-9_-]+$/.test(topicA));
  assert.ok(!topicA.includes('5552345678'));
  assert.equal(getNtfyUrl(topicA), `https://ntfy.sh/${topicA}`);
});
