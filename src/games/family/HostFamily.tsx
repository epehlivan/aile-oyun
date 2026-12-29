import { ArrowRight, Check, Play, Shuffle, Square } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Avatar, Leaderboard, OPTIONS, Timer, useRemaining } from '../../components/ui';
import type { HostController } from '../../lib/host';
import { formatScore } from '../../lib/utils';
import { sortedPlayers } from '../quiz/engine';
import type { GameState } from '../types';
import { categoryOf } from './cityScoring';
import { familySettings } from './engine';
import { MEMORY_LEVELS, memoryItem } from './memory';
import { cellClass, cellReason, MemoryBoard, OptionFace, RollingLetter } from './Shared';
import type { CityPublic, MemoryPublic } from './types';

export function HostFamily({ c, s }: { c: HostController; s: GameState }) {
  if (!s.family) return null;
  return s.family.kind === 'city' ? <HostCity c={c} s={s} f={s.family} /> : <HostMemory c={c} s={s} f={s.family} />;
}

function LetterTrack({ f }: { f: CityPublic }) {
  return <div className="city-track" aria-label={'Tur ' + f.round + ' / ' + f.total}>
    {Array.from({ length: f.total }, (_, i) => {
      const letter = f.used[i];
      const current = i === f.round - 1;
      return <span key={i} className={(letter ? 'used ' : '') + (current ? 'current' : '')}>{letter ?? (current ? f.letter : i + 1)}</span>;
    })}
  </div>;
}

