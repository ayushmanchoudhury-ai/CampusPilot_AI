export function formatDateISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayISO() {
  return formatDateISO(new Date());
}

export function addDaysISO(baseDate, days) {
  const d = typeof baseDate === 'string' ? new Date(`${baseDate}T00:00:00`) : new Date(baseDate);
  d.setDate(d.getDate() + days);
  return formatDateISO(d);
}

export function getDayName(date = new Date()) {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return names[date.getDay()];
}

/**
 * Resolves natural language relative dates like "today", "tomorrow", "friday", "next monday", or YYYY-MM-DD.
 */
export function resolveNaturalDate(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const now = new Date();
  if (trimmed === 'today' || trimmed === 'tonight') {
    return formatDateISO(now);
  }
  if (trimmed === 'tomorrow') {
    return addDaysISO(now, 1);
  }
  if (trimmed === 'yesterday') {
    return addDaysISO(now, -1);
  }

  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const cleanDay = trimmed.replace(/^next\s+/, '').replace(/^this\s+/, '');
  const targetIdx = weekdays.indexOf(cleanDay);
  if (targetIdx !== -1) {
    const currentIdx = now.getDay();
    let diff = (targetIdx - currentIdx + 7) % 7;
    if (diff === 0 || trimmed.startsWith('next ')) {
      diff = diff === 0 ? 7 : diff;
    }
    return addDaysISO(now, diff);
  }

  const parsed = Date.parse(input);
  if (!Number.isNaN(parsed)) {
    return formatDateISO(new Date(parsed));
  }
  return null;
}

export function getWeekDatesMondayToSaturday(referenceDate = new Date()) {
  const d = new Date(referenceDate);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days.map((name, idx) => ({
    dayName: name,
    date: addDaysISO(monday, idx),
  }));
}
