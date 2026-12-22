import { useCallback, useEffect, useRef, useState } from 'react';
import { soundFX } from '../utils/sound.js';
import { GAME_PHASES } from '../../../shared/constants.js';

const SESSION_KEY = 'callbreak_session_v1';

function getWsUrl() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredSession(session) {
  try {
    if (!session) {
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function useGameSocket({ onMatchStatsUpdated } = {}) {
  const wsRef = useRef(null);
  const prevStateRef = useRef(null);
  const statsCallbackRef = useRef(onMatchStatsUpdated);
  statsCallbackRef.current = onMatchStatsUpdated;

  const [connected, setConnected] = useState(false);
  const [roomState, setRoomState] = useState(null);
  const [serverClockOffset, setServerClockOffset] = useState(0);
  const [errorMsg, setErrorMsg] = useState(null);
  const [activeReactions, setActiveReactions] = useState({}); // seatIndex -> entry

  const clearError = useCallback(() => setErrorMsg(null), []);

  const connect = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState <= 1) return;

    const ws = new WebSocket(getWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      const saved = readStoredSession();
      const urlParams = new URLSearchParams(window.location.search);
      const urlRoom = urlParams.get('room');

      if (saved?.roomCode && saved?.playerToken) {
        if (!urlRoom || urlRoom.toUpperCase() === saved.roomCode.toUpperCase()) {
          ws.send(
            JSON.stringify({
              type: 'join_room',
              roomCode: saved.roomCode,
              playerToken: saved.playerToken,
            })
          );
        }
      }
    };

    ws.onmessage = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      if (data.type === 'error') {
        setErrorMsg(data.message);
        return;
      }

      if (data.type === 'session_joined') {
        writeStoredSession({
          roomCode: data.roomCode,
          playerToken: data.playerToken,
          seatIndex: data.seatIndex,
        });
        const url = new URL(window.location.href);
        url.searchParams.set('room', data.roomCode);
        window.history.replaceState({}, '', url.toString());
        return;
      }

      if (data.type === 'match_stats_updated') {
        statsCallbackRef.current?.(data);
        return;
      }

      if (data.type === 'reaction_event' && data.entry) {
        const entry = data.entry;
        setActiveReactions((prev) => ({
          ...prev,
          [entry.seatIndex]: entry,
        }));
        setTimeout(() => {
          setActiveReactions((prev) => {
            if (prev[entry.seatIndex]?.id !== entry.id) return prev;
            const next = { ...prev };
            delete next[entry.seatIndex];
            return next;
          });
        }, 3200);
        return;
      }

      if (data.type === 'room_state') {
        const next = data.state;
        const prev = prevStateRef.current;

        if (typeof next.serverTime === 'number') {
          setServerClockOffset(next.serverTime - Date.now());
        }

        if (prev) {
          const prevTrickLen = prev.currentTrick?.length || 0;
          const nextTrickLen = next.currentTrick?.length || 0;
          if (nextTrickLen > prevTrickLen) {
            soundFX.playCard();
          }
          if (!prev.trickResolutionPending && next.trickResolutionPending) {
            soundFX.playTrickWin();
          }
          if (
            prev.phase !== GAME_PHASES.ROUND_END &&
            (next.phase === GAME_PHASES.ROUND_END || next.phase === GAME_PHASES.GAME_OVER)
          ) {
            soundFX.playRoundEnd();
          }
        }

        prevStateRef.current = next;
        setRoomState(next);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setTimeout(() => {
        connect();
      }, 1500);
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [connect]);

  const send = useCallback((payload) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setErrorMsg('Connecting to game server, please try again in a moment.');
      return;
    }
    setErrorMsg(null);
    wsRef.current.send(JSON.stringify(payload));
  }, []);

  const reconnectForAuthChange = useCallback(() => {
    if (wsRef.current && !readStoredSession()) {
      wsRef.current.close();
    }
  }, []);

  const leaveRoom = useCallback(() => {
    writeStoredSession(null);
    setRoomState(null);
    prevStateRef.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    if (wsRef.current) {
      wsRef.current.close();
    }
  }, []);

  return {
    connected,
    roomState,
    serverClockOffset,
    errorMsg,
    clearError,
    activeReactions,
    reconnectForAuthChange,
    createRoom: (opts) => send({ type: 'create_room', ...opts }),
    joinRoom: (opts) => send({ type: 'join_room', ...opts }),
    addBot: (seatIndex = null) => send({ type: 'add_bot', seatIndex }),
    removeSeat: (seatIndex) => send({ type: 'remove_seat', seatIndex }),
    updateSettings: (settings) => send({ type: 'update_settings', settings }),
    startGame: () => send({ type: 'start_game' }),
    respondRedeal: (accept) => send({ type: 'respond_redeal', accept }),
    placeBid: (bid) => {
      soundFX.playBid();
      send({ type: 'place_bid', bid });
    },
    playCard: (cardId) => send({ type: 'play_card', cardId }),
    resumeFromAutoPlay: () => send({ type: 'resume_from_autoplay' }),
    nextRound: () => send({ type: 'next_round' }),
    sendReaction: (payload) => send({ type: 'send_reaction', ...payload }),
    leaveRoom,
  };
}
