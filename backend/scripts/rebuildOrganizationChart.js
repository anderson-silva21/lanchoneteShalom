const path = require('path');
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.DB_PATH = process.env.DB_PATH || path.resolve(__dirname, '../../database/lanchonete.dev.sqlite');
process.env.BACKUP_BEFORE_MIGRATIONS = process.env.BACKUP_BEFORE_MIGRATIONS || 'false';

const { initDatabase, db } = require('../src/db');
initDatabase();
const { rebuildChartLayout } = require('../src/services/organizationChartService');
const admin = db.prepare("SELECT * FROM users WHERE role='admin' LIMIT 1").get();
if (!admin) {
  console.error('Admin não encontrado.');
  process.exit(1);
}
admin.brother_permissions = ['brothers:pastoral:manage', 'brothers:read'];
admin.roles = ['admin'];
const chart = rebuildChartLayout(admin);
console.log(`Layout reorganizado: ${chart.nodes.length} balões, ${chart.edges.length} ligações.`);
