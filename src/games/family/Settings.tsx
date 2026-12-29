import { Minus, Play, Plus } from 'lucide-react';
import { useGameDataReady } from '../../components/PoolStatus';
import type { HostController } from '../../lib/host';
import { sound } from '../../lib/sound';
import type { GameState } from '../types';
import { CITY_CATEGORIES, categoryOf } from './cityScoring';
import { CITY_ROUND_MAX, CITY_ROUND_MIN, CITY_TIMES, familySettings, MEMORY_ROUNDS } from './engine';
import { MEMORY_LEVELS } from './memory';
import type { CityCategory, FamilySettings, MemoryLevel } from './types';

export function familyLobbyPill(s: GameState): string {
  const cfg = familySettings(s.settings);
  return s.gameId === 'isimsehir'
    ? cfg.cityRounds + ' harf · her harf ' + cfg.cityTime + ' saniye'
    : cfg.memoryRounds + ' sahne · ' + MEMORY_LEVELS[cfg.memoryLevel].label;
}

export function FamilyLobbySettings({ c, s }: { c: HostController; s: GameState }) {
  const cfg = familySettings(s.settings);
  const online = s.players.filter(p => p.online).length;
  const dataReady = useGameDataReady(s.gameId);
  const set = (v: Partial<FamilySettings>) => {
    sound.play('click');
    c.updateSettings({ family: { ...cfg, ...v } });
  };
  const toggle = (id: CityCategory) => {
    const has = cfg.cityCategories.includes(id);
    if (has && cfg.cityCategories.length <= 2) return;
    set({ cityCategories: has ? cfg.cityCategories.filter(x => x !== id) : [...cfg.cityCategories, id] });
  };
  return <div className="fam-settings">
    {s.gameId === 'isimsehir' ? <>
      <div className="setting-group">
        <h3>Tur sayısı</h3>
        <div className="fam-stepper">
          <button type="button" aria-label="Tur sayısını azalt" disabled={cfg.cityRounds <= CITY_ROUND_MIN} onClick={() => set({ cityRounds: cfg.cityRounds - 1 })}><Minus size={20} /></button>
          <div data-testid="city-rounds"><strong>{cfg.cityRounds}</strong><span>tur · {cfg.cityRounds} farklı harf</span></div>
          <button type="button" aria-label="Tur sayısını artır" disabled={cfg.cityRounds >= CITY_ROUND_MAX} onClick={() => set({ cityRounds: cfg.cityRounds + 1 })}><Plus size={20} /></button>
        </div>
      </div>
      <div className="setting-group">
        <h3>Harf başına süre</h3>
        <div className="party-choices" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          {CITY_TIMES.map(t => <button key={t} type="button" className={'setting-option centered ' + (cfg.cityTime === t ? 'selected' : '')}
            aria-pressed={cfg.cityTime === t} onClick={() => set({ cityTime: t })}>{t} sn</button>)}
        </div>
      </div>
      <div className="setting-group">
        <h3>Kategoriler</h3>
        <div className="party-choices" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          {CITY_CATEGORIES.map(cat => {
            const on = cfg.cityCategories.includes(cat.id);
            return <button key={cat.id} type="button" className={'setting-option ' + (on ? 'selected' : '')}
              aria-pressed={on} onClick={() => toggle(cat.id)}><span>{cat.emoji}</span>{cat.label}</button>;
          })}
        </div>
        {cfg.cityCategories.includes('sehir') && <p className="setting-note">Şehir: Türkiye’nin 81 ili geçerlidir. Yalnızca il bulunan harfler çıkar.</p>}
        <p className="setting-note">En az 2 kategori seç. Boş ya da yanlış cevap 0, başkasıyla aynı cevap 5, kimsede olmayan cevap 10 puan.</p>
      </div>
    </> : <>
      <div className="setting-group">
        <h3>Zorluk</h3>
        <div className="level-options">
          {(Object.keys(MEMORY_LEVELS) as MemoryLevel[]).map(id => {
            const l = MEMORY_LEVELS[id];
            return <button key={id} type="button" className={'level-option ' + (cfg.memoryLevel === id ? 'selected' : '')}
              aria-pressed={cfg.memoryLevel === id} onClick={() => set({ memoryLevel: id })}>
              <span>{l.emoji}</span><strong>{l.label}</strong><small>{l.note}</small>
            </button>;
          })}
        </div>
        <p className="setting-note">{MEMORY_LEVELS[cfg.memoryLevel].items} resim {MEMORY_LEVELS[cfg.memoryLevel].look} saniye görünür, ardından {MEMORY_LEVELS[cfg.memoryLevel].questions} soru gelir.</p>
      </div>
      <div className="setting-group">
        <h3>Tur sayısı</h3>
        <div className="count-options">
          {MEMORY_ROUNDS.map(n => <button key={n} type="button" className={'count-option ' + (cfg.memoryRounds === n ? 'selected' : '')}
            aria-pressed={cfg.memoryRounds === n} onClick={() => set({ memoryRounds: n })}><strong>{n}</strong><span>tur</span></button>)}
        </div>
      </div>
    </>}
    <button className="btn btn-primary btn-lg full start-btn"
      disabled={online === 0 || c.status !== 'connected' || !dataReady}
      onClick={() => { sound.unlock(); c.start(); }}>
      <Play size={22} fill="currentColor" /> Oyunu Başlat
    </button>
    <p className="start-hint">{online === 0 ? 'Başlamak için en az bir oyuncu katılmalı.' : online + ' oyuncu hazır. Eğlence başlasın! 🚀'}</p>
  </div>;
}

export function FamilyPlayerSettings({ s }: { s: GameState }) {
  const cfg = familySettings(s.settings);
  const rows: [string, string][] = s.gameId === 'isimsehir'
    ? [['Tur sayısı', cfg.cityRounds + ' tur'], ['Harf başına süre', cfg.cityTime + ' saniye'], ['Kategoriler', cfg.cityCategories.map(id => categoryOf(id).emoji).join(' ')], ...(cfg.cityCategories.includes('sehir') ? [['Şehir', 'Türkiye’nin 81 ili'] as [string, string]] : [])]
    : [['Zorluk', MEMORY_LEVELS[cfg.memoryLevel].emoji + ' ' + MEMORY_LEVELS[cfg.memoryLevel].label], ['Tur sayısı', cfg.memoryRounds + ' tur'], ['Bakma süresi', MEMORY_LEVELS[cfg.memoryLevel].look + ' saniye']];
  return <>{rows.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</>;
}
