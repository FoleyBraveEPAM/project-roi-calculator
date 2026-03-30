/**
 * db.js — SQL Server connection module
 */
const sql = require('mssql');

const config = {
  server: 'localhost',
  port: 1433,
  database: 'RoiCalculator',
  authentication: {
    type: 'default',
    options: {
      userName: 'sa',
      password: 'Garage11_'
    }
  },
  options: {
    encrypt: false,
    trustServerCertificate: true,
    connectionTimeout: 15000,
    requestTimeout: 30000,
    useUTC: true,
    appName: 'RoiCalculator'
  }
};

let pool;

async function initializePool() {
  try {
    console.log('📡 Attempting connection with config:');
    console.log('   Server:', config.server);
    console.log('   Database:', config.database);
    console.log('   Encrypt:', config.options.encrypt);
    
    pool = new sql.ConnectionPool(config);
    await pool.connect();
    console.log('✓ Connected to SQL Server');
    return pool;
  } catch (err) {
    console.error('✗ Connection failed');
    console.error('   Error:', err.message);
    console.error('   Code:', err.code);
    process.exit(1);
  }
}

async function getPool() {
  if (!pool) {
    await initializePool();
  }
  return pool;
}

async function closePool() {
  if (pool) {
    await pool.close();
    console.log('✓ Database pool closed');
  }
}

module.exports = {
  initializePool,
  getPool,
  closePool,
  sql
};
