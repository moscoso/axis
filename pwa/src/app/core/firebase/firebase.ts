import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { firebase } from '../../../config/firebase';

let app: FirebaseApp | null = null;

/** The app's one Firebase app, created on first use. */
export const firebaseApp = (): FirebaseApp => (app ??= initializeApp(firebase));

export const firebaseAuth = (): Auth => getAuth(firebaseApp());

export const firestore = (): Firestore => getFirestore(firebaseApp());
