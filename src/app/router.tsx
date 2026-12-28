import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageSpinner } from '@/components/ui';
import { RedirectIfAuthenticated, RequireAuth, RequireCapability } from '@/features/auth/guards';
import type { Capability } from '@/features/auth/capabilities';
import { NotFoundPage } from './NotFoundPage';

const page = (loader: () => Promise<Record<string, unknown>>, name: string) =>
  lazy(async () => ({ default: (await loader())[name] as React.ComponentType }));

const LoginPage = page(() => import('@/features/auth/LoginPage'), 'LoginPage');
const VerifyOtpPage = page(() => import('@/features/auth/VerifyOtpPage'), 'VerifyOtpPage');
const OnboardingPage = page(() => import('@/features/onboarding/OnboardingPage'), 'OnboardingPage');
const ApplicationStatusPage = page(() => import('@/features/onboarding/ApplicationStatusPage'), 'ApplicationStatusPage');
const DashboardPage = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
const OrdersPage = page(() => import('@/features/orders/OrdersPage'), 'OrdersPage');
const InvoicePage = page(() => import('@/features/orders/InvoicePage'), 'InvoicePage');
const OrderDetailPage = page(() => import('@/features/orders/OrderDetailPage'), 'OrderDetailPage');
const DeliveriesPage = page(() => import('@/features/delivery/DeliveriesPage'), 'DeliveriesPage');
const ProductsPage = page(() => import('@/features/products/ProductsPage'), 'ProductsPage');
const CatalogImportPage = page(() => import('@/features/products/CatalogImportPage'), 'CatalogImportPage');
const ProductFormPage = page(() => import('@/features/products/ProductFormPage'), 'ProductFormPage');
const InventoryPage = page(() => import('@/features/inventory/InventoryPage'), 'InventoryPage');
const MovementsPage = page(() => import('@/features/inventory/MovementsPage'), 'MovementsPage');
const LowStockPage = page(() => import('@/features/inventory/LowStockPage'), 'LowStockPage');
const ScannerPage = page(() => import('@/features/scanner/ScannerPage'), 'ScannerPage');
const BarcodesPage = page(() => import('@/features/barcodes/BarcodesPage'), 'BarcodesPage');
const PosPage = page(() => import('@/features/pos/PosPage'), 'PosPage');
const PosSalesPage = page(() => import('@/features/pos/PosSalesPage'), 'PosSalesPage');
const PosSaleDetailPage = page(() => import('@/features/pos/PosSaleDetailPage'), 'PosSaleDetailPage');
const PosTabsPage = page(() => import('@/features/pos/PosTabsPage'), 'PosTabsPage');
const SubscriptionsPage = page(() => import('@/features/subscriptions/SubscriptionsPage'), 'SubscriptionsPage');
const CustomersPage = page(() => import('@/features/customers/CustomersPage'), 'CustomersPage');
const CustomerDetailPage = page(() => import('@/features/customers/CustomerDetailPage'), 'CustomerDetailPage');
const CouponsPage = page(() => import('@/features/coupons/CouponsPage'), 'CouponsPage');
const WholesaleSellerPage = page(() => import('@/features/wholesale/WholesaleSellerPage'), 'WholesaleSellerPage');
const WholesaleOffersPage = page(() => import('@/features/wholesale/WholesaleOffersPage'), 'WholesaleOffersPage');
const MarketplacePage = page(() => import('@/features/wholesale/MarketplacePage'), 'MarketplacePage');
const CartPage = page(() => import('@/features/wholesale/CartPage'), 'CartPage');
const PurchasesPage = page(() => import('@/features/wholesale/OrdersPages'), 'PurchasesPage');
const PurchaseDetailPage = page(() => import('@/features/wholesale/OrdersPages'), 'PurchaseDetailPage');
const SalesOrdersPage = page(() => import('@/features/wholesale/OrdersPages'), 'SalesOrdersPage');
const SalesOrderDetailPage = page(() => import('@/features/wholesale/OrdersPages'), 'SalesOrderDetailPage');
const RfqListPage = page(() => import('@/features/wholesale/RfqPages'), 'RfqListPage');
const NewRfqPage = page(() => import('@/features/wholesale/RfqPages'), 'NewRfqPage');
const RfqDetailPage = page(() => import('@/features/wholesale/RfqPages'), 'RfqDetailPage');
const QuoteRequestsPage = page(() => import('@/features/wholesale/RfqPages'), 'QuoteRequestsPage');
const QuoteRequestDetailPage = page(() => import('@/features/wholesale/RfqPages'), 'QuoteRequestDetailPage');
const SuppliersPage = page(() => import('@/features/wholesale/NetworkPages'), 'SuppliersPage');
const BuyersPage = page(() => import('@/features/wholesale/NetworkPages'), 'BuyersPage');
const WarehousesPage = page(() => import('@/features/wholesale/NetworkPages'), 'WarehousesPage');
const RestockPage = page(() => import('@/features/wholesale/NetworkPages'), 'RestockPage');
const WholesaleReportsPage = page(() => import('@/features/wholesale/WholesaleReports'), 'WholesaleReportsPage');
const ChatPage = page(() => import('@/features/chat/ChatPage'), 'ChatPage');
const ServicesPage = page(() => import('@/features/services/ServicesPage'), 'ServicesPage');
const ServiceFormPage = page(() => import('@/features/services/ServiceFormPage'), 'ServiceFormPage');
const BookingsPage = page(() => import('@/features/bookings/BookingsPage'), 'BookingsPage');
const BookingDetailPage = page(() => import('@/features/bookings/BookingDetailPage'), 'BookingDetailPage');
const EmployeesPage = page(() => import('@/features/employees/EmployeesPage'), 'EmployeesPage');
const AvailabilityPage = page(() => import('@/features/employees/AvailabilityPage'), 'AvailabilityPage');
const WalletPage = page(() => import('@/features/wallet/WalletPage'), 'WalletPage');
const TransactionsPage = page(() => import('@/features/wallet/TransactionsPage'), 'TransactionsPage');
const WithdrawalsPage = page(() => import('@/features/withdrawals/WithdrawalsPage'), 'WithdrawalsPage');
const WithdrawalDetailPage = page(() => import('@/features/withdrawals/WithdrawalDetailPage'), 'WithdrawalDetailPage');
const BankAccountsPage = page(() => import('@/features/bank-accounts/BankAccountsPage'), 'BankAccountsPage');
const PrintingOrdersPage = page(() => import('@/features/printing/PrintingOrdersPage'), 'PrintingOrdersPage');
const PrintingOrderDetailPage = page(() => import('@/features/printing/PrintingOrderDetailPage'), 'PrintingOrderDetailPage');
const PrintingSettingsPage = page(() => import('@/features/printing/PrintingSettingsPage'), 'PrintingSettingsPage');
const QrPage = page(() => import('@/features/profile/QrPage'), 'QrPage');
const QrPrintPage = page(() => import('@/features/profile/QrPrintPage'), 'QrPrintPage');
const ProfilePage = page(() => import('@/features/profile/ProfilePage'), 'ProfilePage');
const DocumentsPage = page(() => import('@/features/profile/DocumentsPage'), 'DocumentsPage');
const SettingsPage = page(() => import('@/features/profile/SettingsPage'), 'SettingsPage');
const PrinterSettingsPage = page(() => import('@/features/printer/PrinterSettingsPage'), 'PrinterSettingsPage');
const NotificationsPage = page(() => import('@/features/notifications/NotificationsPage'), 'NotificationsPage');
const BillingPage = page(() => import('@/features/billing/BillingPage'), 'BillingPage');
const HelpPage = page(() => import('@/features/help/HelpPage'), 'HelpPage');
const ReportsPage = page(() => import('@/features/reports/ReportsPage'), 'ReportsPage');
const TeamPage = page(() => import('@/features/team/TeamPage'), 'TeamPage');
const DigitalProductsPage = page(() => import('@/features/digital/DigitalProductsPage'), 'DigitalProductsPage');
const DigitalProductFormPage = page(() => import('@/features/digital/DigitalProductFormPage'), 'DigitalProductFormPage');

