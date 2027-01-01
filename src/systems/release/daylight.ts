const sunrise = 6;
const sunset = 19;

export function isNightHour(date: Date): boolean {
  const hour = date.getHours();
  return hour < sunrise || hour >= sunset;
}

export function nextDaylightFlipMs(now: Date): number {
  const hour = now.getHours();
  const next = new Date(now);
  // Local calendar hours also handle short and long nights across DST changes.
  next.setHours(hour < sunrise ? sunrise : hour < sunset ? sunset : 24 + sunrise, 0, 0, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}
