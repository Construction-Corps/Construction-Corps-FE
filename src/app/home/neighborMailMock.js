// Local fixture for previewing /home/<token>?mock=1 without the backend.
// Mirrors the backend contract; new renders (styles and add-ons) turn "ready" after ~2 s.
const IMG = (name) => `/neighbor-mail-mock/${name}.svg`;

const STYLES = [
  { key: 'modern-farmhouse', label: 'Modern Farmhouse' },
  { key: 'coastal', label: 'Coastal' },
  { key: 'craftsman', label: 'Craftsman' },
  { key: 'mediterranean', label: 'Mediterranean' },
];

const ADDONS = [
  { key: 'paver-driveway', label: 'Paver driveway' },
  { key: 'new-roof', label: 'New roof' },
  { key: 'landscaping', label: 'Landscaping' },
  { key: 'front-porch', label: 'Front porch' },
  { key: 'exterior-lighting', label: 'Outdoor lighting' },
  { key: 'paint-color', label: 'New paint color' },
];

const MOCK_RENDER_MS = 2000;

const errorWithStatus = (status) => {
  const err = new Error(`Mock HTTP ${status}`);
  err.response = { status, data: {} };
  return err;
};

export function createMockApi() {
  let nextId = 4;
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
      {
        id: 1,
        style_key: 'modern-farmhouse',
        label: 'Modern Farmhouse',
        image_url: IMG('modern-farmhouse'),
        status: 'ready',
        base_design_id: null,
        addon_key: null,
      },
      {
        id: 2,
        style_key: 'coastal',
        label: 'Coastal',
        image_url: IMG('coastal'),
        status: 'ready',
        base_design_id: null,
        addon_key: null,
      },
      {
        id: 3,
        style_key: 'modern-farmhouse',
        label: 'Modern Farmhouse + Paver driveway',
        image_url: IMG('modern-farmhouse'),
        status: 'ready',
        base_design_id: 1,
        addon_key: 'paver-driveway',
      },
    ],
    styles: STYLES,
    addons: ADDONS,
    renders_remaining: 4,
    lead_submitted: false,
  };
  const startedAt = {};

  const settle = () => {
    const now = Date.now();
    state.designs = state.designs.map((d) => {
      if (d.status === 'pending' && now - startedAt[d.id] >= MOCK_RENDER_MS) {
        // Add-ons reuse the base design's picture (no extra fixture art).
        const base = d.base_design_id ? state.designs.find((x) => x.id === d.base_design_id) : null;
        if (base?.image_url) return { ...d, status: 'ready', image_url: base.image_url };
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
    render: async ({ style_key: styleKey, prompt, addon_key: addonKey, base_design_id: baseId }) => {
      await delay(300);
      if (state.renders_remaining <= 0) throw errorWithStatus(429);
      if (addonKey) {
        const addon = ADDONS.find((a) => a.key === addonKey);
        const base = state.designs.find((d) => d.id === baseId);
        if (!addon || !base || base.status !== 'ready') throw errorWithStatus(400);
        state.renders_remaining -= 1;
        const design = {
          id: nextId++,
          style_key: base.style_key,
          label: `${base.label} + ${addon.label}`,
          image_url: null,
          status: 'pending',
          base_design_id: base.id,
          addon_key: addon.key,
        };
        startedAt[design.id] = Date.now();
        state.designs.push(design);
        return { design: clone(design) };
      }
      state.renders_remaining -= 1;
      const style = STYLES.find((s) => s.key === styleKey);
      const design = {
        id: nextId++,
        style_key: style ? style.key : 'custom',
        label: style ? style.label : `Custom: ${String(prompt || '').slice(0, 40)}`,
        image_url: null,
        status: 'pending',
        base_design_id: null,
        addon_key: null,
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
