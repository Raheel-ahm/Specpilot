const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const { getDBStatus } = require('./config/db');
const { ensureCsrfCookie, verifyCsrf } = require('./middleware/auth');
const errorHandler = require('./middleware/errorHandler');

const app = express();

const clientOrigin = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');

app.use(helmet());
app.use(
  cors({
    origin: clientOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Requested-With', 'X-SpecPilot-Portal', 'Authorization'],
  })
);
app.use(morgan('dev'));
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(ensureCsrfCookie);
app.use('/api', verifyCsrf);

app.get('/api/health', (req, res) => {
  const database = getDBStatus();
  const isHealthy = database.state === 'connected';
  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    database,
  });
});

app.use('/api/auth', require('./modules/auth/auth.routes'));
app.use('/api/projects', require('./modules/projects/projects.routes'));
app.use('/api/client', require('./modules/client/client.routes'));
app.use('/api/consultation', require('./modules/consultation/consultation.routes'));
app.use('/api/acquisition', require('./modules/acquisition/acquisition.routes'));
app.use('/api/nlp', require('./modules/nlp/nlp.routes'));
app.use('/api/validation', require('./modules/validation/validation.routes'));
app.use('/api/review', require('./modules/review/review.routes'));
app.use('/api/srs', require('./modules/srs/srs.routes'));
app.use('/api/uml', require('./modules/uml/uml.routes'));
app.use('/api/stories', require('./modules/stories/stories.routes'));
app.use('/api/testcases', require('./modules/testcases/testcases.routes'));
app.use('/api/versions', require('./modules/versions/versions.routes'));

app.use('/api', (_req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: 'API endpoint not found.',
  });
});

app.use(errorHandler);
module.exports = app;
