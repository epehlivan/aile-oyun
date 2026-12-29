import { Check, Clock3, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Leaderboard, OPTIONS, Timer, useRemaining } from '../../components/ui';
import type { PlayerController } from '../../lib/player';
import { sound } from '../../lib/sound';
import { formatScore, load, save } from '../../lib/utils';
import { rankOf } from '../quiz/engine';
import type { GameState } from '../types';
import { categoryOf, startsWithLetter } from './cityScoring';
import { memoryItem } from './memory';
import { cellClass, cellReason, MemoryBoard, OptionFace, RollingLetter } from './Shared';
import type { CityPublic, MemoryPublic } from './types';

export function PlayerFamily({ c, s }: { c: PlayerController; s: GameState }) {
  const f = s.family;
  if (!f) return null;
  const id = c.session.player.playerId;
  const waiting = !s.participants.includes(id) && !(f.kind === 'city' && f.stage === 'letter') && !(f.kind === 'memory' && f.stage === 'scoreboard');
  if (waiting) {
    return <section className="player-center animate-in">
      <div className="big-status-emoji">🎟️</div>
      <h1>Aramıza hoş geldin!</h1>
      <p className="player-lead">Bir sonraki turda sen de oynayabileceksin.</p>
    </section>;
  }
  return f.kind === 'city' ? <PlayerCity c={c} s={s} f={f} id={id} /> : <PlayerMemory c={c} s={s} f={f} id={id} />;
}

interface Draft { roundId: string; values: string[]; seq: number; done: boolean }

function CityForm({ c, s, f }: { c: PlayerController; s: GameState; f: CityPublic }) {
  const key = 'aile-oyun:city:' + s.code;
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = load<Draft>(key, 'session');
    return saved && saved.roundId === s.roundId ? saved : { roundId: s.roundId, values: f.categories.map(() => ''), seq: 0, done: false };
  });
  const ref = useRef(draft);
  const pending = useRef(0);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const remaining = useRemaining(s, c.offset);
  const locked = f.stage === 'collecting' || remaining <= 0;

  const send = (event: 'city_draft' | 'city_done') => {
    window.clearTimeout(pending.current);
    pending.current = 0;
    const d = ref.current;
    c.sendGame(event, { values: d.values, seq: d.seq, done: d.done });
  };
  const update = (next: Draft) => {
    ref.current = next;
    setDraft(next);
    save(key, next, 'session');
  };

  useEffect(() => {
    // Resend after reconnects and make sure the host has the latest draft.
    if (ref.current.seq > 0) send('city_done');
    const t = window.setInterval(() => { if (ref.current.seq > 0) send('city_done'); }, 4000);
    return () => { window.clearInterval(t); if (pending.current) send('city_draft'); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (locked) {
      (document.activeElement as HTMLElement | null)?.blur?.();
      send('city_draft');
    }
  }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (i: number, value: string) => {
    const d = ref.current;
    const values = d.values.slice();
    values[i] = value.slice(0, 40);
    update({ ...d, values, seq: d.seq + 1 });
    if (!pending.current) pending.current = window.setTimeout(() => send('city_draft'), 350);
  };
  const setDone = (done: boolean) => {
    update({ ...ref.current, done, seq: ref.current.seq + 1 });
    sound.play('lock');
    send('city_done');
  };
  const filled = draft.values.filter(v => v.trim()).length;

  if (locked) {
    return <section className="player-center animate-in">
      <div className="big-status-emoji">⏰</div>
      <h1>Süre doldu!</h1>
      <p className="player-lead">Cevapların büyük ekrana gönderiliyor…</p>
    </section>;
  }

  return <section className="city-form animate-in">
    <div className="city-form-top">
      <div className="city-letter mini"><span>{f.letter}</span></div>
      <div><strong>{f.letter} ile başlayanlar</strong><small>Tur {f.round} / {f.total} · {filled}/{f.categories.length} dolu</small></div>
    </div>
    <Timer state={s} offset={c.offset} compact />
    {draft.done ? <div className="city-done-card glass">
      <div className="big-status-emoji">✅</div>
      <h2>Bitti!</h2>
      <p className="muted">Diğer oyuncuları bekliyoruz.</p>
      <ul>{f.categories.map((cat, i) => <li key={cat}><span>{categoryOf(cat).emoji} {categoryOf(cat).label}</span><b>{draft.values[i] || '—'}</b></li>)}</ul>
      <button className="btn btn-ghost full" onClick={() => setDone(false)}><Pencil size={17} /> Cevaplarımı Düzelt</button>
    </div> : <>
      <div className="city-fields">
        {f.categories.map((cat, i) => {
          const info = categoryOf(cat);
          const v = draft.values[i] ?? '';
          const wrong = !!v.trim() && startsWithLetter(v, f.letter) === 'no';
          return <label key={cat} className={'city-field' + (wrong ? ' wrong' : v.trim() ? ' filled' : '')}>
            <span className="city-field-label"><i>{info.emoji}</i>{info.label}</span>
            <input ref={el => { inputs.current[i] = el; }} value={v} maxLength={40} autoComplete="off" autoCorrect="off" spellCheck={false}
              autoCapitalize="sentences" enterKeyHint={i === f.categories.length - 1 ? 'done' : 'next'}
              placeholder={cat === 'sehir' ? f.letter + '… (Türkiye ili)' : f.letter + '…'} data-testid={'city-input-' + cat}
              onChange={e => change(i, e.target.value)}
              onBlur={() => { if (pending.current) send('city_draft'); }}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const next = inputs.current[i + 1];
                if (next) next.focus(); else e.currentTarget.blur();
              }} />
            {wrong && <small className="city-warn">{f.letter} ile başlamalı</small>}
          </label>;
        })}
      </div>
      <button className="btn btn-primary btn-lg full city-done-btn" onClick={() => setDone(true)}><Check size={21} /> Bitti</button>
      <p className="city-hint">Yazdıkların süre bitince kendiliğinden sayılır.</p>
    </>}
  </section>;
}

