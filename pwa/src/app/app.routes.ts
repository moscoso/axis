import { Routes } from '@angular/router';
import { ACCOUNT_ROUTES } from './account/account.routes';
import { authGuard } from './guard/auth.guard';

export const routes: Routes = [
    { path: '', pathMatch: 'full', redirectTo: 'play' },
    /**
     * AXIS in 3D (three.js): against the bot, pass and play, or online
     * (`?room=CODE` joins a table), with no account needed. Lazy, so three.js
     * and the physics stay out of the initial bundle.
     */
    {
        path: 'play',
        loadComponent: () => import('./game/play/play.page').then(m => m.PlayPage),
    },
    /** The board's addresses under its code name, Meridian: old links and invites still work (query included). */
    { path: 'meridian-3d', pathMatch: 'full', redirectTo: 'play' },
    { path: 'meridian', pathMatch: 'full', redirectTo: 'play' },
    {
        path: 'create-profile',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./create-profile/create-profile.page').then(m => m.CreateProfilePage),
    },
    /**
     * `/logout` has no component — the AuthEffects' `logoutByRoute$` picks up
     * the NavigationEnd event and dispatches `logoutRequested`, which then
     * redirects to `/`.
     */
    { path: 'logout', children: [] },
    ...ACCOUNT_ROUTES,
    { path: '**', redirectTo: 'play' },
];
