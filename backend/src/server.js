const fs = require('node:fs');
const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '../.env')
});

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { initDatabase, dbPath } = require('./db');
const { isCorsOriginAllowed, parseCorsOrigins, parseTrustProxy } = require('./config/security');
const errorHandler = require('./middleware/errorHandler');
const { assignRequestId, httpLogger } = require('./middleware/requestLogger');
const { startAutomaticBackupScheduler } = require('./services/backupService');
const { startTelegramAlertScheduler } = require('./services/telegramAlertService');
const { brazilTimestamp } = require('./utils/time');

const frontendDist = path.resolve(__dirname, '../../frontend/dist');
const serveFrontend = !['0', 'false', 'no', 'off'].includes(
  String(process.env.SERVE_FRONTEND || 'true').trim().toLowerCase()
) && fs.existsSync(path.join(frontendDist, 'index.html'));

const authRoutes = require('./routes/auth');
const analyticsRoutes = require('./routes/analytics');
const backupRoutes = require('./routes/backup');
const brothersRoutes = require('./routes/brothers');
const organizationRoutes = require('./routes/organization');
const calendarFeedRoutes = require('./routes/calendarFeeds');
const pastoralRoutes = require('./routes/pastoral');
const comboRoutes = require('./routes/combos');
const inventoryRoutes = require('./routes/inventory');
const libraryRoutes = require('./routes/library');
const productRoutes = require('./routes/products');
const publicLibraryRoutes = require('./routes/publicLibrary');
const selfServiceRoutes = require('./routes/selfService');
const reportRoutes = require('./routes/reports');
const salesRoutes = require('./routes/sales');
const spreadsheetRoutes = require('./routes/spreadsheet');
const systemRoutes = require('./routes/system');
const userRoutes = require('./routes/users');
const pixRoutes = require('./routes/apipix');

const app = express();
const port = Number(process.env.PORT || 4000);

initDatabase();

app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

const configuredOrigins = parseCorsOrigins(process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || '');
const allowPrivateNetworkOrigins = !['0', 'false', 'no', 'off'].includes(
  String(process.env.CORS_ALLOW_PRIVATE_NETWORK_ORIGINS || 'true').trim().toLowerCase()
);

function isAllowedOrigin(origin) {
  return isCorsOriginAllowed(origin, {
    configuredOrigins,
    nodeEnv: process.env.NODE_ENV,
    allowPrivateNetworkOrigins
  });
}

app.use(assignRequestId);
app.use(httpLogger);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (isAllowedOrigin(origin)) return callback(null, true);
    const error = new Error(`Origem não permitida pelo CORS: ${origin}`);
    error.status = 403;
    return callback(error);
  },
  credentials: true
}));
app.use(express.json({ limit: '2mb' }));

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    db: dbPath,
    time: brazilTimestamp()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/brothers', brothersRoutes);
app.use('/api/organization', organizationRoutes);
app.use('/api/calendar', calendarFeedRoutes);
app.use('/api/pastoral', pastoralRoutes);
app.use('/api/combos', comboRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/library', libraryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/public/library', publicLibraryRoutes);
app.use('/api/public/self-service', selfServiceRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/spreadsheet', spreadsheetRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/users', userRoutes);
app.use('/api/pix', pixRoutes);

if (serveFrontend) {
  app.use(express.static(frontendDist, { index: false, fallthrough: true }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api')) return next();
    return res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
}

app.use(errorHandler);

app.listen(port, '0.0.0.0', () => {
  console.log(`API pronta em http://localhost:${port}`);
  if (serveFrontend) console.log(`Frontend (dist) servido na mesma origem: http://localhost:${port}`);
  startAutomaticBackupScheduler();
  startTelegramAlertScheduler();
});
//192.168.15.10/24
