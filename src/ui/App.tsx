import { useEffect, useState } from 'preact/hooks';
import { onLang, t } from '../i18n';
import { onSettings } from '../platform/settings';
import { Diag } from './Diag';
import { Objectives, Rail, SelectionCard, Strips, TimeControls, Toasts, TopBar, useSim } from './Hud';
import { Menu } from './Menu';
import { Advisor } from './Advisor';
import { Celebrate } from './Celebrate';
import { DayReport, EventModal, PhaseCelebration, Subtitles, UpdateBanner } from './Modals';
import { Overlay } from './Overlay';
import { BuildBar, Panels } from './Panels';
import { ui, useStore } from './store';

export function App() {
  const u = useStore(ui);
  const s = useSim();
  const [, rerender] = useState(0);
  useEffect(() => onLang(() => rerender((x) => x + 1)), []);
  useEffect(() => onSettings(() => rerender((x) => x + 1)), []);
  if (u.screen === 'loading') return <><Diag /></>;
  if (u.screen === 'menu') return <><Menu /><Toasts /><UpdateBanner /><Diag /></>;
  if (!s) return <div class="loading"><Diag /></div>;
  return (
    <>
      <Overlay />
      <TopBar s={s} />
      <Strips s={s} />
      <Rail s={s} />
      <Objectives s={s} />
      <Panels s={s} />
      <SelectionCard s={s} />
      <BuildBar s={s} />
      <TimeControls />
      <Advisor s={s} />
      <Toasts />
      <Subtitles />
      <Celebrate />
      <DayReport s={s} />
      <EventModal s={s} />
      <PhaseCelebration />
      <UpdateBanner />
      <Diag />
      <span style={{ display: 'none' }}>{t('app.name')}</span>
    </>
  );
}
