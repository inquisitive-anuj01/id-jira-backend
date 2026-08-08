import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import connectDB from './src/config/db.js';
import errorHandler from './src/middlewares/errorHandler.js';

// ─── __dirname for ES Modules ─────────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path to the built React frontend (client/dist)
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');

// Routes
import authRoutes from './src/routes/auth.routes.js';
import workspaceRoutes from './src/routes/workspace.routes.js';
import projectRoutes from './src/routes/project.routes.js';
import taskRoutes from './src/routes/task.routes.js';
import commentRoutes from './src/routes/comment.routes.js';
import userRoutes from './src/routes/user.routes.js';
import dashboardRoutes from './src/routes/dashboard.routes.js';
import notificationRoutes from './src/routes/notification.routes.js';

// Connect to MongoDB
connectDB();

const app = express();

// ─── Security Middleware ──────────────────────────────────────────────────────
app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow mobile apps (no origin header), local dev, or matching CLIENT_URL
      if (!origin || origin.includes('localhost') || origin.includes('127.0.0.1') || origin.includes('exp://') || (process.env.CLIENT_URL && origin.includes(process.env.CLIENT_URL))) {
        callback(null, true);
      } else {
        callback(null, true); // Permissive for mobile API clients
      }
    },
    credentials: true, // Allow cookies
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);


const globalLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'fail', message: 'Too many requests from this IP, try again later.' },
});
app.use('/api', globalLimiter);

// ─── Body Parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notifications', notificationRoutes);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: '🚀 JIRA X ID API is running',
    env: process.env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

// ─── Serve React Frontend (dist) ─────────────────────────────────────────────
// Serves JS, CSS, images from the built client with long-term caching
app.use(express.static(CLIENT_DIST, {
  maxAge: '1y',
  setHeaders: (res, filePath) => {
    // Never cache index.html so updates are visible immediately
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
}));

// ─── SPA Catch-All (Express 5) ────────────────────────────────────────────────
// Any non-API route returns index.html so React Router handles navigation
app.get('/{*path}', (req, res) => {
  const indexFile = path.join(CLIENT_DIST, 'index.html');

  // Safety: if dist isn't built yet, return a helpful message
  if (!fs.existsSync(indexFile)) {
    return res.status(503).send(
      '⚠️  Frontend not built. Run <code>npm run build</code> inside the <code>client</code> folder first.'
    );
  }

  res.sendFile(indexFile);
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use(errorHandler);

// ─── Start Server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => {
  console.log(`\n🚀 Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
  console.log(`📡 API: http://localhost:${PORT}/api/health\n`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error('UNHANDLED REJECTION 💥:', err.name, err.message);
  server.close(() => process.exit(1));
});

// Handle SIGTERM (graceful shutdown)
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => console.log('Process terminated.'));
});

export default app;