const gated = (capability: Capability, element: ReactNode) => <RequireCapability capability={capability}>{element}</RequireCapability>;
const publicPage = (element: ReactNode) => <Suspense fallback={<FullPageSpinner />}>{element}</Suspense>;

export const routes: RouteObject[] = [
  { path: '/login', element: publicPage(<RedirectIfAuthenticated><LoginPage /></RedirectIfAuthenticated>) },
  { path: '/verify-otp', element: publicPage(<RedirectIfAuthenticated><VerifyOtpPage /></RedirectIfAuthenticated>) },
  { path: '/onboarding', element: publicPage(<OnboardingPage />) },
  { path: '/onboarding/status', element: publicPage(<ApplicationStatusPage />) },
  // Full-page printable documents (no app shell).
  { path: '/orders/:id/invoice', element: publicPage(<RequireAuth>{gated('orders', <InvoicePage />)}</RequireAuth>) },
  { path: '/profile/qr/print', element: publicPage(<RequireAuth><QrPrintPage /></RequireAuth>) },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },

      { path: 'orders', element: gated('orders', <OrdersPage />) },
      { path: 'orders/:id', element: gated('orders', <OrderDetailPage />) },
      { path: 'deliveries', element: gated('delivery', <DeliveriesPage />) },
      { path: 'printing', element: gated('printing', <PrintingOrdersPage />) },
      { path: 'printing/settings', element: gated('printing', <PrintingSettingsPage />) },
      { path: 'printing/:id', element: gated('printing', <PrintingOrderDetailPage />) },

      { path: 'products', element: gated('products', <ProductsPage />) },
      { path: 'products/new', element: gated('products', <ProductFormPage />) },
      { path: 'products/catalog', element: gated('products', <CatalogImportPage />) },
      { path: 'products/:id', element: gated('products', <ProductFormPage />) },
      { path: 'digital-products', element: gated('digital', <DigitalProductsPage />) },
      { path: 'digital-products/new', element: gated('digital', <DigitalProductFormPage />) },
      { path: 'digital-products/:id', element: gated('digital', <DigitalProductFormPage />) },
      { path: 'inventory', element: gated('inventory', <InventoryPage />) },
      { path: 'inventory/movements', element: gated('inventory', <MovementsPage />) },
      { path: 'inventory/low-stock', element: gated('inventory', <LowStockPage />) },
      { path: 'scanner', element: gated('scanner', <ScannerPage />) },
      { path: 'barcodes', element: gated('barcodes', <BarcodesPage />) },
      { path: 'pos', element: gated('pos', <PosPage />) },
      { path: 'pos/sales', element: gated('pos', <PosSalesPage />) },
      { path: 'pos/sales/:id', element: gated('pos', <PosSaleDetailPage />) },
      { path: 'pos/tabs', element: gated('pos', <PosTabsPage />) },

      { path: 'services', element: gated('services', <ServicesPage />) },
      { path: 'services/new', element: gated('services', <ServiceFormPage />) },
      { path: 'services/:id', element: gated('services', <ServiceFormPage />) },
      { path: 'bookings', element: gated('bookings', <BookingsPage />) },
      { path: 'bookings/:id', element: gated('bookings', <BookingDetailPage />) },
      { path: 'employees', element: gated('employees', <EmployeesPage />) },
      { path: 'availability', element: gated('availability', <AvailabilityPage />) },

      { path: 'subscriptions', element: gated('subscriptions', <SubscriptionsPage />) },
      { path: 'customers', element: gated('customers', <CustomersPage />) },
      { path: 'customers/:key', element: gated('customers', <CustomerDetailPage />) },
      { path: 'coupons', element: gated('coupons', <CouponsPage />) },
      { path: 'wholesale/seller', element: gated('wholesale', <WholesaleSellerPage />) },
      { path: 'wholesale/offers', element: gated('wholesaleOffers', <WholesaleOffersPage />) },
      { path: 'wholesale/market', element: gated('wholesaleBuy', <MarketplacePage />) },
      { path: 'wholesale/cart', element: gated('wholesaleBuy', <CartPage />) },
      { path: 'wholesale/purchases', element: gated('wholesaleBuy', <PurchasesPage />) },
      { path: 'wholesale/purchases/:id', element: gated('wholesaleBuy', <PurchaseDetailPage />) },
      { path: 'wholesale/rfq', element: gated('wholesaleBuy', <RfqListPage />) },
      { path: 'wholesale/rfq/new', element: gated('wholesaleBuy', <NewRfqPage />) },
      { path: 'wholesale/rfq/:id', element: gated('wholesaleBuy', <RfqDetailPage />) },
      { path: 'wholesale/suppliers', element: gated('wholesaleBuy', <SuppliersPage />) },
      { path: 'wholesale/restock', element: gated('wholesaleBuy', <RestockPage />) },
      { path: 'wholesale/sales', element: gated('wholesaleSell', <SalesOrdersPage />) },
      { path: 'wholesale/sales/:id', element: gated('wholesaleSell', <SalesOrderDetailPage />) },
      { path: 'wholesale/quotations', element: gated('wholesaleSell', <QuoteRequestsPage />) },
      { path: 'wholesale/quotations/:id', element: gated('wholesaleSell', <QuoteRequestDetailPage />) },
      { path: 'wholesale/buyers', element: gated('wholesaleSell', <BuyersPage />) },
      { path: 'wholesale/warehouses', element: gated('wholesaleSell', <WarehousesPage />) },
      { path: 'wholesale/reports', element: gated('wholesale', <WholesaleReportsPage />) },
      { path: 'chat', element: gated('chat', <ChatPage />) },
      { path: 'chat/:conversationId', element: gated('chat', <ChatPage />) },

      { path: 'wallet', element: gated('wallet', <WalletPage />) },
      { path: 'wallet/transactions', element: gated('wallet', <TransactionsPage />) },
      { path: 'wallet/withdrawals', element: gated('wallet', <WithdrawalsPage />) },
      { path: 'wallet/withdrawals/:id', element: gated('wallet', <WithdrawalDetailPage />) },
      { path: 'bank-accounts', element: gated('wallet', <BankAccountsPage />) },

      { path: 'profile', element: gated('profile', <ProfilePage />) },
      { path: 'profile/business', element: gated('profile', <ProfilePage />) },
      { path: 'profile/documents', element: gated('documents', <DocumentsPage />) },
      { path: 'profile/qr', element: <QrPage /> },
      { path: 'billing', element: gated('billing', <BillingPage />) },
      { path: 'team', element: gated('team', <TeamPage />) },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'settings/printer', element: <PrinterSettingsPage /> },
      { path: 'notifications', element: <NotificationsPage /> },
      { path: 'help', element: <HelpPage /> },
      { path: 'reports', element: gated('reports', <ReportsPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
