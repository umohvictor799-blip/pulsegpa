// Shared table setup for push subscriptions and reminder history.
let ready = null;
module.exports.ensurePushTables = function (pool) {
  if (!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id BIGINT NOT NULL, sub JSONB NOT NULL);
    CREATE TABLE IF NOT EXISTS reminder_log (user_id BIGINT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (user_id, key));`)
    .catch(err => { ready = null; throw err; });
  return ready;
};
