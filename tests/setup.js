import "@testing-library/jest-dom/vitest";

// jsdom has no ResizeObserver, which Recharts' ResponsiveContainer requires.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
