import {
  BarChart3,
  BadgePercent,
  Receipt,
  Bell,
  Boxes,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Landmark,
  LayoutDashboard,
  MessageSquare,
  Package,
  ScanBarcode,
  Barcode,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  UserCog,
  UsersRound,
  Users,
  Wallet,
  Wrench,
  ArrowDownToLine,
  QrCode,
  Repeat,
  Printer,
  LifeBuoy,
  BookOpen,
  Warehouse,
  Container,
  Store as StoreFront,
  PackageCheck,
  FileQuestion,
  Handshake,
  RefreshCw,
  FileBarChart,
  ShoppingBasket,
  type LucideIcon,
} from 'lucide-react';
import type { Capability } from '@/features/auth/capabilities';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  capability: Capability;
  badgeKey?: 'orders' | 'bookings' | 'chat' | 'notifications' | 'offlineSales' | 'printing';
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, capability: 'dashboard' }],
  },
  {
    label: 'Sell',
    items: [
      { label: 'Point of Sale', to: '/pos', icon: ShoppingCart, capability: 'pos', badgeKey: 'offlineSales' },
      { label: 'Orders', to: '/orders', icon: ClipboardList, capability: 'orders', badgeKey: 'orders' },
      { label: 'Subscriptions', to: '/subscriptions', icon: Repeat, capability: 'subscriptions' },
      { label: 'Deliveries', to: '/deliveries', icon: Truck, capability: 'delivery' },
      { label: 'Printing orders', to: '/printing', icon: Printer, capability: 'printing', badgeKey: 'printing' },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { label: 'Products', to: '/products', icon: Package, capability: 'products' },
      { label: 'Digital products', to: '/digital-products', icon: BookOpen, capability: 'digital' },
      { label: 'Inventory', to: '/inventory', icon: Boxes, capability: 'inventory' },
      { label: 'Scan stock', to: '/scanner', icon: ScanBarcode, capability: 'scanner' },
      { label: 'Barcodes & labels', to: '/barcodes', icon: Barcode, capability: 'barcodes' },
    ],
  },
  {
    label: 'Wholesale',
    items: [
      { label: 'Wholesale market', to: '/wholesale/market', icon: StoreFront, capability: 'wholesaleBuy' },
      { label: 'Wholesale cart', to: '/wholesale/cart', icon: ShoppingBasket, capability: 'wholesaleBuy' },
      { label: 'Purchase orders', to: '/wholesale/purchases', icon: PackageCheck, capability: 'wholesaleBuy' },
      { label: 'Price requests', to: '/wholesale/rfq', icon: FileQuestion, capability: 'wholesaleBuy' },
      { label: 'Suppliers', to: '/wholesale/suppliers', icon: Handshake, capability: 'wholesaleBuy' },
      { label: 'Restock', to: '/wholesale/restock', icon: RefreshCw, capability: 'wholesaleBuy' },
      { label: 'Wholesale orders', to: '/wholesale/sales', icon: ClipboardList, capability: 'wholesaleSell' },
      { label: 'Quote requests', to: '/wholesale/quotations', icon: FileQuestion, capability: 'wholesaleSell' },
      { label: 'Buyers and prices', to: '/wholesale/buyers', icon: UsersRound, capability: 'wholesaleSell' },
      { label: 'Wholesale catalogue', to: '/wholesale/offers', icon: Container, capability: 'wholesaleOffers' },
      { label: 'Warehouses', to: '/wholesale/warehouses', icon: Warehouse, capability: 'wholesaleSell' },
      { label: 'Wholesale reports', to: '/wholesale/reports', icon: FileBarChart, capability: 'wholesale' },
      { label: 'Wholesale selling', to: '/wholesale/seller', icon: Warehouse, capability: 'wholesale' },
    ],
  },
  {
    label: 'Services',
    items: [
      { label: 'Bookings', to: '/bookings', icon: CalendarClock, capability: 'bookings', badgeKey: 'bookings' },
      { label: 'Services', to: '/services', icon: Wrench, capability: 'services' },
      { label: 'Employees', to: '/employees', icon: UserCog, capability: 'employees' },
      { label: 'Availability', to: '/availability', icon: CalendarDays, capability: 'availability' },
    ],
  },
  {
    label: 'Customers',
    items: [
      { label: 'Customers', to: '/customers', icon: Users, capability: 'customers' },
      { label: 'Coupons', to: '/coupons', icon: BadgePercent, capability: 'coupons' },
      { label: 'Messages', to: '/chat', icon: MessageSquare, capability: 'chat', badgeKey: 'chat' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Wallet', to: '/wallet', icon: Wallet, capability: 'wallet' },
      { label: 'Withdrawals', to: '/wallet/withdrawals', icon: ArrowDownToLine, capability: 'wallet' },
      { label: 'Bank accounts', to: '/bank-accounts', icon: Landmark, capability: 'wallet' },
      { label: 'Subscription & billing', to: '/billing', icon: Receipt, capability: 'billing' },
      { label: 'Reports', to: '/reports', icon: BarChart3, capability: 'reports' },
    ],
  },
  {
    label: 'Business',
    items: [
      { label: 'Business profile', to: '/profile', icon: Store, capability: 'profile' },
      { label: 'Shop QR code', to: '/profile/qr', icon: QrCode, capability: 'profile' },
      { label: 'Notifications', to: '/notifications', icon: Bell, capability: 'notifications', badgeKey: 'notifications' },
      { label: 'Team', to: '/team', icon: UsersRound, capability: 'team' },
      { label: 'Settings', to: '/settings', icon: Settings, capability: 'settings' },
      { label: 'Help & FAQ', to: '/help', icon: LifeBuoy, capability: 'settings' },
    ],
  },
];

export function navGroupsFor(can: (c: Capability) => boolean): NavGroup[] {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => can(i.capability)) })).filter((g) => g.items.length > 0);
}
