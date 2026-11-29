import { Injectable } from '@angular/core';
import type { User, UserCredential } from 'firebase/auth';
import { Observable } from 'rxjs';
import { firebaseAuth, whenLoaded } from '../firebase';

/** Service responsible for user authentication with Firebase. Firebase loads on the first call. */
@Injectable({ providedIn: 'root' })
export class FireAuthService {
    /** Observable of the currently signed-in user (or null). */
    getAuthState(): Observable<User | null> {
        return whenLoaded(firebaseAuth, ([sdk, auth], next: (user: User | null) => void, error) => sdk.onAuthStateChanged(auth, next, error));
    }

    async createUserWithEmailAndPassword(email: string, password: string): Promise<UserCredential> {
        const [sdk, auth] = await firebaseAuth();
        return sdk.createUserWithEmailAndPassword(auth, email, password);
    }

    async signInWithEmailAndPassword(email: string, password: string): Promise<UserCredential> {
        const [sdk, auth] = await firebaseAuth();
        return sdk.signInWithEmailAndPassword(auth, email, password);
    }

    async signInAsGuest(): Promise<UserCredential> {
        const [sdk, auth] = await firebaseAuth();
        return sdk.signInAnonymously(auth);
    }

    async sendPasswordResetEmail(email: string): Promise<void> {
        const [sdk, auth] = await firebaseAuth();
        return sdk.sendPasswordResetEmail(auth, email);
    }

    async signOut(): Promise<void> {
        const [sdk, auth] = await firebaseAuth();
        return sdk.signOut(auth);
    }
}
