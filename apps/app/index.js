import { createRoot } from 'react-dom/client';
import App from './App';

// Web fallback entry (not used on mobile)
const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
