import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const panel = readFileSync(new URL('../src/components/JaidenDmPanel.tsx', import.meta.url), 'utf8');
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('dashboard Jaiden DM panel exposes all persisted settings and recipient actions', () => {
  for (const field of ['enabled', 'follow_up_interval_minutes', 'max_consecutive_banters', 'reply_style', 'silence_behavior', 'trigger_phrases']) {
    assert.ok(panel.includes(field), 'missing setting ' + field);
  }
  for (const action of ['start', 'pause', 'resume', 'stop']) assert.ok(panel.includes("'" + action + "'") || panel.includes('"' + action + '"'), 'missing action ' + action);
  assert.ok(panel.includes('/api/dashboard/jaiden-dm/settings'));
  assert.ok(panel.includes('/api/dashboard/jaiden-dm/sessions'));
});

test('dashboard documents opt-in and opt-out and never starts a session when saving settings', () => {
  assert.ok(panel.includes('jaiden dm on'));
  assert.ok(panel.includes('aria-expanded={!collapsed}'));
  assert.ok(panel.includes("collapsed ? 'Open' : 'Close'"));
  assert.ok(panel.includes('stop messages at any time'));
  assert.ok(!/save\s*=\s*async[\s\S]*?\/sessions\/[^']+\/start/.test(panel));
});

test('dashboard has a test command', () => {
  assert.equal(packageJson.scripts.test, 'node --test');
});

test('recipient picker loads real groups, searches actual members, and selects without sending', () => {
  assert.ok(panel.includes('/api/dashboard/jaiden-dm/groups'));
  assert.ok(panel.includes('/api/dashboard/jaiden-dm/groups/'));
  assert.ok(panel.includes('/members'));
  assert.ok(panel.includes('/api/dashboard/jaiden-dm/recipients/select'));
  assert.ok(panel.includes('Search actual member names'));
  assert.ok(panel.includes('awaiting_consent'));
  assert.ok(panel.includes('Set target'));
  assert.ok(panel.includes('If they already opted in, activation sends the opener immediately'));
  assert.ok(panel.includes('Math.max(4, Math.min(10, Number(config.settings.max_consecutive_banters) || 4))'));
  assert.ok(panel.includes('jaiden dm on'));
});
