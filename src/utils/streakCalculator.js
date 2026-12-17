import { getTodayString, getYesterdayString, daysBetween, formatLocalDate } from './dateUtils.js';

/**
 * Calculates current streak, longest streak, and total completed challenges.
 * Supports up to 5 challenges per day:
 * - Completing >= 1 challenge on a calendar day marks that day as active for streak purposes.
 * - Consecutive active calendar days increase streak by 1.
 * - Missing a calendar day breaks streak.
 * - If yesterday was active and today is not yet completed, current streak is preserved until end of today.
 * - Longest streak is calculated over the entire history of active calendar days.
 * - Duplicate records for the same problem are deduplicated; totalCompleted counts distinct problems solved.
 * 
 * @param {Array<string | {id?: string, problemId?: string, date: string}>} completions
 * @param {string} [customToday] - optional today override for testing
 * @returns {{
 *   currentStreak: number,
 *   longestStreak: number,
 *   totalCompleted: number,
 *   isCompletedToday: boolean,
 *   isStreakAtRisk: boolean,
 *   completedDatesSet: Set<string>,
 *   completedProblemIdsSet: Set<string>,
 *   completedCountByDate: Record<string, number>
 * }}
 */
export function calculateStreaks(completions = [], customToday = null) {
  if (!Array.isArray(completions) || completions.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      totalCompleted: 0,
      isCompletedToday: false,
      isStreakAtRisk: false,
      completedDatesSet: new Set(),
      completedProblemIdsSet: new Set(),
      completedCountByDate: {}
    };
  }

  const seenProblemKeys = new Set();
  const completedProblemIdsSet = new Set();
  const uniqueDateSet = new Set();
  const completedCountByDate = {};

  for (const item of completions) {
    let dateStr = null;
    let problemKey = null;

    if (typeof item === 'string') {
      dateStr = item.trim();
      problemKey = dateStr;
    } else if (item && typeof item.date === 'string') {
      dateStr = item.date.trim();
      problemKey = String(item.problemId || item.id || dateStr).trim();
    }

    if (!dateStr || !problemKey) continue;
    if (seenProblemKeys.has(problemKey)) continue;

    seenProblemKeys.add(problemKey);
    completedProblemIdsSet.add(problemKey);
    if (item && typeof item === 'object') {
      if (item.id) completedProblemIdsSet.add(String(item.id).trim());
      if (item.problemId) completedProblemIdsSet.add(String(item.problemId).trim());
    }

    uniqueDateSet.add(dateStr);
    completedCountByDate[dateStr] = (completedCountByDate[dateStr] || 0) + 1;
  }

  const totalCompleted = seenProblemKeys.size;
  const sortedDates = Array.from(uniqueDateSet).sort(); // Lexicographical ISO date sort is chronological

  if (sortedDates.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      totalCompleted: 0,
      isCompletedToday: false,
      isStreakAtRisk: false,
      completedDatesSet: uniqueDateSet,
      completedProblemIdsSet,
      completedCountByDate
    };
  }

  // Calculate Longest Streak across active calendar days
  let longestStreak = 1;
  let tempStreak = 1;

  for (let i = 1; i < sortedDates.length; i++) {
    const diff = daysBetween(sortedDates[i - 1], sortedDates[i]);
    if (diff === 1) {
      tempStreak++;
      if (tempStreak > longestStreak) {
        longestStreak = tempStreak;
      }
    } else if (diff > 1) {
      tempStreak = 1;
    }
  }

  // Calculate Current Streak
  const todayStr = customToday || getTodayString();
  const yesterdayStr = (() => {
    if (customToday) {
      const [y, m, d] = customToday.split('-').map(Number);
      const prev = new Date(y, m - 1, d);
      prev.setDate(prev.getDate() - 1);
      return formatLocalDate(prev);
    }
    return getYesterdayString();
  })();

  const isCompletedToday = uniqueDateSet.has(todayStr);
  const isCompletedYesterday = uniqueDateSet.has(yesterdayStr);

  let currentStreak = 0;
  let isStreakAtRisk = false;

  const stepBackward = (startDateStr) => {
    let streakCount = 1;
    let [y, m, d] = startDateStr.split('-').map(Number);
    let checkDate = new Date(y, m - 1, d);

    while (true) {
      checkDate.setDate(checkDate.getDate() - 1);
      const prevStr = formatLocalDate(checkDate);
      if (uniqueDateSet.has(prevStr)) {
        streakCount++;
      } else {
        break;
      }
    }
    return streakCount;
  };

  if (isCompletedToday) {
    currentStreak = stepBackward(todayStr);
    isStreakAtRisk = false;
  } else if (isCompletedYesterday) {
    // Grace period: yesterday completed, today not yet marked -> streak is preserved, but at risk!
    currentStreak = stepBackward(yesterdayStr);
    isStreakAtRisk = true;
  } else {
    // Both today and yesterday missed -> streak broken
    currentStreak = 0;
    isStreakAtRisk = false;
  }

  return {
    currentStreak,
    longestStreak,
    totalCompleted,
    isCompletedToday,
    isStreakAtRisk,
    completedDatesSet: uniqueDateSet,
    completedProblemIdsSet,
    completedCountByDate
  };
}
