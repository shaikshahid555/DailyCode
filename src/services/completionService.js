import { 
  db, 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  serverTimestamp, 
  onSnapshot 
} from '../firebase/firestore';

/**
 * Mark a daily challenge completed in Cloud Firestore.
 * Path: completions/{userId}/days/{problemId}
 * Using problemId as the completion document ID allows completing multiple
 * challenges on the same date (up to 5/day) while preventing duplicate completions
 * for the same problem.
 * 
 * @param {string} userId 
 * @param {Object} problem 
 * @returns {Promise<Object>} completion record
 */
export async function markProblemCompleted(userId, problem) {
  if (!userId) {
    throw new Error('User must be logged in to record completion.');
  }
  if (!problem || !problem.date) {
    throw new Error('Invalid problem data.');
  }
  if (!db) {
    throw new Error('Cloud Firestore is not initialized.');
  }

  const problemId = problem.id || problem.date;
  const date = problem.date;
  const compDocRef = doc(db, 'completions', userId, 'days', problemId);
  const existing = await getDoc(compDocRef);
  if (existing.exists()) {
    return { id: existing.id, ...existing.data(), alreadyCompleted: true };
  }

  const completionData = {
    userId,
    problemId,
    date,
    problemTitle: problem.title || 'Daily Challenge',
    difficulty: problem.difficulty || '',
    topic: problem.topic || '',
    leetcodeURL: problem.leetcodeURL || '',
    completedAt: serverTimestamp()
  };

  await setDoc(compDocRef, completionData);
  return { id: problemId, ...completionData, completedAt: new Date() };
}

/**
 * Check if a user has completed a specific challenge in Firestore
 */
export async function checkIsProblemCompleted(userId, problemId) {
  if (!userId || !problemId || !db) return false;
  const compDocRef = doc(db, 'completions', userId, 'days', problemId);
  const snap = await getDoc(compDocRef);
  return snap.exists();
}

/**
 * Get all completion records for a user from Firestore
 */
export async function getUserCompletions(userId) {
  if (!userId || !db) return [];

  try {
    const daysColRef = collection(db, 'completions', userId, 'days');
    const q = query(daysColRef, orderBy('date', 'desc'));
    const querySnapshot = await getDocs(q);
    const list = [];
    querySnapshot.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() });
    });
    return list;
  } catch (err) {
    console.error('Error fetching user completions from Firestore:', err);
    throw err;
  }
}

/**
 * Real-time subscription to user completions in Firestore
 */
export function subscribeToUserCompletions(userId, callback) {
  if (!userId || !db) {
    callback([]);
    return () => {};
  }

  const daysColRef = collection(db, 'completions', userId, 'days');
  const q = query(daysColRef, orderBy('date', 'desc'));

  return onSnapshot(q, (snapshot) => {
    const list = [];
    snapshot.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() });
    });
    callback(list);
  }, (error) => {
    console.error('Error listening to user completions:', error);
    callback([]);
  });
}
