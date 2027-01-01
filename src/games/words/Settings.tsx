import { useGameDataReady } from '../../components/PoolStatus';
import { Play } from 'lucide-react';
import type { HostController } from '../../lib/host';
import { sound } from '../../lib/sound';
import type { GameState } from '../types';
import { lingoModeFor, wordSettings } from './engine';
import { passaSets } from './passaparolaClues';
import type { WordSettings } from './types';
import { lingoStageLengthsText } from './lingoWords';

export const lingoLevels: { value: WordSettings['lingoLevel']; label: string; emoji: string }[] = [
  { value: 'aile', label: 'Aile Karışık', emoji: '👨‍👩‍👧‍👦' },
  { value: 'cocuk', label: 'Çocuk Dostu', emoji: '🧸' },
  { value: 'zor', label: 'Zorlu', emoji: '🔥' },
];

function Choices<T extends string | number>({ title, value, options, onChange, columns = 3 }: {
  title: string;
  value: T;
  options: { value: T; label: string; emoji?: string }[];
  onChange: (value: T) => void;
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

export function WordLobbySettings({ c, s }: { c: HostController; s: GameState }) {
  const cfg = wordSettings(s.settings);
  const online = s.players.filter(p => p.online).length;
  const dataReady = useGameDataReady(s.gameId);
  const mode = lingoModeFor(s.settings, online);
  const set = (v: Partial<WordSettings>) => {
    sound.play('click');
    c.updateSettings({ words: { ...cfg, ...v } });
  };
  return <div className={'word-settings ws-' + s.gameId}>
    {s.gameId === 'lingo' ? <>
      <Choices title="Mod" columns={2} value={mode} onChange={lingoMode => set({ lingoMode })}
        options={[
          { value: 'elimination', label: 'Eleme Modu', emoji: '🏆' },
          { value: 'classic', label: 'Klasik Puan Modu', emoji: '🎯' },
        ]} />
      {mode === 'elimination' && online >= 2
        ? <p className="setting-note lg-mode-note">Her etapta oyuncular sırayla kendi kelimelerini bulmaya çalışır; toplam puanı en düşük olan yarışmacıyla vedalaşırız. Elenenler izleyici olarak devam eder. Son kalan şampiyon olur! Toplam {online - 1} etap.</p>
        : <>
          {online === 1 && <p className="setting-note lg-mode-note">Tek başına oynuyorsun; eleme olmadan klasik modda pratik yapabilirsin. 😊</p>}
          {cfg.lingoMode === 'auto' && online < 3 && online !== 1 && <p className="setting-note lg-mode-note">3 veya daha fazla oyuncu katılınca Eleme Modu otomatik seçilir. İstersen 2 kişiyle de seçebilirsin.</p>}
          <Choices title="Tur Sayısı" value={cfg.lingoCount} onChange={lingoCount => set({ lingoCount })}
            options={([3, 5, 7] as const).map(n => ({ value: n, label: n + ' etap' }))} />
        </>}
      <p className="setting-note lg-length-preview" data-testid="lingo-length-preview">
        Etaplar: {lingoStageLengthsText(mode === 'elimination' && online >= 2 ? online - 1 : cfg.lingoCount)} harf
        <small> · Kelimeler etaptan etaba 4 harften 7 harfe doğru uzar; aynı etapta herkes aynı uzunlukta kelime alır.</small>
      </p>
      <Choices title="Süre" value={cfg.lingoTime} onChange={lingoTime => set({ lingoTime })}
        options={([60, 90, 120] as const).map(n => ({ value: n, label: n + ' sn' }))} />
      <Choices title="Zorluk" columns={1} value={cfg.lingoLevel} onChange={lingoLevel => set({ lingoLevel })}
        options={lingoLevels} />
      <p className="setting-note">İlk harf açık gelir. Her kelime için 5 tahmin hakkın var. Yeşil: doğru yerde, sarı: kelimede var, gri: kelimede yok.{online > 1 && ' Haklar veya süre biterse diğer oyuncuların birer çalma hakkı olur; doğru çalan 500 puan alır.'}</p>
    </> : <>
      <Choices title="Soru Seti" columns={2} value={cfg.passaSet} onChange={passaSet => set({ passaSet })}
        options={passaSets.map(x => ({ value: x.id, label: x.label, emoji: x.emoji }))} />
      <Choices title="Toplam Süre" value={cfg.passaTime === 90 || cfg.passaTime === 180 ? cfg.passaTime : 120} onChange={passaTime => set({ passaTime })}
        options={([90, 120, 180] as const).map(n => ({ value: n, label: n + ' sn' }))} />
      <p className="setting-note">Birden fazla oyuncu varsa herkes kendi çemberinde sırayla oynar; yalnızca sırası gelen oyuncunun süresi akar. Doğru cevapta devam edilir, pas veya yanlış cevapta sıra diğer oyuncuya geçer.</p>
    </>}
    <button className="btn btn-primary btn-lg full start-btn"
      disabled={online === 0 || c.status !== 'connected' || !dataReady}
      onClick={() => { sound.unlock(); c.start(); }}>
      <Play size={22} fill="currentColor" /> Oyunu Başlat
    </button>
    <p className="start-hint">{online === 0 ? 'Başlamak için en az bir oyuncu katılmalı.' : online + ' oyuncu hazır. Eğlence başlasın! 🚀'}</p>
  </div>;
}

export function WordPlayerSettings({ s }: { s: GameState }) {
  const cfg = wordSettings(s.settings);
  const set = passaSets.find(x => x.id === cfg.passaSet);
  const online = s.players.filter(p => p.online).length;
  const elimination = lingoModeFor(s.settings, online) === 'elimination' && online >= 2;
  const rows: [string, string][] = s.gameId === 'lingo'
    ? [
        ['Mod', elimination ? '🏆 Eleme Modu' : '🎯 Klasik Puan Modu'],
        ['Tur sayısı', elimination ? (online - 1) + ' etap · son kalan kazanır' : cfg.lingoCount + ' etap'],
        ['Süre', cfg.lingoTime + ' saniye'],
        ['Zorluk', lingoLevels.find(l => l.value === cfg.lingoLevel)?.label ?? ''],
      ]
    : [
        ['Soru seti', set ? set.emoji + ' ' + set.label : ''],
        ['Toplam süre', (cfg.passaTime === 90 || cfg.passaTime === 180 ? cfg.passaTime : 120) + ' saniye'],
        ['Harf sayısı', '26 harf'],
      ];
  return <>{rows.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</>;
}
