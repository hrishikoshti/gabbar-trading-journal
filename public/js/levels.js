// The same review ledger determines the roadmap in the browser and on the server.
export const quota = level => 1 + Math.floor((level - 1) / 10);
export function reviewProgress(entries) {
  const byLevel = Array.from({ length: 101 }, () => [0, 0, 0]);
  for (const e of entries) if (byLevel[e.level]) byLevel[e.level][e.axis]++;
  let number = 1;
  while (number < 100 && byLevel[number].every(n => n >= quota(number))) number++;
  const target = quota(number), counts = byLevel[number];
  const percent = Math.floor(counts.reduce((sum, n) => sum + Math.min(n, target), 0) * 100 / (target * 3));
  return { number, target, counts, percent, complete: percent === 100 };
}
