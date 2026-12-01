// Only the Firebase pieces FixLog uses. Rebuild with: npm ci && npm run build:firebase
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, connectAuthEmulator,
} from 'firebase/auth';
export {
  getDatabase, ref, get, set, update, remove, onValue, connectDatabaseEmulator, forceWebSockets,
} from 'firebase/database';
export {
  getStorage, ref as storageRef, uploadBytes, getDownloadURL, getBlob, deleteObject, connectStorageEmulator,
} from 'firebase/storage';
