import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

import { RouterProvider } from "react-router";
import { router } from './routers/router.jsx';
import AuthProvider from './Context/AuthProvider.jsx';
import LanguageProvider from './i18n/LanguageProvider.jsx';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <div className='urbanist-font'>
      <QueryClientProvider client={queryClient}>
      <LanguageProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
      </LanguageProvider>
      </QueryClientProvider>
    </div>
    
  </StrictMode>,
)
