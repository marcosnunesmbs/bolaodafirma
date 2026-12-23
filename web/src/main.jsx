import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import './style.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
