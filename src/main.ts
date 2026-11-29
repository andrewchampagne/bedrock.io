import './styles/main.css';
import './styles/skin.css';
import './styles/board.css';
import { installChrome } from './ui/chrome';
import { App } from './ui/app';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
installChrome();
const start = () => {
  const app = new App(canvas);
  if (import.meta.env.DEV) (window as unknown as { __bedrock: App }).__bedrock = app;
};

// Wait briefly for the pixel fonts so the first frame isn't in a fallback face.
const fontsReady = document.fonts?.ready ?? Promise.resolve();
Promise.race([fontsReady, new Promise((r) => setTimeout(r, 300))]).then(start);
