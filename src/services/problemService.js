import { 
  db, 
  doc, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  collection, 
  getDocs, 
  query, 
  where,
  orderBy, 
  serverTimestamp, 
  onSnapshot 
} from '../firebase/firestore';
import { getTodayString } from '../utils/dateUtils';

export const MAX_PROBLEMS_PER_DAY = 5;

function toTimestampMs(val) {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  const parsed = Date.parse(val);
  return isNaN(parsed) ? 0 : parsed;
}

function sortDayChallenges(list) {
  return [...list].sort((a, b) => {
    const timeA = toTimestampMs(a.createdAt);
    const timeB = toTimestampMs(b.createdAt);
    if (timeA !== timeB) return timeA - timeB;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Get all challenges for today from Cloud Firestore
 */
export async function getTodayChallenges() {
  const today = getTodayString();
  return getChallengesByDate(today);
}

/**
 * Get all challenges for a specific YYYY-MM-DD date from Cloud Firestore
 */
export async function getChallengesByDate(dateStr) {
  if (!dateStr || !db) return [];

  try {
    const problemsRef = collection(db, 'problems');
    const q = query(problemsRef, where('date', '==', dateStr));
    const querySnapshot = await getDocs(q);
    const list = [];
    querySnapshot.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() });
    });
    return sortDayChallenges(list);
  } catch (err) {
    console.error(`Error fetching challenges for ${dateStr} from Firestore:`, err);
    throw err;
  }
}

/**
 * Get all published and scheduled challenges from Cloud Firestore
 */
export async function getAllChallenges() {
  if (!db) return [];

  try {
    const problemsRef = collection(db, 'problems');
    const q = query(problemsRef, orderBy('date', 'desc'));
    const querySnapshot = await getDocs(q);
    const list = [];
    querySnapshot.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() });
    });
    // Sort by date descending, and within the same date chronologically by createdAt
    return list.sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
    });
  } catch (err) {
    console.error('Error fetching challenges from Firestore:', err);
    throw err;
  }
}

/**
 * Real-time subscription to all challenges for a specific date (up to MAX_PROBLEMS_PER_DAY)
 */
export function subscribeToChallengesByDate(dateStr, callback) {
  if (!db || !dateStr) {
    callback([]);
    return () => {};
  }

  const problemsRef = collection(db, 'problems');
  const q = query(problemsRef, where('date', '==', dateStr));

  return onSnapshot(q, (querySnapshot) => {
    const list = [];
    querySnapshot.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() });
    });
    callback(sortDayChallenges(list));
  }, (error) => {
    console.error('Firestore challenge listener error:', error);
    callback([]);
  });
}

/**
 * Create or update a daily challenge in Cloud Firestore.
 * Supports up to MAX_PROBLEMS_PER_DAY (5) challenges per date.
 */
export async function saveChallenge(problemData) {
  const { id, date, title, leetcodeURL, difficulty, topic, description } = problemData;

  if (!db) {
    throw new Error('Cloud Firestore is not initialized. Please configure Firebase.');
  }

  if (!date || !title || !leetcodeURL || !difficulty || !topic || !description) {
    throw new Error('All required challenge fields must be completed.');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Invalid challenge date format. Expected YYYY-MM-DD.');
  }

  const existingForDate = await getChallengesByDate(date);

  if (id) {
    // Editing an existing challenge document
    const docRef = doc(db, 'problems', id);
    const existingSnap = await getDoc(docRef);
    const previousDate = existingSnap.exists() ? existingSnap.data().date : null;

    // Enforce limit if moving to a different date
    if (previousDate !== date) {
      const otherOnTargetDate = existingForDate.filter(item => item.id !== id);
      if (otherOnTargetDate.length >= MAX_PROBLEMS_PER_DAY) {
        throw new Error(`Daily limit reached: Maximum of ${MAX_PROBLEMS_PER_DAY} challenges allowed for ${date}.`);
      }
    }

    const dataToSave = {
      date,
      title: title.trim(),
      leetcodeURL: leetcodeURL.trim(),
      difficulty,
      topic: topic.trim(),
      description: description.trim(),
      updatedAt: serverTimestamp(),
      ...(!existingSnap.exists() ? { createdAt: serverTimestamp() } : {})
    };

    await setDoc(docRef, dataToSave, { merge: true });
    return { id, ...dataToSave };
  }

  // Creating a new challenge: enforce max 5 per day
  if (existingForDate.length >= MAX_PROBLEMS_PER_DAY) {
    throw new Error(`Daily limit reached: You can post a maximum of ${MAX_PROBLEMS_PER_DAY} challenges for ${date}.`);
  }

  const uniqueSuffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const newId = `${date}_${uniqueSuffix}`;
  const docRef = doc(db, 'problems', newId);

  const dataToSave = {
    date,
    title: title.trim(),
    leetcodeURL: leetcodeURL.trim(),
    difficulty,
    topic: topic.trim(),
    description: description.trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(docRef, dataToSave);
  return { id: newId, ...dataToSave };
}

/**
 * Delete a challenge from Cloud Firestore by its document ID
 */
export async function deleteChallenge(problemId) {
  if (!db || !problemId) return;
  const docRef = doc(db, 'problems', problemId);
  await deleteDoc(docRef);
}
