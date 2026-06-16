export function obterGameDay(offsetDias = 0): string {
  const d = new Date();
  if (d.getHours() < 6) d.setDate(d.getDate() - 1);
  d.setDate(d.getDate() + offsetDias);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
