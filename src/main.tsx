import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { type Screen, start } from './setup.ts';
import '@fontsource-variable/fredoka/wght.css';
import './styles.css';

const element = document.getElementById('root');
if (!element) throw new Error('The page has no #root element.');
const root = createRoot(element);
const show = (screen: Screen) => root.render(<App screen={screen} show={show} />);

// An invite that is opened in a tab already showing Chored changes only the end of the address, which loads nothing.
window.addEventListener('hashchange', () => location.reload());
void start(show);
