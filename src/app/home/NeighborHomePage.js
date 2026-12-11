'use client';

// Public landing page for neighbor-mail postcards: /home/<token>
// No login, no auth headers. Mobile-first.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, ConfigProvider, Form, Input, Modal, Progress, Result, Segmented, Spin, theme } from 'antd';
import {
  BgColorsOutlined,
  BulbOutlined,
  CarOutlined,
  CheckCircleFilled,
  EnvironmentOutlined,
  HomeOutlined,
  LoadingOutlined,
  PhoneFilled,
  PlusCircleOutlined,
  ReloadOutlined,
  SendOutlined,
  WarningFilled,
} from '@ant-design/icons';
import { createApi } from './neighborMailApi';
import { DEMO_TOKEN, PLACEHOLDER_TOKEN, POLL_INTERVAL_MS, POLL_TIMEOUT_MS, PROMPT_MAX_CHARS, META_PIXEL_ID } from './neighborMailConfig';
import { initTracking, trackAddonView, trackLead, trackStyleView } from './neighborMailTracking';
import styles from './neighborMail.module.css';

const BRAND = { blue: '#2440D6', ink: '#141828' };
const TOKEN_STORAGE_KEY = 'nm_token';
const TYPICAL_RENDER_MS = 18000;

const antdTheme = {
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: BRAND.blue,
    colorText: BRAND.ink,
    borderRadius: 10,
    fontSize: 17,
    controlHeightLG: 52,
    fontSizeLG: 18,
  },
};

const LIMIT_MESSAGE = "You've tried a lot of looks! Send us your favorite and we'll take it from here.";

function safeSession(fn) {
  try {
    return fn(window.sessionStorage);
  } catch (e) {
    return null;
  }
}

// Reads the token from /home?t=<token> (what postcards print — works on the static
// host with no rewrite rule) or /home/<token>; falls back to the copy kept in
// sessionStorage (used when the token was moved out of the address bar for the Meta pixel).
function resolveToken() {
  const fromQuery = new URLSearchParams(window.location.search).get('t') || '';
  if (fromQuery) {
    safeSession((s) => s.setItem(TOKEN_STORAGE_KEY, fromQuery));
    return { token: fromQuery, inPath: true };
  }
  const parts = window.location.pathname.split('/').filter(Boolean);
  const fromPath = parts[0] === 'home' && parts[1] ? decodeURIComponent(parts[1]) : '';
  if (fromPath && fromPath !== PLACEHOLDER_TOKEN) {
    safeSession((s) => s.setItem(TOKEN_STORAGE_KEY, fromPath));
    return { token: fromPath, inPath: true };
  }
  return { token: safeSession((s) => s.getItem(TOKEN_STORAGE_KEY)) || '', inPath: false };
}

function telHref(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `tel:+1${digits}`;
  return `tel:+${digits}`;
}

const isLimitError = (err) => err?.response?.status === 429;

// Simple icons for add-on buttons, picked by keywords in the add-on key.
const ADDON_ICONS = [
  [/drive|paver|walk|path/, CarOutlined],
  [/roof|porch|door|window|garage|siding/, HomeOutlined],
  [/landscap|garden|lawn|tree|plant|yard/, EnvironmentOutlined],
  [/light/, BulbOutlined],
  [/paint|color|colour/, BgColorsOutlined],
];

function AddonIcon({ addonKey }) {
  const match = ADDON_ICONS.find(([re]) => re.test(String(addonKey || '')));
  const Icon = match ? match[1] : PlusCircleOutlined;
  return <Icon aria-hidden="true" />;
}

// Add-ons a design carries: its own plus every one up its base_design_id chain (oldest first).
function addonChain(design, byId) {
  const keys = [];
  const seen = new Set();
  let cur = design;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.addon_key) keys.unshift(cur.addon_key);
    cur = cur.base_design_id ? byId.get(cur.base_design_id) : null;
  }
  return keys;
}

// The style render at the bottom of a design's add-on chain.
function rootDesign(design, byId) {
  const seen = new Set();
  let cur = design;
  while (cur?.base_design_id && byId.has(cur.base_design_id) && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = byId.get(cur.base_design_id);
  }
  return cur;
}

