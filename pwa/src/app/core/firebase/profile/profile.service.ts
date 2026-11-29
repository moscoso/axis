import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ProfileData } from '../../state/profile/profile.state';
import { firestore, whenLoaded } from '../firebase';

/** Players' profiles in Firestore. Firestore loads on the first call. */
@Injectable({ providedIn: 'root' })
export class ProfileService {
    /** A player's profile as it changes, with its id as `uid` (undefined while there is none). */
    getProfile(id: string): Observable<ProfileData> {
        return whenLoaded(firestore, ([sdk, db], next: (profile: ProfileData) => void, error) =>
            sdk.onSnapshot(
                sdk.doc(db, `users/${id}`),
                snap => next((snap.exists() ? { ...snap.data(), uid: snap.id } : undefined) as ProfileData),
                error
            )
        );
    }
}
