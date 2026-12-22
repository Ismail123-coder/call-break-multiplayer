import React, { useCallback, useState } from 'react';
import { GAME_PHASES } from '../../shared/constants.js';
import { useGameSocket } from './hooks/useGameSocket.js';
import { useAuth } from './context/AuthContext.jsx';
import { HomeScreen } from './components/HomeScreen.jsx';
import { Lobby } from './components/Lobby.jsx';
import { GameTable } from './components/GameTable.jsx';
import { RulesModal } from './components/RulesModal.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { ProfileModal } from './components/ProfileModal.jsx';
import { LeaderboardModal } from './components/LeaderboardModal.jsx';
import { ShopModal } from './components/ShopModal.jsx';

export default function App() {
  const { refreshUser, bumpLeaderboard } = useAuth();

  const handleMatchStatsUpdated = useCallback(() => {
    refreshUser();
    bumpLeaderboard();
  }, [refreshUser, bumpLeaderboard]);

  const {
    connected,
    roomState,
    serverClockOffset,
    errorMsg,
    activeReactions,
    reconnectForAuthChange,
    createRoom,
    joinRoom,
    addBot,
    removeSeat,
    updateSettings,
    startGame,
    respondRedeal,
    placeBid,
    playCard,
    resumeFromAutoPlay,
    nextRound,
    sendReaction,
    leaveRoom,
  } = useGameSocket({ onMatchStatsUpdated: handleMatchStatsUpdated });

  const [showRules, setShowRules] = useState(false);
  const [authModalMode, setAuthModalMode] = useState(null); // null | 'login' | 'signup'
  const [showProfile, setShowProfile] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showShop, setShowShop] = useState(false);

  return (
    <div className="cb-app">
      {!roomState ? (
        <HomeScreen
          connected={connected}
          errorMsg={errorMsg}
          onCreateRoom={createRoom}
          onJoinRoom={joinRoom}
          onOpenRules={() => setShowRules(true)}
          onOpenAuth={(mode) => setAuthModalMode(mode || 'login')}
          onOpenProfile={() => setShowProfile(true)}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onOpenShop={() => setShowShop(true)}
        />
      ) : roomState.phase === GAME_PHASES.LOBBY ? (
        <Lobby
          roomState={roomState}
          errorMsg={errorMsg}
          onAddBot={addBot}
          onRemoveSeat={removeSeat}
          onUpdateSettings={updateSettings}
          onStartGame={startGame}
          onLeaveRoom={leaveRoom}
        />
      ) : (
        <GameTable
          roomState={roomState}
          serverClockOffset={serverClockOffset}
          errorMsg={errorMsg}
          activeReactions={activeReactions}
          onRespondRedeal={respondRedeal}
          onPlaceBid={placeBid}
          onPlayCard={playCard}
          onResumeFromAutoPlay={resumeFromAutoPlay}
          onNextRound={nextRound}
          onPlayAgain={startGame}
          onReplaceWithBot={removeSeat}
          onSendReaction={sendReaction}
          onOpenRules={() => setShowRules(true)}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onLeaveRoom={leaveRoom}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onAuthenticated={() => {
            reconnectForAuthChange();
            bumpLeaderboard();
          }}
        />
      )}

      {showProfile && (
        <ProfileModal
          onClose={() => setShowProfile(false)}
          onOpenShop={() => setShowShop(true)}
          onOpenAuth={(mode) => setAuthModalMode(mode || 'login')}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal onClose={() => setShowLeaderboard(false)} />
      )}

      {showShop && (
        <ShopModal
          onClose={() => setShowShop(false)}
          onOpenAuth={(mode) => setAuthModalMode(mode || 'login')}
        />
      )}
    </div>
  );
}