export default function NeighborHomePage() {
  const [api, setApi] = useState(null);
  const [phase, setPhase] = useState('loading'); // loading | ready | expired | error
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [view, setView] = useState('after'); // after | compare | before
  const [comparePos, setComparePos] = useState(50);
  const [limitReached, setLimitReached] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [startingStyle, setStartingStyle] = useState(null);
  const [prompt, setPrompt] = useState('');
  const [promptOpen, setPromptOpen] = useState(false);
  const [leadOpen, setLeadOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const pollStartRef = useRef(null);
  const heroRef = useRef(null);
  const pollInFlightRef = useRef(false);
  const renderStartRef = useRef({}); // design id -> ms timestamp first seen pending
  const requestRef = useRef({}); // design id -> original render body, for retries

  // ---- boot: token, api, tracking, first load ----
  const load = useCallback(async (apiInstance) => {
    setPhase('loading');
    try {
      const d = await apiInstance.getHome();
      setData(d);
      setPhase('ready');
      if (d.renders_remaining <= 0) setLimitReached(true);
      const firstReady = (d.designs || []).find((x) => x.status === 'ready');
      setSelectedId((prev) => prev ?? (firstReady || (d.designs || [])[0])?.id ?? null);
    } catch (err) {
      setPhase(err?.response?.status === 404 ? 'expired' : 'error');
    }
  }, []);

  useEffect(() => {
    const mock = new URLSearchParams(window.location.search).get('mock') === '1';
    const resolved = resolveToken();
    const inPath = resolved.inPath;
    const token = resolved.token || DEMO_TOKEN;
    // Meta's pixel reports the page URL; keep the private token out of it.
    if (META_PIXEL_ID && inPath) {
      try {
        const params = new URLSearchParams(window.location.search);
        params.delete('t');
        const qs = params.toString();
        window.history.replaceState(null, '', `/home/${PLACEHOLDER_TOKEN}${qs ? `?${qs}` : ''}`);
      } catch (e) {
        /* ignore */
      }
    }
    const a = createApi(token, { mock });
    setApi(a);
    initTracking();
    a.event({ type: 'view' });
    load(a);
  }, [load]);

  const designs = useMemo(() => data?.designs || [], [data]);
  const byId = useMemo(() => new Map(designs.map((d) => [d.id, d])), [designs]);
  const addons = useMemo(() => data?.addons || [], [data]);
  const addonLabel = useCallback(
    (key) => addons.find((a) => a.key === key)?.label || String(key || '').replace(/[-_]/g, ' '),
    [addons]
  );
  const anyPending = designs.some((d) => d.status === 'pending');
  const selected = designs.find((d) => d.id === selectedId) || null;
  const company = data?.company || {};
  const companyName = company.name || 'Our team';
  const phoneHref = telHref(company.phone);
  const original = data?.original_image_url || null;

  // Remember when each pending design started, for the progress bar.
  useEffect(() => {
    designs.forEach((d) => {
      if (d.status === 'pending' && !renderStartRef.current[d.id]) renderStartRef.current[d.id] = Date.now();
    });
  }, [designs]);

  // ---- polling while anything is rendering ----
  const refresh = useCallback(async () => {
    if (!api || pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    try {
      const d = await api.getHome();
      setData(d);
      if (d.renders_remaining <= 0) setLimitReached(true);
    } catch (e) {
      /* keep polling; transient */
    } finally {
      pollInFlightRef.current = false;
    }
  }, [api]);

  useEffect(() => {
    if (!api || !anyPending || pollTimedOut) {
      if (!anyPending) pollStartRef.current = null;
      return undefined;
    }
    if (!pollStartRef.current) pollStartRef.current = Date.now();
    const id = setInterval(() => {
      if (Date.now() - pollStartRef.current > POLL_TIMEOUT_MS) {
        setPollTimedOut(true);
        return;
      }
      refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [api, anyPending, pollTimedOut, refresh]);

  // 1 s clock for the progress bar.
  useEffect(() => {
    if (!anyPending) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [anyPending]);

  const retryPolling = () => {
    pollStartRef.current = Date.now();
    setPollTimedOut(false);
    refresh();
  };

  // Bring the picture back into view so a tap further down shows its result.
  const showHero = () => {
    try {
      const el = heroRef.current;
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      /* ignore */
    }
  };

  // ---- rendering ----
  const startRender = async (body, styleKeyForTracking) => {
    if (!api) return;
    if (limitReached) {
      setRenderError(LIMIT_MESSAGE);
      return;
    }
    setRenderError('');
    setStartingStyle(styleKeyForTracking);
    try {
      const res = await api.render(body);
      const design = res?.design;
      if (design) {
        requestRef.current[design.id] = body;
        renderStartRef.current[design.id] = Date.now();
        setData((prev) => {
          if (!prev) return prev;
          const rest = prev.designs.filter((d) => d.id !== design.id);
          const remaining = Math.max(0, (prev.renders_remaining ?? 1) - 1);
          return { ...prev, designs: [...rest, design], renders_remaining: remaining };
        });
        if ((data?.renders_remaining ?? 1) - 1 <= 0) setLimitReached(true);
        setSelectedId(design.id);
        setView('after');
        showHero();
        pollStartRef.current = Date.now();
        setPollTimedOut(false);
      }
    } catch (err) {
      if (isLimitError(err)) {
        setLimitReached(true);
        setRenderError(LIMIT_MESSAGE);
      } else if (err?.response?.status === 404) {
        setPhase('expired');
      } else {
        setRenderError("We couldn't start that design. Please try again in a moment.");
      }
    } finally {
      setStartingStyle(null);
    }
  };

  const onStyleTap = (style) => {
    if (!api || startingStyle) return;
    api.event({ type: 'style_click', style_key: style.key });
    trackStyleView(style.key);
    // Prefer a ready render of this style, then one in progress.
    const own = designs.filter((d) => d.style_key === style.key && !d.addon_key);
    const existing =
      own.filter((d) => d.status === 'ready').slice(-1)[0] || own.filter((d) => d.status === 'pending').slice(-1)[0];
    if (existing) {
      setSelectedId(existing.id);
      setView('after');
      showHero();
      return;
    }
    startRender({ style_key: style.key }, style.key);
  };

  const onAddonTap = (addon) => {
    if (!api || startingStyle || selected?.status !== 'ready') return;
    api.event({ type: 'addon_click', addon_key: addon.key });
    trackAddonView(addon.key);
    // Already applied to this exact design? Show that one instead of rendering again.
    const own = designs.filter((d) => d.base_design_id === selected.id && d.addon_key === addon.key);
    const existing =
      own.filter((d) => d.status === 'ready').slice(-1)[0] || own.filter((d) => d.status === 'pending').slice(-1)[0];
    if (existing) {
      setSelectedId(existing.id);
      setView('after');
      showHero();
      return;
    }
    startRender({ addon_key: addon.key, base_design_id: selected.id }, `addon:${addon.key}`);
  };

  const onPromptSubmit = () => {
    const text = prompt.trim().slice(0, PROMPT_MAX_CHARS);
    if (!text || !api) return;
    trackStyleView('custom'); // never send the prompt text itself
    startRender({ prompt: text }, 'custom').then(() => setPrompt(''));
  };

  const retryDesign = (design) => {
    let body = requestRef.current[design.id] || null;
    if (!body && design.addon_key && design.base_design_id) {
      body = { addon_key: design.addon_key, base_design_id: design.base_design_id };
    } else if (!body && design.style_key && design.style_key !== 'custom') {
      body = { style_key: design.style_key };
    }
    if (!body) return;
    startRender(body, body.addon_key ? `addon:${body.addon_key}` : design.style_key || 'custom');
  };

  const openLead = () => {
    api?.event({ type: 'lead_form_open' });
    setLeadOpen(true);
  };

  // ---- screens ----
  if (phase === 'loading' && !data) {
    return (
      <Shell>
        <div className={styles.centerScreen}>
          <Spin size="large" />
          <p className={styles.muted}>Loading your home…</p>
        </div>
      </Shell>
    );
  }

  if (phase === 'expired') {
    return (
      <Shell>
        <div className={styles.centerScreen}>
          <h1 className={styles.expiredTitle}>This link has expired</h1>
          <p className={styles.muted}>
            The design link from your postcard is no longer active. If you&apos;d still like ideas for your home,
            please contact the company that mailed your card.
          </p>
        </div>
      </Shell>
    );
  }

  if (phase === 'error') {
    return (
      <Shell>
        <div className={styles.centerScreen}>
          <h1 className={styles.expiredTitle}>We couldn&apos;t load your designs</h1>
          <p className={styles.muted}>Check your connection and try again.</p>
          <Button type="primary" size="large" icon={<ReloadOutlined />} onClick={() => api && load(api)}>
            Try again
          </Button>
        </div>
      </Shell>
    );
  }

  const heroAfter = selected?.status === 'ready' ? selected.image_url : null;
  // While an add-on renders, keep the design it builds on behind the progress overlay.
  const baseOfSelected = selected?.base_design_id ? byId.get(selected.base_design_id) : null;
  const backdrop = baseOfSelected?.status === 'ready' && baseOfSelected.image_url ? baseOfSelected.image_url : original;
  const showCompareControls = Boolean(original && heroAfter);
  const effectiveView = showCompareControls ? view : 'after';
  const styleState = (key) => {
    const mine = designs.filter((d) => d.style_key === key && !d.addon_key);
    if (mine.some((d) => d.status === 'ready')) return 'ready';
    if (mine.some((d) => d.status === 'pending')) return 'pending';
    return 'none';
  };
  const pendingProgress = (d) => {
    const started = renderStartRef.current[d.id] || now;
    return Math.min(95, Math.round(((now - started) / TYPICAL_RENDER_MS) * 100));
  };
  const selectedRoot = selected ? rootDesign(selected, byId) : null;
  const selectedAddons = selected ? addonChain(selected, byId) : [];
  const busy = Boolean(startingStyle);
  const addonsDisabled = selected?.status !== 'ready' || busy;
  const addonState = (key) => {
    if (!selected) return 'none';
    if (selected.addon_key === key && selected.status === 'pending') return 'pending';
    if (selectedAddons.includes(key)) return 'applied';
    const mine = designs.filter((d) => d.base_design_id === selected.id && d.addon_key === key);
    if (mine.some((d) => d.status === 'ready')) return 'ready';
    if (mine.some((d) => d.status === 'pending')) return 'pending';
    return 'none';
  };
  const pendingTitle = (d) =>
    d.addon_key ? `Adding ${addonLabel(d.addon_key).toLowerCase()}…` : `Designing your ${d.label} look…`;

  return (
    <Shell>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.brand}>
          {company.logo_url ? (
            <img className={styles.logo} src={company.logo_url} alt={`${companyName} logo`} width={44} height={44} />
          ) : null}
          <div className={styles.brandText}>
            <div className={styles.companyName}>{companyName}</div>
            {company.tagline ? <div className={styles.tagline}>{company.tagline}</div> : null}
          </div>
        </div>
        {phoneHref ? (
          <a className={styles.callBtn} href={phoneHref} aria-label={`Call ${companyName} at ${company.phone}`}>
            <PhoneFilled /> <span>Call us</span>
          </a>
        ) : null}
      </header>

      <main className={styles.main}>
        {/* Hero */}
        <section className={styles.hero} ref={heroRef}>
          <h1 className={styles.heroTitle}>Your home, redesigned</h1>
          <p className={styles.heroSub}>
            Tap a style to see your house in a new look. Free — nothing to type, no sign-up.
          </p>

          <div className={styles.stage}>
            {/* base layer: design (or original while loading) */}
            {heroAfter || backdrop ? (
              <img
                className={`${styles.stageImg} ${!heroAfter ? styles.dimmed : ''}`}
                src={effectiveView === 'before' ? original : heroAfter || backdrop}
                alt={
                  !heroAfter && backdrop !== original
                    ? `AI concept of your home in ${baseOfSelected?.label || 'a new'} style`
                    : effectiveView === 'before' || !heroAfter
                    ? 'Current photo of your home'
                    : `AI concept of your home in ${selected?.label || 'a new'} style`
                }
                fetchPriority="high"
              />
            ) : (
              <div className={styles.stageEmpty} />
            )}

            {/* compare overlay: original clipped to the left of the handle */}
            {effectiveView === 'compare' && original && heroAfter ? (
              <>
                <img
                  className={styles.stageImg}
                  src={original}
                  alt="Current photo of your home (before)"
                  style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                />
                <div className={styles.compareHandle} style={{ left: `${comparePos}%` }} aria-hidden="true">
                  <span className={styles.compareKnob}>‹ ›</span>
                </div>
                <span className={`${styles.stageTag} ${styles.tagLeft}`}>Before</span>
                <span className={`${styles.stageTag} ${styles.tagRight}`}>After</span>
                <input
                  className={styles.compareRange}
                  type="range"
                  min={0}
                  max={100}
                  value={comparePos}
                  onChange={(e) => setComparePos(Number(e.target.value))}
                  aria-label="Slide to compare before and after"
                />
              </>
            ) : null}

            {effectiveView !== 'compare' && heroAfter ? (
              <span className={`${styles.stageTag} ${styles.tagLeft}`}>
                {effectiveView === 'before' ? 'Before' : selectedRoot?.label || selected?.label || 'After'}
              </span>
            ) : null}

            {selectedAddons.length > 0 && effectiveView !== 'before' ? (
              <div className={styles.stageAddons} aria-label="Add-ons on this design">
                {selectedAddons.map((k) => (
                  <span key={k} className={styles.addonTag}>
                    + {addonLabel(k)}
                  </span>
                ))}
              </div>
            ) : null}

            {/* pending / failed / timed-out overlays */}
            {selected?.status === 'pending' ? (
              <div className={styles.overlay} role="status" aria-live="polite">
                {pollTimedOut ? (
                  <>
                    <div className={styles.overlayTitle}>This one is taking longer than usual</div>
                    <Button type="primary" size="large" icon={<ReloadOutlined />} onClick={retryPolling}>
                      Check again
                    </Button>
                  </>
                ) : (
                  <>
                    <Spin indicator={<LoadingOutlined style={{ fontSize: 34, color: '#fff' }} spin />} />
                    <div className={styles.overlayTitle}>{pendingTitle(selected)}</div>
                    <div className={styles.overlaySub}>Usually 10–20 seconds</div>
                    <Progress
                      percent={pendingProgress(selected)}
                      showInfo={false}
                      strokeColor="#ffffff"
                      trailColor="rgba(255,255,255,0.25)"
                      className={styles.overlayProgress}
                    />
                  </>
                )}
              </div>
            ) : null}
            {selected?.status === 'failed' ? (
              <div className={styles.overlay} role="status">
                <WarningFilled style={{ fontSize: 30, color: '#ffd666' }} />
                <div className={styles.overlayTitle}>That design didn&apos;t come out right</div>
                {!limitReached ? (
                  <Button type="primary" size="large" icon={<ReloadOutlined />} onClick={() => retryDesign(selected)}>
                    Try again
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {showCompareControls ? (
            <Segmented
              block
              size="large"
              className={styles.viewToggle}
              value={view}
              onChange={setView}
              options={[
                { label: 'After', value: 'after' },
                { label: 'Compare', value: 'compare' },
                { label: 'Before', value: 'before' },
              ]}
            />
          ) : null}
        </section>

        {/* Style picker */}
        <section className={styles.section} aria-labelledby="nm-styles">
          <div className={styles.sectionHead}>
            <h2 id="nm-styles" className={styles.sectionTitle}>Try a style</h2>
            {typeof data?.renders_remaining === 'number' && !limitReached ? (
              <span className={styles.muted}>{data.renders_remaining} new looks left</span>
            ) : null}
          </div>
          <div className={styles.chips} role="list">
            {(data?.styles || []).map((s) => {
              const st = styleState(s.key);
              const isSelected = Boolean(selectedRoot && !selectedRoot.addon_key && selectedRoot.style_key === s.key);
              const disabled = (limitReached && st === 'none') || busy;
              return (
                <button
                  key={s.key}
                  type="button"
                  role="listitem"
                  className={`${styles.chip} ${isSelected ? styles.chipActive : ''}`}
                  onClick={() => onStyleTap(s)}
                  disabled={disabled}
                  aria-pressed={isSelected}
                >
                  {startingStyle === s.key || st === 'pending' ? (
                    <LoadingOutlined />
                  ) : st === 'ready' ? (
                    <CheckCircleFilled className={styles.chipCheck} />
                  ) : null}
                  {s.label}
                </button>
              );
            })}
          </div>

          {limitReached ? <Alert className={styles.alert} type="info" showIcon message={LIMIT_MESSAGE} /> : null}
          {renderError && !limitReached ? (
            <Alert className={styles.alert} type="warning" showIcon message={renderError} closable onClose={() => setRenderError('')} />
          ) : null}

          {!limitReached ? (
            <div className={styles.somethingElse}>
              {!promptOpen ? (
                <button type="button" className={styles.linkBtn} onClick={() => setPromptOpen(true)} aria-expanded={false}>
                  Something else?
                </button>
              ) : (
                <div className={styles.promptBox}>
                  <label htmlFor="nm-prompt" className={styles.promptLabel}>
                    Describe what you&apos;d like to see
                  </label>
                  <div className={styles.promptRow}>
                    <Input
                      id="nm-prompt"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      onPressEnter={onPromptSubmit}
                      maxLength={PROMPT_MAX_CHARS}
                      placeholder="e.g. 'add a paver driveway'"
                      disabled={busy}
                    />
                    <Button
                      type="primary"
                      onClick={onPromptSubmit}
                      disabled={!prompt.trim()}
                      loading={startingStyle === 'custom'}
                    >
                      Design it
                    </Button>
                  </div>
                  <button type="button" className={styles.linkBtn} onClick={() => setPromptOpen(false)}>
                    Never mind
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </section>

        {/* Add-ons: applied on top of the design being viewed */}
        {addons.length > 0 ? (
          <section className={styles.section} aria-labelledby="nm-addons">
            <h2 id="nm-addons" className={styles.sectionTitle}>Add to this design</h2>
            <p className={styles.sectionHint}>
              {selected?.status === 'ready'
                ? `Tap to add it to your ${selected.label} design.`
                : selected?.status === 'pending'
                  ? 'Wait for the design above to finish, then tap to add.'
                  : 'Pick a style above first, then tap to add.'}
            </p>
            <div className={styles.addonGrid} role="list">
              {addons.map((a) => {
                const st = addonState(a.key);
                const loading = startingStyle === `addon:${a.key}` || st === 'pending';
                const disabled =
                  addonsDisabled || st === 'applied' || (limitReached && st === 'none');
                return (
                  <button
                    key={a.key}
                    type="button"
                    role="listitem"
                    className={`${styles.addonBtn} ${st === 'applied' ? styles.addonApplied : ''}`}
                    onClick={() => onAddonTap(a)}
                    disabled={disabled}
                    aria-label={st === 'applied' ? `${a.label} (already added)` : `Add ${a.label}`}
                  >
                    <span className={styles.addonIcon}>
                      {loading ? <LoadingOutlined /> : st === 'applied' ? <CheckCircleFilled /> : <AddonIcon addonKey={a.key} />}
                    </span>
                    <span className={styles.addonText}>{a.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Gallery */}
        {designs.length > 0 ? (
          <section className={styles.section} aria-labelledby="nm-gallery">
            <h2 id="nm-gallery" className={styles.sectionTitle}>Your designs</h2>
            <div className={styles.gallery}>
              {designs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`${styles.thumb} ${d.id === selectedId ? styles.thumbActive : ''}`}
                  onClick={() => {
                    setSelectedId(d.id);
                    setView('after');
                  }}
                  aria-pressed={d.id === selectedId}
                  aria-label={`Show ${d.label} design`}
                >
                  {d.status === 'ready' && d.image_url ? (
                    <img src={d.image_url} alt={`${d.label} concept of your home`} loading="lazy" decoding="async" />
                  ) : (
                    <span className={styles.thumbPlaceholder}>
                      {d.status === 'pending' ? <LoadingOutlined /> : <WarningFilled />}
                    </span>
                  )}
                  <span className={styles.thumbLabel}>
                    {d.addon_key ? rootDesign(d, byId)?.label || d.label : d.label}
                  </span>
                  {d.addon_key ? (
                    <span className={styles.thumbTags}>
                      {addonChain(d, byId).map((k) => (
                        <span key={k} className={styles.thumbTag}>
                          + {addonLabel(k)}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {/* Footer */}
        <footer className={styles.footer}>
          <div className={styles.footerName}>{companyName}</div>
          {company.license ? <div>{company.license}</div> : null}
          {company.service_area ? <div>Serving {company.service_area}</div> : null}
          {company.website ? (
            <div>
              <a href={company.website} target="_blank" rel="noopener noreferrer" className={styles.footerLink}>
                {company.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
              </a>
            </div>
          ) : null}
          <p className={styles.disclaimer}>
            Images are AI-generated concepts. Designs subject to zoning, permitting and site conditions.
          </p>
          <p className={styles.disclaimer}>
            This page uses analytics cookies to measure visits. We never share your name, phone or address with
            advertising platforms.{' '}
            <Link href="/privacy-policy" className={styles.footerLink}>
              Privacy Policy
            </Link>
          </p>
        </footer>
      </main>

      {/* Sticky CTA */}
      <div className={styles.ctaBar}>
        {data?.lead_submitted ? (
          <div className={styles.doneBanner} role="status">
            <CheckCircleFilled /> We&apos;ve got your request — {companyName} will reach out within 1 business day.
          </div>
        ) : (
          <div className={styles.ctaRow}>
            <Button type="primary" size="large" block icon={<SendOutlined />} className={styles.ctaBtn} onClick={openLead}>
              Send me this design
            </Button>
            {phoneHref ? (
              <a className={styles.ctaCall} href={phoneHref} aria-label={`Call ${companyName} at ${company.phone}`}>
                <PhoneFilled />
                <span>Call</span>
              </a>
            ) : null}
          </div>
        )}
      </div>

      <LeadModal
        open={leadOpen}
        onClose={() => setLeadOpen(false)}
        api={api}
        design={selected?.status === 'ready' ? selected : null}
        companyName={companyName}
        companyPhone={company.phone}
        onSubmitted={() => {
          trackLead();
          setData((prev) => (prev ? { ...prev, lead_submitted: true } : prev));
        }}
      />
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <ConfigProvider theme={antdTheme}>
      <div className={styles.page}>{children}</div>
    </ConfigProvider>
  );
}

function LeadModal({ open, onClose, api, design, companyName, companyPhone, onSubmitted }) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleFinish = async (values) => {
    if (!api) return;
    setSubmitting(true);
    setError('');
    const body = { name: values.name.trim(), phone: values.phone.trim() };
    if (values.email?.trim()) body.email = values.email.trim();
    if (values.message?.trim()) body.message = values.message.trim();
    if (design) body.design_id = design.id;
    try {
      await api.submitLead(body);
      setDone(true);
      onSubmitted();
    } catch (err) {
      setError(
        `Something went wrong sending your request. Please try again${companyPhone ? ` or call us at ${companyPhone}` : ''}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      destroyOnClose
      title={done ? null : 'Get your free design consult'}
      width={460}
    >
      {done ? (
        <Result
          status="success"
          title="Got it!"
          subTitle={`${companyName} will reach out within 1 business day.`}
          extra={
            <Button type="primary" size="large" onClick={onClose}>
              Keep browsing
            </Button>
          }
        />
      ) : (
        <>
          {design ? (
            <div className={styles.attached}>
              <img src={design.image_url} alt={`${design.label} concept`} loading="lazy" />
              <div>
                <div className={styles.attachedLabel}>Design attached</div>
                <div className={styles.attachedName}>{design.label}</div>
              </div>
            </div>
          ) : null}
          <Form form={form} layout="vertical" onFinish={handleFinish} requiredMark={false} size="large">
            <Form.Item
              name="name"
              label="Your name"
              rules={[{ required: true, whitespace: true, message: 'Please enter your name' }]}
            >
              <Input autoComplete="name" maxLength={100} />
            </Form.Item>
            <Form.Item
              name="phone"
              label="Phone"
              rules={[
                { required: true, message: 'Please enter your phone number' },
                {
                  validator: (_, v) => {
                    const digits = String(v || '').replace(/\D/g, '');
                    if (!v || (digits.length >= 10 && digits.length <= 15)) return Promise.resolve();
                    return Promise.reject(new Error('Please enter a valid phone number'));
                  },
                },
              ]}
            >
              <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={25} />
            </Form.Item>
            <Form.Item
              name="email"
              label="Email (optional)"
              rules={[{ type: 'email', message: 'Please enter a valid email' }]}
            >
              <Input type="email" inputMode="email" autoComplete="email" maxLength={150} />
            </Form.Item>
            <Form.Item name="message" label="Anything we should know? (optional)">
              <Input.TextArea rows={2} maxLength={500} placeholder="e.g. best time to call" />
            </Form.Item>
            {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} /> : null}
            <Button type="primary" htmlType="submit" block size="large" loading={submitting}>
              Send my request
            </Button>
            <p className={styles.formNote}>No obligation. We&apos;ll only use your info to contact you about this design.</p>
          </Form>
        </>
      )}
    </Modal>
  );
}
