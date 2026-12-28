import { useGameDataReady } from '../../components/PoolStatus';
import { Play } from 'lucide-react';
import type { HostController } from '../../lib/host';
import type { GameState } from '../types';
import { levels } from '../quiz/engine';
import { sound } from '../../lib/sound';
import { categoryLabel, emojiCategories, partySettings, spyCategories } from './common';
import type { PartySettings } from './types';

function Choices<T extends string | number>({ title, value, options, onChange, columns = 3 }: {
  title: string;
  value: T;
  options: { value: T; label: string; emoji?: string }[];
  onChange: (v: T) => void;
  columns?: number;
}) {
  return <div className="setting-group">
    <h3>{title}</h3>
    <div className="party-choices" style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))' }}>
      {options.map(o => <button key={String(o.value)}
        className={'setting-option ' + (value === o.value ? 'selected ' : '') + (columns === 3 ? 'centered' : '')}
        aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
        {o.emoji && <span>{o.emoji}</span>}{o.label}
      </button>)}
    </div>
  </div>;
}

export function PartyLobbySettings({ c, s }: { c: HostController; s: GameState }) {
  const cfg = partySettings(s.settings);
  const online = s.players.filter(p => p.online).length;
  const dataReady = useGameDataReady(s.gameId);
  const set = (v: Partial<PartySettings>) => {
    sound.play('click');
    c.updateSettings({ party: { ...cfg, ...v } });
  };

  let note = '';
  if (s.gameId === 'draw') {
    if (online === 1) note = 'Bu oyun en az 2 oyuncuyla daha eğlenceli. İstersen tek başına çizim denemesi yapabilirsin.';
    else if (online >= 2) note = online + ' oyuncu hazır. Herkes sırayla çizecek; toplam ' + online * cfg.drawRounds + ' çizim yapılacak.';
  } else if (s.gameId === 'agent') {
    if (online > 0 && online < 3) note = 'En az 3 oyuncu önerilir. Dilersen test için yine de başlatabilirsin.';
    else if (cfg.spyCount === 2 && online < 6) note = '2 ajan için en az 6 oyuncu gerekir. Bu oyunda 1 ajan olacak.';
    else if (online >= 3) note = online + ' oyuncu hazır. Ajan aramızda! 🕵️';
  } else if (online > 0) {
    note = online + ' oyuncu hazır. Eğlence başlasın! 🚀';
  }

  return <>
    {s.gameId === 'draw' && <>
      <Choices title="Tur Sayısı" value={cfg.drawRounds} onChange={drawRounds => set({ drawRounds })}
        options={([1, 2, 3] as const).map(n => ({ value: n, label: n + ' tur' }))} />
      <p className="setting-note">Her oyuncu, her turda bir kez çizer.</p>
      <Choices title="Çizim Süresi" value={cfg.drawTime} onChange={drawTime => set({ drawTime })}
        options={([60, 75, 90] as const).map(n => ({ value: n, label: n + ' sn' }))} />
      <div className="setting-group">
        <h3>Zorluk</h3>
        <div className="level-options">
          {levels.map(l => <button key={l.id} className={'level-option ' + (s.settings.level === l.id ? 'selected' : '')}
            aria-pressed={s.settings.level === l.id}
            onClick={() => { sound.play('click'); c.updateSettings({ level: l.id }); }}>
            <span>{l.emoji}</span><strong>{l.label}</strong><small>{l.description}</small>
          </button>)}
        </div>
      </div>
    </>}

    {s.gameId === 'emoji' && <>
      <Choices title="Kategori" columns={2} value={cfg.emojiCategory} onChange={emojiCategory => set({ emojiCategory })}
        options={emojiCategories.map(x => ({ value: x.id, label: x.label, emoji: x.emoji }))} />
      <Choices title="Tur Sayısı" value={cfg.emojiCount} onChange={emojiCount => set({ emojiCount })}
        options={([5, 10, 15] as const).map(n => ({ value: n, label: n + ' tur' }))} />
      <Choices title="Süre" value={cfg.emojiTime} onChange={emojiTime => set({ emojiTime })}
        options={([25, 35, 45] as const).map(n => ({ value: n, label: n + ' sn' }))} />
    </>}

    {s.gameId === 'agent' && <>
      <Choices title="Kategori" columns={2} value={cfg.spyCategory} onChange={spyCategory => set({ spyCategory })}
        options={spyCategories.map(x => ({ value: x.id, label: x.label, emoji: x.emoji }))} />
      <Choices title="Ajan Sayısı" columns={2} value={cfg.spyCount} onChange={spyCount => set({ spyCount })}
        options={[{ value: 1, label: '1 ajan', emoji: '🕵️' }, { value: 2, label: '2 ajan (6+ oyuncu)', emoji: '🕵️' }]} />
      <Choices title="İpucu Turu" columns={2} value={cfg.clueRounds} onChange={clueRounds => set({ clueRounds })}
        options={[{ value: 1, label: '1 tur' }, { value: 2, label: '2 tur' }]} />
    </>}

    <button className="btn btn-primary btn-lg full start-btn"
      disabled={online === 0 || c.status !== 'connected' || !dataReady}
      onClick={() => { sound.unlock(); c.start(); }}>
      <Play size={22} fill="currentColor" /> {s.gameId === 'draw' && online === 1 ? 'Çizim Denemesini Başlat' : 'Oyunu Başlat'}
    </button>
    <p className="start-hint">{online === 0 ? 'Başlamak için en az bir oyuncu katılmalı.' : note}</p>
  </>;
}

export function PartyPlayerSettings({ s }: { s: GameState }) {
  const cfg = partySettings(s.settings);
  const rows: [string, string][] = s.gameId === 'draw'
    ? [
        ['Tur sayısı', cfg.drawRounds + ' tur'],
        ['Çizim süresi', cfg.drawTime + ' saniye'],
        ['Zorluk', levels.find(l => l.id === s.settings.level)?.label ?? ''],
      ]
    : s.gameId === 'emoji'
      ? [
          ['Kategori', categoryLabel('emoji', cfg.emojiCategory)],
          ['Tur sayısı', cfg.emojiCount + ' tur'],
          ['Süre', cfg.emojiTime + ' saniye'],
        ]
      : [
          ['Kategori', categoryLabel('spy', cfg.spyCategory)],
          ['Ajan sayısı', (cfg.spyCount === 2 && s.players.filter(p => p.online).length >= 6 ? 2 : 1) + ' ajan'],
          ['İpucu turu', cfg.clueRounds + ' tur'],
        ];
  return <>{rows.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</>;
}
