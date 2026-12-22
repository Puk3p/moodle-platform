const PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;

export const isVersion = (text) => PATTERN.test(text);

/** Sorts versions, the newest first. */
export function newestFirst(a, b) {
  const [x, y] = [a, b].map((v) => PATTERN.exec(v).slice(1).map(Number));
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
}

export const isNewer = (a, b) => isVersion(a) && isVersion(b) && newestFirst(a, b) < 0;
