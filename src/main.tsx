import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { start } from './setup.ts';
import './styles.css';

const element = document.getElementById('root');
if (!element) throw new Error('The page has no #root element.');
const root = createRoot(element);
void start((screen) => root.render(<App screen={screen} />));