function HostCity({ c, s, f }: { c: HostController; s: GameState; f: CityPublic }) {
  const players = s.players.filter(p => s.participants.includes(p.playerId));
  const cfg = familySettings(s.settings);
  const header = <div className="fam-top">
    <div className="fam-title"><span className="kicker">📝 İSİM ŞEHİR HAYVAN</span><strong>Tur {f.round} / {f.total}</strong></div>
    <LetterTrack f={f} />
  </div>;

  if (f.stage === 'letter') {
    return <section className="fam-screen animate-in">
      {header}
      <div className="city-draw glass">
        <span className="kicker">{f.round === 1 ? 'İLK HARFİMİZ' : 'SIRADAKİ HARF'}</span>
        <RollingLetter letter={f.letter} rollId={f.rollId} />
        <div className="city-cats">
          {f.categories.map(id => <span key={id} className="pill">{categoryOf(id).emoji} {categoryOf(id).label}</span>)}
        </div>
        <div className="screen-actions">
          <button className="btn btn-ghost btn-lg" onClick={() => c.partyAction('reroll')}><Shuffle size={21} /> Başka Harf</button>
          <button className="btn btn-primary btn-lg" onClick={() => c.partyAction('go')}><Play size={21} fill="currentColor" /> Süreyi Başlat</button>
        </div>
        <p className="muted">Harfi beğenmediyseniz başka bir harf çekin. Herkesin {cfg.cityTime} saniyesi olacak.</p>
      </div>
    </section>;
  }

  if (f.stage === 'writing' || f.stage === 'collecting') {
    const doneCount = players.filter(p => f.done[p.playerId]).length;
    return <section className="fam-screen animate-in">
      {header}
      <div className="city-play">
        <div className="city-play-letter glass">
          <div className="city-letter static"><span>{f.letter}</span></div>
          <h2>{f.stage === 'collecting' ? 'Kalemler bırakıldı!' : f.letter + ' ile başlayanları yazın!'}</h2>
          <div className="city-cats">
            {f.categories.map(id => <span key={id} className="pill">{categoryOf(id).emoji} {categoryOf(id).label}</span>)}
          </div>
        </div>
        <div className="city-writers glass">
          {f.stage === 'writing' ? <Timer state={s} /> : <p className="city-collecting">Cevaplar toplanıyor…</p>}
          <div className="city-writer-list">
            {players.map(p => {
              const filled = f.progress[p.playerId] ?? 0;
              const done = !!f.done[p.playerId];
              return <div key={p.playerId} className={'city-writer' + (done ? ' done' : '')} data-testid="city-writer">
                <Avatar player={p} size="sm" />
                <strong>{p.name}</strong>
                <div className="city-dots">{f.categories.map((id, i) => <i key={id} className={i < filled ? 'on' : ''} />)}</div>
                <span>{done ? <><Check size={16} /> Bitti</> : filled + '/' + f.categories.length}</span>
              </div>;
            })}
          </div>
          <div className="city-writers-foot">
            <span className="muted">{doneCount} / {players.length} oyuncu bitirdi</span>
            {f.stage === 'writing' && <button className="btn btn-ghost btn-sm" onClick={() => c.partyAction('stop')}><Square size={15} /> Turu Bitir</button>}
          </div>
        </div>
      </div>
    </section>;
  }

  const board = f.board ?? {};
  const rows = sortedPlayers(s.players.filter(p => board[p.playerId]));
  const dense = rows.length > 6 || f.categories.length > 6;
  return <section className="fam-screen animate-in">
    {header}
    <div className="city-result-head">
      <div className="city-letter mini"><span>{f.letter}</span></div>
      <div>
        <h1>Cevaplar tahtada!</h1>
        <p className="muted">Bir cevaba dokunarak geçerli ya da geçersiz sayabilirsin; puanlar hemen güncellenir.</p>
      </div>
      <div className="city-legend"><span className="pts-10">10 farklı</span><span className="pts-5">5 aynı</span><span className="pts-0">0 boş / yanlış</span></div>
    </div>
    <div className={'city-board glass' + (dense ? ' dense' : rows.length <= 4 ? ' roomy' : '')} data-testid="city-board" style={{ '--cats': f.categories.length } as CSSProperties}>
      <div className="city-row city-head">
        <span>Oyuncu</span>
        {f.categories.map(id => <span key={id}>{categoryOf(id).emoji} {categoryOf(id).label}</span>)}
        <span>Tur</span>
        <span>Toplam</span>
      </div>
      {rows.map(p => <div className="city-row" key={p.playerId} data-player={p.name}>
        <span className="city-name"><Avatar player={p} size="sm" /><b>{p.name}</b></span>
        {board[p.playerId].map((cell, i) => <button key={i} type="button" className={cellClass(cell)} disabled={!cell.key}
          data-testid={'cell-' + p.name + '-' + f.categories[i]} data-points={cell.points}
          title={cellReason(cell) + (cell.key ? ' · Değiştirmek için dokun' : '')}
          onClick={() => c.partyAction('toggle:' + p.playerId + ':' + i)}>
          <span className="city-answer">{cell.text || '—'}</span>
          <b>{cell.points}</b>
        </button>)}
        <strong className="city-round">+{f.totals[p.playerId] ?? 0}</strong>
        <strong className="city-total">{formatScore(p.score)}</strong>
      </div>)}
    </div>
    <div className="screen-actions">
      <button className="btn btn-primary btn-lg" onClick={() => c.next()}>
        {f.round >= f.total ? 'Podyuma Geç' : 'Sonraki Harf'} <ArrowRight size={22} />
      </button>
    </div>
  </section>;
}

function Countdown({ s }: { s: GameState }) {
  const sec = Math.max(1, Math.ceil(useRemaining(s) / 1000));
  return <div className="countdown" key={sec}>{sec}</div>;
}

