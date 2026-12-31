import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const indexPath = path.resolve(process.cwd(), 'firestore.indexes.json');

test('firestore.rules is minimal default-deny and synced with firebase-blueprint.json', () => {
  assert.ok(fs.existsSync(rulesPath), 'firestore.rules must exist');
  assert.ok(fs.existsSync(blueprintPath), 'firebase-blueprint.json must exist');
  assert.ok(fs.existsSync(indexPath), 'firestore.indexes.json must exist');

  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    firestore: Record<string, unknown>;
    entities: Record<string, unknown>;
  };

  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/);
  assert.match(rules, /match\s+\/admins\/\{uid\}/);
  assert.match(rules, /match\s+\/users\/\{uid\}/);
  assert.match(rules, /match\s+\/test\/connection/);

  assert.ok(!rules.includes('qna_posts'), 'qna_posts must not exist in firestore.rules');
  assert.ok(!rules.includes('catalog_content'), 'legacy Firestore catalog mirror must not exist');
  assert.ok(!rules.includes('admin_key_vault'), 'legacy Firestore key vault must not exist');
  assert.ok('/admins/{uid}' in blueprint.firestore);
  assert.ok('/users/{uid}' in blueprint.firestore);
});

test('firestore.rules enforces verified email, owner isolation, and no role escalation', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /arthanusantarakonsultan@gmail\.com/);
  assert.match(rules, /function\s+isValidId\s*\(/);
  assert.match(rules, /incoming\(\)\.role\s*==\s*'member'/);
  assert.match(rules, /incoming\(\)\.uid\s*==\s*existing\(\)\.uid/);
  assert.match(rules, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['role'\]\)/);
  assert.match(rules, /request\.time/);
});
