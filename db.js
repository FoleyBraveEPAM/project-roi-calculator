/**
 * db.js — SQL Server connection module
 */
require('dotenv').config();
const sql = require('mssql');

const config = {
  server: process.env.DB_SERVER || 'localhost',
  port: parseInt(process.env.DB_PORT || '1433', 10),
  database: process.env.DB_NAME || 'RoiCalculator',
  authentication: {
    type: 'default',
    options: {
      userName: process.env.DB_USER || 'sa',
      password: process.env.DB_PASSWORD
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
