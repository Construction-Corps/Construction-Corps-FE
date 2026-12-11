// Local fixture for previewing /home/<token>?mock=1 without the backend.
// Mirrors the backend contract; new renders turn "ready" after ~2 s.
const IMG = (name) => `/neighbor-mail-mock/${name}.svg`;

const STYLES = [
  { key: 'modern-farmhouse', label: 'Modern Farmhouse' },
  { key: 'coastal', label: 'Coastal' },
  { key: 'craftsman', label: 'Craftsman' },
  { key: 'mediterranean', label: 'Mediterranean' },
];

const MOCK_RENDER_MS = 2000;

const errorWithStatus = (status) => {
  const err = new Error(`Mock HTTP ${status}`);
  err.response = { status, data: {} };
  return err;
};

export function createMockApi() {
  let nextId = 3;
  const state = {
    company: {
      name: 'Construction Corps',
      phone: '(727) 555-0142',
      logo_url: '/images/cc-logo.webp',
      license: 'FL Lic. CGC1500000 (mock)',
      website: 'https://constructioncorps.com',
      tagline: 'Veteran-owned design-build',
      service_area: 'Pinellas, Hillsborough & Pasco counties',
    },
    original_image_url: IMG('original'),
    designs: [
      { id: 1, style_key: 'modern-farmhouse', label: 'Modern Farmhouse', image_url: IMG('modern-farmhouse'), status: 'ready' },
      { id: 2, style_key: 'coastal', label: 'Coastal', image_url: IMG('coastal'), status: 'ready' },
    ],
    styles: STYLES,
    renders_remaining: 4,
    lead_submitted: false,
  };
  const startedAt = {};

  const settle = () => {
    const now = Date.now();
    state.designs = state.designs.map((d) => {
      if (d.status === 'pending' && now - startedAt[d.id] >= MOCK_RENDER_MS) {
        const img = d.style_key && d.style_key !== 'custom' ? d.style_key : 'custom';
        return { ...d, status: 'ready', image_url: IMG(img) };
      }
      return d;
    });
  };

  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (x) => JSON.parse(JSON.stringify(x));

  return {
    getHome: async () => {
      await delay(250);
      settle();
      return clone(state);
    },
    render: async ({ style_key: styleKey, prompt }) => {
      await delay(300);
      if (state.renders_remaining <= 0) throw errorWithStatus(429);
      state.renders_remaining -= 1;
      const style = STYLES.find((s) => s.key === styleKey);
      const design = {
        id: nextId++,
        style_key: style ? style.key : 'custom',
        label: style ? style.label : `Custom: ${String(prompt || '').slice(0, 40)}`,
        image_url: null,
        status: 'pending',
      };
      startedAt[design.id] = Date.now();
      state.designs.push(design);
      return { design: clone(design) };
    },
    submitLead: async () => {
      await delay(600);
      state.lead_submitted = true;
      return { ok: true };
    },
    event: () => {},
  };
}
