import { useCallback, useEffect, useState } from 'react';
import WorldCanvas from './game/WorldCanvas.jsx';
import { playCompleteSound, playMilestoneSound, setMasterVolume, VOLUME_LEVELS } from './game/sound.js';
import { LEVELS } from './levels.js';

const SAVE_KEY = 'coral-alembic-progress-v1';
const freshSave = () => ({ unlocked: 1, completed: {}, bestScores: {}, bestTimes: {}, sound: true, volume: 1 });

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(total / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function readSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    if (!raw || typeof raw !== 'object') return freshSave();
    const unlocked = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(raw.unlocked) || 1)));
    const completed = {};
    if (raw.completed && typeof raw.completed === 'object') {
      for (const l of LEVELS) {
        const entry = raw.completed[l.id];
        if (entry && typeof entry === 'object') {
          completed[l.id] = {
            stars: Math.max(0, Math.min(3, Math.floor(Number(entry.stars) || 0))),
            score: Math.max(0, Math.floor(Number(entry.score) || 0))
          };
        }
      }
    }
    const bestScores = {};
    if (raw.bestScores && typeof raw.bestScores === 'object') {
      for (const l of LEVELS) {
        const val = Math.floor(Number(raw.bestScores[l.id]) || 0);
        if (val > 0) bestScores[l.id] = val;
      }
    }
    const bestTimes = {};
    if (raw.bestTimes && typeof raw.bestTimes === 'object') {
      for (const l of LEVELS) {
        const val = Math.floor(Number(raw.bestTimes[l.id]) || 0);
        if (val > 0) bestTimes[l.id] = val;
      }
    }
    return {
      unlocked,
      completed,
      bestScores,
      bestTimes,
      sound: typeof raw.sound === 'boolean' ? raw.sound : true,
      volume: Math.max(0, Math.min(VOLUME_LEVELS.length - 1, Math.floor(Number(raw.volume ?? 1))))
    };
  } catch {
    return freshSave();
  }
}

