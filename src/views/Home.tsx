import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Clock3, Monitor, Smartphone, Sparkles, Users, Zap } from 'lucide-react';
import { games, type GameDefinition } from '../games/registry';
import { Logo, Modal, SoundButton } from '../components/ui';
import { sound } from '../lib/sound';
import { GlobalPoolReset, PoolBadge } from '../components/PoolStatus';

export function Home({ onCreate, onJoin }: { onCreate: (game: GameDefinition) => void; onJoin: () => void }) {
  const [soon, setSoon] = useState<GameDefinition | null>(null);
  return <div className="page home">
    <header className="topbar">
      <Logo />
      <div className="top-actions">
        <span className="header-note"><span>💜</span> Ailecek eğlence zamanı</span>
        <SoundButton />
        <button className="btn btn-light" onClick={onJoin}><Smartphone size={19} /> Odaya Katıl</button>
      </div>
    </header>

    <main className="home-main">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={15} /> BÜYÜK EKRAN, KÜÇÜK KUMANDALAR</div>
          <h1>Telefonlar hazır mı?<br /><span className="gradient-text">Oyun başlasın!</span></h1>
          <p>Koltuğa yerleşin, telefonlarınızı alın. Ailecek gülüp yarışacağınız<br className="desktop-only" /> oyun gecesi burada başlıyor.</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => onCreate(games[0])}>
              <Zap size={21} fill="currentColor" /> Hemen bir oda aç <ArrowRight size={20} />
            </button>
            <button className="btn btn-ghost btn-lg" onClick={onJoin}>Kodum var, katılacağım</button>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-ring ring-one" /><div className="art-ring ring-two" />
          <div className="art-card art-back"><span>🦊</span></div>
          <div className="art-card art-front">
            <div className="art-card-top"><span>AİLE OYUN GECESİ</span><span>✦</span></div>
            <div className="art-trophy">🏆</div>
            <strong>Şampiyon kim?</strong>
            <div className="art-avatars"><span>🦁</span><span>🐼</span><span>🦄</span><span>🐸</span></div>
          </div>
          <div className="art-bubble bubble-one">⚡ <span>+1000</span></div>
          <div className="art-bubble bubble-two">🎉</div>
          <div className="art-dice">🎲</div>
        </div>
      </section>

      <section className="games-section" id="oyunlar">
        <div className="section-heading">
          <div><span className="kicker">EĞLENCENİ SEÇ</span><h2>Bugün ne oynuyoruz?</h2></div>
          <GlobalPoolReset />
        </div>
        <div className="game-grid">
          {games.map((g, i) => <button key={g.id}
            className={'game-card theme-' + g.theme + (g.id === 'halk' ? ' theme-halk' : '') + (g.available ? ' available' : ' unavailable')}
            style={{ animationDelay: (i * 80) + 'ms' }}
            onClick={() => {
              sound.play('click');
              if (g.available) onCreate(g); else setSoon(g);
            }}>
            <div className="game-visual">
              <div className="game-orbit" />
              <span className={'game-badge ' + (g.available ? 'live' : '')}>
                {g.available ? <><i /> Oynamaya hazır</> : <><Clock3 size={13} /> Yakında</>}
              </span>
              {g.id === 'lingo'
                ? <span className="game-word-art" aria-hidden="true">{['K','E','L','İ','M','E'].map((ch, j) => <span key={j}>{ch}</span>)}</span>
                : g.id === 'passaparola'
                  ? <span className="game-wheel-art" aria-hidden="true"><strong>A</strong><span>B</span><span>C</span><span>D</span><span>E</span></span>
                  : g.id === 'isimsehir'
                    ? <span className="game-city-art" aria-hidden="true"><strong>A</strong><span><i>🧑 Ali</i><i>🏙️ Ankara</i><i>🦁 Aslan</i></span></span>
                    : g.id === 'hafiza'
                      ? <span className="game-mem-art" aria-hidden="true">
                          {[['🐱', '#ef4444'], ['🍎', '#3b82f6'], ['🚗', '#22c55e'], ['⭐', '#a855f7'], ['?', ''], ['🎈', '#f97316']].map(([e, col], j) =>
                            <span key={j} className={col ? '' : 'q'} style={{ '--c': col } as React.CSSProperties}>{e}</span>)}
                        </span>
                      : g.id === 'halk'
                      ? <span className="game-halk-art" aria-hidden="true">
                          <i className="open"><b>1</b><em>ÇAY</em><u>38</u></i>
                          <i className="open"><b>2</b><em>KAHVE</em><u>24</u></i>
                          <i><b>3</b><em>?</em><u></u></i>
                          <i><b>4</b><em>?</em><u></u></i>
                          <span className="bell">🔔</span>
                        </span>
                      : <span className="game-emoji">{g.emoji}</span>}
              {g.decorations.map((d, j) => <span key={j} className={'game-deco deco-' + j}>{d}</span>)}
            </div>
            <div className="game-body">
              <h3>{g.title}</h3>
              <p>{g.description}</p>
              <div className="game-meta"><span><Users size={15} />{g.players}</span><span>{g.duration}</span></div>
              <PoolBadge gameId={g.id} />
              <div className="game-cta">
                <span>{g.available ? 'Oda oluştur' : 'Çok yakında burada'}</span>
                <span className="round-arrow">{g.available ? <ArrowUpRight size={20} /> : <Clock3 size={17} />}</span>
              </div>
            </div>
          </button>)}
        </div>
      </section>

      <section className="how glass">
        <div className="how-title"><span className="kicker">ÇOK KOLAY</span><h2>3 adımda oyun zamanı</h2></div>
        <div className="how-step"><span className="how-icon"><Monitor /></span><div><strong><b>01</b> Büyük ekranda aç</strong><p>Oyunu seç, televizyonda veya bilgisayarda bir oda oluştur.</p></div></div>
        <div className="how-step"><span className="how-icon"><Smartphone /></span><div><strong><b>02</b> Telefonla katıl</strong><p>QR kodu okut ya da 4 karakterli oda kodunu gir.</p></div></div>
        <div className="how-step"><span className="how-icon"><span>🎉</span></span><div><strong><b>03</b> Eğlenceye başla</strong><p>Üyelik yok, uygulama indirme yok. Sadece siz ve oyun!</p></div></div>
      </section>
    </main>
    <footer className="footer"><span>Aile Oyun</span><span>En güzel anılar birlikte kazanılır. 💜</span></footer>
    {soon && <Modal title={soon.title} onClose={() => setSoon(null)}>
      <div className="soon-modal"><span>{soon.emoji}</span><p>Bu oyunu sizin için hazırlıyoruz. Şimdilik Hızlı Bilgi Yarışması ile eğlenceye başlayabilirsiniz!</p>
        <button className="btn btn-primary full" onClick={() => { setSoon(null); onCreate(games[0]); }}>Bilgi yarışmasını aç <ArrowRight size={18} /></button>
      </div>
    </Modal>}
  </div>;
}