function HostMemory({ c, s, f }: { c: HostController; s: GameState; f: MemoryPublic }) {
  const players = s.players.filter(p => s.participants.includes(p.playerId));
  const level = MEMORY_LEVELS[f.level];
  const header = <div className="fam-top">
    <div className="fam-title"><span className="kicker">👀 HAFIZA USTASI</span><strong>Tur {f.round} / {f.total}</strong></div>
    <span className="pill">{level.emoji} {level.label}</span>
  </div>;

  if (f.stage === 'ready') {
    return <section className="prepare-screen animate-in" key={s.roundId}>
      <span className="kicker">👀 HAFIZA USTASI</span>
      <h1>Tur {f.round} <span>/ {f.total}</span></h1>
      <Countdown s={s} />
      <p className="muted">Gözlerinizi ekrandan ayırmayın! {level.items} resim yalnızca {level.look} saniye görünecek.</p>
    </section>;
  }

  if (f.stage === 'look' && f.scene) {
    return <section className="fam-screen mem-look">
      {header}
      <Timer state={s} />
      <MemoryBoard scene={f.scene} />
      <div className="mem-look-foot">
        <strong>İyi bakın, aklınızda tutun!</strong>
        <button className="btn btn-ghost btn-sm" onClick={() => c.next()}>Sorulara Geç <ArrowRight size={16} /></button>
      </div>
    </section>;
  }

  if ((f.stage === 'question' || f.stage === 'reveal') && f.question) {
    const q = f.question;
    const r = f.reveal;
    const answered = Object.keys(f.answered).length;
    const board = r ? f.scene : q.altered;
    return <section className={'fam-screen mem-q' + (board ? ' with-board' : '')} key={s.roundId + f.stage}>
      {header}
      <div className="mem-q-layout">
        {board && <MemoryBoard scene={board} focus={r?.focus} compact />}
        <div className="mem-q-side">
          <span className="pill strong">Soru {f.qIndex + 1} / {f.qTotal}</span>
          <div className="mem-q-text glass">
            {q.subject && <span className="mem-subject">{memoryItem(q.subject).emoji}</span>}
            <h1>{q.text}</h1>
          </div>
          {!r && <Timer state={s} />}
          <div className="mem-options">
            {q.options.map((o, i) => {
              const count = r ? Object.values(r.results).filter(x => x.choice === i).length : 0;
              return <div key={i} className={'mem-option answer-' + OPTIONS[i].color + (r ? (r.correct === i ? ' right' : ' faded') : '')}>
                <span className="option-shape">{OPTIONS[i].shape}</span>
                <OptionFace option={o} />
                {r && <span className="mem-count">{r.correct === i && <Check size={20} />}{count}</span>}
              </div>;
            })}
          </div>
          {r ? <>
            <p className="mem-note">💡 {r.note}</p>
            <div className="mem-results">
              {players.map(p => {
                const res = r.results[p.playerId];
                return <span key={p.playerId} className={res?.correct ? 'ok' : 'no'}>{p.avatar} {p.name} <b>{res?.correct ? '+' + res.points : '0'}</b></span>;
              })}
            </div>
            <button className="btn btn-primary" onClick={() => c.next()}>
              {f.qIndex + 1 < f.qTotal ? 'Sonraki Soru' : f.round >= f.total ? 'Podyuma Geç' : 'Puan Durumu'} <ArrowRight size={18} />
            </button>
          </> : <div className="mem-wait">
            <div className="mem-wait-players">
              {players.map(p => <span key={p.playerId} className={f.answered[p.playerId] !== undefined ? 'on' : ''}><Avatar player={p} size="sm" /></span>)}
            </div>
            <span className="muted">{answered} / {players.length} cevap</span>
            <button className="btn btn-ghost btn-sm" onClick={() => c.next()}>Cevabı Göster</button>
          </div>}
        </div>
      </div>
    </section>;
  }

  return <section className="scoreboard-screen animate-in">
    <div className="screen-heading">
      <span className="kicker">TUR {f.round} / {f.total} TAMAMLANDI</span>
      <h1>🏆 Puan durumu</h1>
      <p>Bakalım en güçlü hafıza kimde?</p>
    </div>
    <div className="scoreboard-wrap glass"><Leaderboard state={s} /></div>
    <div className="screen-actions">
      <button className="btn btn-primary btn-lg" onClick={() => c.next()}>Sonraki Tur <ArrowRight size={22} /></button>
    </div>
  </section>;
}