export default function App() {
  const [save, setSave] = useState(readSave);
  const [screen, setScreen] = useState('home');
  const [levelId, setLevelId] = useState(1);
  const [runId, setRunId] = useState(1);
  const [stats, setStats] = useState(null);
  const [notice, setNotice] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const level = LEVELS[levelId - 1];

  useEffect(() => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    setMasterVolume(save.volume);
  }, [save]);

  useEffect(() => {
    if (screen !== 'playing') return undefined;
    const id = window.setInterval(() => {
      setStats((s) => (s ? { ...s, elapsed: (s.elapsed || 0) + 1 } : s));
    }, 1000);
    return () => window.clearInterval(id);
  }, [screen]);

  const startLevel = useCallback(
    (id, skipBriefing = false) => {
      if (id > save.unlocked) return;
      const cfg = LEVELS[id - 1];
      setLevelId(id);
      setRunId((r) => r + 1);
      setStats({
        score: 0,
        restored: 0,
        pearls: 0,
        resources: cfg.resources,
        health: cfg.health,
        water: cfg.water,
        streak: 0,
        maxStreak: 0,
        comboBonus: 0,
        lastActionAt: 0,
        elapsed: 0,
        started: Date.now()
      });
      setNotice('');
      setConfirmReset(false);
      setScreen(skipBriefing ? 'playing' : 'briefing');
    },
    [save.unlocked]
  );

  useEffect(() => {
    const onGlobalKey = (e) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      if (key === 'm') {
        setSave((s) => ({ ...s, sound: !s.sound }));
      } else if (key === 'r' && (screen === 'playing' || screen === 'paused')) {
        startLevel(levelId, true);
      } else if (e.key === 'Escape' && (screen === 'levels' || screen === 'briefing')) {
        setScreen(screen === 'briefing' ? 'levels' : 'home');
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [screen, levelId, startLevel]);

  const applyActionStreak = (s, basePoints) => {
    const now = Date.now();
    const withinWindow = s.lastActionAt > 0 && now - s.lastActionAt <= 5500;
    const streak = withinWindow ? s.streak + 1 : 1;
    const bonus = streak > 1 ? Math.min(60, (streak - 1) * 15) : 0;
    return {
      streak,
      maxStreak: Math.max(s.maxStreak || 0, streak),
      comboBonus: (s.comboBonus || 0) + bonus,
      lastActionAt: now,
      score: s.score + basePoints + bonus
    };
  };

  const handleCollect = useCallback(() => {
    setNotice('');
    setStats((s) => (s ? { ...s, resources: s.resources + 1, ...applyActionStreak(s, 35) } : s));
  }, []);

  const handlePearl = useCallback(() => {
    setNotice('');
    setStats((s) =>
      s
        ? {
            ...s,
            pearls: s.pearls + 1,
            health: Math.min(100, s.health + 3),
            water: Math.min(100, s.water + 1),
            ...applyActionStreak(s, 80)
          }
        : s
    );
  }, []);

  const handleRestore = useCallback(() => {
    setNotice('');
    setStats((s) =>
      s && s.resources >= 1
        ? {
            ...s,
            resources: s.resources - 1,
            restored: s.restored + 1,
            health: Math.min(100, s.health + 9),
            water: Math.min(100, s.water + 2),
            ...applyActionStreak(s, 150)
          }
        : s
    );
  }, []);

  const handleBlocked = useCallback(() => {
    setNotice('You need a restoration supply. Collect a glowing shell first.');
  }, []);

  const handleTogglePause = useCallback(() => {
    setScreen((prev) => (prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev));
  }, []);

  const completeMission = useCallback(() => {
    if (!stats) return;
    const pearlsNeeded = level.pearls || 0;
    const missing = [];
    if (stats.restored < level.target) {
      missing.push(`${level.target - stats.restored} more coral`);
    }
    if (stats.pearls < pearlsNeeded) {
      missing.push(`${pearlsNeeded - stats.pearls} more pearl${pearlsNeeded - stats.pearls > 1 ? 's' : ''}`);
    }
    if (stats.health < 55) {
      missing.push('at least 55% reef health');
    }

    if (missing.length > 0) {
      setNotice(`Mission not complete yet — need ${missing.join(', ')}.`);
      return;
    }

    const baseScore = level.target * 150 + pearlsNeeded * 80;
    const shellCount = level.shells || 3;
    const threeStarScore = baseScore + Math.max(1, shellCount - 1) * 35;
    const twoStarScore = baseScore + 35;
    const stars = stats.score >= threeStarScore ? 3 : stats.score >= twoStarScore ? 2 : 1;

    const elapsed = Math.max(1, stats.elapsed || 0);
    const speedBonus =
      elapsed <= level.parTime ? Math.round(((level.parTime - elapsed) / level.parTime) * 120) : 0;
    const finalScore = stats.score + speedBonus;
    const prevBestTime = save.bestTimes?.[levelId];
    const isNewBestTime = !prevBestTime || elapsed < prevBestTime;

    setStats((s) => (s ? { ...s, score: finalScore, speedBonus, isNewBestTime } : s));

    setSave((prev) => {
      const prevStars = prev.completed[levelId]?.stars || 0;
      const prevBest = prev.bestScores[levelId] || 0;
      const prevTime = prev.bestTimes?.[levelId];
      const nextBestTime = prevTime ? Math.min(prevTime, elapsed) : elapsed;
      return {
        ...prev,
        unlocked: Math.max(prev.unlocked, Math.min(4, levelId + 1)),
        completed: {
          ...prev.completed,
          [levelId]: {
            stars: Math.max(prevStars, stars),
            score: Math.max(prevBest, finalScore)
          }
        },
        bestScores: {
          ...prev.bestScores,
          [levelId]: Math.max(prevBest, finalScore)
        },
        bestTimes: {
          ...(prev.bestTimes || {}),
          [levelId]: nextBestTime
        }
      };
    });

    playCompleteSound(save.sound);
    setNotice('');
    setScreen('complete');
  }, [stats, level, levelId, save.sound]);

  const nextLevel = () => {
    if (levelId < 4) {
      startLevel(levelId + 1);
    } else {
      setScreen('victory');
    }
  };

  const resetProgress = () => {
    setSave(freshSave());
    setConfirmReset(false);
    setStats(null);
    setScreen('home');
  };

  const completedCount = Object.keys(save.completed).length;
  const pearlsNeeded = level.pearls || 0;
  const restoredPct = Math.min(100, Math.round(((stats?.restored || 0) / level.target) * 100));
  const missionReady = Boolean(
    stats && stats.restored >= level.target && stats.pearls >= pearlsNeeded && stats.health >= 55
  );

  useEffect(() => {
    if (screen === 'playing' && missionReady) {
      playMilestoneSound(save.sound);
    }
  }, [missionReady, screen, save.sound]);

  const controls = (
    <div className="controls-line">
      <span>
        <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> / arrows <small>Swim</small>
      </span>
      <span>
        <kbd>E</kbd> / <kbd>Space</kbd> <small>Interact</small>
      </span>
      <span>
        <kbd>SHIFT</kbd> <small>Boost</small>
      </span>
      <span>
        <kbd>ESC</kbd> <small>Pause</small>
      </span>
    </div>
  );

  const isGameActive = (screen === 'playing' || screen === 'paused') && stats;

  return (
    <main className="app-shell">
      <a className="skip-link visually-hidden" href="#main-content">
        Skip to content
      </a>
      <header className="topbar">
        <button className="brand" onClick={() => setScreen('home')}>
          <span className="brand-mark">✿</span>
          <span>
            CORAL <b>ALEMBIC</b>
            <small>OCEAN RESTORATION PROJECT</small>
          </span>
        </button>
        <div className="top-actions">
          <span className="save-label">
            <i /> PROGRESS SAVED
          </span>
          <button
            type="button"
            className="sound-button"
            onClick={() => setSave((s) => ({ ...s, sound: !s.sound }))}
            aria-label="Toggle sound"
            aria-pressed={save.sound}
          >
            {save.sound ? '♫' : '♪'} {save.sound ? 'Sound on' : 'Sound off'}
          </button>
          <button
            type="button"
            className="sound-button"
            onClick={() => setSave((s) => ({ ...s, volume: ((s.volume ?? 1) + 1) % VOLUME_LEVELS.length }))}
            aria-label={`Cycle volume, currently ${VOLUME_LEVELS[save.volume ?? 1].label}`}
          >
            Vol: {VOLUME_LEVELS[save.volume ?? 1].label}
          </button>
        </div>
      </header>

      <div id="main-content" tabIndex={-1}>
        {screen === 'home' && (
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span /> AN UNDERWATER SIMULATION ADVENTURE
            </div>
            <h1>
              Small actions.
              <br />
              <em>Ocean-sized</em> change.
            </h1>
            <p>
              Dive into a living underwater world. Restore coral gardens, protect marine life and
              bring balance back to the blue.
            </p>
            <div className="hero-actions">
              <button className="primary-btn" onClick={() => startLevel(save.unlocked)}>
                {completedCount === 4
                  ? 'Replay final reef'
                  : save.completed[save.unlocked - 1]
                    ? 'Continue expedition'
                    : 'Start expedition'}{' '}
                <span>↗</span>
              </button>
              <button className="ghost-btn" onClick={() => setScreen('levels')}>
                Explore the levels
              </button>
            </div>
            <div className="hero-meta">
              <span>✦ 4 STORY LEVELS</span>
              <span>◉ ECOSYSTEM SIMULATION</span>
              <span>⌁ SAVE YOUR JOURNEY</span>
            </div>
          </div>
          <div className="hero-art">
            <div className="sun-glow" />
            <div className="hero-orbit orbit-one" />
            <div className="hero-orbit orbit-two" />
            <div className="hero-coral coral-one">♆</div>
            <div className="hero-coral coral-two">✿</div>
            <div className="hero-fish">◁</div>
            <div className="hero-bubble b1" />
            <div className="hero-bubble b2" />
            <div className="hero-bubble b3" />
            <div className="art-caption">
              <span>01 / 04</span>
              <b>THE REEF IS CALLING</b>
            </div>
          </div>
          <div className="stats-strip">
            <div>
              <strong>04</strong>
              <span>UNIQUE ENVIRONMENTS</span>
            </div>
            <div>
              <strong>∞</strong>
              <span>WAYS TO RESTORE</span>
            </div>
            <div>
              <strong>01</strong>
              <span>SHARED OCEAN</span>
            </div>
            <div className="strip-progress">
              <strong>
                {completedCount}
                <small>/ 4</small>
              </strong>
              <span>LEVELS COMPLETED</span>
            </div>
          </div>
        </section>
      )}

      {screen === 'levels' && (
        <section className="content-section">
          <div className="section-heading">
            <div>
              <div className="eyebrow">YOUR EXPEDITION</div>
              <h2>
                Choose your <em>waters.</em>
              </h2>
              <p>Four regions. One ocean. Every restored reef brings the world closer to balance.</p>
            </div>
            <button className="ghost-btn" onClick={() => setScreen('home')}>
              ← Back home
            </button>
          </div>
          <div className="level-grid">
            {LEVELS.map((l, i) => {
              const locked = l.id > save.unlocked;
              const done = !!save.completed[l.id];
              return (
                <article className={`level-card ${locked ? 'locked' : ''}`} key={l.id}>
                  <div className={`level-art art-${l.id}`}>
                    <span>0{l.id}</span>
                    <b>{['☼', '✿', '◈', '✧'][i]}</b>
                    <small>{l.biome}</small>
                  </div>
                  <div className="level-body">
                    <div className="card-kicker">
                      LEVEL 0{l.id} · {l.difficulty.toUpperCase()}
                    </div>
                    <h3>{l.title}</h3>
                    <p>{l.description}</p>
                    <div className="card-footer">
                      <span>
                        {done
                          ? '★'.repeat(save.completed[l.id].stars) +
                            '☆'.repeat(3 - save.completed[l.id].stars)
                          : locked
                            ? '🔒 LOCKED'
                            : '○ READY'}{' '}
                        {done && (
                          <small>
                            {' '}
                            · BEST {save.bestScores[l.id] || 0}
                            {save.bestTimes?.[l.id] ? ` · ${formatTime(save.bestTimes[l.id])}` : ''}
                          </small>
                        )}
                      </span>
                      <button disabled={locked} onClick={() => startLevel(l.id)}>
                        {locked ? 'Locked' : done ? 'Replay' : 'Play'} ↗
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="progress-note">
            <span>✦</span> Complete each region to unlock the next. Your expedition is saved
            automatically.
          </div>
        </section>
      )}

      {screen === 'briefing' && (
        <section className="briefing-panel">
          <div className="eyebrow">EXPEDITION BRIEFING · LEVEL 0{levelId}</div>
          <div className="briefing-layout">
            <div>
              <h2>{level.title}</h2>
              <p>{level.description}</p>
              <div className="mission-box">
                <span>PRIMARY OBJECTIVE</span>
                <strong>{level.goal}</strong>
                <small>
                  Keep ecosystem health at 55% or above to complete this mission. Collect extra
                  shells for a 3-star rating.
                </small>
              </div>
              <div className="briefing-actions">
                <button className="primary-btn" onClick={() => setScreen('playing')}>
                  Enter the water <span>↗</span>
                </button>
                <button className="ghost-btn" onClick={() => setScreen('levels')}>
                  All levels
                </button>
              </div>
            </div>
            <div className={`briefing-art art-${levelId}`}>
              <span>{level.biome}</span>
              <b>{['☼', '✿', '◈', '✧'][levelId - 1]}</b>
            </div>
          </div>
        </section>
      )}

      {isGameActive && (
        <section className="play-section">
          <div className="play-heading">
            <div>
              <div className="eyebrow">LIVE EXPEDITION · LEVEL 0{levelId}</div>
              <h2>{level.title}</h2>
            </div>
            <button className="ghost-btn" onClick={handleTogglePause}>
              Ⅱ Pause
            </button>
          </div>
          <div className="hud-grid">
            <div>
              <small>SCORE</small>
              <strong>
                {stats.score.toLocaleString()}
                {stats.streak > 1 && <span className="streak-pill"> x{stats.streak}</span>}
              </strong>
            </div>
            <div>
              <small>REEF HEALTH</small>
              <strong>{stats.health}%</strong>
              <div
                className="meter"
                role="progressbar"
                aria-label="Reef health"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={stats.health}
              >
                <i style={{ width: `${stats.health}%` }} />
              </div>
            </div>
            <div>
              <small>RESTORATION</small>
              <strong>
                {stats.restored}/{level.target}
              </strong>
              <div
                className="meter"
                role="progressbar"
                aria-label="Coral restoration progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={restoredPct}
              >
                <i style={{ width: `${restoredPct}%` }} />
              </div>
            </div>
            <div>
              <small>SUPPLIES</small>
              <strong>
                {stats.resources} <span>✦</span>
              </strong>
            </div>
            <div>
              <small>TIME · PAR {formatTime(level.parTime)}</small>
              <strong className={stats.elapsed <= level.parTime ? 'pace-good' : 'pace-over'}>
                {formatTime(stats.elapsed)}
              </strong>
            </div>
            {pearlsNeeded > 0 && (
              <div>
                <small>PEARLS</small>
                <strong>
                  {stats.pearls}/{pearlsNeeded}
                </strong>
              </div>
            )}
          </div>

          <WorldCanvas
            level={level}
            runId={runId}
            state={screen}
            resources={stats.resources}
            health={stats.health}
            onCollect={handleCollect}
            onRestore={handleRestore}
            onPearl={handlePearl}
            onBlocked={handleBlocked}
            onTogglePause={handleTogglePause}
            soundOn={save.sound}
          />

          <div className="game-bottom">
            <div>{controls}</div>
            <div className="game-actions">
              <span>
                WATER QUALITY <b>{stats.water}%</b>
              </span>
              <button
                className={`primary-btn compact ${missionReady ? 'mission-ready' : ''}`}
                onClick={completeMission}
              >
                {missionReady ? 'Complete mission ↗' : 'Check mission ↗'}
              </button>
            </div>
          </div>
          {notice && (
            <p className="notice" role="status" aria-live="polite">
              {notice}
            </p>
          )}
          <p className="game-tip">
            Swim close to coral and glowing objects (or click/tap to swim), hold <kbd>Shift</kbd>{' '}
            to boost, and press <kbd>E</kbd> to interact. Shells provide supplies; restore coral to
            raise reef health.
          </p>
        </section>
      )}

      {screen === 'paused' && (
        <section className="modal-stage modal-overlay" role="dialog" aria-modal="true" aria-labelledby="pause-modal-title">
          <div className="modal-card">
            <div className="eyebrow">EXPEDITION ON HOLD</div>
            <h2 id="pause-modal-title">
              Take a <em>breather.</em>
            </h2>
            <p>Your reef is waiting right where you left it.</p>
            <button className="primary-btn full" onClick={() => setScreen('playing')}>
              Resume expedition ↗
            </button>
            <button className="ghost-btn full" onClick={() => startLevel(levelId, true)}>
              Restart this level
            </button>
            <button className="text-btn" onClick={() => setScreen('levels')}>
              Return to level selection
            </button>
          </div>
        </section>
      )}

      {screen === 'complete' && stats && (
        <section className="modal-stage" aria-labelledby="complete-modal-title">
          <div className="modal-card">
            <div className="success-icon" aria-hidden="true">✿</div>
            <div className="eyebrow">REGION RESTORED · LEVEL 0{levelId}</div>
            <h2 id="complete-modal-title">
              Beautiful <em>work.</em>
            </h2>
            <p>You helped this reef grow stronger. The ocean is a little healthier today.</p>
            <div className="result-stars">
              {'★'.repeat(save.completed[levelId]?.stars || 1)}
              <span>{'★'.repeat(3 - (save.completed[levelId]?.stars || 1))}</span>
            </div>
            {stats.isNewBestTime && <div className="best-time-badge">NEW BEST TIME · {formatTime(stats.elapsed)}</div>}
            <div className="result-stats">
              <div>
                <b>{stats.score}</b>
                <small>FINAL SCORE</small>
              </div>
              <div>
                <b>{formatTime(stats.elapsed)}</b>
                <small>CLEAR TIME</small>
              </div>
              <div>
                <b>{stats.health}%</b>
                <small>REEF HEALTH</small>
              </div>
            </div>
            <div className="bonus-line">
              <span>
                SPEED BONUS <b>+{stats.speedBonus || 0}</b>
              </span>
              <span>
                RESONANCE <b>+{stats.comboBonus || 0}</b>
              </span>
              <span>
                MAX STREAK <b>x{Math.max(1, stats.maxStreak || 1)}</b>
              </span>
            </div>
            <button className="primary-btn full" onClick={nextLevel}>
              {levelId === 4 ? 'See the restored world' : 'Next level'} ↗
            </button>
            <button className="ghost-btn full" onClick={() => setScreen('levels')}>
              Level selection
            </button>
          </div>
        </section>
      )}

      {screen === 'victory' && (
        <section className="modal-stage victory-stage" aria-labelledby="victory-modal-title">
          <div className="modal-card victory-card">
            <div className="success-icon" aria-hidden="true">✧</div>
            <div className="eyebrow">THE EXPEDITION IS COMPLETE</div>
            <h2 id="victory-modal-title">
              WORLD <em>RESTORED.</em>
            </h2>
            <p>
              Four regions. Countless small acts of care. The ocean is thriving again, thanks to
              you.
            </p>
            <div className="victory-grid">
              {LEVELS.map((l) => (
                <div key={l.id}>
                  <b>0{l.id}</b>
                  <span>{l.title}</span>
                  <small>{'★'.repeat(save.completed[l.id]?.stars || 0)}</small>
                </div>
              ))}
            </div>
            <button className="primary-btn full" onClick={() => setScreen('home')}>
              Return to the ocean ↗
            </button>
            {!confirmReset ? (
              <button className="ghost-btn full" onClick={() => setConfirmReset(true)}>
                Start a fresh expedition
              </button>
            ) : (
              <div className="confirm-box">
                <p>Reset all four level records and start again?</p>
                <div className="confirm-actions">
                  <button className="primary-btn" onClick={resetProgress}>
                    Confirm reset
                  </button>
                  <button className="ghost-btn" onClick={() => setConfirmReset(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      </div>

      <footer>
        <span>© 2026 CORAL ALEMBIC</span>
        <span>
          MADE FOR A HEALTHIER BLUE PLANET <b>✦</b>
        </span>
        <button onClick={() => setScreen('levels')}>EXPEDITION MAP</button>
      </footer>
    </main>
  );
}
