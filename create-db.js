/**
 * create-db.js — Create the RoiCalculator database
 */
const { initializePool, closePool, sql } = require('./db');

async function createDatabase() {
  try {
    // Connect to master database
    await initializePool();

    // Create database
    const pool = new sql.ConnectionPool({
      server: 'localhost',
      port: 1433,
      database: 'master',
      authentication: {
        type: 'default',
        options: {
          userName: 'sa',
          password: 'Garage11_'
        }
      },
      options: {
        encrypt: false,
        trustServerCertificate: true
      }
    });

    await pool.connect();

    // Drop database if it exists (optional)
    await pool.request().query(`
      IF EXISTS (SELECT 1 FROM sys.databases WHERE name = 'RoiCalculator')
      BEGIN
        ALTER DATABASE RoiCalculator SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
        DROP DATABASE RoiCalculator;
      END
    `);
    console.log('✓ Dropped existing database (if any)');

    // Create database
    await pool.request().query('CREATE DATABASE RoiCalculator');
    console.log('✓ Created database: RoiCalculator');

    await pool.close();
  } catch (err) {
    console.error('✗ Error creating database:', err.message);
    process.exit(1);
  }
}

createDatabase();
