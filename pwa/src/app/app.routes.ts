import { Routes } from '@angular/router';
import { ACCOUNT_ROUTES } from './account/account.routes';
import { authGuard } from './guard/auth.guard';

export const routes: Routes = [
    { path: '', pathMatch: 'full', redirectTo: 'game' },
    {
        path: 'game',
        canActivate: [authGuard],
        loadComponent: () => import('./game/game.page').then(m => m.GamePage),
    },
    /** The old 2D board's address; the 3D board's top view replaces it. */
    { path: 'meridian', pathMatch: 'full', redirectTo: 'meridian-3d' },
    /**
     * AXIS v19 (Meridian) playtest in 3D (three.js): local play against a bot or
     * pass-and-play, no account needed. Lazy, so three.js and the physics stay
     * out of the initial bundle.
     */
    {
        path: 'meridian-3d',
        loadComponent: () => import('./meridian/meridian-3d/meridian-3d.page').then(m => m.Meridian3dPage),
    },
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
    { path: '**', redirectTo: 'game' },
];
