import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from './AppShell';
import { LandingPage } from '../pages/LandingPage';
import { MenuPage } from '../pages/MenuPage';
import { OrderPage } from '../pages/OrderPage';
import { KitchenPage } from '../pages/KitchenPage';

export const router = createBrowserRouter([
  // Landing page berdiri sendiri, tanpa nav internal AppShell.
  { path: '/', element: <LandingPage /> },
  {
    element: <AppShell />,
    children: [
      { path: '/menu', element: <MenuPage /> },
      { path: '/order', element: <OrderPage /> },
      { path: '/kitchen', element: <KitchenPage /> },
    ],
  },
]);
