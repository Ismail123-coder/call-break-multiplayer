import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { WebSocketServer, WebSocket } from 'ws';
import { loadConfig } from './config.js';
import { connectDB, isDbConnected } from './db.js';
import { RoomManager } from './roomManager.js';
import { createMailer } from './services/mailer.js';
import { createOtpService } from './services/otpService.js';
import { createAuthService } from './services/authService.js';
import {
  createAuthGuards,
  createSessionMiddleware,
} from './services/sessionMiddleware.js';
import { createLeaderboardService } from './services/leaderboardService.js';
import { createGameRewardsService } from './services/gameRewardsService.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createProfileRoutes } from './routes/profileRoutes.js';
import { createLeaderboardRoutes } from './routes/leaderboardRoutes.js';
import { createShopRoutes } from './routes/shopRoutes.js';
import { DEFAULT_CARD_DESIGN } from '../shared/constants.js';
import { isValidCountryCode } from '../shared/countries.js';
import { User as DefaultUser } from './models/User.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist');

export function createGameServer(options = {}) {
  const config = options.config || loadConfig(options.configOverrides || {});
  const nowFn = options.nowFn || (() => Date.now());
  const UserModel = options.UserModel || DefaultUser;
  const dbReadyFn = options.dbReadyFn || isDbConnected;

  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  if (config.frontendUrl) {
    app.use(
      cors({
        origin: config.frontendUrl.split(',').map((s) => s.trim()).filter(Boolean),
        credentials: true,
      })
    );
  }

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const { middleware: sessionMiddleware, store: sessionStore } = createSessionMiddleware(config, {
    store: options.sessionStore,
  });
  app.use(sessionMiddleware);

  const mailer = options.mailer || createMailer(config);
  const otpService = createOtpService({
    config,
    mailer,
    OtpCodeModel: options.OtpCodeModel,
    nowFn,
  });
  const authService = createAuthService({
    otpService,
    UserModel,
    sessionStore,
    nowFn,
  });
  const authGuards = createAuthGuards({
    config,
    UserModel,
    nowFn,
  });
  const leaderboardService = createLeaderboardService({
    config,
    UserModel,
  });
  const gameRewardsService = createGameRewardsService({
    config,
    UserModel,
    MatchRecordModel: options.MatchRecordModel,
    TransactionModel: options.TransactionModel,
    useMongoTransactions: options.useMongoTransactions ?? true,
    nowFn,
  });

  function ensureDbReady(_req, res, next) {
    if (!dbReadyFn()) {
      return res.status(503).json({
        error: 'Database is not connected yet. Set MONGO_URL in .env and restart the server.',
        code: 'DB_UNAVAILABLE',
      });
    }
    next();
  }

  const clientsBySocket = new Map(); // ws -> { roomCode, playerToken, user }

  function broadcastRoom(room) {
    for (const [ws, meta] of clientsBySocket.entries()) {
      if (meta.roomCode === room.code && ws.readyState === WebSocket.OPEN) {
        const payload = roomManager.serializeForPlayer(room, meta.playerToken);
        ws.send(JSON.stringify({ type: 'room_state', state: payload }));
      }
    }
  }

  function broadcastMatchStatsUpdated(room, result) {
    for (const [ws, meta] of clientsBySocket.entries()) {
      if (meta.roomCode === room.code && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'match_stats_updated',
            matchId: room.matchId,
            recorded: Boolean(result?.ok),
            players: result?.players || [],
          })
        );
      }
    }
  }

  const roomManager = new RoomManager(broadcastRoom, {
    autoPlayTimeoutMs:
      options.autoPlayTimeoutMs ?? config.autoPlayTimeoutSeconds * 1000,
    autoPlayMoveDelayMs: options.autoPlayMoveDelayMs ?? 650,
    botBidDelayMs: options.botBidDelayMs ?? 650,
    botPlayDelayMs: options.botPlayDelayMs ?? 750,
    trickResolveDelayMs: options.trickResolveDelayMs ?? 1350,
    nowFn,
    onMatchComplete: async (room) => {
      if (!dbReadyFn()) return;
      const result = await gameRewardsService.recordCompletedMatch(room);
      broadcastMatchStatsUpdated(room, result);
    },
  });

  function syncProfileToActiveSockets(user) {
    for (const meta of clientsBySocket.values()) {
      if (meta.user?.playerId === user.playerId) {
        meta.user = user;
      }
    }
    roomManager.updatePlayerProfileAcrossRooms(user);
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      dbConnected: Boolean(dbReadyFn()),
      mailConfigured: Boolean(mailer.isConfigured?.()),
      rooms: roomManager.rooms.size,
      config: {
        autoPlayTimeoutSeconds: config.autoPlayTimeoutSeconds,
        sessionExpiryDays: config.sessionExpiryDays,
        leaderboardMinMatches: config.leaderboardMinMatches,
        diamondsPerWin: config.diamondsPerWin,
      },
    });
  });

  app.use(
    '/api/auth',
    createAuthRoutes({
      config,
      authService,
      authGuards,
      ensureDbReady,
      nowFn,
      rateLimitOverrides: options.rateLimitOverrides,
    })
  );
  app.use(
    '/api/profile',
    createProfileRoutes({
      authGuards,
      gameRewardsService,
      ensureDbReady,
      UserModel,
      onProfileUpdated: syncProfileToActiveSockets,
    })
  );
  app.use(
    '/api/leaderboard',
    createLeaderboardRoutes({
      leaderboardService,
      authGuards,
      ensureDbReady,
    })
  );
  app.use(
    '/api/shop',
    createShopRoutes({
      authGuards,
      gameRewardsService,
      ensureDbReady,
      onProfileUpdated: syncProfileToActiveSockets,
    })
  );

  app.get('/api/room/:code', (req, res) => {
    const room = roomManager.getRoom(req.params.code);
    if (!room) {
      return res.status(404).json({ exists: false });
    }
    const openSeats = room.seats.filter((s) => !s.occupied).length;
    const botSeats = room.seats.filter((s) => s.occupied && s.isBot).length;
    res.json({
      exists: true,
      code: room.code,
      phase: room.phase,
      openSeats,
      botSeats,
      players: room.seats
        .filter((s) => s.occupied)
        .map((s) => ({
          name: s.name,
          avatar: s.avatar,
          countryCode: s.countryCode,
          isBot: s.isBot,
        })),
    });
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  // Centralized error handler that never leaks sensitive values or stack traces.
  app.use((err, _req, res, _next) => {
    console.error('[API Error]', err?.name || 'Error', err?.code || '');
    res.status(err?.status || 500).json({
      error: 'Something went wrong on the server. Please try again.',
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function sendError(ws, message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'error', message }));
    }
  }

  async function resolveWsUser(req) {
    if (!dbReadyFn()) return null;
    try {
      const fakeRes = { clearCookie: () => {} };
      await new Promise((resolve) => sessionMiddleware(req, fakeRes, resolve));
      if (!req.session?.playerId) return null;
      const now = nowFn();
      if (!req.session.expiresAt || now >= Number(req.session.expiresAt)) return null;
      const user = await UserModel.findOne({ playerId: req.session.playerId }).exec();
      if (!user || !user.emailVerified) return null;
      if ((req.session.sessionVersion || 1) !== (user.sessionVersion || 1)) return null;
      return user;
    } catch {
      return null;
    }
  }

  wss.on('connection', (ws, req) => {
    const meta = { roomCode: null, playerToken: null, user: null };
    clientsBySocket.set(ws, meta);

    // Resolve authenticated player profile from session cookie on connect.
    const userReady = resolveWsUser(req).then((user) => {
      meta.user = user;
      return user;
    });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return sendError(ws, 'Invalid message format.');
      }

      if (!clientsBySocket.has(ws)) return;
      await userReady;

      const { type } = msg;

      // Always prefer server-verified profile fields for authenticated players.
      // Never trust client-sent playerId or unowned card designs.
      const resolvePlayerIdentity = () => {
        if (meta.user) {
          return {
            playerId: meta.user.playerId,
            playerName: meta.user.username,
            avatar: meta.user.avatar,
            countryCode: meta.user.countryCode,
            equippedCardDesign: meta.user.equippedCardDesign || DEFAULT_CARD_DESIGN,
          };
        }
        const safeCountry = isValidCountryCode(msg.countryCode)
          ? String(msg.countryCode).toUpperCase()
          : null;
        return {
          playerId: null,
          playerName: msg.playerName,
          avatar: msg.avatar,
          countryCode: safeCountry,
          equippedCardDesign: DEFAULT_CARD_DESIGN,
        };
      };

      if (type === 'create_room') {
        const identity = resolvePlayerIdentity();
        const { room, playerToken, seatIndex } = roomManager.createRoom({
          ...identity,
          fillWithBots: Boolean(msg.fillWithBots),
          allowRedeal: msg.allowRedeal !== false,
        });
        meta.roomCode = room.code;
        meta.playerToken = playerToken;

        ws.send(
          JSON.stringify({
            type: 'session_joined',
            roomCode: room.code,
            playerToken,
            seatIndex,
          })
        );
        broadcastRoom(room);
        return;
      }

      if (type === 'join_room') {
        const identity = resolvePlayerIdentity();
        const result = roomManager.joinRoom({
          code: msg.roomCode,
          ...identity,
          playerToken: msg.playerToken,
        });

        if (result.error) {
          return sendError(ws, result.error);
        }

        meta.roomCode = result.room.code;
        meta.playerToken = result.playerToken;

        ws.send(
          JSON.stringify({
            type: 'session_joined',
            roomCode: result.room.code,
            playerToken: result.playerToken,
            seatIndex: result.seatIndex,
            reconnected: Boolean(result.reconnected),
          })
        );
        broadcastRoom(result.room);
        return;
      }

      const room = roomManager.getRoom(meta.roomCode);
      if (!room) {
        return sendError(ws, 'You are not connected to an active room.');
      }

      let actionResult = null;
      switch (type) {
        case 'add_bot':
          actionResult = roomManager.addBot(room, meta.playerToken, msg.seatIndex ?? null);
          break;
        case 'remove_seat':
          actionResult = roomManager.removeSeat(room, meta.playerToken, msg.seatIndex);
          break;
        case 'update_settings':
          actionResult = roomManager.updateSettings(room, meta.playerToken, msg.settings || {});
          break;
        case 'start_game':
          actionResult = roomManager.startGame(room, meta.playerToken);
          break;
        case 'respond_redeal':
          actionResult = roomManager.respondRedeal(room, meta.playerToken, Boolean(msg.accept));
          break;
        case 'place_bid':
          actionResult = roomManager.placeBid(room, meta.playerToken, msg.bid);
          break;
        case 'play_card':
          actionResult = roomManager.playCard(room, meta.playerToken, msg.cardId);
          break;
        case 'resume_from_autoplay':
          actionResult = roomManager.resumeFromAutoPlay(room, meta.playerToken);
          break;
        case 'next_round':
          actionResult = roomManager.nextRound(room, meta.playerToken);
          break;
        case 'send_reaction':
          actionResult = roomManager.sendReaction(room, meta.playerToken, {
            emoji: msg.emoji,
            message: msg.message,
          });
          if (actionResult?.ok) {
            for (const [clientWs, clientMeta] of clientsBySocket.entries()) {
              if (clientMeta.roomCode === room.code && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(
                  JSON.stringify({ type: 'reaction_event', entry: actionResult.entry })
                );
              }
            }
          }
          break;
        default:
          return sendError(ws, `Unknown action: ${type}`);
      }

      if (actionResult?.error) {
        return sendError(ws, actionResult.error);
      }

      broadcastRoom(room);
    });

    ws.on('close', () => {
      const metaSnapshot = clientsBySocket.get(ws);
      clientsBySocket.delete(ws);
      if (metaSnapshot?.roomCode && metaSnapshot?.playerToken) {
        roomManager.markDisconnected(metaSnapshot.roomCode, metaSnapshot.playerToken);
      }
    });
  });

  return {
    app,
    server,
    wss,
    roomManager,
    config,
    services: {
      otpService,
      authService,
      leaderboardService,
      gameRewardsService,
    },
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const config = loadConfig();
  await connectDB(config.mongoUrl);
  const { server } = createGameServer({ config });
  server.listen(config.port, () => {
    console.log(`Call Break server listening on http://localhost:${config.port}`);
  });
}
