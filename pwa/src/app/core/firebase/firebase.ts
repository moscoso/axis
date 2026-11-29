import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { Observable } from 'rxjs';
import { firebase } from '../../../config/firebase';

/*
 * Firebase loads on first use, not with the app: the board never needs it,
 * and it would be most of a first visit's download. Each getter imports its
 * part of the SDK once, and they all share the one app.
 */

let app: Promise<FirebaseApp> | null = null;

export const firebaseApp = (): Promise<FirebaseApp> => (app ??= import('firebase/app').then(({ initializeApp }) => initializeApp(firebase)));

/** The auth SDK and the app's Auth. */
export const firebaseAuth = (): Promise<[typeof import('firebase/auth'), Auth]> =>
    Promise.all([import('firebase/auth'), firebaseApp()]).then(([sdk, a]) => [sdk, sdk.getAuth(a)]);

/** The Firestore SDK and the app's Firestore. */
export const firestore = (): Promise<[typeof import('firebase/firestore'), Firestore]> =>
    Promise.all([import('firebase/firestore'), firebaseApp()]).then(([sdk, a]) => [sdk, sdk.getFirestore(a)]);

/**
 * An Observable over a Firebase listener that needs the SDK first: on
 * subscribe it loads `ready`, then starts `listen` (which returns its own
 * unsubscribe); unsubscribing before the SDK arrives starts nothing.
 */
export function whenLoaded<R, T>(
    ready: () => Promise<R>,
    listen: (loaded: R, next: (value: T) => void, error: (error: unknown) => void) => () => void
): Observable<T> {
    return new Observable<T>(subscriber => {
        let stop: (() => void) | undefined;
        let closed = false;
        ready().then(
            loaded => {
                if (!closed) stop = listen(loaded, value => subscriber.next(value), error => subscriber.error(error));
            },
            error => subscriber.error(error)
        );
        return () => {
            closed = true;
            stop?.();
        };
    });
}
