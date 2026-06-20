// scenes.jsx — "How to set up your meeting room displays"
// A continuous explainer: a tablet gets mounted on the wall, then walks
// through 4 setup steps on its own screen. Uses globals from animations.jsx.

// ── Brand type ───────────────────────────────────────────────────────────────
const HEAD = "'Onest', system-ui, sans-serif";          // guide slides lead
const BODY = "'Hanken Grotesk', system-ui, sans-serif"; // shared body / labels
const DEV  = "'Outfit', system-ui, sans-serif";         // the tablet's own UI — leads with Outfit so the device reads as separate

// ── Brand tokens ─────────────────────────────────────────────────────────────
const C = {
  paper:  'oklch(0.985 0.006 95)',
  paper2: 'oklch(0.965 0.008 95)',
  paper3: 'oklch(0.935 0.010 92)',
  ink:    'oklch(0.22 0.012 70)',
  inkSoft:'oklch(0.42 0.012 72)',
  inkFaint:'oklch(0.58 0.010 75)',
  line:   'oklch(0.90 0.010 92)',
  lineSoft:'oklch(0.93 0.008 92)',
  card:   '#ffffff',
  accent: 'oklch(0.62 0.135 152)',   // go-green
  accentTint: 'oklch(0.62 0.135 152 / 0.10)',
  busy:   '#B5503F',                  // terracotta
  denim:  '#5B7C9E',
  mulberry:'#89545F',
  // on-dark-rail helpers
  onInk:    'oklch(0.985 0.006 95)',
  onInk72:  'oklch(0.985 0.006 95 / 0.72)',
  onInk42:  'oklch(0.985 0.006 95 / 0.42)',
  onInk10:  'oklch(0.985 0.006 95 / 0.10)',
  onInk08:  'oklch(0.985 0.006 95 / 0.08)',
};

// phase anchors (seconds)
const T = { introEnd: 2.5, s1: 2.5, s2: 7, s3: 11.5, s4: 16, outro: 21, end: 26 };

function Movie() {
  const { useTime, interpolate, Easing, clamp } = window;
  const t = useTime();

  const fade = (a, b, c, d) =>
    clamp(interpolate([a, b, c, d], [0, 1, 1, 0])(t), 0, 1);

  const zoom = interpolate([0, T.s1, T.outro, T.end], [1, 1, 1.05, 1.07], Easing.easeInOutCubic)(t);
  const stepIndex = t < T.introEnd ? 0 : t < T.s2 ? 1 : t < T.s3 ? 2 : t < T.s4 ? 3 : t < T.outro ? 4 : 5;

  // Two-pass export: split the zooming inner content from the static rail so the
  // push-in can be re-applied in post as a smooth bitmap scale. With ?layer=inner
  // the inner is rendered with the zoom FROZEN (text rasterizes once → cannot
  // snap) and the real zoom is exposed for the compositor; ?layer=rail renders
  // only the rail on a transparent backdrop. No layer (live playback) = unchanged.
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const layer = params.has('capture') ? params.get('layer') : null;
  if (params.has('capture') && typeof window !== 'undefined') window.__zoomReal = zoom;
  const innerScale = layer === 'inner' ? 1 : zoom;

  return (
    <div data-screen-label={Math.floor(t) + 's'} style={{ position: 'absolute', inset: 0, overflow: 'hidden', fontFamily: BODY }}>
      {layer !== 'rail' && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${innerScale})`, transformOrigin: '68% 49%' }}>
          <Wall />
          <MountBracket t={t} fade={fade} />
          <Tablet t={t} fade={fade} clamp={clamp} interpolate={interpolate} Easing={Easing} />
        </div>
      )}
      {layer !== 'inner' && <Rail t={t} stepIndex={stepIndex} fade={fade} />}
    </div>
  );
}

// ── Wall backdrop ────────────────────────────────────────────────────────────
function Wall() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(120% 95% at 62% 36%, ${C.paper} 0%, ${C.paper2} 56%, ${C.paper3} 100%)` }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 64, background: `linear-gradient(180deg, ${C.paper3}, oklch(0.915 0.012 92))`, borderTop: `1px solid ${C.line}` }} />
    </div>
  );
}

