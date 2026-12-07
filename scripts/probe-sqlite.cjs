try {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec('create table t(a text); insert into t values (\'ok\')');
  console.log('sqlite:', db.prepare('select a from t').get());
} catch (e) {
  console.log('sqlite: unavailable', e.message);
}
console.log(process.versions);