function PlayerCity({ c, s, f, id }: { c: PlayerController; s: GameState; f: CityPublic; id: string }) {
  if (f.stage === 'letter') {
    return <section className="player-center animate-in">
      <span className="kicker">TUR {f.round} / {f.total}</span>
      <RollingLetter letter={f.letter} rollId={f.rollId} small />
      <h2 className="city-wait-title">Harf seçiliyor</h2>
      <p className="player-lead">Süre başlayınca cevaplarını buraya yazacaksın.</p>
    </section>;
  }
  if (f.stage === 'writing' || f.stage === 'collecting') return <CityForm key={s.roundId} c={c} s={s} f={f} />;
  const cells = f.board?.[id] ?? [];
  const me = s.players.find(p => p.playerId === id)!;
  return <section className="city-mine animate-in" data-testid="city-mine">
    <div className="city-mine-head">
      <div className="city-letter mini"><span>{f.letter}</span></div>
      <div><span className="kicker">BU TURDA</span><strong>+{f.totals[id] ?? 0} <small>puan</small></strong></div>
    </div>
    <div className="city-mine-list">
      {cells.map((cell, i) => {
        const cat = categoryOf(f.categories[i]);
        return <div key={i} className={cellClass(cell) + ' mine'}>
          <span className="city-mine-cat">{cat.emoji} {cat.label}</span>
          <span className="city-answer">{cell.text || '—'}</span>
          <small>{cellReason(cell)}</small>
          <b>{cell.points}</b>
        </div>;
      })}
    </div>
    <div className="personal-stats">
      <div className="glass"><small>Sıralaman</small><strong>{rankOf(s.players, id)}. <span>/ {s.players.length}</span></strong></div>
      <div className="glass"><small>Toplam puan</small><strong>{formatScore(me.score)}</strong></div>
    </div>
    <p className="waiting-next"><Clock3 size={16} /> {f.round >= f.total ? 'Birazdan podyuma geçiyoruz.' : 'Sonraki harf bekleniyor.'}</p>
  </section>;
}