// ── Mounting bracket outline (intro only) ────────────────────────────────────
function MountBracket({ t, fade }) {
  const o = fade(0.4, 1.0, 2.5, 3.1);
  if (o <= 0) return null;
  return (
    <div style={{
      position: 'absolute', left: 632, top: 200, width: 456, height: 312,
      border: `2px dashed oklch(0.80 0.010 92)`, borderRadius: 24, opacity: o,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{ fontFamily: BODY, fontSize: 13, letterSpacing: '0.12em', color: C.inkFaint, textTransform: 'uppercase' }}>
        mount here
      </div>
    </div>
  );
}

// ── The tablet ───────────────────────────────────────────────────────────────
function Tablet({ t, fade, clamp, interpolate, Easing }) {
  const mp = clamp(interpolate([2.55, 3.4], [0, 1], Easing.easeOutBack)(t), 0, 1);
  if (t < 2.5) return null;
  const ty = (1 - mp) * -44;
  const op = clamp(interpolate([2.55, 2.9], [0, 1])(t), 0, 1);

  const live = t >= T.outro;
  const busy = t >= 23.4;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
  const ringAlpha = live ? (0.26 + 0.32 * pulse) : 0;
  const ringCol = busy ? `rgba(181,80,63,${ringAlpha})` : `rgba(38,140,95,${ringAlpha})`;
  const screwO = clamp(interpolate([3.0, 3.4], [0, 1])(t), 0, 1);

  return (
    <div style={{ position: 'absolute', left: 632, top: 200, width: 456, height: 312, transform: `translateY(${ty}px)`, opacity: op }}>
      <div style={{ position: 'absolute', inset: -8, borderRadius: 30, background: 'rgba(50,42,28,0.12)', filter: 'blur(10px)' }} />
      <div style={{
        position: 'absolute', inset: 0, borderRadius: 26, background: '#1c1a17',
        boxShadow: `0 18px 40px rgba(40,32,20,0.28), 0 0 0 10px ${ringCol}`,
        padding: 16, boxSizing: 'border-box',
      }}>
        <div style={{ position: 'absolute', top: 8, left: 8, width: 7, height: 7, borderRadius: 4, background: '#3a352e', opacity: screwO }} />
        <div style={{ position: 'absolute', bottom: 8, right: 8, width: 7, height: 7, borderRadius: 4, background: '#3a352e', opacity: screwO }} />
        <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 12, overflow: 'hidden', background: C.card }}>
          <TabletScreen t={t} fade={fade} clamp={clamp} interpolate={interpolate} />
        </div>
      </div>
    </div>
  );
}

// ── Screen states ────────────────────────────────────────────────────────────
function TabletScreen({ t, fade, clamp, interpolate }) {
  return (
    <React.Fragment>
      <ScreenStandby o={fade(2.6, 3.2, 6.6, 7.2)} t={t} />
      <ScreenInstall o={fade(7.0, 7.6, 11.1, 11.6)} t={t} clamp={clamp} interpolate={interpolate} />
      <ScreenSignIn o={fade(11.5, 12.1, 15.6, 16.1)} t={t} />
      <ScreenSelectRoom o={fade(16.1, 16.7, 20.6, 21.1)} t={t} />
      <ScreenLive o={fade(21.0, 21.6, 26, 26)} t={t} fade={fade} />
    </React.Fragment>
  );
}

const screenBase = { position: 'absolute', inset: 0, padding: 26, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', fontFamily: DEV, color: C.ink };

function ScreenStandby({ o, t }) {
  if (o <= 0) return null;
  const breathe = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.2));
  return (
    <div style={{ ...screenBase, background: 'oklch(0.21 0.012 70)', alignItems: 'center', justifyContent: 'center', opacity: o }}>
      <div style={{ width: 18, height: 18, borderRadius: 10, background: C.accent, opacity: breathe, boxShadow: `0 0 22px rgba(38,140,95,${breathe})` }} />
      <div style={{ marginTop: 16, fontFamily: DEV, fontSize: 13, letterSpacing: '0.16em', color: C.onInk42, textTransform: 'uppercase' }}>standby</div>
    </div>
  );
}

function ScreenInstall({ o, t, clamp, interpolate }) {
  if (o <= 0) return null;
  const prog = clamp(interpolate([7.5, 10.0], [0, 100])(t), 0, 100);
  const done = t >= 10.0;
  return (
    <div style={{ ...screenBase, background: C.card, alignItems: 'center', justifyContent: 'center', opacity: o, gap: 16 }}>
      <AppIcon />
      <div style={{ fontFamily: DEV, fontWeight: 700, fontSize: 22, color: C.ink }}>Meeting Room 365</div>
      {!done ? (
        <React.Fragment>
          <div style={{ width: 220, height: 8, borderRadius: 5, background: C.paper3, overflow: 'hidden' }}>
            <div style={{ width: prog + '%', height: '100%', background: C.accent, borderRadius: 5 }} />
          </div>
          <div style={{ fontFamily: DEV, fontSize: 13, color: C.inkFaint }}>Installing… {Math.round(prog)}%</div>
        </React.Fragment>
      ) : (
        <div style={{ marginTop: 4, padding: '10px 26px', borderRadius: 10, background: C.accent, color: '#fff', fontFamily: DEV, fontWeight: 600, fontSize: 16 }}>Open</div>
      )}
    </div>
  );
}

