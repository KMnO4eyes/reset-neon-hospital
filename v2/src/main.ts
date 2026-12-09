import { initUI } from './soup/ui';

const app = document.getElementById('app');

if (!app) {
  throw new Error('Missing #app mount point');
}

initUI(app);