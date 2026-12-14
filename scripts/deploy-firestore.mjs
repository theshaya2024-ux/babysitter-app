// Puts the database rules and indexes online, using the key in GOOGLE_APPLICATION_CREDENTIALS.
// Used by .github/workflows/deploy-web.yml (the Firebase tool needs extra permissions the key may not have).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getSecurityRules } = require('firebase-admin/security-rules');

const projectId = process.env.PROJECT;
const cred = applicationDefault();
initializeApp({ credential: cred, projectId });

// 1. Rules
const source = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const rs = await getSecurityRules().releaseFirestoreRulesetFromSource(source);
console.log('Database rules are online:', rs.name);

// 2. Indexes (already existing ones are fine)
const { indexes = [] } = JSON.parse(readFileSync(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
const { access_token: token } = await cred.getAccessToken();
let problems = 0;
for (const ix of indexes) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/collectionGroups/${ix.collectionGroup}/indexes`;
  const res = await fetch(url, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ queryScope: ix.queryScope ?? 'COLLECTION', fields: ix.fields }),
  });
  const label = `${ix.collectionGroup}(${ix.fields.map((f) => f.fieldPath).join(', ')})`;
  if (res.ok) console.log('Index being built:', label);
  else if (res.status === 409) console.log('Index already there:', label);
  else { problems++; console.log(`::warning::Index ${label} not created: ${res.status} ${(await res.text()).slice(0, 200)}`); }
}
if (problems) console.log(`${problems} index(es) not created; the app still works, some lists may show an error until they exist.`);