function ScreenSignIn({ o, t }) {
  if (o <= 0) return null;
  const signed = t >= 13.6;
  const Btn = ({ label, primary }) => {
    const on = primary && signed;
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: 11, padding: '13px 16px', borderRadius: 11,
        border: `1.5px solid ${on ? C.accent : C.line}`, background: on ? C.accentTint : C.card,
        fontFamily: DEV, fontWeight: 600, fontSize: 15, color: on ? C.accent : C.ink,
      }}>
        <span style={{ width: 16, height: 16, borderRadius: 4, background: C.paper3, flex: '0 0 auto' }} />
        <span style={{ flex: 1 }}>{label}</span>
        {on ? <span style={{ fontWeight: 700 }}>✓</span> : null}
      </div>
    );
  };
  return (
    <div style={{ ...screenBase, background: C.card, opacity: o, justifyContent: 'center', gap: 11 }}>
      <div style={{ fontFamily: DEV, fontWeight: 700, fontSize: 20, color: C.ink, textAlign: 'center' }}>Sign in to Meeting Room 365</div>
      <div style={{ fontFamily: DEV, fontSize: 14, color: C.inkFaint, textAlign: 'center', marginBottom: 6 }}>Use your work account</div>
      <Btn label="Continue with Microsoft" primary={true} />
      <Btn label="Continue with Google" />
      <div style={{ fontFamily: DEV, fontSize: 13, color: C.accent, textAlign: 'center', marginTop: 2, opacity: signed ? 1 : 0 }}>Signed in as ops@acme.com</div>
    </div>
  );
}

function ScreenSelectRoom({ o, t }) {
  if (o <= 0) return null;
  const picked = t >= 18.6;
  const rooms = [
    { name: 'Sequoia', seats: '8 seats', clr: C.accent },
    { name: 'Redwood', seats: '6 seats', clr: C.denim },
    { name: 'Aspen', seats: '4 seats', clr: '#B9842F' },
  ];
  return (
    <div style={{ ...screenBase, background: C.card, opacity: o }}>
      <div style={{ fontFamily: DEV, fontWeight: 700, fontSize: 19, color: C.ink }}>Select a room</div>
      <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {rooms.map((r, i) => {
          const sel = picked && i === 0;
          return (
            <div key={r.name} style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '13px 14px', borderRadius: 11,
              border: `1.5px solid ${sel ? C.accent : C.line}`, background: sel ? C.accentTint : C.card,
              transition: 'background 200ms, border-color 200ms',
            }}>
              <span style={{ width: 9, height: 9, borderRadius: 6, background: r.clr, flex: '0 0 auto' }} />
              <div style={{ fontFamily: DEV, fontWeight: 600, fontSize: 16, color: C.ink, flex: 1 }}>{r.name}</div>
              <div style={{ fontFamily: DEV, fontSize: 13, color: C.inkFaint, whiteSpace: 'nowrap' }}>{r.seats}</div>
              {sel ? <div style={{ fontFamily: DEV, fontWeight: 700, fontSize: 16, color: C.accent }}>✓</div> : null}
            </div>
          );
        })}
      </div>
      <div style={{ fontFamily: DEV, fontSize: 14, color: C.accent, marginTop: 14, textAlign: 'center', opacity: picked ? 1 : 0 }}>Sequoia is ready</div>
    </div>
  );
}

