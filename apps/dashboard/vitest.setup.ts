import "@testing-library/jest-dom/vitest";

// Polyfill AbortSignal.timeout for older jsdom builds that don't implement it.
if (typeof AbortSignal.timeout !== "function") {
  (AbortSignal as { timeout?: (ms: number) => AbortSignal }).timeout = (ms: number) => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), ms);
    return ac.signal;
  };
}
