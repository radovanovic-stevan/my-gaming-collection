import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ReviewPage from './components/ReviewPage';
import { reviewYear } from './lib/review';
import './styles.css';

// /review/<year>/ is a shared Year in Review: only that, without the site around it.
const year = reviewYear(location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {year === null ? <App /> : <ReviewPage year={year} />}
  </StrictMode>,
);
