import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createGameServer } from '../backend/index.js';

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString());
      if (waiters.length > 0) {
        const { predicate, resolve: res } = waiters[0];
        if (!predicate || predicate(parsed)) {
          waiters.shift();
          res(parsed);
          return;
        }
      }
      messages.push(parsed);
    });

    ws.nextMessage = (predicate) => {
      const idx = messages.findIndex((m) => !predicate || predicate(m));
      if (idx !== -1) {
        return Promise.resolve(messages.splice(idx, 1)[0]);
      }
      return new Promise((res) => waiters.push({ predicate, resolve: res }));
    };

    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

test('Express + WebSocket server serves app, creates room, joins friend, and starts 5-round game with bots', async () => {
  const { server, wss, roomManager } = createGameServer({
    configOverrides: { mongoUrl: '' },
    dbReadyFn: () => false,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Call Break Royal/);

    const hostWs = await connectWs(`ws://127.0.0.1:${port}/ws`);
    hostWs.send(
      JSON.stringify({
        type: 'create_room',
        playerName: 'HostPlayer',
        avatar: '👑',
        allowRedeal: false,
      })
    );

    const hostJoined = await hostWs.nextMessage((m) => m.type === 'session_joined');
    assert.equal(hostJoined.seatIndex, 0);
    const roomCode = hostJoined.roomCode;

    const roomInfoRes = await fetch(`http://127.0.0.1:${port}/api/room/${roomCode}`);
    assert.equal(roomInfoRes.status, 200);
    const roomInfo = await roomInfoRes.json();
    assert.equal(roomInfo.exists, true);
    assert.equal(roomInfo.openSeats, 3);

    const friendWs = await connectWs(`ws://127.0.0.1:${port}/ws`);
    friendWs.send(
      JSON.stringify({
        type: 'join_room',
        roomCode,
        playerName: 'FriendPlayer',
        avatar: '🦁',
      })
    );
    const friendJoined = await friendWs.nextMessage((m) => m.type === 'session_joined');
    assert.equal(friendJoined.seatIndex, 1);

    // Start game -> remaining 2 seats fill automatically with bots
    hostWs.send(JSON.stringify({ type: 'start_game' }));

    const startedState = await hostWs.nextMessage(
      (m) => m.type === 'room_state' && m.state.phase === 'bidding'
    );
    assert.equal(startedState.state.roundNumber, 1);
    assert.equal(startedState.state.settings.totalRounds, 5);
    assert.equal(startedState.state.seats.filter((s) => s.occupied).length, 4);
    assert.equal(startedState.state.seats.filter((s) => s.isBot).length, 2);
    assert.equal(startedState.state.seats[0].hand.length, 13);

    hostWs.close();
    friendWs.close();
  } finally {
    for (const room of roomManager.rooms.values()) {
      roomManager.clearTimers(room);
    }
    wss.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
