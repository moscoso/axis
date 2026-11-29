import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { migrateStorage } from './app/game/storage';

// Settings and records saved under the game's code name move to their new keys first.
migrateStorage();

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
