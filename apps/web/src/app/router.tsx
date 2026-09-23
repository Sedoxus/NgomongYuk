import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './AppShell';
import { MenuPage } from '../pages/MenuPage';
import { OrderPage } from '../pages/OrderPage';
import { KitchenPage } from '../pages/KitchenPage';
import { MicPage } from '../pages/MicPage';

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="/order" replace /> },
      { path: '/menu', element: <MenuPage /> },
      { path: '/order', element: <OrderPage /> },
      { path: '/kitchen', element: <KitchenPage /> },
      { path: '/mic', element: <MicPage /> },
    ],
  },
]);
