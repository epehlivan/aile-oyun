import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from 'lucide-react';
import { AVATARS, isValidCode, load, normalizeCode } from '../lib/utils';
import { Logo } from '../components/ui';
import { sound } from '../lib/sound';

export function Join({ initialCode = '', initialError = '', onBack, onJoin }: {
  initialCode?: string;
  initialError?: string;
  onBack: () => void;
  onJoin: (code: string, name: string, avatar: string) => void;
}) {
  const [profile] = useState(() => load<{ name: string; avatar: string }>('aile-oyun:profile'));
  const [code, setCode] = useState(normalizeCode(initialCode));
  const [name, setName] = useState(profile?.name ?? '');
  const [avatar, setAvatar] = useState(() => profile?.avatar && AVATARS.includes(profile.avatar)
    ? profile.avatar : AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  const [error, setError] = useState(initialError);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!isValidCode(code)) {
      setError('Büyük ekrandaki 4 karakterli oda kodunu gir.');
      return;
    }
    if (!name.trim()) {
      setError('Arkadaşların seni tanısın, bir takma ad yaz.');
      return;
    }
    sound.unlock();
    sound.play('click');
    onJoin(code, name.trim(), avatar);
  };

  return <div className="page join-page">
    <header className="topbar mobile-topbar">
      <button className="icon-btn" onClick={onBack} aria-label="Ana ekrana dön"><ArrowLeft size={21} /></button>
      <Logo compact />
      <span className="topbar-spacer" />
    </header>
    <main className="join-main">
      <form className="join-card glass" onSubmit={submit}>
        <div className="join-heading">
          <div className="join-preview">{avatar}</div>
          <div><span className="kicker">SENİ BEKLİYORDUK!</span><h1>Hadi, oyuna katıl!</h1></div>
        </div>
        <label className="field-label" htmlFor="room-code">Oda kodu</label>
        <input id="room-code" className="input code-input" value={code}
          onChange={e => { setCode(normalizeCode(e.target.value)); setError(''); }}
          placeholder="ABCD" autoComplete="off" autoCapitalize="characters" autoCorrect="off"
          spellCheck={false} maxLength={4} inputMode="text" aria-describedby="code-help" />
        <p id="code-help" className="field-help">{initialCode && code === normalizeCode(initialCode) ? '✓ Davet bağlantısındaki oda kodu alındı.' : 'Kodu büyük ekranda görebilirsin.'}</p>

        <label className="field-label" htmlFor="nickname">Takma adın</label>
        <input id="nickname" className="input" value={name} maxLength={16}
          onChange={e => { setName(e.target.value); setError(''); }}
          placeholder="Sana ne diyelim?" autoComplete="nickname" autoFocus={!!initialCode} />

        <fieldset className="avatar-fieldset">
          <legend className="field-label">Avatarını seç</legend>
          <div className="avatar-grid">
            {AVATARS.map(a => <button type="button" key={a}
              className={'avatar-choice ' + (avatar === a ? 'selected' : '')}
              aria-label={'Avatar ' + a} aria-pressed={avatar === a}
              onClick={() => { setAvatar(a); sound.play('click'); }}>
              <span>{a}</span>{avatar === a && <i><Check size={11} strokeWidth={3} /></i>}
            </button>)}
          </div>
        </fieldset>
        {error && <div className="error-message" role="alert">{error}</div>}
        <button className="btn btn-primary btn-lg full" type="submit">Odaya Katıl <ArrowRight size={21} /></button>
        <p className="join-footnote">Şifre gerekmez, sadece eğlenmeye bak! ✨</p>
      </form>
    </main>
  </div>;
}

export function LoadingScreen({ title, detail, action, onAction }: {
  title: string; detail?: string; action?: string; onAction?: () => void;
}) {
  return <div className="page center-page">
    <Logo />
    <div className="center-card glass">
      {!action && <LoaderCircle className="spin loading-icon" size={44} />}
      {action && <div className="big-status-emoji">🎈</div>}
      <h1>{title}</h1>
      {detail && <p>{detail}</p>}
      {action && onAction && <button className="btn btn-primary" onClick={onAction}>{action}</button>}
    </div>
  </div>;
}
