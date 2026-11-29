import { Injectable } from '@angular/core';
import {
    createUserWithEmailAndPassword,
    onAuthStateChanged,
    sendPasswordResetEmail,
    signInAnonymously,
    signInWithEmailAndPassword,
    signOut,
    User,
    UserCredential,
} from 'firebase/auth';
import { Observable } from 'rxjs';
import { firebaseAuth } from '../firebase';

/** Service responsible for user authentication with Firebase. */
@Injectable({ providedIn: 'root' })
export class FireAuthService {
    private readonly firebaseAuth = firebaseAuth();

    /** Observable of the currently signed-in user (or null). */
    getAuthState(): Observable<User | null> {
        return new Observable<User | null>(subscriber =>
            onAuthStateChanged(
                this.firebaseAuth,
                user => subscriber.next(user),
                error => subscriber.error(error)
            )
        );
    }

    createUserWithEmailAndPassword(email: string, password: string): Promise<UserCredential> {
        return createUserWithEmailAndPassword(this.firebaseAuth, email, password);
    }

    signInWithEmailAndPassword(email: string, password: string): Promise<UserCredential> {
        return signInWithEmailAndPassword(this.firebaseAuth, email, password);
    }

    signInAsGuest(): Promise<UserCredential> {
        return signInAnonymously(this.firebaseAuth);
    }

    sendPasswordResetEmail(email: string): Promise<void> {
        return sendPasswordResetEmail(this.firebaseAuth, email);
    }

    signOut(): Promise<void> {
        return signOut(this.firebaseAuth);
    }
}
