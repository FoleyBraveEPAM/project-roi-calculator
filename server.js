/**
 * server.js — Test database connection and run queries
 */
const { initializePool, getPool, closePool, sql } = require('./db');

async function main() {
  try {
    // Connect to database
    await initializePool();

    // Example: Run a simple query
    const pool = await getPool();
    const result = await pool.request().query('SELECT GETDATE() as currentTime');
    console.log('✓ Query executed successfully');
    console.log('Current database time:', result.recordset[0].currentTime);

    // Keep connection open for 5 seconds, then close
    setTimeout(async () => {
      await closePool();
    }, 5000);

  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

main();