function ScreenLive({ o, t, fade }) {
  if (o <= 0) return null;
  const busy = t >= 23.4;
  const accent = busy ? C.busy : C.accent;
  const tint = busy ? 'rgba(181,80,63,0.06)' : 'oklch(0.62 0.135 152 / 0.06)';
  return (
    <div style={{ ...screenBase, padding: 0, background: C.card, opacity: o }}>
      <div style={{ flex: 1, padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: tint, transition: 'background 300ms' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontFamily: DEV, fontWeight: 700, fontSize: 25, color: C.ink, letterSpacing: '-0.01em' }}>Sequoia</div>
          <div style={{ fontFamily: DEV, fontWeight: 500, fontSize: 15, color: C.inkFaint, whiteSpace: 'nowrap' }}>10:12&nbsp;·&nbsp;8 seats</div>
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
            <div style={{ fontFamily: DEV, fontWeight: 700, fontSize: 46, color: accent, letterSpacing: '-0.02em', lineHeight: 1 }}>{busy ? 'In use' : 'Available'}</div>
          </div>
          <div style={{ fontFamily: DEV, fontSize: 15, color: C.inkSoft, marginTop: 13 }}>
            {busy
              ? <span><b style={{ color: C.ink }}>Design Review</b>&nbsp;·&nbsp;until 11:00</span>
              : <span>Next:&nbsp;<b style={{ color: C.ink }}>Design Review</b>&nbsp;·&nbsp;10:30</span>}
          </div>
        </div>
        <div style={{ alignSelf: 'flex-start', padding: '11px 24px', borderRadius: 11, background: busy ? 'transparent' : accent, color: busy ? accent : '#fff', border: busy ? `1.5px solid ${accent}` : '1.5px solid transparent', fontFamily: DEV, fontWeight: 600, fontSize: 15 }}>
          {busy ? 'Reserved' : 'Book now'}
        </div>
      </div>
    </div>
  );
}

function AppIcon() {
  return (
    <div style={{ width: 64, height: 64, borderRadius: 16, background: `linear-gradient(135deg, oklch(0.66 0.135 152), oklch(0.50 0.135 152))`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 18px rgba(38,140,95,0.32)' }}>
      <div style={{ width: 26, height: 26, borderRadius: 7, background: '#fff' }} />
    </div>
  );
}

// ── Left step rail ───────────────────────────────────────────────────────────
function Rail({ t, stepIndex, fade }) {
  const titleO = fade(0.3, 1.0, 26, 26);
  const steps = [
    'Mount the display by the door',
    'Install the Meeting Room 365 app',
    'Sign in with Microsoft or Google',
    'Select a room — you’re ready',
  ];
  const done = stepIndex >= 5;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 460, height: 720, background: C.ink, padding: '54px 46px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
      <div style={{ opacity: titleO }}>
        <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: 13, letterSpacing: '0.22em', color: C.accent, textTransform: 'uppercase' }}>Setup guide</div>
        <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 38, lineHeight: 1.08, color: C.onInk, marginTop: 14, letterSpacing: '-0.02em' }}>
          Set up your<br />meeting room<br />display
        </div>
      </div>

      <div style={{ marginTop: 46, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {steps.map((s, i) => {
          const n = i + 1;
          const completed = done || stepIndex > n;
          const active = !done && stepIndex === n;
          const reveal = fade(0.6 + i * 0.12, 1.1 + i * 0.12, 26, 26);
          return (
            <div key={s} style={{
              display: 'flex', alignItems: 'center', gap: 16, padding: '14px 14px', borderRadius: 12,
              background: active ? 'oklch(0.62 0.135 152 / 0.16)' : 'transparent',
              opacity: reveal * (active || completed ? 1 : 0.55),
              transition: 'background 250ms',
            }}>
              <div style={{
                flex: '0 0 auto', width: 34, height: 34, borderRadius: 18,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: BODY, fontWeight: 700, fontSize: 15,
                background: completed ? C.accent : active ? C.accent : C.onInk08,
                color: completed || active ? '#fff' : C.onInk42,
                boxShadow: active ? '0 0 0 4px oklch(0.62 0.135 152 / 0.22)' : 'none',
              }}>{completed ? '✓' : n}</div>
              <div style={{ fontFamily: BODY, fontWeight: active ? 700 : 500, fontSize: 17, color: active ? C.onInk : completed ? C.onInk72 : C.onInk42 }}>{s}</div>
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: 'auto', paddingTop: 22, borderTop: `1px solid ${C.onInk10}`, display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ width: 8, height: 8, borderRadius: 5, background: C.accent }} />
        <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: 13, letterSpacing: '0.06em', color: done ? 'oklch(0.78 0.10 152)' : C.onInk42 }}>
          {done ? 'ALL SET · YOUR ROOM IS LIVE' : `STEP ${Math.max(1, stepIndex)} OF 4`}
        </div>
      </div>
    </div>
  );
}

module.exports = { Movie };
if (typeof window !== 'undefined') window.Movie = Movie;