function PlayerMemory({ c, s, f, id }: { c: PlayerController; s: GameState; f: MemoryPublic; id: string }) {
  const me = s.players.find(p => p.playerId === id)!;
  const rank = rankOf(s.players, id);
  const [local, setLocal] = useState<{ roundId: string; choice: number } | null>(null);
  const chosen = f.answered[id] ?? (local?.roundId === s.roundId ? local.choice : undefined);

  useEffect(() => {
    if (f.stage !== 'question' || !local || local.roundId !== s.roundId || f.answered[id] !== undefined) return;
    const t = window.setInterval(() => c.sendGame('memory_answer', { choice: local.choice }), 1200);
    return () => window.clearInterval(t);
  }, [f.stage, f.answered, local, s.roundId, id, c]);

  if (f.stage === 'ready' || f.stage === 'look') {
    return <section className="player-center animate-in">
      <span className="kicker">TUR {f.round} / {f.total}</span>
      <div className="big-status-emoji mem-eyes">👀</div>
      <h1>{f.stage === 'ready' ? 'Hazır ol!' : 'Büyük ekrana bak!'}</h1>
      <p className="player-lead">{f.stage === 'ready' ? 'Resimler birazdan büyük ekranda belirecek.' : 'Gördüğün resimleri, renklerini ve yerlerini aklında tut.'}</p>
      {f.stage === 'look' && <div className="mem-phone-timer"><Timer state={s} offset={c.offset} compact /></div>}
    </section>;
  }

  if (f.stage === 'question' && f.question) {
    const q = f.question;
    return <section className="player-question mem-phone animate-in" key={s.roundId}>
      <div className="player-question-top">
        <strong>Soru {f.qIndex + 1} / {f.qTotal}</strong>
        <span>{Object.keys(f.answered).length} / {s.participants.length} cevap</span>
      </div>
      <Timer state={s} offset={c.offset} compact />
      {q.altered && chosen === undefined && <MemoryBoard scene={q.altered} compact />}
      <h2 className="player-question-text">{q.subject && <span className="mem-subject-sm">{memoryItem(q.subject).emoji}</span>}{q.text}</h2>
      {chosen !== undefined ? <div className={'locked-answer answer-' + OPTIONS[chosen].color}>
        <div className="locked-top"><span className="option-shape">{OPTIONS[chosen].shape}</span><span className="lock-label"><Check size={17} /> {f.answered[id] !== undefined ? 'Cevabın kilitlendi!' : 'Cevabın gönderiliyor…'}</span></div>
        {q.options[chosen].emoji && <span className="mem-opt-emoji big">{q.options[chosen].emoji}</span>}
        <strong>{q.options[chosen].label}</strong>
        <div className="locked-bottom"><div className="loading-dots"><i /><i /><i /></div><span>Diğer oyuncuları bekliyoruz.</span></div>
      </div> : <div className="player-options mem-phone-options">
        {q.options.map((o, i) => <button key={i} className={'player-option answer-' + OPTIONS[i].color} data-testid={'memory-option-' + i}
          onClick={() => {
            sound.play('lock');
            setLocal({ roundId: s.roundId, choice: i });
            c.sendGame('memory_answer', { choice: i });
            try { navigator.vibrate?.(35); } catch { /* optional */ }
          }}>
          {!o.emoji && o.color === undefined && <span className="option-shape">{OPTIONS[i].shape}</span>}
          <OptionFace option={o} />
        </button>)}
      </div>}
    </section>;
  }

  if (f.stage === 'reveal' && f.reveal && f.question) {
    const res = f.reveal.results[id];
    const right = f.question.options[f.reveal.correct];
    return <section className={'player-result animate-in ' + (res?.correct ? 'success' : 'failure')}>
      <div className="result-emoji">{res?.correct ? '🎉' : res?.choice == null ? '⏰' : '💪'}</div>
      <h1>{res?.correct ? 'Harika hatırladın!' : res?.choice == null ? 'Süre doldu!' : 'Bu sefer olmadı!'}</h1>
      <div className="result-points">+{formatScore(res?.points ?? 0)} <small>puan</small></div>
      {!!res?.bonus && <div className="bonus-pill">🔥 {me.streak} seri · +{res.bonus} bonus</div>}
      <div className="correct-answer glass">
        <small>Doğru cevap</small>
        <strong>{right.emoji ? right.emoji + ' ' : ''}{right.label}</strong>
        <p>{f.reveal.note}</p>
      </div>
      <div className="personal-stats">
        <div className="glass"><small>Sıralaman</small><strong>{rank}. <span>/ {s.players.length}</span></strong></div>
        <div className="glass"><small>Toplam puan</small><strong>{formatScore(me.score)}</strong></div>
      </div>
    </section>;
  }

  return <section className="player-scoreboard animate-in">
    <div className="personal-rank glass">
      <span className="kicker">ŞU ANKİ SIRALAMAN</span>
      <div className="personal-rank-main"><Avatar player={me} size="lg" /><strong>{rank}<small>.</small></strong><span>{formatScore(me.score)} puan</span></div>
      <span className="bonus-pill">Bu turda +{formatScore(f.roundPoints[id] ?? 0)}</span>
    </div>
    <h2>Puan durumu</h2>
    <div className="player-board-scroll"><Leaderboard state={s} me={id} /></div>
    <p className="waiting-next"><Clock3 size={16} /> Sonraki tur bekleniyor.</p>
  </section>;
}
