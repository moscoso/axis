import { inject, Injectable } from '@angular/core';
import { doc, onSnapshot } from 'firebase/firestore';
import { Observable } from 'rxjs';
import { filter, map, switchMap } from 'rxjs/operators';
import { AuthFacade } from '../../state/auth/auth.facade';
import { ProfileData } from '../../state/profile/profile.state';
import { firestore } from '../firebase';

@Injectable({ providedIn: 'root' })
export class ProfileService {
    private readonly authStore = inject(AuthFacade);

    private readonly myUserID$: Observable<string> = this.authStore
        .selectState()
        .pipe(map(auth => auth.userID ?? 'unknown'));

    getUserProfile(): Observable<ProfileData> {
        return this.myUserID$.pipe(
            filter((id): id is string => typeof id === 'string' && id.length > 0),
            switchMap(id => this.getProfile(id))
        );
    }

    getMyUserID(): Observable<string> {
        return this.myUserID$;
    }

    getProfile(id: string): Observable<ProfileData> {
        // The profile as it changes, with its id as `uid` (undefined while there is none).
        const ref = doc(firestore(), `users/${id}`);
        return new Observable<ProfileData>(subscriber =>
            onSnapshot(
                ref,
                snap => subscriber.next((snap.exists() ? { ...snap.data(), uid: snap.id } : undefined) as ProfileData),
                error => subscriber.error(error)
            )
        );
    }
}
