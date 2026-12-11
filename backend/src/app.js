const express = require('express');
const cors = require('cors');
const errorHandler = require('./middleware/errorHandler');

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', require('./modules/auth/auth.routes'));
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

app.use(errorHandler);
module.exports = app;
