export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const formatTime = (hour: number, minute: number) =>
  new Date(2026, 0, 1, hour, minute).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export const daysLeft = (iso: string, now = Date.now()) => {
  const days = Math.max(1, Math.ceil((Date.parse(iso) - now) / 86_400_000));
  return days === 1 ? '1 day left' : `${days} days left`;
};
