import { useEffect, useState, useSyncExternalStore } from 'react';
import { LoaderCircle, RotateCcw } from 'lucide-react';
import { gamePools, getGamePoolStats, poolFreeNotes } from '../games/pools';
import { POOL_GAMES, resetAllUsed, resetUsed, subscribeUsed } from '../lib/usedPool';
import { sound } from '../lib/sound';
import { getGameDataError, getGameDataVersion, isDataGame, isGameDataLoaded, loadGameData, subscribeGameData } from '../lib/dataLoader';

let version = 0;
function subscribe(listener: () => void) {
  const update = () => { version++; listener(); };
  const a = subscribeUsed(update);
  const b = subscribeGameData(update);
  return () => { a(); b(); };
}
const getSnapshot = () => version;

export function usePoolVersion(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function PoolBadge({ gameId }: { gameId: string }) {
  usePoolVersion();
  const pool = gamePools[gameId];
  if (!pool) {
    const note = poolFreeNotes[gameId];
    return note ? <span className="pool-badge" data-testid={'pool-badge-' + gameId}>{note}</span> : null;
  }
  const stats = getGamePoolStats(gameId);
  return <span className="pool-badge" data-testid={'pool-badge-' + gameId}
    title={stats.used + ' kullanıldı'}>
    {stats.remaining} / {stats.total} {pool.unit}
  </span>;
}

function useReset(reset: () => void) {
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 3500);
    return () => window.clearTimeout(t);
  }, [done]);
  return {
    confirming,
    done,
    request: () => { sound.play('click'); setDone(false); setConfirming(true); },
    cancel: () => setConfirming(false),
    confirm: () => { reset(); sound.play('click'); setConfirming(false); setDone(true); },
  };
}

export function useGameDataReady(gameId: string): boolean {
  useSyncExternalStore(subscribeGameData, getGameDataVersion, getGameDataVersion);
  return isGameDataLoaded(gameId);
}

export function GameDataStatus({ gameId }: { gameId: string }) {
  const ready = useGameDataReady(gameId);
  if (ready || !isDataGame(gameId)) return null;
  const error = getGameDataError(gameId);
  return <div className="pool-loading" data-testid="pool-loading" role={error ? 'alert' : 'status'}>
    {error ? <>
      <span>{error}</span>
      <button type="button" className="pool-reset" onClick={() => { void loadGameData(gameId).catch(() => {}); }}>Tekrar Dene</button>
    </> : <span><LoaderCircle size={16} className="pool-spinner" /> Oyun içeriği yükleniyor…</span>}
  </div>;
}

export function LobbyPoolStatus({ gameId }: { gameId: string }) {
  usePoolVersion();
  const control = useReset(() => resetUsed(gameId));
  const pool = gamePools[gameId];
  if (!pool) return null;
  const stats = getGamePoolStats(gameId);
  const percent = stats.total ? (stats.remaining / stats.total) * 100 : 0;
  return <div className="pool-status" data-testid="lobby-pool">
    <div className="pool-status-top">
      <strong className="pool-count" data-testid="lobby-pool-count">
        Havuz: {stats.remaining} / {stats.total} kalan <span>({stats.used} kullanıldı)</span>
      </strong>
    </div>
    <div className="pool-progress" role="progressbar" aria-label="Kalan içerik"
      aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={stats.remaining}>
      <span style={{ width: percent + '%' }} />
    </div>
    {stats.remaining === 0 && <p className="pool-note">Bu havuzun tamamı oynandı. Sıfırlayabilir veya oyuna devam edebilirsiniz.</p>}
    {control.confirming ? <div className="pool-actions">
      <button type="button" className="pool-reset confirm" onClick={control.confirm}>Emin misin? Sıfırla</button>
      <button type="button" className="pool-reset" onClick={control.cancel}>Vazgeç</button>
    </div> : <div className="pool-actions">
      <button type="button" className="pool-reset" disabled={stats.used === 0} onClick={control.request}>
        <RotateCcw size={15} /> Kullanılanları Sıfırla
      </button>
    </div>}
    {control.done && <p className="pool-note success" role="status">Tüm içerikler yeniden kullanılabilir.</p>}
  </div>;
}

export function GlobalPoolReset() {
  usePoolVersion();
  const control = useReset(resetAllUsed);
  const used = POOL_GAMES.reduce((sum, id) => sum + getGamePoolStats(id).used, 0);
  return <div className="global-pool-reset">
    {control.confirming ? <>
      <span className="global-pool-question">İçerik havuzu olan {POOL_GAMES.length} oyunun tümü sıfırlansın mı?</span>
      <button type="button" className="pool-reset confirm" onClick={control.confirm}>Emin misin? Sıfırla</button>
      <button type="button" className="pool-reset" onClick={control.cancel}>Vazgeç</button>
    </> : <button type="button" className="pool-reset" disabled={used === 0} onClick={control.request}>
      <RotateCcw size={16} /> Tüm Kullanılanları Sıfırla
    </button>}
    {control.done && <span className="pool-note success" role="status">Tüm oyunlar sıfırlandı.</span>}
  </div>;
}
