import cors from 'cors';
import express from 'express';
import { env } from './env';
import { errorHandler } from './middleware/error';
import alertsRouter from './routes/alerts';
import assignmentsRouter from './routes/assignments';
import authRouter from './routes/auth';
import casesRouter from './routes/cases';
import checkpostsRouter from './routes/checkposts';
import dashboardRouter from './routes/dashboard';
import evidenceRouter from './routes/evidence';
import inspectionsRouter from './routes/inspections';
import ocrRouter from './routes/ocr';
import rulesRouter from './routes/rules';
import tipsRouter from './routes/tips';
import usersRouter from './routes/users';
import vehiclesRouter from './routes/vehicles';
import visitsRouter from './routes/visits';
import { filesRouter } from './services/storage';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', false);
// Strip proxy IP headers for anonymous tips before any parsing or error handling
app.post('/api/tips', (req, _res, next) => {
  for (const h of ['x-forwarded-for', 'x-real-ip', 'forwarded']) {
    delete req.headers[h];
  }
  next();
});
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/checkposts', checkpostsRouter);
app.use('/api/assignments', assignmentsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/rules', rulesRouter);
app.use('/api/cases', casesRouter);
app.use('/api/inspections', inspectionsRouter);
app.use('/api/evidence', evidenceRouter);
app.use('/api/vehicles', vehiclesRouter);
app.use('/api/ocr', ocrRouter);
app.use('/api/visits', visitsRouter);
app.use('/api/tips', tipsRouter);
app.use('/api/alerts', alertsRouter);

// Local signed evidence file serving (outside /api)
app.use('/files', filesRouter);

app.use(errorHandler);
